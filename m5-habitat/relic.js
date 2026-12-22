// =============================================================
// relic.js：文明小物＝出土的古物（M5，2026-12-22）
// -------------------------------------------------------------
// 使用者的設定：住宅區的小物都是懷念做出來的；人類消失 500 年了，東西不會那麼完整，要像剛出土
//
//   一件小物＝ 殘缺的本體 ＋ 一角皺紙（懷念身上的紙：看得出是誰留下的）
//   做法：拿完整的小物（createLoveRelic）→ 切細 → 打斷 → 侵蝕、變形 → 染上灰土和霉斑 → 躺在地上（土堆試過，使用者拿掉了）
//     wear  殘破程度 0~1      wrong 懷念記錯的程度 0~1（顏色不對、比例不對、混進別的東西的零件）
//   2026-12-22 使用者：「滑順一點，現在好多面我都不知道那是什麼」→ 表面圓滑、只斷一個缺口、留住原色：先認得出是什麼，再看出它舊了
//   整件併成一個模型，所有小物共用一種材質：一件只畫一次
// =============================================================
const Relic = (function () {
  const KINDS = ['photo', 'photo', 'book', 'book', 'bouquet', 'blocks', 'teddy', 'letter', 'candle', 'balloon', 'gift', 'heart', 'rings'];
  const rand = (a, b) => a + Math.random() * (b - a), pick = (arr) => arr[Math.floor(Math.random() * arr.length)], clamp = THREE.MathUtils.clamp;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), col = (h) => new THREE.Color(h);
  const OCHRE = col(0xab9470), STAIN = col(0x5c4732), SOIL = col(0x86684a), DRY = col(0xa98c68), MOSS = col(0x76864a), FADE = col(0xcf8a68), PAPER = col(0xf6f1e4), OLDP = col(0xcbb189);
  let mat = null;
  const material = () => mat || (mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));

  // 隨位置緩緩變化的雜訊（-1~1）；同一個位置永遠得到同一個值，零件接縫才不會裂開
  const noise = (p, f, o) => (Math.sin(p.x * f + o) + Math.sin(p.y * f * 1.3 + o * 2.1) + Math.sin(p.z * f * 0.9 + o * 3.7 + p.x * f * 0.6)) / 3;
  const grit = (p, o) => { const s = Math.sin(Math.round(p.x * 400) * 12.99 + Math.round(p.y * 400) * 78.23 + Math.round(p.z * 400) * 37.72 + o) * 43758.5; return (s - Math.floor(s)) * 2 - 1; };

  // 把一個零件拆成三角形（頂點已換到小物的座標），太大的再切細
  function split(o) {
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, a = g.attributes.position, pts = [];
    let long = 0;
    for (let i = 0; i < a.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld));
    for (let i = 0; i < pts.length; i += 3) long = Math.max(long, pts[i].distanceTo(pts[i + 1]), pts[i + 1].distanceTo(pts[i + 2]));
    let t = pts;
    for (let n = clamp(Math.ceil(Math.log2(long / 0.16)), 0, 2); n > 0; n--) {
      const u = [];
      for (let i = 0; i < t.length; i += 3) {
        const [A, B, C] = [t[i], t[i + 1], t[i + 2]], ab = A.clone().add(B).multiplyScalar(0.5), bc = B.clone().add(C).multiplyScalar(0.5), ca = C.clone().add(A).multiplyScalar(0.5);
        for (const q of [A, ab, ca, ab, B, bc, ca, bc, C, ab, bc, ca]) u.push(q.clone());
      }
      t = u;
    }
    const box = new THREE.Box3().setFromPoints(t), s = box.getSize(V());
    return { pts: t, c: o.material.color.clone(), mid: box.getCenter(V()), thin: Math.min(s.x, s.y, s.z) < 0.04, ring: o.geometry.type === 'TorusGeometry' };
  }
  function partsOf(kind) {
    const src = createLoveRelic(kind); src.updateMatrixWorld(true);
    let list = [];
    src.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial) list.push(o); });       // 燭火早就熄了
    const extra = (geo, c, place) => { const o = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c })); place(o); o.updateMatrixWorld(true); return o; };
    if (kind === 'balloon') {                                                                       // 氣球：漏了氣、躺在地上，線還拖著
      const c = list[0].material.color.getHex(), path = new THREE.CatmullRomCurve3([V(0.27, 0.05, 0), V(0.36, 0.02, 0.05), V(0.42, 0.02, 0.16), V(0.34, 0.02, 0.27), V(0.2, 0.02, 0.3)]);
      list = [extra(new THREE.SphereGeometry(0.2, 20, 14), c, (o) => { o.position.y = 0.12; o.scale.set(1, 0.66, 0.88); }), extra(new THREE.ConeGeometry(0.035, 0.06, 10), c, (o) => { o.position.set(0.275, 0.06, 0); o.rotation.z = Math.PI / 2; }), extra(new THREE.TubeGeometry(path, 14, 0.008, 5), 0x5a5148, () => {})];
    } else if (kind === 'heart') {                                                                  // 愛心：一個圓潤的心形，躺著
      const h = new THREE.Shape(); h.moveTo(0, -0.17); h.bezierCurveTo(-0.08, -0.09, -0.2, -0.02, -0.2, 0.08); h.bezierCurveTo(-0.2, 0.2, -0.04, 0.21, 0, 0.1); h.bezierCurveTo(0.04, 0.21, 0.2, 0.2, 0.2, 0.08); h.bezierCurveTo(0.2, -0.02, 0.08, -0.09, 0, -0.17);
      list = [extra(new THREE.ExtrudeGeometry(h, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.035, bevelSegments: 5, curveSegments: 12 }), 0xd8344c, (o) => { o.position.y = 0.17; o.rotation.x = -1.3; })];
    } else if (kind === 'bouquet') {                                                                // 花束：花開得出來一點，後面露出花莖
      list.slice(1).forEach((o) => { o.scale.setScalar(1.15); o.position.z += 0.05; o.updateMatrixWorld(true); });
      for (let i = 0; i < 4; i++) list.push(extra(new THREE.CylinderGeometry(0.011, 0.011, 0.2, 6), 0x5f7d3a, (o) => { o.position.set((i - 1.5) * 0.026, 0.21 + (i % 2) * 0.02, -0.32); o.rotation.x = Math.PI / 2; o.rotation.z = (i - 1.5) * 0.14; }));
    }
    const out = list.map(split);
    if (kind === 'balloon') out[0].pts.forEach((p) => { const k = Math.max(0, p.x / 0.2); p.x += 0.07 * k * k * k; p.z *= 1 - 0.5 * k * k * k; p.y += 0.012 * Math.sin(Math.atan2(p.z, p.y - 0.1) * 9) * k; });   // 往打結的地方收窄、起皺
    if (kind === 'photo') {                                                                         // 相片裡有兩個人，不然只是一塊色板
      const y = out[0].mid.y + 0.022, turn = src.children[src.children.length - 1].rotation.y, add = (geo, c, x, z, sx, sz) => { const o = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c })); o.scale.set(sx, 0.004, sz); o.position.set(x, 0, z).applyAxisAngle(V(0, 1, 0), turn); o.position.y = y; o.rotation.y = turn; o.updateMatrixWorld(true); out.push(split(o)); };
      const ball = new THREE.SphereGeometry(1, 14, 8);
      [[-0.085, 0xf4e3c8], [0.085, 0x4a3a33]].forEach(([x, c], i) => { add(ball, c, x, 0.12, 0.075, 0.13); add(ball, 0xe9b98f, x, -0.045 + i * 0.02, 0.05, 0.055); });
    }
    if (kind === 'candle') out[0].pts.forEach((p) => { p.multiplyScalar(1.7); p.set(p.y - 0.18, p.x + 0.08, p.z); });   // 蠟燭倒在地上
    src.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    return out;
  }
  const boxOf = (parts) => { const b = new THREE.Box3(); parts.forEach((q) => q.pts.forEach((p) => b.expandByPoint(p))); return b; };

  // 打斷：斷面另一邊的東西，整塊的掉了，跨在上面的壓成一個參差的斷口
  function snap(parts, wear) {
    const mid = boxOf(parts).getCenter(V()), total = parts.reduce((n, q) => n + q.pts.length, 0);
    for (let tries = 0; tries < 8; tries++) {
      const n = V(rand(-1, 1), rand(-0.1, 0.45), rand(-1, 1)).normalize(), o = rand(0, 9);
      let far = 0; parts.forEach((q) => q.pts.forEach((p) => { far = Math.max(far, p.clone().sub(mid).dot(n)); }));
      const line = far * (0.85 - 0.5 * wear), left = [];
      const over = (p) => p.clone().sub(mid).dot(n) - line - 0.03 * noise(p, 13, o);
      let kept = 0;
      parts.forEach((q) => {
        const d = q.pts.map(over), pts = [];
        for (let i = 0; i < d.length; i += 3) {
          const gone = d[i] > 0 && d[i + 1] > 0 && d[i + 2] > 0;
          if (!gone) kept += 3;
          if (gone && q.ring) continue;                                                            // 圓環：缺一段，不是壓扁
          for (let j = i; j < i + 3; j++) { const p = q.pts[j]; pts.push(d[j] > 0 && !q.ring ? Object.assign(p.clone().addScaledVector(n, -d[j]), { broken: gone }) : p); }
        }
        if (pts.length && d.some((x) => x <= 0)) left.push(Object.assign({}, q, { pts }));
      });
      if (kept > total * (0.86 - 0.22 * wear)) return left;                                        // 掉太多就認不出來了：換個方向再斷一次
    }
    return parts;
  }

  // 圓滑的明暗：同一個位置、方向差不多的面共用法線；轉角大於 50 度（書角、盒邊）才保留稜線
  function soften(P) {
    const n = P.length / 9, F = [], at = new Map(), N = new Float32Array(P.length), a = V(), b = V(), key = (i) => Math.round(P[i] * 2000) + ',' + Math.round(P[i + 1] * 2000) + ',' + Math.round(P[i + 2] * 2000);
    for (let f = 0; f < n; f++) {
      const i = f * 9; a.set(P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]); b.set(P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]);
      const c = a.clone().cross(b), len = c.length(); F.push({ d: len > 1e-9 ? c.clone().divideScalar(len) : V(), c });
      for (let j = 0; j < 9; j += 3) { const k = key(i + j); if (!at.has(k)) at.set(k, []); at.get(k).push(f); }
    }
    for (let f = 0; f < n; f++) for (let j = 0; j < 9; j += 3) {
      a.set(0, 0, 0); for (const g of at.get(key(f * 9 + j))) if (F[g].d.dot(F[f].d) > 0.64) a.add(F[g].c);
      if (a.lengthSq() < 1e-16) a.set(0, 1, 0); a.normalize().toArray(N, f * 9 + j);
    }
    return N;
  }

  // grp：放進去的群組；opt：{ wear, wrong, fresh 剛做好的紙比較白 }
  function make(grp, kind, opt) {
    const wear = clamp(opt.wear * (kind === 'rings' ? 0.55 : 1), 0, 1), wrong = opt.wrong || 0, o = rand(0, 50);
    let parts = partsOf(kind);
    if (wrong > 0.45 && Math.random() < wrong) {                                                   // 記混了：接上別的東西的零件
      const other = pick(partsOf(pick(KINDS.filter((k) => k !== kind && k !== 'balloon')))), at = pick(parts).mid, bs = boxOf([other]).getSize(V()), hs = boxOf(parts).getSize(V()), sc = Math.min(1, 0.5 * Math.max(hs.x, hs.y, hs.z) / Math.max(bs.x, bs.y, bs.z)), d = at.clone().sub(other.mid).add(V(rand(-0.1, 0.1), 0.05, rand(-0.1, 0.1)));
      other.pts.forEach((p) => p.sub(other.mid).multiplyScalar(sc).add(other.mid).add(d));   // 接上去的不超過本體的一半大，才看得出本來是什麼
      parts.push(other);
    }
    parts = snap(parts, wear);
    // 記錯：比例和顏色一起走樣
    const sx = 1 + rand(-0.35, 0.35) * wrong, sy = 1 + rand(-0.3, 0.45) * wrong;
    parts.forEach((q) => { if (wrong) q.c.lerp(FADE, 0.4 * wrong).offsetHSL(rand(-0.12, 0.12) * wrong, 0, 0); });
    // 侵蝕、變形、歪倒
    const tilt = new THREE.Quaternion().setFromAxisAngle(V(rand(-1, 1), 0, rand(-1, 1)).normalize(), parts[0].thin ? rand(0.02, 0.05) : rand(0.03, 0.08 + 0.1 * wear));   // 直接放在地上：薄的東西要躺平
    parts.forEach((q) => q.pts.forEach((p) => {
      const w = 0.03 * wear, a = noise(p, 7, o), b = noise(p, 8, o + 5), c = noise(p, 9, o + 11);
      p.set((p.x + a * w) * sx, (p.y + b * w) * sy, p.z + c * w).applyQuaternion(tilt);
    }));
    const box = boxOf(parts), size = box.getSize(V()), mid = box.getCenter(V()), sink = Math.min(0.03, size.y * 0.08), G = 0.02;   // G：地面（路面、人行道、標線最高約 0.05，小物放大兩倍）
    const move = V(-mid.x, G - sink - box.min.y, -mid.z);
    parts.forEach((q) => q.pts.forEach((p) => p.add(move)));

    const P = [], C = [], t = new THREE.Color();
    const put = (p, c) => { P.push(p.x, p.y, p.z); C.push(c.r, c.g, c.b); };
    const top = size.y - sink + G;
    // 本體：褪色，低的地方沾了灰土，零星的汙漬和青苔
    parts.forEach((q) => {
      q.pts.forEach((p) => {                                                                       // 顏色一點一點漸變，不是一面一色
        const low = 1 - clamp((p.y - G) / Math.max(0.06, top * 0.3), 0, 1), s = noise(p, 9, o + 3);
        t.copy(q.c).lerp(OCHRE, 0.17 + 0.3 * wear).lerp(STAIN, 0.6 * wear * THREE.MathUtils.smoothstep(s, 0.15, 0.8)).lerp(MOSS, 0.45 * wear * THREE.MathUtils.smoothstep(-s, 0.4, 0.9)).lerp(SOIL, 0.45 * low * low); if (p.broken) t.lerp(STAIN, 0.42);   // 斷口露出裡面，比較深
        put(p, t);
      });
    });
    // 圓圓的小碎塊
    const rx = clamp(size.x / 2 + 0.1, 0.2, 0.46), rz = clamp(size.z / 2 + 0.1, 0.2, 0.46);
    const lump = (cx, cy, cz, ax, ay, az, detail, c0, c1) => {
      const g = new THREE.IcosahedronGeometry(1, detail), a = g.attributes.position;
      for (let i = 0; i < a.count; i++) { const p = V().fromBufferAttribute(a, i), k = 1 + 0.17 * noise(p, 3.1, o + cx * 9); p.set(cx + p.x * k * ax, cy + p.y * k * ay, cz + p.z * k * az); put(p, t.copy(c0).lerp(c1, 0.5 + 0.5 * noise(p, 11, o))); }
      g.dispose();
    };
    // 掉下來的碎塊
    const main = parts[0].c.clone().lerp(OCHRE, 0.35 + 0.3 * wear), chips = Math.round(rand(0, 0.8) + 1.2 * wear);
    for (let i = 0; i < chips; i++) { const a = rand(0, 6.28), k = rand(0.75, 1.25), s = rand(0.03, 0.065); lump(Math.sin(a) * rx * k, G + s * 0.3, Math.cos(a) * rz * k, s * 1.4, s * 0.5, s, 1, main, SOIL); }
    // 一角皺紙：壓在底下、露出來
    const a0 = rand(0, 6.28), n = 6, W = rand(0.15, 0.23), H = W * 1.25, cx = Math.sin(a0) * rx * 0.85, cz = Math.cos(a0) * rz * 0.85, cs = Math.cos(a0), sn = Math.sin(a0), grid = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const u = (i / n - 0.5) * W * 1.5, v = (j / n - 0.35) * H * 1.5, f = Math.abs((((u * 9 + v * 5 + o) % 1) + 1) % 1 - 0.5) * 0.09 + Math.abs((((v * 8 - u * 4 + o) % 1) + 1) % 1 - 0.5) * 0.07;
      grid.push(V(cx + u * cs + v * sn, G + 0.006 + f + 0.012 * grit(V(i, j, 0), o), cz - u * sn + v * cs));
    }
    const white = OLDP.clone().lerp(PAPER, opt.fresh ? 1 : rand(0, 0.55));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if ((i === 0 || j === n - 1 || i === n - 1) && Math.random() < 0.3) continue;                  // 紙邊破了
      const k = j * (n + 1) + i;
      for (const g of [k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2]) put(grid[g], t.copy(white).multiplyScalar(0.94 + 0.06 * grit(grid[g], o)));
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); geo.setAttribute('normal', new THREE.BufferAttribute(soften(P), 3));
    while (grp.children.length) { const c = grp.children[0]; if (c.geometry) c.geometry.dispose(); grp.remove(c); }
    const mesh = new THREE.Mesh(geo, material()); mesh.castShadow = mesh.receiveShadow = true; grp.add(mesh);
    grp.userData.kind = kind; grp.userData.wear = opt.wear; grp.userData.wrong = wrong;
    return grp;
  }
  // 從攤開的紙底下鼓起來
  function rise(grp) {
    const m = grp.children[0]; m.scale.set(0.7, 0.02, 0.7);
    new TWEEN.Tween(m.scale).to({ x: 1, y: 1, z: 1 }, 2200).easing(TWEEN.Easing.Back.Out).start();
  }
  return { make, rise, kind: () => pick(KINDS) };
})();
