// ============================================================
// 愛的聲音（LoveVoice）— 牠沒有自己的叫聲，只會用喉嚨模仿門鈴（聲音在 throat.js）
// 每次的音高、嘴型、抖動都差一點，不會完全一樣
//
// 2026-12-20 使用者：只留門鈴，音高高一點（高低改 throat.js 的 PRESET.LOVE.pitch）。
//   原本的六種擬聲不用了（舊版在 git 裡：85798f8）
//
// 只有「愛」在場、分頁可見時才出聲；擁抱時也會響。
// 瀏覽器規定要先點擊才能出聲。對外介面（toggle／setActive／embrace／call）和以前一樣。
// ============================================================
const LoveVoice = (() => {
  const VOLUME = 0.55;
  const GAP = [9, 16];     // 隔幾秒出聲一次

  let enabled = false, active = false, timer = null, lastCallAt = 0, space = null, pan = null;
  let muted = false, vol = null;   // muted：使用者在右下角把愛的聲音關掉

  const rand = (a, b) => a + Math.random() * (b - a);
  const audio = () => Tone.getContext().rawContext;

  function build() {
    const c = audio();
    vol = c.createGain();
    pan = c.createStereoPanner(); vol.gain.value = muted ? 0 : VOLUME;
    pan.connect(vol); vol.connect(c.destination);
    space = Throat.Space(c, pan);
    space.set(Throat.PRESET.LOVE);
  }

  function call() {
    if (!enabled || muted) return;
    lastCallAt = Date.now();
    const c = audio(), src = c.createBufferSource();
    pan.pan.setTargetAtTime(rand(-0.4, 0.4), c.currentTime, 0.1);   // 每次從稍微不同的方向來
    src.buffer = Throat.make(c, 'doorbell', Throat.PRESET.LOVE);
    src.connect(space.input);
    src.onended = () => src.disconnect();
    src.start(c.currentTime + 0.1);
  }

  function scheduleNext(firstDelay) {
    clearTimeout(timer);
    if (!enabled || !active) return;
    timer = setTimeout(() => {
      if (!document.hidden) call();   // 分頁沒在看就不出聲
      scheduleNext();
    }, firstDelay !== undefined ? firstDelay : rand(GAP[0], GAP[1]) * 1000);
  }

  return {
    // 開啟聲音（sketch.js 在使用者第一次點擊時呼叫）
    async toggle(isLove) {
      if (typeof Tone === 'undefined' || typeof Throat === 'undefined') return false; // 檔案沒載到
      if (!enabled) {
        active = !!isLove;
        await Tone.start();
        if (!space) build();
        enabled = true;
        scheduleNext(2500);
      } else {
        enabled = false;
        clearTimeout(timer);
      }
      return enabled;
    },
    // 切換物種時呼叫：只有「愛」在場才會出聲
    setActive(isLove) {
      const was = active;
      active = !!isLove;
      if (!active) clearTimeout(timer);
      else if (!was) scheduleNext(1500);
    },
    // 擁抱時也響一聲（10 秒冷卻，避免連按變吵）
    embrace() {
      if (!enabled || !active || Date.now() - lastCallAt < 10000) return;
      try { call(); } catch (e) { console.warn('愛的聲音沒排上', e); }   // 聲音出錯不能中斷擁抱
      scheduleNext();
    },
    // 右下角的聲音開關：關掉時連還沒散完的回音一起收掉；打開後很快響一聲，讓人知道開了
    setMuted(on) {
      if (muted === !!on) return;
      muted = !!on;
      if (vol) vol.gain.setTargetAtTime(muted ? 0 : VOLUME, audio().currentTime, 0.05);
      if (!muted) scheduleNext(500);
    },
    call,
    get enabled() { return enabled; },
  };
})();
