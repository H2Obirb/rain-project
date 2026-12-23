// =============================================================
// recall.js：懷念（M5，2026-12-22 試做）
// -------------------------------------------------------------
// 概念由 AI 提案、使用者選定：又暖又痛；牠不知道自己記錯了；忘光之後散落一地，再重新開始
//
// 外觀（2026-12-22 第二版，使用者指定）：一張一張白紙疊加、揉捏，疊成不規則的立體團塊，不是球也不是方塊，參差不齊（圓滑版試過，使用者要維持有稜有角的樣子）
//   （第一版是站著的舊相片＋底片，已換掉）
//     walk    一個面一個面地翻倒過去，滾到廢墟旁，或一塊還在的碎片旁
//     look    停下來，整團鼓起
//     recall  全身的紙不停地揉，縫隙透出暖光
//     place   一張紙飄出去、攤開，落地變成文明碎片（被吃掉的那些，就是這樣回來的）
//     glad    朝著碎片點點頭。牠很滿意，看不出哪裡不對
//   實心：外層 12 張紙裡面還有塞滿的紙芯，平常不透明
//   每想一次：少一張紙、縮小一點，剩下的紙更黃更皺；碎片也走樣一點
//   剩最後一張 → scatter 攤散一地 → wait 紙一直留在原地 → 愛飛過來擁抱 → gather 同一隻、同樣的形狀，重新揉回紙團
//     （2026-12-23 使用者的設定：愛把原本的牠抱回來，不再生成新的懷念。沒有愛來，紙就一直躺在那裡）
//   被救過的痕跡（同日，使用者選定）：每救一次，紙就黃一點，不會再回到全白。前兩次一定救得回來，之後每次都可能救不回
//     → fail 紙飄起來又落下 → gone 泛黃的紙永遠留在原地，30 秒後在別處出現另一隻全新的 → born
//   和虛無相遇（同日，使用者選定）：偶爾離開住宅區走去深山 → trip；在虛無身邊平靜下來，不揉、不回想、不消耗 → still；再走回來
//
// 為什麼是揉皺的紙：揉過的紙攤得開，但回不到原本的平整，每再揉一次摺痕就更多（研究來源在 notes.md）
// 食物鏈：文明小物全部是牠留下的（樣子在 relic.js）。被吃掉的不會自己長回來，只有牠能補；少了越多，牠想得越勤
// TODO-010: 手感待使用者確認（走多快、多久想一次、失真多明顯）
// =============================================================
const Recall = (function () {
  const CFG = { PAGES: 12, SPEED: 1.1, R: 1.3, SIZE: 1.12, THICK: 0.055, NEAR: 7, REDO: 0.3, NOTICE: 4, HUG: 2.6, REACH: 4.5, SIDE: [3.14, 2.7, 2.2, 1.6], WIDE: 1.15,
    STAIN: 2.2, SURE: 2, LOSE: [0.25, 0.15], GONE: [30, 30],       // STAIN 每救一次黃多少；前幾次一定救得回；之後救不回的機率（第一次、每次再加）；多久後才有新的（秒）
    JOURNEY: [540, 0.25], TRIP: 2.7, STILL: [60, 95] };
  const rand = (a, b) => a + Math.random() * (b - a), pick = (arr) => arr[Math.floor(Math.random() * arr.length)], clamp = THREE.MathUtils.clamp, smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const TAU = Math.PI * 2, SEG = 13, said = {};
  const note = (k, gap, arr) => { const t = clock.getElapsedTime(); if (said[k] && t - said[k] < gap) return; said[k] = t; Ecology.log(pick(arr)); };
  let group = null, hit, pages = [];
  const S = { phase: 'walk', t: 0, path: [], open: 0.25, glow: 0, lean: 0, yaw: 0, v: 0, beat: 0, still: 0, lx: 0, lz: 0, goal: null, relic: null, spot: null, count: 0, wait: 0, time: 0, help: null, look: 0, y: 0, saved: 0, far0: -240, left: false, back: false, stay: 0 };
  const remains = [];                                      // 救不回來的那些，紙留在原地
  const pos = { x: 0, z: 0 };

  // ---------- 身體：揉皺的白紙，一張一張疊成不規則的團塊 ----------
  //   每一張紙：先包在一個隨機的多面體上，再加上直線的摺痕，紙角各自往外翹 → 不圓也不方，參差不齊
  //   揉捏：每隔一下，其中一張會突然換一種皺法（紙是「喀」一下折過去的，不會像布一樣流動）
  const U = 0.82, V = 1.08, NV = (SEG + 1) * (SEG + 1), WHITE = new THREE.Color(0xfffdf6), OLD = new THREE.Color(0xdcae7c);
  const turn = new THREE.Quaternion(), core = new THREE.Vector3();
  let faces = [], heart = null, bodyY = 1;
  function shape() {                                       // 這一輩子的形狀：十來個隨機的切面，每次重生都不同
    faces = [];
    const n = 11, off = rand(0, TAU), sx = rand(0.85, 1.2), sy = rand(0.8, 1.1), sz = rand(0.85, 1.2);
    for (let i = 0; i < n; i++) {
      const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399 + off;
      const v = new THREE.Vector3(Math.cos(a) * r + rand(-0.3, 0.3), y + rand(-0.3, 0.3), Math.sin(a) * r + rand(-0.3, 0.3)).normalize();
      faces.push({ v, d: rand(0.62, 0.98) * Math.hypot(v.x * sx, v.y * sy, v.z * sz) });
    }
  }
  function radius(d) { let r = 1.3; for (const f of faces) { const k = d.dot(f.v); if (k > 0.05) r = Math.min(r, f.d / k); } return r; }
  const tri = (x) => Math.abs(((x % 1) + 1) % 1 - 0.5) * 4 - 1;                                    // 直線的摺痕：一折一折，沒有圓滑的地方
  function fold(p, u, v) { let s = 0; for (const f of p.folds) s += tri(u * f.a + v * f.b + f.o) * f.m; return s; }
  function newFolds(p) { p.folds = [0, 1, 2, 3].map((i) => { const a = rand(0, TAU), q = [0.5, 0.8, 1.3, 2][i]; return { a: Math.cos(a) * q, b: Math.sin(a) * q, o: rand(0, 1), m: [0.4, 0.3, 0.2, 0.14][i] }; }); }
  const _d = new THREE.Vector3();
  // 紙芯：裡面塞滿的紙。形狀跟著外層的切面走，從縫隙看進去也是揉皺的紙，不是空殼
  function stuff() {
    const g = heart.geometry, P = g.attributes.position, C = g.attributes.color, B = g.userData.dir, q = [0, 1, 2, 3, 4].map((i) => ({ v: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(0.7 + i * 0.35), o: rand(0, 1) }));
    for (let i = 0; i < P.count; i++) {
      _d.set(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]);
      let w = 0; for (const f of q) w += tri(_d.dot(f.v) + f.o) / q.length;
      const r = radius(_d) * 0.88 + w * 0.13, c = clamp(0.76 + 0.45 * w, 0.5, 1);
      P.setXYZ(i, _d.x * r, _d.y * r, _d.z * r); C.setXYZ(i, c, c, c);
    }
    P.needsUpdate = C.needsUpdate = true;
  }
  function paper() {                                       // 紙的材質（外層的紙和紙芯共用同一種做法）
    const m = new THREE.MeshStandardMaterial({ color: WHITE.clone(), vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 1 });
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor * vColor;'); };   // 透出來的光也跟著摺痕：凹的地方暗
    return m;
  }
  function tint(m, age, warm) {                            // 越記越黃；光會透過白紙，背光面也不會全黑；回想時透出暖色
    m.color.copy(WHITE).lerp(OLD, Math.min(0.85, age * 0.075));
    m.emissive.copy(m.color).multiplyScalar(0.21 * (1 - 0.75 * World.night)); m.emissive.r += 0.62 * warm; m.emissive.g += 0.3 * warm; m.emissive.b += 0.08 * warm;
  }
  function wrap(p, out) {                                  // 包在團塊上的樣子
    const rough = 0.13 + 0.08 * (S.count / CFG.PAGES), lay = 0.8 + 0.2 * p.i / CFG.PAGES;
    for (let k = 0; k < NV; k++) {
      const u = p.uv[k * 2], v = p.uv[k * 2 + 1], L = Math.hypot(u, v) || 1e-4, s = Math.sin(L) / L;
      _d.copy(p.c).multiplyScalar(Math.cos(L)).addScaledVector(p.tx, u * s).addScaledVector(p.ty, v * s);
      const eu = u / U, ev = v / V, e = Math.max(Math.abs(eu), Math.abs(ev)), corner = p.lift[(eu > 0 ? 1 : 0) + (ev > 0 ? 2 : 0)] * Math.pow(Math.abs(eu * ev), 1.5) + p.rim * Math.pow(e, 5);
      _d.multiplyScalar(radius(_d) * lay + fold(p, u, v) * rough + corner);
      out[k * 3] = _d.x; out[k * 3 + 1] = _d.y; out[k * 3 + 2] = _d.z;
    }
  }
  function flatten(p) {                                    // 攤開在地上的樣子：攤得開，但皺痕還在
    for (let k = 0; k < NV; k++) { const u = p.uv[k * 2], v = p.uv[k * 2 + 1]; p.flat[k * 3] = u * 0.85; p.flat[k * 3 + 1] = 0.07 + fold(p, u, v) * 0.045; p.flat[k * 3 + 2] = v * 0.85; }
  }
  function shade(p) {                                      // 摺進去的地方暗一點，白紙才看得出立體
    const C = p.mesh.geometry.attributes.color;
    for (let k = 0; k < NV; k++) { const c = 0.7 + 0.3 * clamp(1.3 * fold(p, p.uv[k * 2], p.uv[k * 2 + 1]), -1, 1); C.setXYZ(k, c, c, c); C.setXYZ(NV + k, c, c, c); }
    C.needsUpdate = true;
  }
  function crumple(p, now) {                               // 換一種皺法
    p.from.set(p.cur); newFolds(p); p.lift = p.lift.map((q) => clamp(q + rand(-0.2, 0.2), 0, 0.6));
    wrap(p, p.to); flatten(p); shade(p); p.dirty = true; p.m = now ? 1 : 0; if (now) p.cur.set(p.to);
  }
  function reset(p) {                                      // 一張全新的白紙
    const y = 1 - 2 * (((p.i * 5) % CFG.PAGES) + 0.5) / CFG.PAGES, r = Math.sqrt(1 - y * y), a = p.i * 2.399 + rand(-0.4, 0.4), t = rand(0, TAU);
    p.c.set(Math.cos(a) * r, y, Math.sin(a) * r).normalize();
    p.tx.set(0, 1, 0); if (Math.abs(p.c.y) > 0.9) p.tx.set(1, 0, 0);
    p.tx.cross(p.c).normalize().applyAxisAngle(p.c, t); p.ty.copy(p.c).cross(p.tx);
    p.lift = [0, 1, 2, 3].map(() => rand(0, 0.5)); p.rim = rand(0, 0.12); p.age = 0; p.next = rand(0.5, 5);
    crumple(p, true);
  }
  // 有厚度的紙：正面、背面各一層格點，外圍再圍一圈紙邊（紙邊用自己的頂點，才能比紙面亮一點）
  const RIM = [];
  for (let i = 0; i < SEG; i++) RIM.push(i);
  for (let i = 0; i < SEG; i++) RIM.push(i * (SEG + 1) + SEG);
  for (let i = SEG; i > 0; i--) RIM.push(SEG * (SEG + 1) + i);
  for (let i = SEG; i > 0; i--) RIM.push(i * (SEG + 1));
  function sheet() {
    const idx = [], g = new THREE.BufferGeometry(), n = RIM.length, total = NV * 2 + n * 2;
    for (let b = 0; b < SEG; b++) for (let a = 0; a < SEG; a++) {
      const k = b * (SEG + 1) + a, r = k + SEG + 1;
      idx.push(k, k + 1, r, r, k + 1, r + 1, NV + k, NV + r, NV + k + 1, NV + r, NV + r + 1, NV + k + 1);
    }
    for (let i = 0; i < n; i++) { const a = NV * 2 + i, b = NV * 2 + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(total * 3).fill(0.577), 3));      // 明暗由 flatShading 逐面算，這裡只是佔位
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(total * 3).fill(1), 3));
    return g;
  }
  // 沿著紙面的法線往兩邊各推半張紙的厚度
  const mid = new Float32Array(NV * 3);
  function thicken(A, thick) {
    const w = SEG + 1, h = thick / 2;
    for (let b = 0; b <= SEG; b++) for (let a = 0; a <= SEG; a++) {
      const k = (b * w + a) * 3, l = (b * w + Math.max(0, a - 1)) * 3, r = (b * w + Math.min(SEG, a + 1)) * 3, u = (Math.max(0, b - 1) * w + a) * 3, d = (Math.min(SEG, b + 1) * w + a) * 3;
      const x1 = mid[r] - mid[l], y1 = mid[r + 1] - mid[l + 1], z1 = mid[r + 2] - mid[l + 2], x2 = mid[d] - mid[u], y2 = mid[d + 1] - mid[u + 1], z2 = mid[d + 2] - mid[u + 2];
      const nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2, m = h / (Math.hypot(nx, ny, nz) || 1);
      A[k] = mid[k] + nx * m; A[k + 1] = mid[k + 1] + ny * m; A[k + 2] = mid[k + 2] + nz * m;
      A[NV * 3 + k] = mid[k] - nx * m; A[NV * 3 + k + 1] = mid[k + 1] - ny * m; A[NV * 3 + k + 2] = mid[k + 2] - nz * m;
    }
    for (let i = 0, n = RIM.length; i < n; i++) for (let j = 0; j < 3; j++) { A[(NV * 2 + i) * 3 + j] = A[RIM[i] * 3 + j]; A[(NV * 2 + n + i) * 3 + j] = A[(NV + RIM[i]) * 3 + j]; }
  }
  function makePage(i) {
    const geo = sheet(), uv = new Float32Array(NV * 2);
    for (let b = 0; b <= SEG; b++) for (let a = 0; a <= SEG; a++) {                                // 格點打亂一點，三角形才不會排得整整齊齊
      const k = b * (SEG + 1) + a, j = 0.32 / SEG, ea = a % SEG ? rand(-j, j) : 0, eb = b % SEG ? rand(-j, j) : 0;
      uv[k * 2] = (a / SEG * 2 - 1 + ea * 2) * U; uv[k * 2 + 1] = (b / SEG * 2 - 1 + eb * 2) * V;
    }
    const mesh = new THREE.Mesh(geo, paper());
    mesh.castShadow = true;   // 不接收影子：紙很薄，自己擋自己會變成一塊塊灰斑，看起來像石頭
    mesh.frustumCulled = false;
    group.add(mesh);
    const buf = () => new Float32Array(NV * 3);
    return { i, mesh, uv, on: true, k: 0, spin: rand(0, 9), cur: buf(), from: buf(), to: buf(), flat: buf(), m: 1, folds: [], lift: [0, 0, 0, 0], rim: 0, c: new THREE.Vector3(), tx: new THREE.Vector3(), ty: new THREE.Vector3(), p1: new THREE.Vector3(), q1: new THREE.Quaternion() };
  }
  // 再記一次：剩下的紙再被揉過一遍，更黃、更皺
  function recopy(p) { p.age++; crumple(p); }

  // ---------- 決定去哪裡 ----------
  // FIXED-052: 牠滾到城鎮的角落時，超出愛的活動範圍，散落後永遠等不到愛 → 只在愛飛得到的地方活動
  const loveCan = (x, z) => Bond.inRange(x, z, 4);
  function reach(q) {                                      // 愛的身體比較大：競技場有些角落牠滾得進去，愛進不去
    const pts = Nav.path(1.9, { x: 0, z: 10 }, q, (x, z) => Bond.inRange(x, z, 1.5)), e = pts && pts[pts.length - 1];
    return !!e && Math.hypot(e.x - q.x, e.z - q.z) < CFG.REACH - 1;
  }
  function plan() {
    let best = null;
    const see = (q, relic) => { if (!loveCan(q.x, q.z)) return; const d = Math.hypot(q.x - pos.x, q.z - pos.z), sc = Math.abs(d - 16) + rand(0, 14); if (d > CFG.NEAR && (!best || sc < best.sc)) best = { x: q.x, z: q.z, relic, sc }; };
    const miss = Ecology.missing(), redo = Math.random() < (miss > 4 ? 0 : miss ? 0.12 : CFG.REDO);   // 大多時候留下新的；東西都還在時，偶爾把舊的再想一遍
    if (redo) for (const r of loveRelics) if (free(r) && Nav.clearAt(CFG.R, r.position.x, r.position.z) >= CFG.R && Math.hypot(r.position.x - pos.x, r.position.z - pos.z) < 45) see(r.position, r);
    if (!best) for (let i = 0; i < 5; i++) { const q = Nav.spot(CFG.R, Math.random() < 0.12 ? 'arena' : 'city', 2.6); if (q) see(q, null); }
    if (!best || !reach(best)) return false;
    const pts = Nav.path(CFG.R, pos, best, loveCan(pos.x, pos.z) ? loveCan : null);
    if (!pts) return false;
    S.path = pts.slice(1); S.relic = best.relic || null; S.still = 0;
    return S.path.length > 0;
  }
  const free = (r) => !r.userData.ecoTaken && !r.userData.ecoReserved && r.visible;
  function openSpot() {                                    // 身邊空著的地方，用來放想起來的東西
    for (let i = 0; i < 14; i++) { const a = S.yaw + rand(-1, 1) * (0.3 + i * 0.25), x = pos.x + Math.sin(a) * 2.4, z = pos.z + Math.cos(a) * 2.4; if (Nav.clearAt(0.5, x, z) >= 0.6) return { x, z }; }
    return { x: pos.x, z: pos.z };
  }
  const alive = () => pages.filter((p) => p.on);
  function go(phase) { S.phase = phase; S.t = 0; }

  // 紙散在地上的位置
  // FIXED-053: 散落的紙互相穿過，露出圓斑 → 盡量找空位；真的疊到，就整張放在下面那張的上面
  const HW = U * 0.85 + 0.03, HL = V * 0.85 + 0.03, STACK = 0.16;
  let laid = [];
  function over(a, b) {                                    // 兩張攤平的紙有沒有疊到（各有各的方向）
    const dx = b.x - a.x, dz = b.z - a.z;
    for (const [p, q] of [[a, b], [b, a]]) for (const [ux, uz, h] of [[Math.cos(p.t), -Math.sin(p.t), HW], [Math.sin(p.t), Math.cos(p.t), HL]]) {
      const r = HW * Math.abs(Math.cos(q.t) * ux - Math.sin(q.t) * uz) + HL * Math.abs(Math.sin(q.t) * ux + Math.cos(q.t) * uz);
      if (Math.abs(dx * ux + dz * uz) > h + r) return false;
    }
    return true;
  }
  function lay(p, spread) {
    if (p.i === 0) laid = [];
    let best = null;                                       // 紙會一直躺在這裡等愛來，所以不能落在牆裡
    for (let n = 0; n < 40 && !(best && best.sc < 1); n++) {
      const a = rand(0, TAU), r = Math.sqrt(Math.random()) * spread * 1.15 + 0.3, c = { x: Math.sin(a) * r, z: Math.cos(a) * r, t: rand(0, TAU), up: 0 };
      let hits = 0; for (const o of laid) if (over(c, o)) { hits++; c.up = Math.max(c.up, o.up + 1); }
      c.sc = c.up * 3 + hits + (Nav.clearAt(0.5, pos.x + c.x, pos.z + c.z) < 0.9 ? 50 : 0);
      if (!best || c.sc < best.sc) best = c;
    }
    laid.push(best);
    p.p1.set(best.x, 0.2 + best.up * STACK, best.z);
    p.q1.setFromAxisAngle(core.set(0, 1, 0), best.t);
  }
  // ---------- 愛來擁抱（散落之後，牠自己回不來） ----------
  const fit = (a) => a.group && !a.dead && !a.dying;
  function callLove() {                                    // 找最近、有力氣的一隻愛
    let best = null, bd = 1e9;
    for (const a of loveAgents) {
      if (!fit(a) || !['wander', 'forage'].includes(a.ai.state) || a.assimilating || a.energy < 0.5 || S.time < (a.mendRest || 0)) continue;
      const d = Math.hypot(a.group.position.x - pos.x, a.group.position.z - pos.z); if (d < bd) { bd = d; best = a; }
    }
    if (!best) return;
    if (best.ai.state === 'forage') loveWith(best, () => setLoveFeeding(false));
    best.ai.state = 'mend'; S.help = { who: best, t: 0, hug: false, hugT: 0, find: 0, path: [], stuck: 0, x: 0, z: 0 };
    note('call', 5, ['一隻愛看見地上散落的紙，慢慢降下來，往那裡飛去', '紙散了一地，沒有人撿。遠處有一隻愛轉過身，飛了過來']);
  }
  // FIXED-051: 愛停在鏡頭和紙的中間時，翅膀會把整團紙擋住 → 鏡頭在附近時，盡量繞到紙的對面、面向鏡頭抱，紙團就露在兩片翅膀中間（站不下才改側面）；翅膀也少放大一點
  function hugSpot(p) {
    const cx = camera.position.x - pos.x, cz = camera.position.z - pos.z;
    if (Math.hypot(cx, cz) > 40) return null;              // 沒有人在看：直直飛過去就好
    const c = Math.atan2(cx, cz); let best = null;
    for (const o of CFG.SIDE) for (const s of [1, -1]) {
      const x = pos.x + Math.sin(c + o * s) * 2.4, z = pos.z + Math.cos(c + o * s) * 2.4;
      if (Nav.clearAt(1.9, x, z) < 1.9 || !Bond.inRange(x, z, 1)) continue;
      const d = Math.hypot(x - p.x, z - p.z) + (Math.PI - o) * 6; if (!best || d < best.d) best = { x, z, d };
    }
    return best;
  }
  // 愛這一趟怎麼飛（sketch.js 的 loveThink 呼叫，這時全域變數就是這隻愛的）
  function tickLove(a, p, dt) {
    const h = S.help, ai = a.ai, done = () => {
      if (S.help === h) S.help = null;
      if (loveEnergy < LOVE_HUNGRY_AT) { ai.state = 'forage'; setLoveFeeding(true); }
      else { ai.state = 'wander'; new TWEEN.Tween(loveGroup.scale).to({ x: 1, y: 1, z: 1 }, 900).start(); }
      ai.retargetT = 0; return { speed: 0, y: LOVE_HOVER_Y + a.hoverOff };
    };
    if (!h || h.who !== a) { ai.state = 'wander'; ai.retargetT = 0; return { speed: 0, y: LOVE_HOVER_Y + a.hoverOff }; }
    const dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz), low = 1.9;
    h.t += dt;
    if (h.hug) {
      h.hugT += dt; a.heading = Math.atan2(dx, dz);
      if (h.hugT > 4.5 && !isLoveAssimilating) return done();
      return { speed: 0, y: low };
    }
    if (S.phase !== 'wait') return done();                 // 別隻愛先抱到了
    if (h.t > 90) { a.mendRest = S.time + 40; return done(); }   // 飛太久到不了：換一隻
    loveEnergy = Math.max(0, loveEnergy - LOVE_DRAIN_PER_SEC * dt);
    if (Math.hypot(p.x - h.x, p.z - h.z) > 0.6) { h.x = p.x; h.z = p.z; h.stuck = 0; } else h.stuck += dt;
    const near = h.spot ? Math.hypot(h.spot.x - p.x, h.spot.z - p.z) < 0.8 : d < CFG.HUG;
    if (d < CFG.REACH - 0.3) h.close = (h.close || 0) + dt;
    if (h.t > 30) h.spot = null;                           // 繞太久了：不挑角度，直接飛向紙
    if (near || (d < CFG.REACH - 0.3 && (h.stuck > 2.5 || h.close > 6))) {   // 紙散在窄的地方，愛擠不進去：就從旁邊抱
      a.heading = Math.atan2(dx, dz);
      if (Math.abs(loveBaseY - low - Nav.groundY(p.x, p.z)) < 0.6 && !isLoveAssimilating) { h.hug = true; triggerLoveAssimilate(); }   // 愛原本的光之擁抱，會用掉牠自己的光
      return { speed: 0, y: low };
    }
    if (h.stuck > 3 && !(h.push > 0)) { h.push = 6; h.find = 0; }   // 貼在門柱、牆角上動不了：先回到路中間，再沿著路慢慢走出來
    h.push = (h.push || 0) - dt; h.find -= dt;
    if (h.find <= 0) { h.find = 3; if (h.t < 30 && (d > 6 || !h.spot)) h.spot = hugSpot(p); const to = h.spot || pos, pts = Nav.path(1.9, { x: p.x, z: p.z }, to, (x, z) => Bond.inRange(x, z, 1.5)) || Nav.path(1.9, { x: p.x, z: p.z }, to); h.path = pts ? pts.slice(h.push > 0 ? 0 : 1) : []; }
    while (h.path.length && Math.hypot(h.path[0].x - p.x, h.path[0].z - p.z) < (h.push > 0 ? 0.4 : 1.5)) h.path.shift();
    const g = h.path[0] || h.spot || pos, gd = Math.hypot(g.x - p.x, g.z - p.z) || 1;
    if (h.push > 0) { const s = Math.min(gd, 2 * dt); p.x += (g.x - p.x) / gd * s; p.z += (g.z - p.z) / gd * s; a.heading = Math.atan2(g.x - p.x, g.z - p.z); return { speed: 0, y: d < 12 ? low : LOVE_HOVER_Y + a.hoverOff }; }
    ai.target.set(g.x, 0, g.z);
    return { speed: LOVE_RESCUE_SPEED * clamp((d - 1.6) / 4, 0.25, 1), y: d < 12 ? low : LOVE_HOVER_Y + a.hoverOff };
  }
  // 有一隻愛張開翅膀抱下去了（自己飛來的、或使用者按「光之抱擁」的都算）
  // 今天救不救得回來：前兩次一定可以，之後越來越難
  const lost = () => S.saved >= CFG.SURE && Math.random() < Math.min(0.9, CFG.LOSE[0] + CFG.LOSE[1] * (S.saved - CFG.SURE));
  const stain = () => Math.min(9, S.saved * CFG.STAIN);
  function embraced(a) {
    if (S.phase !== 'wait' || !a || !a.group || Math.hypot(a.group.position.x - pos.x, a.group.position.z - pos.z) > CFG.REACH) return;
    S.glow = 0; S.wait = 1; S.goal = null; S.relic = null; S.spot = null; S.path = [];
    RecallVoice.open();
    if (lost()) { go('fail'); note('fail', 5, ['愛抱住了散落的紙。紙飄起來一點，又落了下去', '愛抱了很久。這一次，紙沒有再揉回來']); return; }
    S.saved++; go('gather');
    note('gather', 5, ['愛抱住散落的紙。紙一張一張飄起來，揉回原本那一團', '愛的光照在紙上，泛黃退掉了一些，但沒有全部退掉。還是原來那一隻']);
  }

  // ---------- 救不回來之後 ----------
  function leave() {                                       // 把散落的紙原樣留在地上（合成一個不會動的零件），本體收起來
    const P = [], C = [], I = [], v = new THREE.Vector3();
    for (const p of pages) {
      const g = p.mesh.geometry, A = g.attributes.position, K = g.attributes.color, base = P.length / 3, col = p.mesh.material.color;
      p.mesh.updateMatrix();
      for (let i = 0; i < A.count; i++) { v.fromBufferAttribute(A, i).applyMatrix4(p.mesh.matrix); P.push(v.x, v.y, v.z); C.push(K.getX(i) * col.r, K.getY(i) * col.g, K.getZ(i) * col.b); }
      for (let i = 0; i < g.index.count; i++) I.push(g.index.getX(i) + base);
    }
    const g = new THREE.BufferGeometry(); g.setIndex(I);
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, paper()); m.position.set(pos.x, S.y, pos.z); m.name = 'recallRemains'; scene.add(m); remains.push(m); tint(m.material, 0, 0);
  }
  function born() {                                        // 30 秒後，別的地方：另一隻，全新的白紙，不認識以前的事
    let q = null; for (let i = 0; i < 12 && !q; i++) { const c = Nav.spot(CFG.R, 'city', 2.6); if (c && loveCan(c.x, c.z) && reach(c)) q = c; }
    if (!q) { S.wait = S.t + 5; return; }
    pos.x = S.lx = q.x; pos.z = S.lz = q.z; S.y = 0; S.count = 0; S.saved = 0; S.glow = 0; S.open = 0.25; S.goal = S.relic = S.spot = null; S.path = [];
    shape(); stuff(); pages.forEach((p) => { p.on = true; p.k = 1; p.fly = null; p.ghost = false; reset(p); lay(p, 2.8); });
    group.visible = true; go('born'); RecallVoice.open();
    note('born', 5, ['另一處廢墟旁，幾張白紙自己揉成了一團。牠是新的，不認識以前那一隻', '沒過多久，住宅區又有了一團白紙。牠不知道地上那些黃掉的紙是誰']);
  }

  // ---------- 走去深山找虛無 ----------
  const GATE = { x: 104, z: 0 };                           // 大街往東出城的地方，再過去接山路
  function journey(back) {
    const road = Nature.trail().map((p) => ({ x: p.x, z: p.z, y: p.y }));
    if (back) {
      let home = null; for (let i = 0; i < 10 && !home; i++) { const c = Nav.spot(CFG.R, 'city', 2.6); if (c && loveCan(c.x, c.z) && reach(c)) home = Nav.path(CFG.R, GATE, c); }
      S.path = road.reverse().concat(home || [{ x: 60, z: 0 }]);
    } else {
      const out = Nav.path(CFG.R, pos, GATE); if (!out) return false;
      S.path = out.slice(1).concat(road);
    }
    S.relic = S.goal = S.spot = null; S.back = back; S.far0 = S.time; go('trip');
    if (back) note('home', 5, ['懷念又開始揉自己的紙了。牠離開虛無，慢慢滾回住宅區', '安靜結束了。懷念想起還有東西沒想完，往回走']);
    else note('trip', 5, ['懷念沒有停下來回想。牠離開住宅區，往東邊的山裡滾去', '一團皺紙沿著大街往東，越滾越遠']);
    return true;
  }
  let gap = null;
  function rollOn(dt) {                                    // 照著路一直滾，回傳現在多快；斷橋那一段被風托著飄過去
    while (S.path.length && Math.hypot(S.path[0].x - pos.x, S.path[0].z - pos.z) < 0.6) S.path.shift();
    if (!S.path.length) return 0;
    gap = gap || Nature.gap();
    const g = S.path[0], ang = Math.atan2(g.x - pos.x, g.z - pos.z), off = Math.atan2(Math.sin(ang - S.yaw), Math.cos(ang - S.yaw)), wind = pos.x > gap.x0 && pos.x < gap.x1;
    S.yaw += clamp(off, -2.4 * dt, 2.4 * dt);
    const was = S.beat; S.beat = (S.beat + dt / (wind ? 3 : 0.8)) % 1; if (S.beat < was && !wind) RecallVoice.roll();
    const v = wind ? 3.6 : CFG.TRIP * (0.55 + 0.9 * Math.pow(Math.sin(Math.PI * S.beat), 2)) * Math.max(0.15, Math.cos(off)), s = Math.min(Math.hypot(g.x - pos.x, g.z - pos.z), v * dt);
    pos.x += Math.sin(ang) * s; pos.z += Math.cos(ang) * s;
    let y = pos.x < 108 ? Nav.groundY(pos.x, pos.z) : roadY();
    if (wind) { const u = (pos.x - gap.x0) / (gap.x1 - gap.x0); y = lerpY(gap.x0) * (1 - u) + lerpY(gap.x1) * u + 3.4 * Math.sin(Math.PI * u) + 0.25 * Math.sin(S.time * 2.3) * Math.sin(Math.PI * u); note('wind', 30, ['橋斷了。風把懷念托起來，輕輕飄過河面', '懷念從斷橋的邊緣飄了出去，落在對岸']); }
    S.y += (y - S.y) * (1 - Math.exp(-10 * dt));
    return v;
  }
  let trail = null;
  function roadY() {                                       // 腳下這段山路多高
    trail = trail || Nature.trail(); let b = 0, bd = 1e9;
    for (let i = 0; i < trail.length - 1; i++) {
      const p = trail[i], q = trail[i + 1], dx = q.x - p.x, dz = q.z - p.z, t = clamp(((pos.x - p.x) * dx + (pos.z - p.z) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(pos.x - p.x - dx * t, pos.z - p.z - dz * t);
      if (d < bd) { bd = d; b = p.y + (q.y - p.y) * t; }
    }
    return b;
  }
  function lerpY(x) { trail = trail || Nature.trail(); return trail.reduce((a, p) => (Math.abs(p.x - x) < Math.abs(a.x - x) ? p : a)).y; }

  function fall() {                                        // 鬆開，紙散一地
    alive().forEach((p) => { p.k = 0; }); pages.forEach((p) => { if (!p.on) { p.on = true; p.ghost = true; p.k = 0; } lay(p, 2.8); p.fly = 'fall'; }); go('scatter'); RecallVoice.open(); note('scatter', 5, ['懷念停了一會兒，忽然鬆開，皺紙散了一地。牠忘了自己是誰', '最後一張紙也鬆開了，懷念散落在牠最後想起的東西旁邊']);
  }
  // 標本檔案下方的指令
  function command(k) {
    if (S.phase !== 'walk') return;                        // 正在回想、散落、重聚：等牠做完
    if (k === 'remember') { S.path = []; S.relic = null; S.goal = null; go('look'); }
    else if (k === 'crumple') { alive().forEach((p) => crumple(p)); RecallVoice.open(); }
    else if (k === 'journey') journey(false);
    else if (k === 'scatter') fall();
  }
  // 標本檔案的即時狀態
  const DOING = { walk: () => (S.relic ? '翻滾著，往一件還在的東西靠近' : S.path.length ? '慢慢翻滾，找下一個地方' : '停著，紙偶爾自己折一下'), look: () => '停了下來，好像想起什麼', recall: () => '正在回想，紙越揉越快', place: () => '一張紙飄了出去', glad: () => '很滿意，沒發現哪裡不對', scatter: () => '鬆開了，散落一地', wait: () => (S.help ? '散落一地，有一隻愛正飛過來' : '散落一地，等愛發現'), gather: () => '被愛抱著，重新揉回紙團', fail: () => '愛抱著牠，但紙沒有揉回來', gone: () => '救不回來了，紙留在原地', born: () => '另一隻新的懷念，正揉成一團',
    trip: () => (S.y > 1 && gap && pos.x > gap.x0 && pos.x < gap.x1 ? '被風托著，飄過斷橋' : S.back ? '從深山回來，往住宅區滾' : '離開住宅區，往深山滾去'), still: () => '在虛無身邊，安靜下來' };
  let hudT = 0;
  function hud() {
    const n = ['scatter', 'wait', 'fail', 'gone'].includes(S.phase) ? 0 : pages.filter((p) => p.on && p.k < 0.5).length, bar = document.getElementById('recall-paper-bar');
    document.getElementById('recall-state-text').textContent = DOING[S.phase]();
    document.getElementById('recall-paper-text').textContent = `${n}／${CFG.PAGES} 張`;
    document.getElementById('recall-saved-text').textContent = S.saved ? `${S.saved} 次` : '還沒有';
    bar.style.width = n / CFG.PAGES * 100 + '%'; bar.className = 'pixel-bar-fill' + (n <= 3 ? ' low' : n <= 7 ? ' mid' : '');
    document.querySelectorAll('#recall-actions .action-btn').forEach((b) => { b.disabled = S.phase !== 'walk'; });
  }

  function step(dt) {
    S.t += dt;
    if (S.help && (!fit(S.help.who) || S.help.who.ai.state !== 'mend')) S.help = null;   // 飛來的愛半路累倒、消散了：再找別隻
    let want = 0.3, wantGlow = 0.05, lean = 0, speed = 0;
    if (S.phase === 'walk') {
      while (S.path.length && Math.hypot(S.path[0].x - pos.x, S.path[0].z - pos.z) < 0.5) S.path.shift();
      if (S.relic && !free(S.relic)) { S.relic = null; S.path = []; S.wait = 2; }                  // 走到一半，被吃掉了
      else if (S.relic && Math.hypot(S.relic.position.x - pos.x, S.relic.position.z - pos.z) < 2.6) { S.path = []; go('look'); }
      else if (!S.path.length) { if (S.goal) go('look'); else if ((S.wait -= dt) <= 0) { S.wait = 1.5; S.goal = plan(); } }
      if (S.phase === 'walk' && S.path.length) {
        const g = S.path[0], ang = Math.atan2(g.x - pos.x, g.z - pos.z), off = Math.atan2(Math.sin(ang - S.yaw), Math.cos(ang - S.yaw));
        S.yaw += clamp(off, -1.6 * dt, 1.6 * dt);
        const was = S.beat; S.beat = (S.beat + dt / 1.15) % 1; if (S.beat < was) RecallVoice.roll();                                                         // 倒過去一面、停一下，再倒下一面
        speed = CFG.SPEED * (0.35 + 1.3 * Math.pow(Math.sin(Math.PI * S.beat), 2)) * Math.max(0.1, Math.cos(off));
       
        const nx = pos.x + Math.sin(ang) * speed * dt, nz = pos.z + Math.cos(ang) * speed * dt;
        pos.x = nx; pos.z = nz;
        if (Math.hypot(pos.x - S.lx, pos.z - S.lz) > 1) { S.lx = pos.x; S.lz = pos.z; S.still = 0; } else if ((S.still += dt) > 8) { S.path = []; S.goal = null; S.still = 0; }
      }
    } else if (S.phase === 'look') {
      if (S.t < dt * 1.5) S.spot = S.relic ? { x: S.relic.position.x, z: S.relic.position.z } : openSpot();
      want = 0.3 + 0.7 * smooth(S.t / 2.2); wantGlow = 0.2;
      if (S.t > 2.6) { go('recall'); note('recall', 45, ['懷念停在廢墟旁，身上的紙不停地揉，越揉越快', '一團皺紙從縫隙裡亮了起來。牠又想起了什麼']); }
    } else if (S.phase === 'recall') {
      want = 1; wantGlow = 1;
      if (S.t > 3.2) {
        const p = alive().pop(); S.sent = p;
        p.k = 0; p.p1.set(S.spot.x - pos.x, 0.1, S.spot.z - pos.z); p.q1.setFromAxisAngle(core.set(0, 1, 0), rand(0, TAU)); p.fly = 'send';
        go('place'); RecallVoice.open();
      }
    } else if (S.phase === 'place') {
      want = 1; wantGlow = 0.9; lean = 0.6;
      if (S.sent) S.sent.k = Math.min(1, S.t / 2.4);
      if (S.t > 2.4 && S.sent) {
        S.sent.on = false; S.sent.fly = null; S.sent = null; S.count++;
        // 還清醒的時候做得比較完整；身上的紙越少，做出來的越殘破、錯得越多
        const old = S.relic && free(S.relic) ? S.relic : null, k = S.count / CFG.PAGES;
        let r = old;
        if (old) { const u = old.userData; Relic.make(old, u.kind, { wear: Math.min(1, (u.wear || 0.5) + 0.12), wrong: Math.min(1, (u.wrong || 0) + 0.3), fresh: true }); Relic.rise(old); }
        else r = Ecology.recallAt(S.spot.x, S.spot.z, { wear: clamp(0.35 + 0.5 * k + rand(-0.1, 0.1), 0.3, 1), wrong: k, fresh: true });
        if (r) {
          r.userData.fresh = clock.getElapsedTime(); RecallVoice.land();
          note(old ? 'redo' : 'made', 30, old ? ['懷念把還在的東西又想了一遍。形狀和顏色都不太一樣了，牠沒有發現', '同一件東西，牠每次想起來都有點不同。牠看起來很滿意']
            : k > 0.55 ? ['地上又冒出一件東西，好像是兩樣東西混在一起。懷念看起來很滿意', '懷念留下的東西越來越破，已經認不太出來原本是什麼'] : ['一張皺紙攤開、落到地上，紙底下鼓起一件缺了角的舊東西', '懷念又想起了什麼。地上多了一件人類的東西，像剛出土']);
        }
        S.relic = null; alive().forEach(recopy);
        go('glad');
      }
    } else if (S.phase === 'glad') {
      want = 0.5; wantGlow = 0.45 * (1 - S.t / 4); lean = 0.5 + 0.5 * Math.sin(S.t * 4.2) * (S.t < 3 ? 1 : 0);   // 點點頭
      if (S.t > 4) {
        S.goal = null;
        if (alive().length > 2 && S.time - S.far0 > CFG.JOURNEY[0] && Math.random() < CFG.JOURNEY[1] && journey(false)) return;
        else if (alive().length > 1) { S.wait = Ecology.missing() > 4 ? 0.3 : rand(1, 6); go('walk'); if (S.count > 7) note('thin', 90, ['懷念只剩幾張紙了，露出裡面塞得緊緊的紙芯', '懷念身上的紙又黃又皺，越滾越小。牠還在想下一件']); }
        else fall();
      }
    } else if (S.phase === 'scatter') {
      want = 1;
      pages.forEach((p) => { p.k = smooth((S.t - p.i * 0.12) / 2.2); });
      if (S.t > 4) { go('wait'); S.look = CFG.NOTICE; pages.forEach((p) => { p.ghost = false; p.fly = null; p.k = 1; }); }
    } else if (S.phase === 'wait') {                       // 紙留在原地，不消失也不自己聚起來，等愛來抱
      wantGlow = 0;
      if (!S.help && (S.look -= dt) <= 0) { S.look = 0.5; callLove(); }
    } else if (S.phase === 'gather') {
      want = 0.7; wantGlow = 0.6;
      pages.forEach((p) => { p.k = 1 - smooth((S.t - 0.5 - p.i * 0.1) / 1.5); p.age = Math.max(Math.min(p.age, stain()), p.age - dt * 4); });   // 翅膀合起來的時候，紙一張張飄回來，泛黃退掉一些，但留下被救過的痕跡
      S.count = Math.max(0, S.count - dt * 4);
      if (S.t > 4.5) { S.count = 0; pages.forEach((p) => { p.age = stain(); }); go('walk'); }
    } else if (S.phase === 'fail') {                       // 飄起來一點，又落回去
      wantGlow = S.t < 2 ? 0.25 : 0;
      pages.forEach((p) => { p.k = 1 - 0.3 * Math.pow(Math.sin(Math.PI * clamp((S.t - 0.4 - p.i * 0.08) / 2.6, 0, 1)), 2); });
      if (S.t > 6) { pages.forEach((p) => { p.k = 1; }); S.wait = rand(CFG.GONE[0], CFG.GONE[1]); S.left = false; go('gone'); }
    } else if (S.phase === 'gone') { if (S.left && S.t > S.wait) born(); return; }
    else if (S.phase === 'born') {
      want = 0.7; wantGlow = 0.4;
      pages.forEach((p) => { p.k = 1 - smooth((S.t - 1.5 - p.i * 0.18) / 2); });
      if (S.t > 6) { S.wait = 1; S.far0 = S.time; go('walk'); }
    } else if (S.phase === 'trip') {
      speed = rollOn(dt);
      if (!S.path.length) { if (S.back) { S.y = 0; S.wait = 1; S.goal = null; go('walk'); } else { S.stay = rand(CFG.STILL[0], CFG.STILL[1]); go('still'); View.frame(Recall, Nature.BASIN.x, Nature.BASIN.z, 24, 0.2); note('still', 5, ['懷念停在虛無身邊。牠的紙不再折了', '虛無沒有看牠。懷念第一次安靜下來，什麼都沒有想']); } }
    } else if (S.phase === 'still') {                      // 平靜：不揉、不回想、不消耗，只跟著虛無慢慢呼吸
      want = 0.12 + 0.1 * Math.sin(S.time * 0.7); wantGlow = 0;
      if (S.t > S.stay) journey(true);
    }
    if (S.spot && (S.phase === 'look' || S.phase === 'place' || S.phase === 'glad')) { const a = Math.atan2(S.spot.x - pos.x, S.spot.z - pos.z); if (Math.hypot(S.spot.x - pos.x, S.spot.z - pos.z) > 0.3) S.yaw += Math.atan2(Math.sin(a - S.yaw), Math.cos(a - S.yaw)) * Math.min(1, dt * 1.5); }
    const e = (r) => 1 - Math.exp(-r * dt);
    S.v = speed; S.open += (want - S.open) * e(1.8); S.glow += (wantGlow - S.glow) * e(2); S.lean += (lean - S.lean) * e(4);
  }
  // 不和罪疊在一起：牠很輕，被擠到旁邊
  function giveWay(dt) {
    if (['wait', 'scatter', 'gather', 'fail', 'gone', 'born', 'still'].includes(S.phase) || pos.x > 90) return;
    for (const k in sinCreatures) {
      const b = sinCreatures[k].group.userData.basePos; if (b.y > 6) continue;
      const dx = pos.x - b.x - SINS_ORIGIN.x, dz = pos.z - b.z - SINS_ORIGIN.z, d = Math.hypot(dx, dz) || 0.01, r = SINS_MOVE[k].r * 0.8 + CFG.R;
      if (d < r) { const s = Math.min(1, dt * 4) * (r - d), nx = pos.x + dx / d * s, nz = pos.z + dz / d * s; if (Nav.clearAt(CFG.R, nx, nz) >= CFG.R) { pos.x = nx; pos.z = nz; } }
    }
  }

  const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _p = new THREE.Vector3(), _ax = new THREE.Vector3();
  function draw(dt) {
    group.position.set(pos.x, S.y, pos.z);
    const n = alive().filter((p) => p.fly !== 'send' && !p.ghost).length;
    const size = CFG.SIZE * (0.62 + 0.38 * n / CFG.PAGES) * (1 + 0.16 * S.open + 0.035 * S.glow * Math.sin(S.time * 7));   // 紙少了就縮小；回想時鼓起來
    // 翻滾：不規則的東西沒辦法順順地滾，一個面一個面地倒過去
    _ax.set(Math.cos(S.yaw), 0, -Math.sin(S.yaw));
    turn.premultiply(_r.setFromAxisAngle(_ax, S.v * dt / (size * 0.85) + S.glow * 0.25 * dt)).normalize();
    _q.setFromAxisAngle(_ax, 0.3 * S.lean).multiply(turn);
    // 揉捏
    const hurry = 1 + 9 * S.glow;
    for (const p of pages) {
      if (!p.on) continue;
      if (p.m < 1) { p.m = Math.min(1, p.m + dt / 0.32); const e = 1 - Math.pow(1 - p.m, 3); for (let i = 0; i < p.cur.length; i++) p.cur[i] = p.from[i] + (p.to[i] - p.from[i]) * e; }
      else if (p.k === 0 && S.phase !== 'still' && (p.next -= dt * hurry) <= 0) { p.next = rand(2, 7); crumple(p); RecallVoice.fold(S.glow); }
    }
    if (!Batch.seen(core.set(pos.x, S.y + 1, pos.z), 7) && S.phase !== 'gone') return;   // 鏡頭外：照常生活，但身體不用重算
    // 貼著地：找身體現在最低的地方
    let low = 0;
    for (const p of pages) if (p.on && p.k === 0) for (let i = p.i % 4; i < NV; i += 4) { _p.set(p.cur[i * 3], p.cur[i * 3 + 1], p.cur[i * 3 + 2]).applyQuaternion(_q); if (_p.y < low) low = _p.y; }
    const HP = heart.geometry.attributes.position.array;
    for (let i = 0; i < HP.length; i += 27) { _p.set(HP[i], HP[i + 1], HP[i + 2]).applyQuaternion(_q); if (_p.y < low) low = _p.y; }
    if (low < 0) bodyY += (-low * size * 0.93 + 0.04 - bodyY) * Math.min(1, dt * 14);
    core.set(0, bodyY, 0);
    for (const p of pages) {
      p.mesh.visible = p.on; if (!p.on) continue;
      const k = p.k, e = smooth(k), air = Math.sin(Math.PI * k), G = p.mesh.geometry.attributes;
      if (k !== p.drawn || p.m < 1 || p.dirty) {                    // 紙有在動才重算；只是翻滾、鼓起來的話，整張轉一轉、放大就好
      if (k > 0) for (let i = 0; i < mid.length; i++) mid[i] = p.cur[i] * size * (1 - e) + p.flat[i] * e;   // 飄出去時一邊攤開
      else for (let i = 0; i < mid.length; i++) mid[i] = p.cur[i];
      thicken(G.position.array, k > 0 ? CFG.THICK : CFG.THICK / size);
      G.position.needsUpdate = true;
      p.drawn = k; p.dirty = p.m < 1;                           // 停下來之後再算最後一次
      }
      p.mesh.position.lerpVectors(core, p.p1, e); p.mesh.position.y += air * (p.fly === 'send' ? 1.1 : 0.5);
      p.mesh.position.x += Math.sin(S.time * 3 + p.spin) * 0.18 * air;
      p.mesh.quaternion.copy(_q).slerp(p.q1, e);
      p.mesh.scale.setScalar(p.fly === 'send' ? 1 - 0.7 * smooth((k - 0.75) / 0.25) : k > 0 ? 1 : size);
      p.mesh.castShadow = k < 0.6;                         // 平躺時不投影子，不然會和地面疊出條紋
      const m = p.mesh.material;
      m.opacity = p.ghost ? k : S.phase === 'born' ? smooth(S.t / 1.5) : 1; m.transparent = m.opacity < 1;   // 實心：平常完全不透明，只有散落時多出來的那幾張會淡入
      tint(m, p.age, S.glow);
    }
    // 紙芯：散開時跟著鬆掉，聚起來時再塞滿；回想時從裡面亮起來
    const full = S.phase === 'scatter' ? 1 - smooth(S.t / 1.8) : ['wait', 'fail', 'gone'].includes(S.phase) ? 0 : S.phase === 'born' ? smooth((S.t - 2) / 2.5) : S.phase === 'gather' ? smooth((S.t - 0.8) / 2.2) : 1;
    heart.visible = full > 0.02; heart.position.copy(core); heart.quaternion.copy(_q); heart.scale.setScalar(Math.max(0.01, size * full));
    tint(heart.material, S.count + stain(), S.glow * 1.5);
    if (S.phase === 'gone' && !S.left) { S.left = true; leave(); group.visible = false; }
  }

  function init() {
    group = new THREE.Group(); scene.add(group);
    shape();
    for (let i = 0; i < CFG.PAGES; i++) { const p = makePage(i); reset(p); pages.push(p); }
    const hg = new THREE.IcosahedronGeometry(1, 5); hg.userData.dir = hg.attributes.position.array.slice(); hg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(hg.attributes.position.count * 3).fill(1), 3));
    heart = new THREE.Mesh(hg, paper()); heart.castShadow = true; heart.frustumCulled = false; group.add(heart); stuff();
    hit = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 1.1; hit.userData.recall = true; group.add(hit);
    let q = null; for (let i = 0; i < 6 && !q; i++) { const c = Nav.spot(CFG.R, 'city', 2.6); if (c && Math.hypot(c.x, c.z) < 38) q = c; }
    q = q || Nav.spot(CFG.R, 'city') || { x: 0, z: 10 };
    pos.x = S.lx = q.x; pos.z = S.lz = q.z; S.wait = 1;
    group.position.set(pos.x, 0, pos.z);
  }
  function update(dt) {
    if (!group || dt <= 0) return;
    dt = Math.min(dt, 0.1); S.time += dt;
    step(dt); giveWay(dt); if (group.visible) draw(dt);
    for (const m of remains) tint(m.material, 0, 0);       // 留在地上的紙：日夜的明暗一樣跟著變
    if (currentSpecies === 'recall' && (hudT -= dt) <= 0) { hudT = 0.3; hud(); }
  }
  return { journey, remains, init, update, hud, command, tickLove, embraced, reach, pos, CFG, state: S, get group() { return group; }, get hit() { return hit; }, get pages() { return pages; } };
})();
