// ============================================================
// 羞恥的聲音（ShameVoice）— 叫聲在 throat.js：mutter（細碎聲）、scatter（散開）
//
// 2026-12-20 使用者：
//   - 比較小聲、有一定規律；音色像收音機雜訊
//   - 有時候散開會發出比較大聲一點點的聲音，有嚇阻、嚇到其他物種的功能
//     → 「嚇到誰、怎麼反應」在 kin.js 的 alarm（關掉聲音，牠們還是會被嚇到）
//
// 平常：只有在羞恥的分頁聽得到，固定每 BEAT 秒一組；剛散開後會安靜一下才敢再出聲
// 散開：離鏡頭越遠越小聲；溜到別的生態系的羞恥在鏡頭附近散開，也聽得到
// ============================================================
const ShameVoice = (() => {
  const SOFT = 0.2, LOUD = 0.34;   // 平常／散開的音量（愛是 0.55、虛無是 0.45）
  const BEAT = 2.6;                // 每一組細碎聲固定隔幾秒
  const HUSH = 3;                  // 散開之後安靜幾秒
  const HEAR = 70;                 // 散開的聲音，離鏡頭多遠就聽不到（公尺）

  let enabled = false, active = false, muted = false, timer = null, quietUntil = 0, last = [];
  let out = null, pan = null, space = null;
  const audio = () => Tone.getContext().rawContext;

  function build() {
    const c = audio();
    out = c.createGain(); out.gain.value = muted ? 0 : 1; out.connect(c.destination);
    pan = c.createStereoPanner(); pan.connect(out);
    space = Throat.Space(c, pan); space.set(Throat.PRESET.SHAME);
  }
  function play(kind, volume, side) {
    const c = audio(), src = c.createBufferSource(), vol = c.createGain(), dir = c.createStereoPanner();
    src.buffer = Throat.make(c, kind, Throat.PRESET.SHAME);
    vol.gain.value = volume; dir.pan.value = side;
    src.connect(vol); vol.connect(dir); dir.connect(space.input);
    src.onended = () => dir.disconnect();
    src.start(c.currentTime + 0.02);
  }
  function tick() {
    clearTimeout(timer);
    if (!enabled || !active) return;
    if (!document.hidden && !muted && Date.now() > quietUntil) play('mutter', SOFT, 0);
    timer = setTimeout(tick, BEAT * 1000);
  }

  return {
    // 開啟聲音（sketch.js 在使用者第一次點擊時呼叫）
    async toggle(isShame) {
      if (typeof Tone === 'undefined' || typeof Throat === 'undefined') return false;
      if (!enabled) {
        active = !!isShame;
        await Tone.start();
        if (!space) build();
        enabled = true;
        tick();
      } else { enabled = false; clearTimeout(timer); }
      return enabled;
    },
    setActive(isShame) {
      if (active === !!isShame) return;
      active = !!isShame;
      clearTimeout(timer);
      if (active) timer = setTimeout(tick, 1200);
    },
    setMuted(on) {
      if (muted === !!on) return;
      muted = !!on;
      if (out) out.gain.setTargetAtTime(muted ? 0 : 1, audio().currentTime, 0.05);
      if (!muted) tick();
    },
    // 散開的那一聲。x、z＝世界座標
    scatter(x, z) {
      if (!enabled || muted || document.hidden) return;
      const now = Date.now(), dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz) || 1;
      const near = Math.max(active ? 0.6 : 0, Math.min(1, 1.3 - d / HEAR));
      last = last.filter((t) => now - t < 900);
      if (near <= 0.05 || last.length >= 2) return;      // 好幾隻同時散開：最多疊兩聲，不要變吵
      last.push(now);
      quietUntil = now + HUSH * 1000;
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      try { play('scatter', LOUD * near, (right.x * dx + right.z * dz) / d * 0.7); } catch (e) { console.warn('羞恥的聲音沒排上', e); }   // 聲音出錯不能中斷解體
    },
    get enabled() { return enabled; },
  };
})();
