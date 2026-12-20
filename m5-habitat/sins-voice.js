// ============================================================
// 七大罪的聲音（SinsVoice）— 七種叫聲在 throat.js
//
// 2026-12-20 使用者：「七大罪聲音給你想」→ AI 的提案：
//   牠們住在工業區，各自用喉嚨發出像舊工廠的聲音，對應自己的慾望
//   傲慢＝汽笛　貪婪＝越數越快的金屬聲　暴怒＝引擎　嫉妒＝漏氣的細哨音
//   慾＝兩次起伏的滑音　暴食＝吞嚥　怠慢＝快停下來的機器
//
// 在七大罪的分頁：一次一隻，輪流叫；有選一隻時多半是牠。越遠越小聲
// 在別的分頁：有罪走到鏡頭附近，才聽得到牠，而且比較小聲
// 做某些事時會叫：暴怒撲擊、貪婪和暴食吃東西、嫉妒偷光、慾纏上對方、狂宴開始
// ============================================================
const SinsVoice = (() => {
  const VOLUME = { pride: 0.4, greed: 0.34, wrath: 0.42, envy: 0.26, lust: 0.36, gluttony: 0.42, sloth: 0.42 };
  const GAP = [5, 9];          // 叫完之後隔幾秒換下一隻
  const HEAR = 100, NEAR = 40;   // 在分頁裡多遠聽不到／在別的分頁，罪要離鏡頭多近（公尺）
  const ACT = { wrath: ['attack', 'smash'], greed: ['eat'], gluttony: ['eat'], envy: ['steal'], lust: ['court', 'gaze'] };   // ecology.js、kin.js 的階段

  let enabled = false, active = false, muted = false, out = null, space = null;
  let nextAt = 0, busyUntil = 0, last = '', party = false;
  const phase = {};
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
    src.onended = () => dir.disconnect();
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
  function tick() {
    if (!enabled || typeof sinCreatures === 'undefined' || !sinCreatures.pride) return;
    try {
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
    get enabled() { return enabled; },
  };
})();
