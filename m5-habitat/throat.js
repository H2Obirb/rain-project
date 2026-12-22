// =============================================================
// throat.js：生物的「喉嚨」（M5，2026-12-20）
// -------------------------------------------------------------
// 使用者試聽後的決定：哼鳴、嚎叫給虛無（void-voice.js 已接上）；
// 愛只有一種聲音：用喉嚨模仿門鈴（love-voice.js）。笑聲、搖籃曲試過，使用者不要了。
// voice-lab.html 是試聽頁。
//
// 怎麼發聲（聲源 → 口腔，原理參考 soundgen：Anikin 2018，沒有使用它的程式碼）：
//   1. 聲帶：一個週期一個週期地振動。每一下的長短、力道都差一點點（抖動）
//   2. 破音：用力時，一下強一下弱（次諧波），再用力就亂掉（混沌），只會一陣一陣出現
//   3. 氣息：聲帶張開時漏出來的氣音，加上叫之前的吸氣
//   4. 口腔：四個共振峰，跟著嘴巴開合一直在動
// harsh＝0 是單一頻率，1 是用力的嚎叫；中間是哼鳴。
// =============================================================
const Throat = (function () {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 0.87;

  // 把 [[秒, 值], ...] 變成平滑的曲線
  function curve(pts) {
    return (t) => {
      if (t <= pts[0][0]) return pts[0][1];
      for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) {
        const a = pts[i - 1], b = pts[i], k = (t - a[0]) / (b[0] - a[0]);
        return lerp(a[1], b[1], k * k * (3 - 2 * k));
      }
      return pts[pts.length - 1][1];
    };
  }
  // 緩慢的不規則起伏（-1~1），rate＝每秒變幾次
  function wander(dur, rate) {
    const v = Array.from({ length: Math.ceil(dur * rate) + 3 }, () => Math.random() * 2 - 1);
    return (t) => { const x = Math.max(0, t * rate), i = Math.min(v.length - 2, Math.floor(x)), k = Math.min(1, x - i); return lerp(v[i], v[i + 1], k * k * (3 - 2 * k)); };
  }

  // ---------- 發聲：算出一段聲音（Float32Array）----------
  // o：{ dur, f0(t), amp(t), mouth(t) 0閉~1開, harsh(t), breath(t), rough(t), life 抖動多寡, size 身體大小 }
  function render(sr, o) {
    const n = Math.ceil(o.dur * sr), out = new Float32Array(n), life = o.life;
    const slow = wander(o.dur, 1.3), mid = wander(o.dur, 5), fast = wander(o.dur, 11), gate = wander(o.dur, 3.2), jaw = wander(o.dur, 2.4);
    const ic1 = [0, 0, 0, 0], ic2 = [0, 0, 0, 0], a1 = [0, 0, 0, 0], a2 = [0, 0, 0, 0], a3 = [0, 0, 0, 0], gk = [0, 0, 0, 0];
    let ph = 0, cyc = 0, jit = 0, shim = 1, gPrev = 0, nz = 0;
    let f0 = 200, amp = 0, harsh = 0, breath = 0, rough = 0, oq = 0.6, k = 1;
    for (let i = 0; i < n; i++) {
      if (i % 32 === 0) {                                     // 肌肉的動作比聲波慢，32 個取樣更新一次就夠
        const t = i / sr;
        f0 = o.f0(t) * Math.pow(2, life * (slow(t) * 0.5 + mid(t) * 0.22 + fast(t) * 0.1) / 12);
        amp = o.amp(t) * (1 + life * 0.16 * mid(t));
        harsh = clamp(o.harsh(t), 0, 1); breath = o.breath(t);
        rough = clamp(o.rough(t) * (0.55 + 1.1 * gate(t)), 0, 1);   // 一陣一陣的
        oq = 0.82 - 0.32 * harsh;
        const m = clamp(o.mouth(t) + life * 0.12 * jaw(t), 0, 1), s = o.size;
        const F = [Math.max(lerp(290, 820, m) / s, f0 * 1.02), lerp(760, 1500, m) / s, lerp(2250, 2700, m) / s, 3600 / s];   // 叫高音時嘴型會跟著音高走
        const BW = [90 + 60 * breath, 130, 210, 300], G = [1, 0.3 + 0.35 * m, 0.1 + 0.22 * m, 0.05 + 0.1 * m];
        for (let j = 0; j < 4; j++) {
          const g = Math.tan(Math.PI * Math.min(F[j], sr * 0.45) / sr), r = BW[j] / F[j];
          a1[j] = 1 / (1 + g * (g + r)); a2[j] = g * a1[j]; a3[j] = g * a2[j]; gk[j] = G[j] * r;
        }
      }
      ph += f0 * (1 + jit) / sr;
      if (ph >= 1) {                                          // 聲帶開合了一次：下一次的長短和力道重新決定
        ph -= 1; cyc++;
        const sub = rough > 0.3 ? (rough - 0.3) / 0.7 : 0, chaos = rough > 0.72 ? (rough - 0.72) / 0.28 : 0;
        jit = gauss() * (0.007 * life + 0.09 * chaos) + (cyc & 1 ? 0.05 : -0.05) * sub;
        shim = Math.max(0.1, 1 + gauss() * (0.06 * life + 0.35 * chaos) - (cyc & 1 ? 0.6 * sub : 0));
        k += (shim - k) * 0.85;
      }
      const up = oq * 0.68;                                   // 聲門慢慢張開、快快關上
      const g = ph < up ? 0.5 - 0.5 * Math.cos(Math.PI * ph / up) : ph < oq ? Math.cos(Math.PI / 2 * (ph - up) / (oq - up)) : 0;
      const pulse = (g - gPrev) * sr / f0 * 0.16; gPrev = g;
      const tone = Math.sin(2 * Math.PI * ph);
      nz += (Math.random() * 2 - 1 - nz) * 0.55;
      const src = lerp(tone * 0.5, pulse, harsh) * k * amp + nz * breath * (0.3 + 0.7 * g * amp);
      let y = tone * amp * k * 0.5 * (1 - harsh) * (1 - harsh);
      for (let j = 0; j < 4; j++) {
        const v3 = src - ic2[j], v1 = a1[j] * ic1[j] + a2[j] * v3, v2 = ic2[j] + a2[j] * ic1[j] + a3[j] * v3;
        ic1[j] = 2 * v1 - ic1[j]; ic2[j] = 2 * v2 - ic2[j];
        y += v1 * gk[j] * 2.4;
      }
      out[i] = Math.tanh(y * (1 + 1.3 * harsh));              // 用力時喉嚨會「擠」一下
    }
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
    const gain = peak > 0 ? (o.level || 0.6) / peak : 0, fade = Math.floor(sr * 0.015);
    for (let i = 0; i < n; i++) out[i] *= gain * Math.min(1, i / fade, (n - 1 - i) / fade);
    return out;
  }

  // ---------- 虛無的叫聲 ----------
  const flat = (v) => () => v;
  // 哼鳴：嘴巴半閉，帶很多氣音
  function hum(p) {
    const d = rnd(2.2, 3.8), f = rnd(150, 235), top = rnd(1.12, 1.35);
    return { dur: d + 0.5, f0: curve([[0, f * 0.92], [d * 0.45, f * top], [d * 0.75, f * 1.05], [d, f * 0.8]]), amp: curve([[0.1, 0], [0.45, 0.8], [d * 0.5, 1], [d, 0]]),
      mouth: curve([[0, 0.02], [d * 0.45, 0.5], [d, 0.05]]), harsh: curve([[0, 0.35], [d * 0.5, 0.6], [d, 0.25]]), breath: curve([[0, 0.08], [d * 0.8, 0.2], [d + 0.4, 0]]),
      rough: curve([[d * 0.6, 0.1 * p.rough], [d, 0.7 * p.rough]]), life: p.life, size: p.size, level: 0.5 };
  }
  // 嚎叫：先吸一口氣，往上拉，撐住，破掉，往下滑
  function howl(p) {
    const d = rnd(3.8, 6), f = rnd(190, 260), top = f * rnd(1.8, 2.4), crack = rnd(0.45, 0.75) * d, len = rnd(0.07, 0.2);
    const base = curve([[0.35, f], [d * 0.28, top], [d * 0.62, top * rnd(0.92, 1.04)], [d, f * rnd(0.7, 0.95)]]);
    return { dur: d + 0.5, f0: (t) => base(t) * (p.rough > 0.15 && t > crack && t < crack + len ? 1.42 : 1), amp: curve([[0.35, 0], [0.7, 0.7], [d * 0.4, 1], [d * 0.75, 0.7], [d, 0]]),
      mouth: curve([[0, 0.3], [0.5, 0.08], [d * 0.35, 0.95], [d * 0.7, 0.7], [d, 0.1]]), harsh: curve([[0, 0.45], [d * 0.35, 0.85], [d, 0.4]]),
      breath: curve([[0, 0], [0.2, 0.2], [0.36, 0.02], [d * 0.4, 0.09], [d * 0.9, 0.22], [d + 0.4, 0]]), rough: curve([[d * 0.15, 0.1 * p.rough], [d * 0.45, 0.9 * p.rough], [d, 1.1 * p.rough]]), life: p.life, size: p.size, level: 0.62 };
  }

  // ---------- 愛：用喉嚨模仿門鈴 ----------
  // 叮——咚：從第一個音滑到第二個音，第二聲偏低一點點、拖得比較長。每次的音高都差一點
  function doorbell(p) {
    const notes = [[4, 2], [rnd(-0.6, -0.2), 4]], beat = 0.4, f = rnd(330, 400), pts = [], amp = [[0, 0]], mouth = [];
    let t = 0.15;
    notes.forEach(([s, b], i) => {
      const len = b * beat * (1 + i * 0.35), hz = f * Math.pow(2, (s + gauss() * 0.45 * p.life) / 12);
      pts.push([t, hz], [t + len - 0.1, hz * 0.995]);
      amp.push([t + 0.08, 1], [t + len * 0.75, 0.65], [t + len, 0.18]);
      mouth.push([t, 0.12], [t + len * 0.4, rnd(0.4, 0.75)]);
      t += len;
    });
    amp.push([t + 0.4, 0]);
    return { dur: t + 0.6, f0: curve(pts), amp: curve(amp), mouth: curve(mouth), harsh: flat(0.15), breath: curve([[0, 0.1], [t, 0.14], [t + 0.5, 0]]), rough: flat(0.35 * p.rough), life: p.life, size: p.size, level: 0.5 };
  }

  // ---------- 羞恥：像收音機雜訊（2026-12-20 使用者）----------
  // 把喉嚨的聲音埋進沙沙聲裡：雜訊跟著叫聲的大小開合，中間有劈啪聲、訊號斷掉的小空隙、調頻道時的細哨音
  // o.radio：{ voice 還聽得到多少喉嚨, floor 底噪, whistle 哨音 }
  function radio(sr, o, voice) {
    const r = o.radio, n = voice.length, out = new Float32Array(n), life = o.life, flutter = wander(o.dur, 14), drift = wander(o.dur, 3), drop = wander(o.dur, 9);
    const lo = 1 - Math.exp(-2 * Math.PI * 3000 / o.size / sr), hi = 1 - Math.exp(-2 * Math.PI * 550 / o.size / sr), pops = 10 + 70 * o.grit;   // 只留中間的頻率，像小喇叭；劈啪聲每秒幾下
    let a = 0, b = 0, c = 0, ph = 0, pop = 0, sign = 1, amp = 0, gate = 1, hold = 0, f = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      if (i % 32 === 0) {
        amp = Math.max(0, o.amp(t)) * (1 + 0.35 * life * flutter(t)) + r.floor;
        f = o.f0(t) * 2 * (1 + 0.12 * life * drift(t));
        gate += ((drop(t) > 0.62 && life > 0 ? 0.15 : 1) - gate) * 0.35;
      }
      const white = Math.random() * 2 - 1;
      hold = i % 3 ? hold : white;                           // 取樣變粗一點，沙沙聲才有顆粒
      a += ((white * 0.5 + hold * 0.8) - a) * lo; b += (a - b) * lo; c += (b - c) * hi;
      if (Math.random() < pops * amp / sr) { pop = 0.5 + Math.random() * 0.9; sign = Math.random() < 0.5 ? -1 : 1; }
      pop *= 0.992;
      ph += f / sr;
      out[i] = Math.tanh(((b - c) * 1.5 + pop * sign * (0.4 + 0.6 * white) * 0.8) * amp * gate + Math.sin(2 * Math.PI * ph) * r.whistle * amp + voice[i] * r.voice);
    }
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
    const g = peak > 0 ? o.level / peak : 0, fade = Math.floor(sr * 0.03);
    for (let i = 0; i < n; i++) out[i] *= g * Math.min(1, i / fade, (n - 1 - i) / fade);
    return out;
  }
  // 細碎聲：嘴巴幾乎閉著，等距的三下、停一拍、再一下。每次只有音高差一點點，拍子不變
  function mutter(p) {
    const f = rnd(455, 495), amp = [[0, 0]], pts = [];
    [0, 1, 2, 4].forEach((b, i) => {
      const t = 0.05 + b * 0.2, v = [0.85, 0.7, 0.6, 1][i], hz = f * (i === 3 ? 0.9 : 1 - i * 0.02);
      amp.push([t, 0], [t + 0.03, v], [t + 0.09, v * 0.4], [t + 0.15, 0]);
      pts.push([t, hz * 1.04], [t + 0.15, hz * 0.95]);
    });
    return { dur: 1.2, f0: curve(pts), amp: curve(amp), mouth: flat(0.08), harsh: flat(0.12), breath: (t) => 0.02 + 0.1 * amp2(amp, t), rough: flat(0), life: p.life * 0.6, size: p.size, level: 0.5, grit: p.rough, radio: { voice: 0.25, floor: 0.07, whistle: 0.05 } };
  }
  const amp2 = (pts, t) => { for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0] || 1)); return 0; };
  // 散開：突然尖起來的一聲，接著碎成越來越小的片段
  function scatter(p) {
    const f = rnd(560, 680), pts = [[0, f], [0.09, f * 1.9], [0.24, f * 1.55], [0.32, f * 1.2]], amp = [[0, 0], [0.03, 1], [0.2, 0.75], [0.32, 0]];
    let t = 0.36, v = 0.55, gap = 0.08;
    for (let i = 0; i < 7; i++) {
      const hz = f * rnd(0.9, 1.8);
      pts.push([t, hz], [t + 0.05, hz * rnd(0.85, 1.1)]);
      amp.push([t, 0], [t + 0.012, v], [t + 0.055, 0]);
      t += 0.06 + gap; v *= 0.74; gap *= 1.22;
    }
    return { dur: t + 0.1, f0: curve(pts), amp: curve(amp), mouth: curve([[0, 0.2], [0.1, 0.8], [0.4, 0.3]]), harsh: curve([[0, 0.65], [0.3, 0.45], [t, 0.15]]), breath: curve([[0, 0.2], [0.3, 0.3], [t, 0]]), rough: curve([[0, 0.5 * p.rough], [0.3, p.rough], [0.5, 0]]), life: p.life, size: p.size, level: 0.6, grit: p.rough, radio: { voice: 0.4, floor: 0.03, whistle: 0.12 } };
  }

  // ---------- 七大罪：用喉嚨發出像舊工廠的聲音 ----------
  // 傲慢：廠房裡的大鐘。噹、噹、噹——敲三下，餘音拖很久，所有人都得停下來聽
  // （2026-12-22：號角太假 → 低沉大鐘 → 使用者要「更像鐘、高一點」：音高拉高、亮的泛音加重、敲下去有清脆的「叮」）
  // 不走喉嚨，直接照真的鐘來算：鐘的泛音不是整數倍（比例照教堂鐘：hum 0.5／prime 1／tierce 1.2／quint 1.5／nominal 2…），
  // 每個泛音都是兩個差一點點的音，所以會「嗡～嗡～」地慢慢起伏；越低的泛音響越久
  function pride(p) {
    const f = rnd(330, 380), gap = rnd(1.6, 1.9);
    return { dur: gap * 2 + 5, gen: bell, bell: { f, hits: [[0.05, 1], [0.05 + gap, rnd(0.8, 0.9)], [0.05 + gap * 2, rnd(0.7, 0.85)]] }, life: p.life, level: 0.6 };
  }
  const BELL = [[0.5, 0.45, 6], [1, 0.6, 3.5], [1.2, 0.75, 3], [1.5, 0.3, 1.8], [2, 1, 2.4], [2.5, 0.35, 1.2], [2.67, 0.3, 1.1], [3, 0.35, 0.9], [4.2, 0.25, 0.6], [5.4, 0.18, 0.45], [6.8, 0.1, 0.3]];   // [音高比例, 大小, 響多久(秒)]
  const TING = [[7.9, 0.3, 0.05], [9.6, 0.22, 0.035], [11.3, 0.15, 0.025]];   // 敲下去那一瞬間的「叮」：很高、很快就消失
  // 一串「慢慢變小的正弦波」加進 out。不每次都算 sin：用「轉一小格」的方式推下一個值，比較快
  function ring(out, sr, s0, hz, amp, dec, ph) {
    const w = 2 * Math.PI * hz / sr, k = Math.exp(-1 / (dec * sr)), c = Math.cos(w) * k, s = Math.sin(w) * k, end = Math.min(out.length, s0 + Math.ceil(dec * sr * 9.2));
    let x = amp * Math.cos(ph), y = amp * Math.sin(ph);
    for (let i = s0; i < end; i++) { out[i] += y; const t = x * c - y * s; y = x * s + y * c; x = t; }
  }
  // 把聲音調到指定大小，頭尾淡入淡出
  function finish(out, sr, level, fin, fout) {
    let peak = 0;
    for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
    const g = peak > 0 ? level / peak : 0, a = Math.max(1, Math.floor(sr * fin)), b = Math.max(1, Math.floor(sr * fout)), n = out.length;
    for (let i = 0; i < n; i++) out[i] *= g * Math.min(1, i / a, (n - 1 - i) / b);
    return out;
  }
  function bell(sr, o, up) {
    const out = new Float32Array(Math.ceil(o.dur * sr)), b = o.bell, base = b.f * up;
    const parts = BELL.map(([r, a, d]) => ({ f: base * r * (1 + gauss() * 0.004 * o.life), a: a * (1 + gauss() * 0.1 * o.life), d, beat: rnd(0.6, 2) / 1000 }));
    for (const [t0, vel] of b.hits) {
      const s0 = Math.floor(t0 * sr);
      for (const q of parts) {                                // 每個泛音分成兩個差一點點的音 → 嗡～嗡～
        ring(out, sr, s0, q.f * (1 + q.beat), q.a * vel * 0.5, q.d, Math.random() * 6.28);
        ring(out, sr, s0, q.f * (1 - q.beat), q.a * vel * 0.5, q.d, Math.random() * 6.28);
      }
      for (const [r, a, d] of TING) ring(out, sr, s0, base * r * rnd(0.99, 1.01), a * vel * vel, d, 0);
    }
    // 2026-12-22 使用者：音質糊一點點 → 濾掉一些高音（2000Hz 以上慢慢變小），「叮」還在但不刺
    let a1 = 0, a2 = 0;
    const k = 1 - Math.exp(-2 * Math.PI * 2000 / sr);
    for (let i = 0; i < out.length; i++) { const x = Math.tanh(out[i] * 0.9); a1 += (x - a1) * k; a2 += (a1 - a2) * k; out[i] = a2; }
    return finish(out, sr, o.level, 0.002, 0.3);
  }
  // 暴食（2026-12-22 和貪婪對調）：抽吸機。咻、咻——把東西全吸進去，最後保險箱「喀、嚓」鎖上
  function gluttony(p) {
    const f = rnd(260, 300), pts = [], amp = [[0, 0]], mouth = [], breath = [[0, 0]];
    let t = 0.05;
    [0.35, 0.35, 1.3].forEach((len) => {                      // 吸氣：幾乎全是氣，嘴型越張越開，音高往上抽
      pts.push([t, f], [t + len, f * 2.6]);
      amp.push([t, 0], [t + len * 0.8, 0.3], [t + len, 0]);
      breath.push([t, 0], [t + 0.05, 0.4], [t + len * 0.85, 1], [t + len, 0]);
      mouth.push([t, 0.05], [t + len, 0.9]);
      t += len + 0.1;
    });
    t += 0.1;
    [[0, 2.2], [0.14, 1.6]].forEach(([dt, r]) => {            // 鎖上：兩下很短、很用力的金屬聲
      const s = t + dt;
      pts.push([s, f * r * 1.1], [s + 0.03, f * r]);
      amp.push([s, 0], [s + 0.004, 0.55], [s + 0.03, 0.06], [s + 0.04, 0]);
      mouth.push([s, 0.7]);
    });
    t += 0.2; breath.push([t, 0]);
    return { dur: t + 0.5, f0: curve(pts), amp: curve(amp), mouth: curve(mouth), harsh: flat(0.85), breath: curve(breath), rough: flat(0), life: p.life * 0.5, size: p.size * 0.8, level: 0.5 };
  }
  // 暴怒：發不動的引擎。低吼一抖一抖地往上衝，再熄掉
  function wrath(p) {
    const d = rnd(2.2, 3), f = rnd(68, 84), env = curve([[0, 0], [0.12, 0.8], [d * 0.45, 1], [d * 0.7, 0.7], [d, 0]]), rate = curve([[0, 9], [d * 0.45, 17], [d, 7]]);
    return { dur: d + 0.2, f0: curve([[0, f], [d * 0.45, f * 2.1], [d * 0.6, f * 1.8], [d, f * 0.8]]), amp: (t) => env(t) * (0.72 + 0.28 * Math.sin(2 * Math.PI * rate(t) * t)),
      mouth: curve([[0, 0.3], [d * 0.45, 0.95], [d, 0.3]]), harsh: flat(0.95), breath: flat(0.16), rough: flat(0.5 + 0.5 * p.rough), life: p.life, size: p.size * 1.4, level: 0.62 };
  }
  // 嫉妒：管子漏氣的細哨音，一點一點往上爬，不敢太大聲
  function envy(p) {
    const d = rnd(3, 4), f = rnd(600, 700), env = curve([[0, 0], [0.8, 0.8], [d * 0.8, 1], [d, 0]]);
    return { dur: d + 0.3, f0: curve([[0, f], [d * 0.5, f * 1.08], [d * 0.85, f * 1.3], [d, f * 1.22]]), amp: (t) => env(t) * (0.7 + 0.3 * Math.sin(2 * Math.PI * 5.5 * t)),
      mouth: flat(0.08), harsh: flat(0.1), breath: curve([[0, 0.35], [d, 0.2]]), rough: flat(0.1 * p.rough), life: p.life, size: p.size * 0.75, level: 0.45 };
  }
  // 慾：心跳。照真的心跳來做：每一下是「撲（第一心音，低、重）—通（第二心音，短一點、高一點）」，
  // 聲音是胸腔裡悶悶的、很低的「咚」，一碰到就很快消失（2026-12-22 使用者：放真正的心跳聲，再微改）
  // 微改的地方：越跳越快（心動）、最後兩下特別重；音質像隔著聽診器聽到的，悶悶、糊糊的（不加鐵管）
  function lust(p) {
    const n = 9, beats = [];
    let t = 0.1, gap = rnd(0.85, 0.95);
    for (let i = 0; i < n; i++) { beats.push([t, gap, i >= n - 2 ? 1.25 : 1]); t += gap; gap = Math.max(0.5, gap * 0.92); }
    return { dur: t + 0.4, gen: heart, beats, life: p.life, level: 0.6 };
  }
  // 一聲「咚」：音高一開始高、很快往下掉，力道很快衰減，再混一點悶悶的雜音（胸腔）
  function thump(out, sr, s0, hi, lo, dec, amp, grit = 1.5) {   // grit：混多少雜音
    const len = Math.min(out.length - s0, Math.ceil(dec * 7 * sr));
    let ph = 0, nz = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, f = lo + (hi - lo) * Math.exp(-t / 0.025), env = (1 - Math.exp(-t / 0.003)) * Math.exp(-t / dec);
      ph += 2 * Math.PI * f / sr; nz += (Math.random() * 2 - 1 - nz) * 0.04;
      out[s0 + i] += amp * env * (Math.sin(ph) + 0.25 * Math.sin(2.1 * ph) + nz * grit);
    }
  }
  function heart(sr, o, up) {
    const out = new Float32Array(Math.ceil(o.dur * sr));
    for (const [t, gap, v] of o.beats) {
      const a = v * (1 + gauss() * 0.06 * o.life), s1 = Math.floor(t * sr), s2 = Math.floor((t + Math.max(0.2, 0.33 * gap)) * sr);
      thump(out, sr, s1, 110 * up, 55 * up, 0.05, a, 0);              // 撲
      thump(out, sr, s2, 140 * up, 72 * up, 0.032, a * 0.65, 0);      // 通
    }
    // FIXED-042: 心跳有「沙子感」（混了雜音＋壓太大力＋鐵管）→ 心跳不混雜音、輕輕壓，再濾掉高音，像隔著聽診器
    let a1 = 0, a2 = 0, a3 = 0;
    const k = 1 - Math.exp(-2 * Math.PI * 230 / sr);               // 只讓 230Hz 以下的低音通過，濾三次，邊緣更圓
    for (let i = 0; i < out.length; i++) { const x = Math.tanh(out[i] * 1.15); a1 += (x - a1) * k; a2 += (a1 - a2) * k; a3 += (a2 - a3) * k; out[i] = a3; }
    return finish(out, sr, o.level, 0.002, 0.05);
  }
  // 貪婪（2026-12-22 和暴食對調）：把液體吸進去。用吸管「嘶嚕——嘶嚕嚕」地猛吸，一路冒泡泡，最後咕嘟、咕嘟吞兩口（原本是使用者要給暴食的「液體吸入」，後來換給貪婪）
  //   嘶嚕聲＝雜音通過一個會一直移動的共鳴（像空氣和液體在管子裡亂竄）
  //   泡泡＝一聲很短、音高往上翹的「啵」（泡泡破掉時越來越小，所以音越來越高；參考 van den Doel 2005 的泡泡聲模型）
  function greed(p) {
    const segs = [];
    let t = 0.05;
    for (let i = 0; i < 3; i++) { const len = i === 2 ? rnd(0.9, 1.2) : rnd(0.35, 0.55); segs.push([t, len]); t += len + rnd(0.08, 0.15); }
    const gulps = [t + 0.2, t + 0.2 + rnd(0.4, 0.5)];
    return { dur: gulps[1] + 0.5, gen: liquid, segs, gulps, life: p.life, level: 0.58 };
  }
  function bubble(out, sr, s0, f0, amp) {
    const d = 0.043 * f0 + 0.0014 * Math.pow(f0, 1.5), len = Math.min(out.length - s0, Math.ceil(6 / d * sr));
    let ph = 0;
    for (let i = 0; i < len; i++) { const t = i / sr; ph += 2 * Math.PI * f0 * (1 + 0.1 * d * t) / sr; out[s0 + i] += amp * Math.exp(-d * t) * Math.sin(ph) * Math.min(1, i / 20); }
  }
  function liquid(sr, o, up) {
    const out = new Float32Array(Math.ceil(o.dur * sr)), wob = wander(o.dur, 16), sweep = wander(o.dur, 4);
    let low = 0, band = 0;
    for (const [t0, len] of o.segs) {
      const s0 = Math.floor(t0 * sr), n = Math.floor(len * sr);
      for (let i = 0; i < n && s0 + i < out.length; i++) {    // 嘶嚕：越吸共鳴越高
        const t = (s0 + i) / sr, x = i / n, fc = (700 + 900 * x + 300 * sweep(t)) * up, f = 2 * Math.sin(Math.PI * fc / sr);
        const env = Math.min(1, x / 0.08, (1 - x) / 0.1) * Math.max(0, 0.45 + 0.55 * wob(t));
        const high = (Math.random() * 2 - 1) - low - 0.3 * band; band += f * high; low += f * band;
        out[s0 + i] += band * env * 0.35;
        if (Math.random() < 30 * env / sr) bubble(out, sr, s0 + i, rnd(450, 1300) * up, rnd(0.25, 0.6));   // 一路冒泡泡
      }
    }
    for (const g of o.gulps) {                                // 咕嘟：大泡泡＋喉嚨悶悶的一下
      const s = Math.floor(g * sr);
      bubble(out, sr, s, rnd(170, 220) * up, 1.1);
      bubble(out, sr, s + Math.floor(0.06 * sr), rnd(260, 320) * up, 0.6);
      thump(out, sr, s, 120 * up, 70 * up, 0.04, 0.5);
    }
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.2);
    return finish(out, sr, o.level, 0.005, 0.05);
  }
  // 怠慢：生鏽的風箱在打鼾。吸——喀拉喀拉，呼——漏氣，兩次（2026-12-22 使用者：音高再低一點 → 鼾聲、漏氣聲、身體共鳴都往下調）
  function sloth(p) {
    const f = rnd(38, 44), pts = [], amp = [[0, 0]], mouth = [], breath = [[0, 0]];
    let t = 0.1;
    for (let i = 0; i < 2; i++) {
      const inh = rnd(1.4, 1.8), exh = rnd(1.2, 1.5);
      pts.push([t, f], [t + inh, f * 1.12]);                // 吸：很低、一直卡住的鼾
      amp.push([t, 0], [t + inh * 0.4, 0.85], [t + inh, 0]);
      breath.push([t, 0.2], [t + inh, 0.3]);
      mouth.push([t, 0.05], [t + inh, 0.15]);
      t += inh + 0.25;
      pts.push([t, 210], [t + exh, 170]);                     // 呼：從縫裡漏出去的氣
      amp.push([t, 0], [t + 0.2, 0.06], [t + exh, 0]);
      breath.push([t, 0.1], [t + 0.25, 0.6], [t + exh, 0]);
      mouth.push([t, 0.03], [t + exh, 0.03]);
      t += exh + 0.4;
    }
    const roughness = curve(amp.map(([x, v]) => [x, v > 0.3 ? 1 : 0.2]));
    return { dur: t, f0: curve(pts), amp: curve(amp), mouth: curve(mouth), harsh: flat(0.85), breath: curve(breath), rough: (x) => roughness(x) * (0.5 + p.rough), life: p.life, size: p.size * 1.75, level: 0.55 };
  }

  // ---------- 七大罪專屬：喉嚨的聲音穿過一根鐵管（2026-12-22 使用者：七大罪跟其他生物太像，會搞混）----------
  // 其他生物都是「活的喉嚨」；七大罪多一層機器的質地，一聽就知道是工業區：
  //   1. 鐵管共鳴：三個不成倍數的共鳴（金屬棒振動的比例 1 : 2.76 : 5.40），所以聽起來是「金屬」不是「嘴巴」
  //   2. 馬達嗡嗡：整個聲音被一顆低速馬達一開一關（每秒幾十下），喉嚨變成機器
  //   3. 機械顆粒：取樣變粗、音量階梯化，像舊擴音器
  // o.metal：{ pipe 鐵管音高(Hz), ring 管子響多久 0~1, wet 鐵管佔多少, motor 馬達每秒幾下, buzz 馬達多明顯 0~1, crush 顆粒 0~1 }
  const METAL = {
    pride:    { pipe: 360, ring: 0.4,  wet: 0,    motor: 0,  buzz: 0,    crush: 0 },      // 鐘本身就是金屬，不加鐵管
    greed:    { pipe: 140, ring: 0.5,  wet: 0.15, motor: 0,  buzz: 0,    crush: 0 },      // 液體要清楚，鐵管只帶一點點（像在油桶裡吸）
    wrath:    { pipe: 47,  ring: 0.7,  wet: 0.55, motor: 33, buzz: 0.7,  crush: 0.6 },    // 引擎：馬達最明顯、最粗
    envy:     { pipe: 900, ring: 0.6,  wet: 0.5,  motor: 0,  buzz: 0,    crush: 0.15 },   // 細鐵絲管
    lust:     { pipe: 90,  ring: 0.5,  wet: 0,    motor: 0,  buzz: 0,    crush: 0 },      // 聽診器的心跳要乾淨，不加鐵管
    gluttony: { pipe: 520, ring: 0.9,  wet: 0.6,  motor: 0,  buzz: 0,    crush: 0.2 },    // 細管子：鎖上那兩下會留下金屬尾音
    sloth:    { pipe: 66,  ring: 0.8,  wet: 0.5,  motor: 0,  buzz: 0,    crush: 0.3 },    // 生鏽的風箱
  };
  function metal(sr, o, voice) {
    const m = o.metal, n = voice.length, out = new Float32Array(n);
    if (!m.wet && !m.buzz && !m.crush) return voice;          // 什麼都不加（傲慢的鐘）
    const pipes = [1, 2.76, 5.4].map((r, j) => ({ buf: new Float32Array(Math.max(2, Math.round(sr / (m.pipe * r / (o.size || 1.15))))), i: 0, fb: m.ring * [0.94, 0.86, 0.76][j], lp: 0, g: [1, 0.6, 0.35][j] }));
    const step = 1 + Math.round(m.crush * 5), levels = Math.pow(2, 8 - 4 * m.crush);
    let held = 0;
    for (let i = 0; i < n; i++) {
      const x = voice[i];
      let ring = 0;
      for (const p of pipes) {                                // 鐵管：聲音在管子裡來回撞，每撞一次暗一點
        const y = x + p.lp * p.fb;
        const old = p.buf[p.i];
        p.lp += (old - p.lp) * 0.6;
        p.buf[p.i] = y; p.i = (p.i + 1) % p.buf.length;
        ring += y * p.g;
      }
      let s = lerp(x, ring * 0.35, m.wet);
      if (m.buzz) s *= Math.sin(2 * Math.PI * m.motor * i / sr) > 0 ? 1 : 1 - 0.9 * m.buzz;   // 馬達一開一關
      if (i % step === 0) held = Math.round(s * levels) / levels;   // 機械顆粒
      out[i] = Math.tanh(lerp(s, held, m.crush) * 1.6);
    }
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
    const g = peak > 0 ? (o.level || 0.55) / peak : 0, fade = Math.floor(sr * 0.02);
    for (let i = 0; i < n; i++) out[i] *= g * Math.min(1, i / fade, (n - 1 - i) / fade);
    return out;
  }

  const CALLS = { hum, howl, doorbell, mutter, scatter, pride, greed, wrath, envy, lust, gluttony, sloth };
  const VOID = ['hum', 'howl'], LOVE = ['doorbell'], SHAME = ['mutter', 'scatter'], SINS = ['pride', 'greed', 'wrath', 'envy', 'lust', 'gluttony', 'sloth'];
  // 各自的身體和空間（voice-lab.html 滑桿的起始值；愛在遊戲裡也用這一組）
  const PRESET = {
    VOID: { echo: 0.65, gap: 0.6, empty: 0.65, life: 1, rough: 0.5, size: 1.15, pitch: 0 },
    LOVE: { echo: 0.65, gap: 0.6, empty: 0.65, life: 1, rough: 0.5, size: 1.15, pitch: 5 },   // 比第一次試聽的門鈴高 5 個半音
    SHAME: { echo: 0.3, gap: 0.35, empty: 0.4, life: 1, rough: 0.5, size: 0.8, pitch: 0 },   // 身體小；競技場是露天的石牆，回音短一點
    SINS: { echo: 0.6, gap: 0.09, empty: 0.25, life: 1, rough: 0.5, size: 1.15, pitch: 0 },   // 空廠房：2026-12-22 改成又短又密的金屬回音（鐵皮牆來回彈），不跟虛無的長回音撞
  };
  // p：{ life 0~1.5 抖動, rough 0~1 破音, size 身體大小（越大越低沉）, pitch 音高加幾個半音 }
  function make(ctx, kind, p) {
    const o = CALLS[kind](Object.assign({ life: 1, rough: 0.5, size: 1.15 }, p)), f0 = o.f0, up = Math.pow(2, ((p && p.pitch) || 0) / 12);
    if (f0) o.f0 = (t) => f0(t) * up;
    let data = o.gen ? o.gen(ctx.sampleRate, o, up) : render(ctx.sampleRate, o);   // 傲慢的鐘、慾的心跳、暴食的液體不走喉嚨
    if (o.radio) data = radio(ctx.sampleRate, o, data);
    if (METAL[kind]) data = metal(ctx.sampleRate, Object.assign(o, { metal: METAL[kind] }), data);   // 只有七大罪會穿過鐵管
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.copyToChannel(data, 0);
    return buf;
  }

  // ---------- 空間：回音＋空曠 ----------
  function Space(ctx, dest) {
    const G = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const F = (type, f) => { const q = ctx.createBiquadFilter(); q.type = type; q.frequency.value = f; q.Q.value = 0.5; return q; };
    const input = G(1), dry = G(1), far = F('lowpass', 8000), echoSend = G(0), echoOut = G(1), loop = G(0);
    const delay = ctx.createDelay(3), dark = F('lowpass', 1700), thin = F('highpass', 180), pan = ctx.createStereoPanner();
    const pre = ctx.createDelay(1), conv = ctx.createConvolver(), wet = G(0), sway = ctx.createOscillator(), swayAmt = G(0.0016);
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -8; lim.ratio.value = 12; lim.attack.value = 0.004; lim.release.value = 0.25;
    input.connect(far); far.connect(dry); dry.connect(lim);
    // 回音：每繞一圈就再暗一點、薄一點
    input.connect(echoSend); echoSend.connect(delay); delay.connect(dark); dark.connect(thin); thin.connect(loop); loop.connect(delay);
    thin.connect(pan); pan.pan.value = 0.35; pan.connect(echoOut); echoOut.connect(lim); echoOut.connect(pre);
    sway.frequency.value = 0.23; sway.connect(swayAmt); swayAmt.connect(delay.delayTime); sway.start();   // 回來的聲音音高微微飄
    // 空曠：很長的殘響
    input.connect(pre); pre.connect(conv); conv.connect(wet); wet.connect(lim);
    // FIXED-041: 殘響太大聲、輸出超過 1 會爆音 → 殘響調小，最後再用圓滑的曲線收住（永遠小於 1）
    const trim = G(0.75), soft = ctx.createWaveShaper(), cv = new Float32Array(2049);
    for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, a = Math.abs(x); cv[i] = a < 0.6 ? x : Math.sign(x) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35)); }
    soft.curve = cv;
    lim.connect(trim); trim.connect(soft); soft.connect(dest);
    let sec = 0;
    function hall(s) {
      if (Math.abs(s - sec) < 0.4) return;
      sec = s;
      const n = Math.floor(s * ctx.sampleRate), b = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c); let lp = 0;
        for (let i = 0; i < n; i++) { const x = i / n; lp += (Math.random() * 2 - 1 - lp) * (0.5 * Math.pow(1 - x, 2) + 0.035); d[i] = lp * Math.pow(10, -3 * x) * Math.min(1, i / (0.04 * ctx.sampleRate)); }   // 高音先消失，低音留得久
      }
      conv.buffer = b;
    }
    const to = (param, v) => param.setTargetAtTime(v, ctx.currentTime, 0.08);
    return {
      input,
      set(s) {                                                 // echo 0~1、gap 秒、empty 0~1
        to(echoSend.gain, s.echo * 0.95); to(loop.gain, s.echo * 0.72); to(delay.delayTime, s.gap);
        to(dry.gain, 1 - 0.8 * s.empty); to(far.frequency, 9000 * Math.pow(0.16, s.empty));
        to(wet.gain, 0.95 * s.empty); to(pre.delayTime, 0.01 + 0.14 * s.empty);
        hall(1.5 + 8.5 * s.empty);
      },
    };
  }

  return { make, render, Space, CALLS, VOID, LOVE, SHAME, SINS, PRESET };
})();
if (typeof module !== 'undefined') module.exports = Throat;
