// ============================================================
// 虛無的聲音（VoidVoice）— 生物的「叫聲」，不是背景音樂
// 叫聲在 throat.js：哼鳴、嚎叫，每次都重新算出一聲，不需要音檔
//
// 2026-12-20 使用者：
//   - 虛無只用這兩種叫聲（純音試過後拿掉了）；原本的「眾水」合唱不要了（舊版在 git 裡：85798f8）
//   - 待在其他生態系（愛、羞恥、七大罪）時，也有機率聽到牠微微的聲音
//
// 在虛無身邊：每 12～20 秒叫一次；按指令（吞噬等）一定是嚎叫
// 在別的地方：每隔一陣子有機率傳來一聲，很小、很悶、回音很長，
//   而且聽得出方向：從鏡頭看出去，深山在哪一邊，聲音就偏哪一邊
// 瀏覽器規定要先點擊才能出聲；分頁沒在看就不叫。
// ============================================================
const VoidVoice = (() => {
  // 數字和 voice-lab.html 的滑桿一樣。回音、回音間隔（秒）、空泛感／抖動、破音、身體大小
  const BODY = { life: 1, rough: 0.5, size: 1.15 };
  const NEAR = { space: { echo: 0.65, gap: 0.6, empty: 0.65 }, volume: 0.45, muffle: 20000 };
  const FAR = { space: { echo: 0.8, gap: 0.95, empty: 0.95 }, volume: 0.06, muffle: 1100 };   // muffle：隔著山，只剩多低的聲音過得來（Hz）
  const NEAR_GAP = [12, 20];     // 在牠身邊，隔幾秒叫一次
  const FAR_GAP = [20, 40];      // 在別的地方，隔幾秒「擲一次骰子」
  const FAR_CHANCE = 0.35;       // 擲到的機率 → 平均大約一分半聽到一次

  let enabled = false;     // 聲音開了沒
  let active = false;      // 鏡頭是不是在虛無身邊
  let timer = null;        // 下一次叫的計時器
  let lastCallAt = 0;      // 上次叫的毫秒時間（冷卻用）
  let lastKind = '';       // 上一種叫聲
  let streak = 0;          // 同一種連續叫了幾次（最多兩次，才不會變成固定輪流）
  let near = null, far = null;
  let muted = false;       // 使用者在右下角把虛無的聲音關掉

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const rand = (a, b) => a + Math.random() * (b - a);
  const audio = () => Tone.getContext().rawContext;

  // 一條聲音的路：回音與殘響 → 隔多遠（悶不悶）→ 左右 → 音量
  function route(o) {
    const c = audio(), muffle = c.createBiquadFilter(), pan = c.createStereoPanner(), vol = c.createGain();
    muffle.type = 'lowpass'; muffle.frequency.value = o.muffle; muffle.Q.value = 0.5;
    vol.gain.value = muted ? 0 : o.volume;
    muffle.connect(pan); pan.connect(vol); vol.connect(c.destination);
    const space = Throat.Space(c, muffle);
    space.set(o.space);
    return { input: space.input, pan, vol, volume: o.volume };
  }

  function sound(kind, to) {
    if (muted) return;
    const c = audio(), src = c.createBufferSource();
    src.buffer = Throat.make(c, kind, BODY);
    src.connect(to.input);
    src.onended = () => src.disconnect();
    src.start(c.currentTime + 0.1);
    streak = kind === lastKind ? streak + 1 : 1;
    lastKind = kind;
  }
  const nextKind = () => pick(Throat.VOID.filter((k) => k !== lastKind || streak < 2));

  // 深山在鏡頭的哪一邊：-1 左、1 右
  function side() {
    if (typeof camera === 'undefined' || typeof Nature === 'undefined') return 0;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const dx = Nature.BASIN.x - camera.position.x, dz = Nature.BASIN.z - camera.position.z;
    return (right.x * dx + right.z * dz) / (Math.hypot(dx, dz) || 1);
  }

  // 在牠身邊叫一聲。strength 大於 1＝指令觸發，一定是嚎叫
  function call(strength = 1) {
    if (!enabled) return;
    lastCallAt = Date.now();
    sound(strength > 1 ? 'howl' : nextKind(), near);
  }
  // 從遠方傳來一聲
  function distant() {
    if (!enabled) return;
    far.pan.pan.value = side() * 0.7;
    sound(nextKind(), far);
  }

  function scheduleNext(firstDelay) {
    clearTimeout(timer);
    if (!enabled) return;
    const gap = active ? NEAR_GAP : FAR_GAP;
    timer = setTimeout(() => {
      if (!document.hidden) {
        if (active) call(1);
        else if (Math.random() < FAR_CHANCE) distant();
      }
      scheduleNext();
    }, firstDelay !== undefined ? firstDelay : rand(gap[0], gap[1]) * 1000);
  }

  return {
    // 開啟聲音（sketch.js 在使用者第一次點擊時呼叫）：必須在使用者點擊事件裡呼叫（瀏覽器規定）
    async toggle(isVoid) {
      if (typeof Tone === 'undefined' || typeof Throat === 'undefined') return false; // 檔案沒載到
      if (!enabled) {
        active = !!isVoid;
        await Tone.start();
        if (!near) { near = route(NEAR); far = route(FAR); }
        enabled = true;
        scheduleNext(active ? 2500 : undefined);
      } else {
        enabled = false;
        clearTimeout(timer);
      }
      return enabled;
    },
    // 切換物種時呼叫：到虛無身邊 1.5 秒後叫；離開就改成遠方的叫聲。重複通知時不重排計時
    setActive(isVoid) {
      if (active === !!isVoid) return;
      active = !!isVoid;
      scheduleNext(active ? 1500 : undefined);
    },
    // 按指令時嚎叫（10 秒冷卻，避免連按變吵）
    embrace() {
      if (!enabled || !active) return;
      if (Date.now() - lastCallAt < 10000) return;
      try { call(1.4); } catch (e) { console.warn('虛無的叫聲沒排上', e); }   // FIXED-038: 聲音出錯不能中斷虛無的指令，不然按鈕會全部沒反應
      scheduleNext();
    },
    // 右下角的聲音開關（身邊和遠方一起管）：關掉時連回音一起收掉；人在虛無身邊時，打開後很快叫一聲
    setMuted(on) {
      if (muted === !!on) return;
      muted = !!on;
      [near, far].forEach((r) => r && r.vol.gain.setTargetAtTime(muted ? 0 : r.volume, audio().currentTime, 0.05));
      if (!muted) scheduleNext(active ? 500 : undefined);
    },
    call,
    distant,
    get enabled() { return enabled; },
  };
})();
