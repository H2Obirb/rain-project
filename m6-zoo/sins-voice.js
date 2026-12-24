// ============================================================
// 七大罪的聲音（SinsVoice）— 七種叫聲在 throat.js
//
// 2026-12-20 使用者：「七大罪聲音給你想」→ AI 的提案：
//   牠們住在工業區，各自用喉嚨發出像舊工廠的聲音，對應自己的慾望
//   傲慢＝汽笛　貪婪＝越數越快的金屬聲　暴怒＝引擎　嫉妒＝漏氣的細哨音
//   慾＝兩次起伏的滑音　暴食＝吞嚥　怠慢＝快停下來的機器
// 2026-12-22 使用者不滿意，改掉五種（暴怒、嫉妒保留）：
//   傲慢＝鐘（號角太假 → 大鐘 → 拉高、更像鐘、糊一點）　慾＝真正的心跳（越跳越快，像聽診器聽到的）
//   貪婪＝用吸管吸液體＋吞兩口　暴食＝抽吸機＋保險箱上鎖（這兩個是同日使用者要求對調的）
//   怠慢＝生鏽的風箱打鼾（音高調低過）
//
// 在七大罪的分頁：一次一隻，輪流叫；有選一隻時多半是牠。越遠越小聲
// 在別的分頁：有罪走到鏡頭附近，才聽得到牠，而且比較小聲
// 做某些事時會叫：暴怒撲擊、貪婪和暴食吃東西、嫉妒偷光、慾纏上對方、狂宴開始
// ============================================================
const SinsVoice = (() => {
  const VOLUME = { pride: 0.4, greed: 0.42, wrath: 0.42, envy: 0.26, lust: 0.44, gluttony: 0.44, sloth: 0.42 };
  const GAP = [5, 9];          // 叫完之後隔幾秒換下一隻
  const HEAR = 100, NEAR = 40;   // 在分頁裡多遠聽不到／在別的分頁，罪要離鏡頭多近（公尺）
  const ACT = { wrath: ['attack', 'smash'], greed: ['eat'], gluttony: ['eat'], envy: ['steal'], lust: ['court', 'gaze'] };   // ecology.js、kin.js 的階段

  let enabled = false, active = false, muted = false, out = null, space = null;
  let nextAt = 0, busyUntil = 0, last = '', party = false;
  const phase = {};
  const playing = new Set();   // 正在叫的聲音：每 0.25 秒照那隻罪現在的位置，重新調左右和大小
  const rand = (a, b) => a + Math.random() * (b - a);
  const audio = () => Tone.getContext().rawContext;

  // 那隻罪離鏡頭多遠、在左邊還是右邊
  function where(key) {
    const b = sinCreatures[key].group.userData.basePos, dx = b.x + SINS_ORIGIN.x - camera.position.x, dz = b.z + SINS_ORIGIN.z - camera.position.z, d = Math.hypot(dx, dz) || 1;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    return { d, side: (right.x * dx + right.z * dz) / d };
  }
  function loud(d) { return active ? Math.max(0.25, Math.min(1, 1.35 - d / HEAR)) : d < NEAR ? 0.55 * (1.2 - d / NEAR) : 0; }

  function call(key) {
    const w = where(key), v = loud(w.d), now = performance.now();
    if (!enabled || muted || document.hidden || v <= 0 || now < busyUntil) return false;
    const c = audio(), src = c.createBufferSource(), vol = c.createGain(), dir = c.createStereoPanner();
    src.buffer = Throat.make(c, key, Throat.PRESET.SINS);
    vol.gain.value = VOLUME[key] * v; dir.pan.value = w.side * 0.7;
    src.connect(vol); vol.connect(dir); dir.connect(space.input);
    const item = { key, vol, dir, src };
    playing.add(item);
    src.onended = () => { dir.disconnect(); playing.delete(item); };
    src.start(c.currentTime + 0.03);
    last = key;
    busyUntil = now + src.buffer.duration * 1000;            // 一次只有一隻在叫
    nextAt = busyUntil + rand(GAP[0], GAP[1]) * 1000;
    return true;
  }
  function pickOne() {
    const sel = currentSelectedSin;
    if (active && sel !== 'all' && sinCreatures[sel] && Math.random() < 0.7) return sel;
    const list = Object.keys(VOLUME).filter((k) => k !== last && loud(where(k).d) > 0);
    return list[Math.floor(Math.random() * list.length)];
  }
  // 2026-12-22 使用者：把聲音放到生物身上 → 叫到一半牠走開、或鏡頭轉了，聲音也跟著牠移動（以前只在開始叫時算一次）
  function follow() {
    const t = audio().currentTime;
    for (const p of playing) {
      const w = where(p.key);
      p.vol.gain.setTargetAtTime(VOLUME[p.key] * loud(w.d), t, 0.12);
      p.dir.pan.setTargetAtTime(w.side * 0.7, t, 0.12);
    }
  }
  // 2026-12-22 使用者：點一隻罪、鏡頭特寫靠近時，讓牠叫兩次
  // 等鏡頭飛到（0.9 秒）→ 先停掉別隻正在叫的 → 叫第一聲 → 叫完隔 0.6 秒再叫第二聲
  // 中途改點別隻或回到全體，就取消還沒叫的那聲
  let closeTok = 0;
  function closeup(key) {
    const tok = ++closeTok;
    if (!key || !sinCreatures[key]) return;
    const go = (n) => {
      if (tok !== closeTok || !enabled || muted) return;
      for (const p of playing) if (p.key !== key) try { p.src.stop(); } catch (e) {}
      busyUntil = 0;
      if (!call(key)) return;
      if (n < 2) setTimeout(() => go(n + 1), busyUntil - performance.now() + 600);
    };
    setTimeout(() => go(1), 900);
  }
  function tick() {
    if (!enabled || typeof sinCreatures === 'undefined' || !sinCreatures.pride) return;
    try {
      follow();
      for (const k in ACT) {                                  // 剛開始做某件事 → 叫一聲
        const s = Ecology._state[k], p = s && s.phase;
        if (p !== phase[k] && ACT[k].includes(p)) call(k);
        phase[k] = p;
      }
      if (isSinsActionRunning && !party) { busyUntil = 0; call('wrath'); }
      party = isSinsActionRunning;
      if (performance.now() > nextAt) {
        const k = pickOne();
        if (!k || !call(k)) nextAt = performance.now() + 2000;
      }
    } catch (e) { console.warn('七大罪的聲音沒排上', e); nextAt = performance.now() + 5000; }
  }
  setInterval(tick, 250);

  return {
    // 開啟聲音（sketch.js 在使用者第一次點擊時呼叫）
    async toggle(isSins) {
      if (typeof Tone === 'undefined' || typeof Throat === 'undefined') return false;
      if (!enabled) {
        active = !!isSins;
        await Tone.start();
        if (!space) {
          const c = audio();
          out = c.createGain(); out.gain.value = muted ? 0 : 1; out.connect(c.destination);
          space = Throat.Space(c, out); space.set(Throat.PRESET.SINS);
        }
        nextAt = performance.now() + 2500;
        enabled = true;
      } else enabled = false;
      return enabled;
    },
    setActive(isSins) {
      if (active === !!isSins) return;
      active = !!isSins;
      if (active) nextAt = performance.now() + 1500;
    },
    setMuted(on) {
      if (muted === !!on) return;
      muted = !!on;
      if (out) out.gain.setTargetAtTime(muted ? 0 : 1, audio().currentTime, 0.05);
      if (!muted) { busyUntil = 0; nextAt = performance.now() + 500; }
    },
    call,
    closeup,
    get enabled() { return enabled; },
  };
})();
