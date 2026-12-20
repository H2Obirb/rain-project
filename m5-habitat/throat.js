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
  // 傲慢：汽笛。一個音，又長又穩，不急著結束
  function pride(p) {
    const d = rnd(3.6, 4.6), f = rnd(108, 124);
    return { dur: d + 0.4, f0: curve([[0, f * 0.84], [0.45, f], [d * 0.85, f], [d, f * 0.93]]), amp: curve([[0, 0], [0.4, 1], [d * 0.8, 0.9], [d, 0]]),
      mouth: curve([[0, 0.3], [0.5, 0.75], [d, 0.5]]), harsh: flat(0.6), breath: flat(0.05), rough: flat(0), life: p.life * 0.35, size: p.size * 1.3, level: 0.55 };
  }
  // 貪婪：一下一下的金屬聲，越數越快、越數越高，最後一口氣收走
  function greed(p) {
    const f = rnd(430, 500), n = 12 + Math.floor(rnd(0, 4)), pts = [], amp = [[0, 0]];
    let t = 0.05, gap = 0.27;
    for (let i = 0; i < n; i++) {
      const hz = f * Math.pow(1.045, i) * (i % 2 ? 1.12 : 1);
      pts.push([t, hz * 1.1], [t + 0.05, hz]);
      amp.push([t, 0], [t + 0.008, 0.6 + 0.4 * i / n], [t + 0.05, 0.08], [t + 0.055, 0]);
      t += Math.max(0.062, gap); gap *= 0.86;
    }
    pts.push([t + 0.05, f * 1.5], [t + 0.5, f * 0.6]); amp.push([t + 0.05, 0], [t + 0.2, 0.55], [t + 0.5, 0]);
    return { dur: t + 0.6, f0: curve(pts), amp: curve(amp), mouth: flat(0.55), harsh: flat(0.55), breath: curve([[t, 0.04], [t + 0.2, 0.25], [t + 0.5, 0]]), rough: flat(0), life: p.life * 0.5, size: p.size * 0.75, level: 0.5 };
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
  // 慾：像被拉長的警報，慢慢滑上去、又軟軟地滑下來，兩次
  function lust(p) {
    const d = rnd(3.2, 4), f = rnd(185, 215), h = d / 2;
    return { dur: d + 0.4, f0: curve([[0, f], [h * 0.55, f * 1.65], [h, f * 1.05], [h * 1.6, f * 1.4], [d, f * 0.85]]), amp: curve([[0, 0], [h * 0.5, 1], [h, 0.3], [h * 1.5, 0.8], [d, 0]]),
      mouth: curve([[0, 0.15], [h * 0.55, 0.6], [h, 0.2], [h * 1.6, 0.5], [d, 0.1]]), harsh: flat(0.3), breath: flat(0.1), rough: flat(0), life: p.life, size: p.size, level: 0.5 };
  }
  // 暴食：咕嘟咕嘟吞下去，最後肚子悶悶地響一聲
  function gluttony(p) {
    const f = rnd(88, 105), n = 4 + Math.floor(rnd(0, 3)), pts = [], amp = [[0, 0]], mouth = [];
    let t = 0.05;
    for (let i = 0; i < n; i++) {
      pts.push([t, f], [t + 0.17, f * rnd(2.1, 2.6)]);
      amp.push([t, 0], [t + 0.05, 1], [t + 0.17, 0.3], [t + 0.2, 0]);
      mouth.push([t, 0.85], [t + 0.17, 0]);
      t += rnd(0.28, 0.36);
    }
    t += 0.15;
    pts.push([t, f * 0.75], [t + 0.9, f * 0.55]); amp.push([t, 0], [t + 0.15, 0.8], [t + 0.9, 0]); mouth.push([t, 0.2], [t + 0.4, 0.5], [t + 0.9, 0.1]);
    return { dur: t + 1, f0: curve(pts), amp: curve(amp), mouth: curve(mouth), harsh: flat(0.6), breath: flat(0.06), rough: curve([[t - 0.1, 0], [t, p.rough]]), life: p.life * 0.7, size: p.size * 1.4, level: 0.58 };
  }
  // 怠慢：快停下來的機器，越來越低、越來越慢，最後只剩氣
  function sloth(p) {
    const d = rnd(4.8, 6), f = rnd(92, 106), env = curve([[0, 0], [0.9, 0.9], [d * 0.5, 0.8], [d, 0]]);
    return { dur: d + 0.5, f0: curve([[0, f], [1, f * 1.06], [d, f * 0.5]]), amp: (t) => env(t) * (0.8 + 0.2 * Math.sin(2 * Math.PI * (4 * t - 0.3 * t * t))),
      mouth: curve([[0, 0.1], [1.2, 0.6], [d, 0.1]]), harsh: curve([[0, 0.5], [d, 0.3]]), breath: curve([[0, 0.1], [d * 0.8, 0.35], [d + 0.4, 0]]), rough: flat(0.5 * p.rough), life: p.life, size: p.size * 1.4, level: 0.5 };
  }

  const CALLS = { hum, howl, doorbell, mutter, scatter, pride, greed, wrath, envy, lust, gluttony, sloth };
  const VOID = ['hum', 'howl'], LOVE = ['doorbell'], SHAME = ['mutter', 'scatter'], SINS = ['pride', 'greed', 'wrath', 'envy', 'lust', 'gluttony', 'sloth'];
  // 各自的身體和空間（voice-lab.html 滑桿的起始值；愛在遊戲裡也用這一組）
  const PRESET = {
    VOID: { echo: 0.65, gap: 0.6, empty: 0.65, life: 1, rough: 0.5, size: 1.15, pitch: 0 },
    LOVE: { echo: 0.65, gap: 0.6, empty: 0.65, life: 1, rough: 0.5, size: 1.15, pitch: 5 },   // 比第一次試聽的門鈴高 5 個半音
    SHAME: { echo: 0.3, gap: 0.35, empty: 0.4, life: 1, rough: 0.5, size: 0.8, pitch: 0 },   // 身體小；競技場是露天的石牆，回音短一點
    SINS: { echo: 0.4, gap: 0.45, empty: 0.5, life: 1, rough: 0.5, size: 1.15, pitch: 0 },   // 空廠房
  };
  // p：{ life 0~1.5 抖動, rough 0~1 破音, size 身體大小（越大越低沉）, pitch 音高加幾個半音 }
  function make(ctx, kind, p) {
    const o = CALLS[kind](Object.assign({ life: 1, rough: 0.5, size: 1.15 }, p)), f0 = o.f0, up = Math.pow(2, ((p && p.pitch) || 0) / 12);
    o.f0 = (t) => f0(t) * up;
    let data = render(ctx.sampleRate, o);
    if (o.radio) data = radio(ctx.sampleRate, o, data);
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
