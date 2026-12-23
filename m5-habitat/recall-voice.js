// =============================================================
// recall-voice.js：懷念的聲音＝揉紙（M5，2026-12-22 試做）
// -------------------------------------------------------------
// 揉紙聲是一連串分開的「喀」：紙上的小平面突然折過去，就響一下。大多很小聲，偶爾很大聲，
// 能量照冪次分布，指數約 1.3~1.6（Houle & Sethna 1996，來源在 notes.md）→ 這裡取 1.45
// 每一聲都跟著身體：某張紙真的折了才響（recall.js 呼叫），所以回想時會自己越揉越急
// =============================================================
const RecallVoice = (function () {
  const LOUD = 0.5, HEAR = 34, MAX = 9;        // 整體音量；幾公尺外聽不到；最多同時幾聲
  const rand = (a, b) => a + Math.random() * (b - a);
  let enabled = false, muted = false, out = null, bank = null, busy = 0;
  const audio = () => Tone.getContext().rawContext;

  // 一段揉紙聲：n 個喀聲散在 dur 秒裡
  function crackle(c, dur, n, soft) {
    const sr = c.sampleRate, buf = c.createBuffer(1, Math.ceil((dur + 0.08) * sr), sr), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const at = Math.floor(dur * sr * (soft ? Math.random() : Math.pow(Math.random(), 1.5)));
      const E = Math.min(400, Math.pow(1 - Math.random(), -1 / 0.45)), amp = Math.sqrt(E) / 20;     // 冪次分布，太大聲的削掉
      const f = rand(1400, 5200) / (1 + amp * 1.6), life = (0.0012 + 0.006 * amp + rand(0, 0.0015)) * sr * (soft ? 1.5 : 1), w = 2 * Math.PI * f / sr, r = Math.exp(-w * 0.22), a1 = 2 * r * Math.cos(w), a2 = -r * r;
      let y1 = 0, y2 = 0;
      for (let k = 0; k < life * 6 && at + k < d.length; k++) {
        const y = (Math.random() * 2 - 1) * Math.exp(-k / life) * (1 - r) + a1 * y1 + a2 * y2; y2 = y1; y1 = y;   // 一小撮雜訊穿過紙的共鳴
        d[at + k] += y * amp;
      }
    }
    // 紙和紙摩擦的沙沙聲，墊在底下
    let lp = 0; for (let i = 0; i < d.length; i++) { const x = Math.random() * 2 - 1; lp += (x - lp) * 0.35; d[i] += (x - lp) * 0.006 * Math.pow(Math.sin(Math.PI * i / d.length), 2) * (soft ? 2 : 1); }
    let top = 0; for (const x of d) top = Math.max(top, Math.abs(x));
    const g = 0.8 / (top || 1); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * g * 1.4) * 0.7;
    return buf;
  }
  function thud(c) {                           // 東西落地
    const sr = c.sampleRate, n = Math.floor(sr * 0.35), buf = c.createBuffer(1, n, sr), d = buf.getChannelData(0); let lp = 0, ph = 0;
    for (let i = 0; i < n; i++) { const t = i / sr; ph += 2 * Math.PI * (58 + 50 * Math.exp(-t * 28)) / sr; lp += ((Math.random() * 2 - 1) - lp) * 0.09; d[i] = (Math.sin(ph) * 0.5 * Math.exp(-t * 17) + lp * 1.3 * Math.exp(-t * 13)) * Math.min(1, i / 60); }
    return buf;
  }
  function build() {
    const c = audio(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter();
    out = c.createGain(); out.gain.value = muted ? 0 : 1;
    hp.type = 'highpass'; hp.frequency.value = 45; lp.type = 'lowpass'; lp.frequency.value = 8500;
    out.connect(hp); hp.connect(lp); lp.connect(c.destination);
    const many = (n, f) => Array.from({ length: n }, f);
    bank = { fold: many(9, () => crackle(c, rand(0.16, 0.34), Math.round(rand(9, 22)))), roll: many(5, () => crackle(c, rand(0.5, 0.75), Math.round(rand(18, 34)), true)), open: many(3, () => crackle(c, 2, 75, true)), land: [thud(c)] };
  }
  function play(kind, volume) {
    if (!enabled || muted || document.hidden || busy >= MAX) return;
    const p = Recall.pos, dx = p.x - camera.position.x, dz = p.z - camera.position.z, d = Math.hypot(dx, camera.position.y - 1 - Recall.state.y, dz) || 1, near = Math.pow(Math.max(0, 1 - Math.max(0, d - 5) / HEAR), 2);
    if (near < 0.01) return;
    try {
      const c = audio(), s = c.createBufferSource(), g = c.createGain(), pan = c.createStereoPanner(), right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), list = bank[kind];
      s.buffer = list[Math.floor(Math.random() * list.length)]; s.playbackRate.value = rand(0.85, 1.12);
      g.gain.value = LOUD * volume * near; pan.pan.value = Math.max(-0.7, Math.min(0.7, (right.x * dx + right.z * dz) / d * 0.7));
      s.connect(g); g.connect(pan); pan.connect(out);
      busy++; s.onended = () => { busy--; pan.disconnect(); };
      s.start(c.currentTime + 0.01);
    } catch (e) { console.warn('懷念的聲音沒排上', e); }
  }
  return {
    async toggle() {
      if (typeof Tone === 'undefined') return false;
      if (!enabled) { await Tone.start(); if (!bank) build(); enabled = true; } else enabled = false;
      return enabled;
    },
    setMuted(on) { muted = !!on; if (out) out.gain.setTargetAtTime(muted ? 0 : 1, audio().currentTime, 0.05); },
    fold(glow) { play('fold', rand(0.3, 0.55) + 0.4 * glow); },      // 一張紙折過去；回想時更大聲
    roll() { play('roll', 0.4); },                                    // 倒過去一面
    open() { play('open', 0.65); },                                   // 紙攤開、散落、聚回來
    land() { play('land', 0.75); play('roll', 0.4); },                // 小物從紙底下鼓起來
    get enabled() { return enabled; }, _crackle: crackle, _thud: thud,
  };
})();
