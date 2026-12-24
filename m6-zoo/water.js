// =============================================================
// water.js：河和湖的水面（M5，2026-12-20）
// -------------------------------------------------------------
// 使用者：「我想讓河流看起來像真的流水一樣，但不要太吃電腦效能」
// 一般的真實水面（three.js 的 Water／Water2）會把整個場景再畫一次當倒影，畫面的工作量快要變兩倍。
// 這裡只靠「一張小圖＋算式」騙過眼睛，場景還是只畫一次：
//   波紋：一張 256×256 的起伏圖，順著河道往下游推。河中央快、岸邊慢；
//         兩份錯開半拍輪流出現（flow map 的兩相混合），所以拉扯變形不會越積越多，也看不出重新開始
//   反光：越斜著看越像鏡子，映的是「算出來的天空顏色」和岸邊樹林的暗綠；太陽、月亮在波紋上碎成一點一點
//   深淺：岸邊看得到沙，往中間變成青綠、深藍綠（深度＝水面減掉地形高度）
//   水花：貼著岸邊、橋墩後面，和水流急的地方
// =============================================================
const Water = (function () {
  const T = { value: 0 };
  const sky = { uDay: { value: 1 }, uDusk: { value: 0 }, uVoid: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) } };

  // 可以無縫重複的起伏圖：R、G＝往兩個方向的坡度，B＝高低，A＝水花的碎紋
  function makeTexture() {
    const S = 256, h = new Float32Array(S * S), f = new Float32Array(S * S), data = new Uint8Array(S * S * 4);
    let seed = 7;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
    const add = (out, cells, amp) => {                       // 格子亂數＋平滑內插，邊界接回開頭
      const g = Array.from({ length: cells * cells }, rnd), k = cells / S, s = (u) => u * u * u * (u * (u * 6 - 15) + 10);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v), a = s(u - i), b = s(v - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells;
        out[y * S + x] += amp * ((g[j * cells + i] * (1 - a) + g[j * cells + i1] * a) * (1 - b) + (g[j1 * cells + i] * (1 - a) + g[j1 * cells + i1] * a) * b);
      }
    };
    add(h, 6, 0.45); add(h, 13, 0.3); add(h, 27, 0.17); add(h, 54, 0.08);
    add(f, 9, 0.3); add(f, 22, 0.4); add(f, 48, 0.3);
    const at = (x, y) => h[((y + S) % S) * S + (x + S) % S], byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const k = (y * S + x) * 4;
      data[k] = byte(0.5 + (at(x - 1, y) - at(x + 1, y)) * 7); data[k + 1] = byte(0.5 + (at(x, y - 1) - at(x, y + 1)) * 7);
      data[k + 2] = byte(h[y * S + x]); data[k + 3] = byte(f[y * S + x]);
    }
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }

  // o：{ lake: {x,z,r}, piers: [[x,z],[x,z]], haze, fogPars, fog }（後三個是 nature.js 的遠山霧，水和山才會一起變淡）
  function material(o) {
    return new THREE.ShaderMaterial({
      fog: true,
      uniforms: Object.assign({ uT: T, uTex: { value: makeTexture() }, uHaze: o.haze, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 1000 } }, sky),
      vertexShader: `
        attribute vec2 aFlow; attribute vec2 aDir; attribute float aDepth; attribute float aSide;
        varying vec3 vNW; varying vec2 vFlow; varying vec2 vDir; varying float vDepth; varying float vSide;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vNW = w.xyz; vFlow = aFlow; vDir = aDir; vDepth = aDepth; vSide = aSide;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform float uT; uniform sampler2D uTex; uniform float uHaze; uniform vec3 fogColor; uniform float fogDensity;
        uniform float uDay; uniform float uDusk; uniform float uVoid; uniform vec3 uSunDir; uniform vec3 uMoonDir;
        varying vec3 vNW; varying vec2 vFlow; varying vec2 vDir; varying float vDepth; varying float vSide;
        ${o.fogPars}
        vec3 skyAt(float h) {                                // 和 world.js 的天空同一組顏色（簡化版）
          vec3 day = mix(vec3(0.74, 0.85, 0.94), vec3(0.36, 0.60, 0.89), smoothstep(0.0, 0.6, h));
          vec3 dusk = mix(vec3(0.98, 0.62, 0.38), vec3(0.42, 0.38, 0.52), smoothstep(0.0, 0.6, h));
          vec3 night = mix(vec3(0.06, 0.09, 0.16), vec3(0.01, 0.02, 0.06), smoothstep(0.0, 0.6, h));
          vec3 c = mix(mix(night, day, uDay), dusk, uDusk * 0.85);
          return mix(c, fogColor, uHaze * (1.0 - 0.45 * h));
        }
        void main() {
          vec2 p = vNW.xz;
          float dist = distance(vNW, cameraPosition);
          float river = vSide > 1.5 ? 0.0 : smoothstep(${(o.lake.r + 14).toFixed(1)}, ${(o.lake.r + 50).toFixed(1)}, distance(p, vec2(${o.lake.x}.0, ${o.lake.z}.0)));   // 流進湖裡就慢慢靜下來

          // 靜水的小波：兩層往不同方向飄
          vec4 a = texture2D(uTex, p * 0.052 + uT * vec2(0.009, 0.012));
          vec4 b = texture2D(uTex, p.yx * 0.13 - uT * vec2(0.016, 0.010));
          vec2 still = (a.rg - 0.5) * 1.1 + (b.rg - 0.5) * 0.8;

          // 流水：沿著河道推，兩份錯開半拍
          float speed = mix(1.0, 0.4, vSide * vSide);
          float ph = uT * 0.22 + a.b * 0.5, p0 = fract(ph), p1 = fract(ph + 0.5);
          vec2 q = vFlow * vec2(0.125, 0.058);
          vec4 f0 = texture2D(uTex, q - vec2(0.0, speed * p0 * 0.85));
          vec4 f1 = texture2D(uTex, q + vec2(0.37, 0.61) - vec2(0.0, speed * p1 * 0.85));
          vec4 f = mix(f0, f1, abs(1.0 - 2.0 * p0));
          vec4 g = texture2D(uTex, vFlow * vec2(0.31, 0.17) - vec2(0.0, uT * 0.52));
          vec2 fl = (f.rg - 0.5) * 1.5 + (g.rg - 0.5) * 0.9;
          vec2 run = vec2(-vDir.y, vDir.x) * fl.x + vDir * fl.y;

          vec2 s = mix(still * 0.55, run + still * 0.3, river) * 0.34 / (1.0 + dist * 0.012);   // 越遠波紋越平，不然會閃成雜點
          vec3 N = normalize(vec3(s.x, 1.0, s.y)), V = normalize(cameraPosition - vNW);
          float fres = 0.04 + 0.72 * pow(1.0 - clamp(dot(N, V), 0.06, 1.0), 3.2);
          vec3 R = reflect(-V, N); R.y = abs(R.y);

          // 水本身的顏色
          vec3 lit = mix(mix(vec3(0.34, 0.44, 0.62), vec3(1.0), uDay), vec3(0.86, 0.62, 0.50), uDusk * 0.6);
          float dp = vDepth + (f.b - 0.5) * 0.25 * river;
          vec3 body = mix(vec3(0.66, 0.62, 0.47), vec3(0.45, 0.58, 0.52), smoothstep(0.0, 0.45, dp));
          body = mix(body, vec3(0.21, 0.38, 0.40), smoothstep(0.35, 1.8, dp));
          body *= lit * (0.72 + 0.56 * mix(a.b, f.b, river));

          // 映在水上的：低的地方是岸邊樹林和山，往上是天空
          vec3 wood = mix(vec3(0.34, 0.44, 0.36) * lit, fogColor, 0.35);
          vec3 refl = mix(wood, skyAt(R.y), smoothstep(0.03, 0.30, R.y));
          refl += vec3(0.07, 0.10, 0.17) * (1.0 - uDay) * (1.0 - uDusk);   // 夜裡多映一點月光，不然整條河是黑的
          vec3 c = mix(body, refl, fres);

          // 太陽、月亮的碎光
          float sun = pow(max(dot(R, uSunDir), 0.0), 260.0) * smoothstep(-0.02, 0.08, uSunDir.y);
          float moon = pow(max(dot(R, uMoonDir), 0.0), 160.0) * (1.0 - uDay) * smoothstep(0.0, 0.1, uMoonDir.y);
          c += (mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.62, 0.34), uDusk) * sun * 1.4 + vec3(0.6, 0.7, 0.95) * moon * 0.7) * (1.0 - 0.7 * uHaze);

          // 水花
          float bit = mix(b.a, f.a * 0.55 + g.a * 0.45, river);
          float foam = smoothstep(0.50, 0.66, bit + 0.16 * (1.0 - smoothstep(0.0, 0.16, vDepth)) - 0.06) * (1.0 - smoothstep(0.12, 0.42, vDepth)) * mix(0.35, 0.6, river);
          foam += smoothstep(0.60, 0.74, bit) * smoothstep(0.45, 0.62, f.b) * river * 0.5;
          if (dist < 160.0) {                                // 橋墩：迎水面一圈，後面拖一條
            vec2 u = vec2(-vDir.y, vDir.x);
            ${o.piers.map(([x, z]) => `{ vec2 k = p - vec2(${x.toFixed(2)}, ${z.toFixed(2)}); float al = dot(k, vDir), ac = abs(dot(k, u)); float wake = (1.0 - smoothstep(0.7, 1.5 + max(al, 0.0) * 0.09, ac)) * smoothstep(-5.6, -4.4, al) * (1.0 - smoothstep(4.0, 19.0, al)); foam += wake * smoothstep(0.36, 0.60, bit); }`).join('\n            ')}
          }
          c = mix(c, vec3(0.93, 0.96, 0.95) * lit, clamp(foam, 0.0, 0.85));

          gl_FragColor = vec4(c, 1.0);
          ${o.fog}
        }`,
    });
  }
  function update(dt, u) {
    T.value = (T.value + dt) % 10000;
    if (u) for (const k in sky) { if (sky[k].value.copy) sky[k].value.copy(u[k].value); else sky[k].value = u[k].value; }   // 天空的白天／黃昏／太陽位置，水面跟著變
  }
  return { material, update };
})();
