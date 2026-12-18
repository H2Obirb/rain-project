// =============================================================
// nav.js：整張大地圖的「哪裡走得過去」（M5，2026-12-18）
// -------------------------------------------------------------
// 使用者：「七大罪移動的範圍可以擴張到目前所有生態系」
//   老家（七大罪區）已經有自己的格子地圖；這裡補上住宅區＋競技場。
//   競技場原本沒有登記任何障礙物 → scan() 把場景的三角形掃一遍，量出每一格有多高的東西，
//   登記進 loveObstacles（住宅區原本那份清單），愛和七大罪就都會避開。
// 座標都是世界座標。
// =============================================================
const Nav = (function () {
  const X0 = -148, Z0 = -82, W = 215, H = 214;           // 1 公尺一格：x -148~66、z -82~131（住宅區、七大罪區、競技場）
  const HOME = { x: 3.4, z: 78 };                         // 七大罪老家的出口
  const CAP = 4;                                          // 離障礙超過 4 公尺就不用再細算
  let ground = null, high = null;                         // 每格離最近障礙多遠：地面生物用／高空（傲慢）用

  // ---------- 掃描競技場 ----------
  function scan() {
    const ax0 = SHAME_ORIGIN.x - 28, az0 = SHAME_ORIGIN.z - 42, aw = 72, ah = 84;   // 競技場（缺口那一側多掃一段路面）
    const top = new Float32Array(aw * ah).fill(-9), body = new Uint8Array(aw * ah), low = new Float32Array(aw * ah).fill(99);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), inst = new THREE.Matrix4();
    const put = (x, y, z) => {
      const i = Math.floor(x - ax0), j = Math.floor(z - az0);
      if (i < 0 || j < 0 || i >= aw || j >= ah) return;
      const k = j * aw + i;
      if (y > top[k]) top[k] = y;
      if (y < low[k]) low[k] = y;
      if (y > 1.1 && y < 4.2) body[k] = 1;                  // 擋在身體高度
    };
    const skip = new Set([shameLeafMesh, shameStoneMesh, shameDust]);   // 會動的落葉、石塊不算
    const box = new THREE.Box3();
    [shameEnvGroup, World.group].forEach((g) => {
      g.updateWorldMatrix(true, true);
      g.traverse((o) => {
        if (!o.isMesh || skip.has(o) || !o.geometry.attributes.position) return;
        const n = o.isInstancedMesh ? o.count : 1;
        for (let q = 0; q < n; q++) {
          const m = o.isInstancedMesh ? (o.getMatrixAt(q, inst), inst.premultiply(o.matrixWorld)) : o.matrixWorld;
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          box.copy(o.geometry.boundingBox).applyMatrix4(m);
          if (box.max.z < az0 || box.min.z > az0 + ah || box.max.x < ax0 || box.min.x > ax0 + aw || (box.max.y < 0.9 && box.min.y > -0.5)) continue;
          const pos = o.geometry.attributes.position, idx = o.geometry.index, cnt = idx ? idx.count : pos.count;
          for (let t = 0; t + 2 < cnt; t += 3) {
            a.fromBufferAttribute(pos, idx ? idx.getX(t) : t).applyMatrix4(m);
            b.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(m);
            c.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(m);
            const L = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
            const k = Math.min(160, Math.max(1, Math.ceil(L / 0.45)));
            for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
              const u = i / k, v = j / k, w = 1 - u - v;
              put(a.x * u + b.x * v + c.x * w, a.y * u + b.y * v + c.y * w, a.z * u + b.z * v + c.z * w);
            }
          }
        }
      });
    });
    // 一格一格併成長條，再登記
    let count = 0;
    const add = (kind) => {
      for (let j = 0; j < ah; j++) for (let i = 0; i < aw; i++) {
        const k0 = j * aw + i;
        const is = (k) => (kind === 'body' ? body[k] === 1 : kind === 'over' ? !body[k] && top[k] >= 4.2 : low[k] < -1);
        if (!is(k0)) continue;
        let e = i, t = top[k0];
        while (e + 1 < aw && is(j * aw + e + 1) && Math.abs(top[j * aw + e + 1] - t) < 2.5) { e++; t = Math.max(t, top[j * aw + e]); }
        loveObstacles.push({ x: ax0 + (i + e + 1) / 2, z: az0 + j + 0.5, hw: (e - i + 1) / 2, hd: 0.5,
          top: kind === 'pit' ? -1 : t, over: kind === 'over', arena: true });   // over＝懸在頭頂（拱門），地面生物可以從下面過；pit＝地下室，飛的可以過
        count++; i = e;
      }
    };
    add('body'); add('over'); add('pit');
    return { top, body, aw, ah, ax0, az0, count };
  }

  // ---------- 距離圖 ----------
  function build() {
    ground = new Float32Array(W * H).fill(CAP); high = new Float32Array(W * H).fill(CAP);
    for (const o of loveObstacles) {
      const t = loveTopOf(o);
      for (const [map, hit] of [[ground, !o.over], [high, t > 8.5]]) {
        if (!hit) continue;
        const i0 = Math.max(0, Math.floor(o.x - o.hw - CAP - X0)), i1 = Math.min(W - 1, Math.ceil(o.x + o.hw + CAP - X0));
        const j0 = Math.max(0, Math.floor(o.z - o.hd - CAP - Z0)), j1 = Math.min(H - 1, Math.ceil(o.z + o.hd + CAP - Z0));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const dx = Math.abs(X0 + i - o.x) - o.hw, dz = Math.abs(Z0 + j - o.z) - o.hd;
          const d = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
          if (d < map[j * W + i]) map[j * W + i] = d;
        }
      }
    }
  }
  // 七大罪區和出口巷子（z > 79）：建築已經登記在 loveObstacles 裡，這裡只補上外圍的邊界（巷口那一段是開的）
  function homeEdge() {
    for (let j = 80 - Z0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = X0 + i - SINS_ORIGIN.x, z = Z0 + j - SINS_ORIGIN.z, k = j * W + i;
      const gate = Math.abs(x - HOME.x);
      const d = z < SINS_BOUND.z0 ? 2.6 - gate : Math.min(CAP, x - SINS_BOUND.x0, SINS_BOUND.x1 - x, SINS_BOUND.z1 - z, gate < 3 ? CAP : z - SINS_BOUND.z0);
      ground[k] = Math.min(ground[k], d); high[k] = Math.min(high[k], d);
    }
  }
  const mapOf = (key) => (key === 'pride' ? high : ground);
  const needOf = (key) => (typeof key === 'number' ? key : Math.min(1.9, SINS_MOVE[key].r * 0.72));        // 身體實體大約是登記半徑的七成（其餘是光暈）
  function clearAt(map, x, z) {
    const i = Math.round(x - X0), j = Math.round(z - Z0);
    return i < 0 || j < 0 || i >= W || j >= H ? -1 : map[j * W + i];
  }
  function lineClear(map, ax, az, bx, bz, need, ok) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.6);
    for (let i = 0; i <= n; i++) { const t = n ? i / n : 0, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (clearAt(map, x, z) < need || (ok && !ok(x, z))) return false; }
    return true;
  }
  function nearest(map, x, z, need) {
    let best = -1, bd = 400;
    const ci = Math.round(x - X0), cj = Math.round(z - Z0);
    for (let j = Math.max(0, cj - 20); j <= Math.min(H - 1, cj + 20); j++) for (let i = Math.max(0, ci - 20); i <= Math.min(W - 1, ci + 20); i++) {
      if (map[j * W + i] < need) continue;
      const d = (i - ci) ** 2 + (j - cj) ** 2;
      if (d < bd) { bd = d; best = j * W + i; }
    }
    return best;
  }
  // 從 A 走到 B（世界座標，都在老家以外）；走不到回傳 null。ok(x,z)＝額外的活動範圍限制（愛用）
  function path(key, A, B, ok) {
    const map = mapOf(key), need = needOf(key), s = nearest(map, A.x, A.z, need), g = nearest(map, B.x, B.z, need);
    if (s < 0 || g < 0) return null;
    const prev = new Int32Array(W * H).fill(-1), q = [s];
    prev[s] = s;
    for (let h = 0; h < q.length && prev[g] < 0; h++) {
      const k = q[h], i = k % W, j = (k - i) / W;
      for (let d = 0; d < 8; d++) {
        const ni = i + [1, -1, 0, 0, 1, 1, -1, -1][d], nj = j + [0, 0, 1, -1, 1, -1, 1, -1][d];
        if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const nk = nj * W + ni;
        if (prev[nk] >= 0 || map[nk] < need || (ok && nk !== g && !ok(X0 + ni, Z0 + nj))) continue;
        prev[nk] = k; q.push(nk);
      }
    }
    if (prev[g] < 0) return null;
    const cells = [];
    for (let k = g; k !== s; k = prev[k]) cells.push(k);
    cells.push(s); cells.reverse();
    const at = (k) => ({ x: X0 + (k % W), z: Z0 + Math.floor(k / W) }), out = [];
    let p = at(cells[0]), i = 0;
    out.push(p);
    while (i < cells.length - 1) {                          // 拉直
      let j = Math.min(cells.length - 1, i + 60);
      while (j > i + 1) { const c = at(cells[j]); if (lineClear(map, p.x, p.z, c.x, c.z, need - 0.15, ok)) break; j -= j - i > 12 ? 5 : 1; }
      p = at(cells[j]); out.push(p); i = j;
    }
    return out;
  }
  // 隨便挑一個走得到的點；where：'arena' 競技場、'sins' 七大罪區、其他＝住宅區（不限街道）
  //   most＝最多離牆多遠（想貼著牆躲的用）
  function spot(key, where, most) {
    const map = mapOf(key), need = needOf(key) + 0.3;
    for (let t = 0; t < 60; t++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      const x = where === 'arena' ? SHAME_ORIGIN.x + Math.cos(a) * r * 10 : where === 'sins' ? -24 + Math.random() * 48 : -60 + Math.random() * 120;
      const z = where === 'arena' ? SHAME_ORIGIN.z + Math.sin(a) * r * 13 : where === 'sins' ? 87 + Math.random() * 40 : -76 + Math.random() * 148;
      if (clearAt(map, x, z) >= need && !(most && clearAt(map, x, z) > most) && path(key, HOME, { x, z })) return { x, z };   // 有些角落被樹或地下室隔開，走不到的不算
    }
    return null;
  }
  function init() { const r = scan(); build(); homeEdge(); return r; }
  return { init, path, spot, clearAt: (key, x, z) => clearAt(mapOf(key), x, z), _scan: scan, X0, Z0, W, H };
})();
