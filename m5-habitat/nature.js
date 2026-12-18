// =============================================================
// nature.js：城鎮周圍的自然環境（M5，2026-12-18）
// -------------------------------------------------------------
// 使用者：「把地圖周遭加上山等自然環境，讓整體看起來像是真實世界中的一個城鎮」
//   城鎮＝住宅區、工業區、競技場，坐在一片山谷裡：
//   平地 → 草坡與樹林 → 山（越高越多岩石，山頂有雪）；一條河從北邊的山流下來，繞過城鎮東邊和南邊，中途有湖；
//   住宅區的大街往東過橋、進山，盡頭的空地（BASIN）是虛無住的地方
//   越靠近虛無：樹越少、越枯，顏色和光慢慢褪掉，到中心只剩牠和幾塊排成圈的文明遺跡
// 做法：整片大地是同一張網格（world.js 的 buildBaseTerrain 來問 heightAt），山不是另外疊上去的 → 不會有接縫
//   山的形狀：脊狀雜訊（ridged noise：1-|雜訊|，尖的那側朝上就是山稜），取樣位置先扭一下，看起來才像被水沖刷過
//   遠山的霧：越遠越淡，但保留輪廓（空氣透視）；城鎮裡的霧維持各區原本的濾鏡
//   用自己的固定亂數：每次打開都是同一片山
// =============================================================
const Nature = (function () {
  const GRID = { x: -40, z: 35, size: 1120, n: 140 };        // 大地網格：中心、邊長、格數（一格 8 公尺）
  const FLAT = [[-203, -85, -80, 85], [-92, -86, 92, 156]];  // 城鎮佔的平地（x0,z0,x1,z1）：競技場那塊＋住宅區和工業區那塊
  const BASIN = { x: 350, z: -50, r: 40, y: 26 };            // 深山裡的空地
  const LAKE = { x: 168, z: 205, r: 34 };
  const WATER_Y = -1.1;
  const PEAKS = [[90, 450, 120, 62], [-210, 400, 110, 40], [440, 90, 120, 52], [-470, 60, 130, 55], [60, -400, 130, 45]];   // 幾座主峰：x, z, 寬, 高
  const ss = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

  let seed = 20261218;
  const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), seed | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rr = (a, b) => a + rand() * (b - a);

  // ---------- 雜訊 ----------
  function hash(i, j) { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function noise(x, z) {                                     // 0~1，平滑
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b);
  }
  function ridged(x, z) {                                    // 0~1，尖端＝山稜；下一層只長在上一層的稜線上
    let s = 0, w = 1, amp = 0.55, f = 1;
    for (let k = 0; k < 4; k++) {
      const r = 1 - Math.abs(2 * noise(x * f + k * 17.3, z * f - k * 9.1) - 1);
      s += r * r * amp * w; w = clamp(r * 1.4, 0, 1); amp *= 0.5; f *= 2.05;
    }
    return s;
  }

  // ---------- 河與路：先把轉折點拉成平滑曲線 ----------
  const curve = (pts, n) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal').getSpacedPoints(n);
  const RIVER = curve([[330, 560], [255, 390], [200, 275], [168, 205], [136, 110], [128, 25], [135, -60], [88, -138], [-20, -150], [-130, -165], [-260, -215], [-420, -330], [-570, -500]], 170);
  const ROAD = curve([[108, 0], [150, 0], [186, -10], [215, -42], [238, -84], [278, -106], [318, -98], [342, -66]], 110);
  const hit = { d: 0, t: 0 };
  function near(line, x, z) {                                // 離曲線多遠、在曲線的幾成
    let best = 1e9, bt = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1], dx = b.x - a.x, dz = b.z - a.z;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1), px = x - a.x - dx * t, pz = z - a.z - dz * t, q = px * px + pz * pz;
      if (q < best) { best = q; bt = (i + t) / (line.length - 1); }
    }
    hit.d = Math.sqrt(best); hit.t = bt; return hit;
  }
  const roadY = (t) => BASIN.y * ss(t, 0.2, 0.95);
  const waterDist = (x, z) => Math.min(near(RIVER, x, z).d, Math.max(0, Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r));
  function townDist(x, z) {
    let d = 1e9;
    for (const [x0, z0, x1, z1] of FLAT) d = Math.min(d, Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1)));
    return d;
  }

  // ---------- 地形高度（0＝城鎮地面）----------
  function rawHeight(x, z) {
    const d = townDist(x, z);
    if (d <= 0) return 0;
    const wx = x + (noise(x / 70, z / 70) - 0.5) * 46, wz = z + (noise(x / 70 + 31, z / 70 + 7) - 0.5) * 46;
    let h = ss(d, 3, 80) * noise(wx / 42, wz / 42) * 11;                                         // 草坡
    h += ss(d, 50, 270) * (8 + ridged(wx / 190 + 5, wz / 190 + 3) * 92);                       // 山
    for (const [px, pz, w, up] of PEAKS) h += up * Math.exp(-((x - px) ** 2 + (z - pz) ** 2) / (w * w)) * (0.55 + 0.6 * ridged(wx / 120, wz / 120));
    const b = Math.hypot(x - BASIN.x, z - BASIN.z);
    h = lerp(BASIN.y, h, ss(b, BASIN.r, BASIN.r + 55));                                           // 深山空地
    const r = near(ROAD, x, z), rd = r.d, ry = roadY(r.t);
    h = lerp(ry, h, ss(rd, 10, 46));                                                              // 路兩旁挖平
    const w = waterDist(x, z);
    h *= ss(w, 16, 84);                                                                           // 河谷
    return h - 2.6 * (1 - ss(w, 6, 15));                                                          // 河床
  }
  // 網格上每一點的高度先算好；heightAt 照網格的三角形內插 → 跟看到的地面完全一樣，樹才不會浮空
  const N1 = GRID.n + 1, cell = GRID.size / GRID.n, gx0 = GRID.x - GRID.size / 2, gz0 = GRID.z - GRID.size / 2;
  let H = null;
  function grid() {
    if (H) return H;
    H = new Float32Array(N1 * N1);
    for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) H[j * N1 + i] = rawHeight(gx0 + i * cell, gz0 + j * cell);
    return H;
  }
  function heightAt(x, z) {
    const g = grid(), u = clamp((x - gx0) / cell, 0, GRID.n - 1e-4), v = clamp((z - gz0) / cell, 0, GRID.n - 1e-4);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * N1 + i;
    const h00 = g[k], h10 = g[k + 1], h01 = g[k + N1], h11 = g[k + N1 + 1];
    return a + b <= 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b);
  }
  const steep = (x, z) => Math.hypot(heightAt(x + 4, z) - heightAt(x - 4, z), heightAt(x, z + 4) - heightAt(x, z - 4)) / 8;

  // 地面顏色：c 傳進來是城鎮那邊的草／泥／沙，離開城鎮後換成 草坡 → 林地 → 岩石 → 雪
  const C = (h) => new THREE.Color(h);
  const MEADOW = C(0xa3bd62), WOOD = C(0x64824a), ROCK = C(0x8d877c), ROCK2 = C(0x716f6c), SNOW = C(0xf3f6f8), BANK = C(0xb3a67c), tmp = new THREE.Color();
  function tint(c, x, z) {
    const d = townDist(x, z);
    if (d <= 0) return c;
    const h = heightAt(x, z), s = steep(x, z), n = noise(x / 23, z / 23);
    tmp.copy(MEADOW).lerp(WOOD, clamp(ss(h, 3, 34) * 0.8 + (n - 0.5) * 0.7, 0, 1));
    tmp.lerp(n > 0.5 ? ROCK : ROCK2, clamp(Math.max(ss(s, 0.75, 1.25), ss(h + n * 22, 50, 74)), 0, 1));
    tmp.lerp(SNOW, ss(h + n * 24 - s * 8, 76, 92));
    tmp.lerp(BANK, (1 - ss(waterDist(x, z), 9, 20)) * 0.85);
    return c.lerp(tmp, ss(d, 8, 60));
  }

  // ---------- 遠山的霧 ----------
  const uni = { uHaze: { value: 0 } };
  function airy(mat, isTree) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uHaze = uni.uHaze;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vNW;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvec4 nw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nnw = instanceMatrix * nw;\n#endif\nvNW = (modelMatrix * nw).xyz;');
      const rects = FLAT.map(([x0, z0, x1, z1]) => `length(max(vec2(0.0), max(vec2(${x0}.0, ${z0}.0) - p, p - vec2(${x1}.0, ${z1}.0))))`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vNW; uniform float uHaze;\nfloat townD(vec2 p){ return min(${rects[0]}, ${rects[1]}); }`)
        .replace('#include <fog_fragment>', [
          // 越靠近虛無越暗、越沒有顏色（不管從哪裡看，那塊地都是暗的）
          `float vk = 1.0 - smoothstep(26.0, 125.0, distance(vNW.xz, vec2(${BASIN.x}.0, ${BASIN.z}.0)));`,
          'float nd = distance(vNW, cameraPosition);',
          // 鏡頭鑽進樹林時，貼著鏡頭的樹變成網點消失，才不會整個畫面被樹擋住
          isTree ? 'if (nd < 16.0 && fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(0.0671, 0.00584)))) > (nd - 5.0) / 11.0) discard;' : '',
          'float nf = 1.0 - exp(-fogDensity * fogDensity * nd * nd);',
          'float cap = mix(mix(0.30, 0.66, smoothstep(120.0, 560.0, nd)), mix(0.74, 0.92, smoothstep(80.0, 480.0, nd)), uHaze);',
          'float free = max(smoothstep(0.0, 60.0, townD(vNW.xz)), smoothstep(4.0, 34.0, vNW.y));',   // 城鎮平地 0 → 山 1
          'gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, min(nf, mix(1.0, cap, free)));',
          'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11))), vk * 0.75) * mix(1.0, 0.42, vk);',
        ].join('\n'));
    };
    return mat;
  }

  // ---------- 樹、灌木、岩石 ----------
  function merge(parts) {                                    // [幾何, 顏色] → 一個帶顏色的幾何
    const P = [], K = [], c = new THREE.Color();
    parts.forEach(([g, hex]) => { const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position; c.setHex(hex); for (let i = 0; i < p.count; i += 3) {
      const t = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]), same = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) < 1e-5;
      if (same(t[0], t[1]) || same(t[1], t[2]) || same(t[0], t[2])) continue;      // 圓錐尖端會產生看不見的空三角形，丟掉
      t.forEach((u) => { P.push(...u); K.push(c.r, c.g, c.b); });
    } });
    const o = new THREE.BufferGeometry();
    o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); o.computeVertexNormals();
    return o;
  }
  const cone = (r, h, y, n) => new THREE.ConeGeometry(r, h, n || 6, 1, true).translate(0, y, 0);
  const ball = (r, x, y, z) => new THREE.IcosahedronGeometry(r, 0).translate(x, y, z);
  const trunk = (r, h) => new THREE.CylinderGeometry(r * 0.7, r, h, 5, 1, true).translate(0, h / 2 - 0.4, 0);
  // 分成一塊一塊（每塊 140 公尺）：畫面外的那幾塊整塊不畫，才不會拖慢
  function scatter(G, geo, mat, list) {
    const tiles = new Map();
    list.forEach((o) => { const k = Math.floor(o.x / 140) + ',' + Math.floor(o.z / 140); if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(o); });
    tiles.forEach((part) => {
      const g = new THREE.BufferGeometry(), box = new THREE.Box3(), v = new THREE.Vector3();
      for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]);
      part.forEach((o) => box.expandByPoint(v.set(o.x, o.y, o.z)));
      g.boundingSphere = box.expandByScalar(16).getBoundingSphere(new THREE.Sphere());   // 這一塊所有樹的範圍
      scatterTile(G, g, mat, part);
    });
  }
  function scatterTile(G, geo, mat, list) {
    const m = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    list.forEach((o, i) => { M.compose(p.set(o.x, o.y, o.z), q.setFromEuler(e.set(o.lean || 0, o.a, 0)), s.set(o.s * (o.w || 1), o.s, o.s * (o.w || 1))); m.setMatrixAt(i, M); m.setColorAt(i, o.c); });
    m.receiveShadow = true;
    G.add(m);
  }
  const woods = [];                                          // 樹、大石頭的位置（nav.js 找路用）：r＝多粗、top＝多高
  const free = (x, z, gap) => townDist(x, z) > gap && near(ROAD, x, z).d > 8 && waterDist(x, z) > 15 && Math.hypot(x - BASIN.x, z - BASIN.z) > BASIN.r;
  function buildPlants(G) {
    const mat = airy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }), true);
    const pine = [], leaf = [], bush = [], rock = [], shade = (a, b) => new THREE.Color().setScalar(rr(a, b));
    // 樹林成片長：用雜訊決定哪裡是林、哪裡是草地；陡坡、太高的地方不長樹
    for (let t = 0; t < 26000 && pine.length < 3000; t++) {
      const x = rr(-420, 470), z = rr(-330, 420);
      if (!free(x, z, 12)) continue;
      const d = townDist(x, z), h = heightAt(x, z);
      if (rand() > ss(Math.hypot(x - BASIN.x, z - BASIN.z), BASIN.r + 4, 135)) continue;        // 越靠近虛無樹越少
      if (h > 62 - rand() * 20 || steep(x, z) > 1.05 || (d > 260 && Math.hypot(x - BASIN.x, z - BASIN.z) > 150)) continue;
      if (noise(x / 38 + 9, z / 38) < lerp(0.66, 0.36, ss(d, 10, 90))) continue;
      const o = { x, z, y: h - 0.3, a: rr(0, 6.28), s: rr(0.75, 1.45), w: rr(0.85, 1.15), lean: rr(-0.05, 0.05), c: shade(0.8, 1.15) };
      if (rand() < lerp(0.6, 0.08, ss(h, 4, 30))) leaf.push(o); else pine.push(o);           // 山腳多闊葉樹，往上幾乎都是針葉樹
    }
    for (let t = 0; t < 4000 && bush.length < 520; t++) {
      const x = rr(-300, 230), z = rr(-180, 260);
      if (!free(x, z, 2) || townDist(x, z) > 80) continue;
      bush.push({ x, z, y: heightAt(x, z) - 0.15, a: rr(0, 6.28), s: rr(0.5, 1.5), w: rr(1, 1.5), c: shade(0.8, 1.2) });
    }
    // 岩石：河邊和山坡上
    for (let t = 0; t < 9000 && rock.length < 380; t++) {
      const byRiver = rand() < 0.5, p = RIVER[Math.floor(rand() * RIVER.length)];
      const x = byRiver ? p.x + rr(-20, 20) : rr(-380, 380), z = byRiver ? p.z + rr(-20, 20) : rr(-300, 400);
      if (townDist(x, z) < 8 || near(ROAD, x, z).d < 8 || (byRiver ? waterDist(x, z) < 9 : steep(x, z) < 0.5) || Math.hypot(x - BASIN.x, z - BASIN.z) < BASIN.r) continue;
      rock.push({ x, z, y: heightAt(x, z), a: rr(0, 6.28), s: byRiver ? rr(0.4, 1.4) : rr(1, 4), w: rr(0.9, 1.5), lean: rr(-0.4, 0.4), c: shade(0.8, 1.1) });
    }
    pine.forEach((o) => woods.push({ x: o.x, z: o.z, r: 1.5 * o.s, top: o.y + 8 * o.s, tree: true }));
    leaf.forEach((o) => woods.push({ x: o.x, z: o.z, r: 1.6 * o.s, top: o.y + 6 * o.s, tree: true }));
    rock.forEach((o) => { if (o.s > 0.8) woods.push({ x: o.x, z: o.z, r: 0.9 * o.s * o.w, top: o.y + 0.7 * o.s }); });
    // 空地外圈：枯掉、褪成灰白的樹
    const dead = [];
    for (let t = 0; t < 600 && dead.length < 70; t++) {
      const a = rr(0, 6.28), r = rr(BASIN.r - 2, 88), x = BASIN.x + Math.cos(a) * r, z = BASIN.z + Math.sin(a) * r;
      if (near(ROAD, x, z).d < 8 || steep(x, z) > 1.2) continue;
      dead.push({ x, z, y: heightAt(x, z) - 0.2, a: rr(0, 6.28), s: rr(0.8, 1.5), lean: rr(-0.12, 0.12), c: shade(0.75, 1.1) });
    }
    const twig = (y, tilt, turn, l) => new THREE.CylinderGeometry(0.03, 0.09, l, 4, 1, true).translate(0, l / 2, 0).rotateZ(tilt).rotateY(turn).translate(0, y, 0);
    scatter(G, merge([[trunk(0.26, 5.6), 0xa8a39c], [twig(2.6, 0.9, 0.4, 2), 0xa8a39c], [twig(3.4, 0.8, 2.6, 1.8), 0x9b968f], [twig(4.2, 0.7, 4.5, 1.6), 0xa8a39c], [twig(4.9, 0.5, 1.4, 1.2), 0x9b968f]]), mat, dead);
    scatter(G, merge([[trunk(0.28, 2.2), 0x6b5443], [cone(2.1, 3.6, 3.1), 0x41603c], [cone(1.65, 3.2, 5.0), 0x4a6b41], [cone(1.1, 2.8, 6.8), 0x56784a]]), mat, pine);
    scatter(G, merge([[trunk(0.3, 3.4), 0x8a735e], [ball(1.9, 0, 4.3, 0), 0x6f8f48], [ball(1.4, 1.3, 3.7, 0.5), 0x5d7d40], [ball(1.3, -1.1, 3.8, -0.7), 0x86a35d]]), mat, leaf);
    scatter(G, merge([[ball(0.9, 0, 0.5, 0), 0x6e8f48], [ball(0.65, 0.8, 0.35, 0.2), 0x86a35d]]), mat, bush);
    scatter(G, merge([[new THREE.DodecahedronGeometry(1, 0).scale(1, 0.7, 0.85), 0x8d877c]]), mat, rock);
  }

  // ---------- 水 ----------
  let waterTex = null;
  function ribbon(line, half, y, uLen) {                     // 沿著曲線鋪一條帶子；y(點, 左右, 第幾成) 給高度
    const P = [], U = [], I = [], dir = new THREE.Vector3(), W = 4;
    let len = 0;
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
      dir.subVectors(b, a).normalize();
      if (i) len += p.distanceTo(line[i - 1]);
      for (let k = 0; k <= W; k++) {
        const o = (k / W * 2 - 1) * half, x = p.x - dir.z * o, z = p.z + dir.x * o;
        P.push(x, y(x, z, i / (line.length - 1)), z); U.push(k / W, len / uLen);
        if (i && k) { const n = i * (W + 1) + k; I.push(n - W - 2, n - W - 1, n - 1, n - W - 1, n, n - 1); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } g.setIndex(I); g.computeVertexNormals(); }
    return g;
  }
  function buildWater(G) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); g.fillStyle = '#5d8f9c'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 46; i++) { g.fillStyle = rand() < 0.45 ? 'rgba(206,229,232,0.5)' : 'rgba(58,104,120,0.45)'; g.fillRect(Math.floor(rr(0, 32)) * 4, Math.floor(rr(0, 32)) * 4, 4, Math.floor(rr(2, 7)) * 4); }
    waterTex = new THREE.CanvasTexture(c); waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping; waterTex.repeat.set(2, 1); waterTex.anisotropy = 4;
    const mat = airy(new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.35 }));
    G.add(new THREE.Mesh(ribbon(RIVER, 15, () => WATER_Y, 14), mat));
    // 湖比河面高 2 公分：兩片水疊在一起才不會閃
    const lt = waterTex.clone(); lt.needsUpdate = true; lt.repeat.set(5, 5);
    const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 14, 40).rotateX(-Math.PI / 2), airy(new THREE.MeshStandardMaterial({ map: lt, roughness: 0.35 })));
    lake.position.set(LAKE.x, WATER_Y + 0.06, LAKE.z);
    G.add(lake);
  }

  // ---------- 出城的路：住宅區大街往東，過橋、進山 ----------
  function buildRoad(G, street) {
    const mat = street.clone();
    mat.map = street.map.clone(); mat.map.needsUpdate = true; mat.map.repeat.set(street.map.repeat.x, 1);
    airy(mat);
    const r = new THREE.Mesh(ribbon(ROAD, 4, (x, z, t) => Math.max(heightAt(x, z), roadY(t)) + 0.14 - ss(t, 0.9, 1) * 0.5, 6), mat);
    r.receiveShadow = true; G.add(r);
    const conc = airy(new THREE.MeshStandardMaterial({ color: 0xa39d8f, roughness: 0.95 }));
    const box = (w, h, d, x, y, z, rz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), conc); m.position.set(x, y, z); m.rotation.z = rz || 0; m.castShadow = m.receiveShadow = true; G.add(m); };
    const bx = RIVER.reduce((a, p) => (p.x > 100 && p.x < 160 && Math.abs(p.z) < Math.abs(a.z) ? p : a), { x: 130, z: 99 }).x;
    box(40, 0.7, 10, bx, -0.3, 0);                                                             // 橋面
    [-9, 9].forEach((o) => box(1.6, 3, 8.6, bx + o, -2, 0));                                   // 橋墩
    [-1, 1].forEach((s) => { for (let i = -5; i <= 5; i++) if (!(s > 0 && (i === 1 || i === 2))) box(3.3, 0.8, 0.35, bx + i * 3.55, 0.5 - (rand() < 0.2 ? 0.2 : 0), s * 4.7, rr(-0.03, 0.03)); });   // 欄杆（斷了一截）
  }

  // ---------- 虛無身邊的文明遺跡：規規矩矩排成圈（秩序），但都只剩殘片（遺忘）----------
  function buildRelics(G) {
    const at = (g, x, y, z, rz) => { if (rz) g.rotateZ(rz); return g.translate(x, y, z); }, B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const stone = 0xb9b6b2, dark = 0x8d8b8c, pale = 0xd2d0cc, kinds = [
      [[at(B(0.7, 6.2, 0.9), -1.7, 3, 0), stone], [at(B(0.7, 5.4, 0.9), 1.7, 2.6, 0), stone], [at(B(4.4, 0.7, 1), 0, 5.9, 0, 0.12), pale]],                    // 沒有門的門框
      [0, 1, 2, 3, 4, 5].map((i) => [at(B(2.6, 0.5, 0.9), 0, 0.25 + i * 0.5, i * 0.9 - 2), i % 2 ? stone : pale]),                                         // 通往空中的樓梯
      [[at(B(3.4, 5, 0.6), 0, 2.4, 0, 0.05), dark], [at(B(2.8, 0.18, 0.7), 0, 1.4, 0.2, 0.05), pale], [at(B(2.8, 0.18, 0.7), 0, 2.6, 0.2, 0.05), pale], [at(B(2.8, 0.18, 0.7), 0, 3.8, 0.2, 0.05), pale], [at(B(0.3, 0.8, 0.5), -0.8, 1.9, 0.4, 0.2), stone], [at(B(0.3, 0.9, 0.5), 0.5, 3.1, 0.4), stone]],   // 空掉的書櫃
      [[at(B(1.9, 0.5, 1.9), 0, 0.2, 0), dark], [new THREE.CylinderGeometry(0.6, 0.7, 4.6, 12).translate(0, 2.7, 0), stone]],                              // 斷柱
      [[at(B(2.2, 7.4, 0.8), 0, 3.4, 0, -0.05), dark]],                                                                                                // 沒有字的石碑
    ];
    const mat = airy(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 })), lists = kinds.map(() => []);
    [[21, 9, 0], [33, 14, 0.2]].forEach(([r, n, off], ring) => {
      for (let i = 0; i < n; i++) {
        const a = (i + off) / n * Math.PI * 2, x = BASIN.x + Math.cos(a) * r, z = BASIN.z + Math.sin(a) * r;
        if (near(ROAD, x, z).d < 6) continue;                // 路口留空
        lists[(i * 2 + ring) % kinds.length].push({ x, z, y: heightAt(x, z) - rr(0, 0.9), a: Math.PI / 2 - a, s: ring ? rr(0.85, 1.15) : rr(0.6, 0.8), lean: rr(-0.06, 0.06), c: new THREE.Color().setScalar(rr(0.85, 1.1)) });
      }
    });
    kinds.forEach((k, i) => lists[i].length && scatter(G, merge(k), mat, lists[i]));
  }

  let group = null;
  function init(street) {
    group = new THREE.Group(); group.name = 'nature';
    scene.add(group);
    buildWater(group); buildPlants(group); buildRelics(group);
    if (street) buildRoad(group, street);
    camera.far = 1600; camera.updateProjectionMatrix();       // 看得到最遠的山
  }
  function update(dt, haze) {
    uni.uHaze.value = haze;
    if (waterTex) waterTex.offset.y = (waterTex.offset.y - dt * 0.12) % 1;
  }
  return { GRID, BASIN, woods, townDist, waterDist, steep, heightAt, tint, airy, init, update };
})();
