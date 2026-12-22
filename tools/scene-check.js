// 場景體檢：node tools/scene-check.js <站> [選項]
//   例：node tools/scene-check.js m5-habitat
//   --only flicker,clip,perf   只跑其中幾項（程式錯誤一定會檢查）
//   --minutes 2                生物快轉幾分鐘（預設 2；新行為或收尾時用 10）
//   --seed 1                   亂數種子（同一個種子 → 場景和行為大致可重現；換種子可多測幾種情況）
//   --step 0.5                 重疊檢查的取樣間距（公尺，越小越細也越慢）
//   --save                     把這次的效能數字存成比較基準
//   --selftest                 故意放進兩片重疊的平面、把一隻生物塞進建築 → 工具必須抓得到，用來確認工具本身沒壞
//
// 檢查四件事：
//   1. 閃爍：逐個三角形找「同方向、幾乎同高度」的重疊面（合併過的網格也掃得到），再微移鏡頭實拍確認
//   2. 穿模：快轉時間，看生物的身體中心有沒有進到登記過的障礙物裡；順便抓卡住不動、座標壞掉
//   3. 效能：每幀時間、繪製次數、三角形數，跟基準比
//   4. 程式錯誤：console error、未捕捉的例外、載不到的檔案
// 自己開伺服器（隨機埠）和獨立的無頭 Chrome，不碰使用者的伺服器與瀏覽器。有 ❌ 時結束代碼是 1。
const fs = require('fs');
const http = require('http');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASELINE = path.join(ROOT, '.claude', 'skills', 'scene-check', 'baseline.json');
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i < 0 ? def : argv[i + 1]; };
const has = (name) => argv.includes('--' + name);
const station = (argv[0] || '').replace(/[\\/]+$/, '');
if (!station || station.startsWith('--') || !fs.existsSync(path.join(ROOT, station, 'index.html'))) {
  console.error('用法: node tools/scene-check.js <站，例如 m5-habitat> [--only flicker,clip,perf] [--minutes 2] [--seed 1] [--step 0.5] [--save] [--selftest]');
  process.exit(2);
}
const only = opt('only', 'flicker,clip,perf').split(',');
const minutes = +opt('minutes', 2), seed = +opt('seed', 1), step = +opt('step', 0.5);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- 靜態伺服器 ----------------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
function startServer() {
  const server = http.createServer((req, res) => {
    let f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (f.endsWith(path.sep)) f = path.join(f, 'index.html');
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}

// ---------------- 載入網頁前先裝好：固定亂數＋可接管的時間 ----------------
function installHooks(seedValue) {
  let s = seedValue >>> 0;
  Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const realNow = performance.now.bind(performance), realRaf = requestAnimationFrame.bind(window);
  const realSet = window.setTimeout.bind(window), realClear = window.clearTimeout.bind(window);
  const sc = window.__sc = { manual: false, now: 0, raf: [], timers: new Map(), id: 1e9 };
  performance.now = () => (sc.manual ? sc.now : realNow());
  window.requestAnimationFrame = (cb) => (sc.manual ? sc.raf.push(cb) : realRaf((t) => { if (sc.manual) sc.raf.push(cb); else cb(t); }));
  window.setTimeout = (cb, ms, ...a) => {
    if (!sc.manual || typeof cb !== 'function') return realSet(cb, ms, ...a);
    sc.timers.set(++sc.id, { at: sc.now + (+ms || 0), cb: () => cb(...a) });
    return sc.id;
  };
  window.clearTimeout = (id) => { if (!sc.timers.delete(id)) realClear(id); };
  sc.takeOver = () => { sc.now = realNow(); sc.manual = true; };   // 從這裡開始時間由工具推進
  sc.tick = (ms) => {
    sc.now += ms;
    for (const [id, t] of [...sc.timers]) if (t.at <= sc.now) { sc.timers.delete(id); t.cb(); }
    const q = sc.raf; sc.raf = [];
    for (const cb of q) cb(sc.now);
  };
}

// ---------------- 1. 閃爍（在網頁裡執行） ----------------
function pageFlicker(STEP, selftest) {
  const GAP = 0.006;       // 高度差小於這個就可能閃
  const COVER = 0.3;       // 上面這個距離內有不透明面蓋住 → 看不到，不算
  const OFF = 0.137;       // 取樣點避開整數座標（邊緣常落在整數上）
  if (selftest) {
    for (const color of [0xff0000, 0x0000ff]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ color }));
      m.rotation.x = -Math.PI / 2; m.rotation.z = color ? 0.0001 * (color & 1) : 0; m.position.set(0, 60, 0); m.name = 'SELFTEST'; scene.add(m);
    }
  }
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverseVisible((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.geometry.attributes.position) return;
    meshes.push(o);
  });
  const AX = [[1, 2], [2, 0], [0, 1]];           // 法線軸 x/y/z 時，平面上的兩個座標軸
  const cells = [0, 1, 2, 3, 4, 5].map(() => new Map());
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
  const mats = [];                               // [mesh, material]
  meshes.forEach((o) => {
    const g = o.geometry, pos = g.attributes.position, idx = g.index;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const total = idx ? idx.count : pos.count;
    const groups = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    const flip = o.matrixWorld.determinant() < 0 ? -1 : 1;
    for (const gr of groups) {
      const mat = list[gr.materialIndex || 0];
      if (!mat || !mat.visible || mat.opacity < 0.02 || mat.depthTest === false) continue;
      const mi = mats.push([o, mat]) - 1;
      const end = Math.min(total, gr.start + gr.count);
      for (let i = gr.start; i + 2 < end; i += 3) {
        const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
        a.fromBufferAttribute(pos, ia).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(pos, ib).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(pos, ic).applyMatrix4(o.matrixWorld);
        n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
        const len = n.length(); if (len < 1e-8) continue;
        n.multiplyScalar(flip / len);
        const ax = Math.abs(n.x) > 0.9999 ? 0 : Math.abs(n.y) > 0.9999 ? 1 : Math.abs(n.z) > 0.9999 ? 2 : -1;
        if (ax < 0) continue;                    // 斜面不查
        const [U, V] = AX[ax];
        const A = a.toArray(), B = b.toArray(), C = c.toArray();
        const u0 = Math.ceil((Math.min(A[U], B[U], C[U]) - OFF) / STEP), u1 = Math.floor((Math.max(A[U], B[U], C[U]) - OFF) / STEP);
        const v0 = Math.ceil((Math.min(A[V], B[V], C[V]) - OFF) / STEP), v1 = Math.floor((Math.max(A[V], B[V], C[V]) - OFF) / STEP);
        if (u1 < u0 || v1 < v0 || u1 - u0 > 4000 || v1 - v0 > 4000) continue;
        const det = (B[V] - C[V]) * (A[U] - C[U]) + (C[U] - B[U]) * (A[V] - C[V]);
        if (Math.abs(det) < 1e-12) continue;
        const sign = n.getComponent(ax) > 0 ? 1 : 0;
        const dirs = mat.side === THREE.DoubleSide ? [0, 1] : [mat.side === THREE.BackSide ? 1 - sign : sign];
        for (let iu = u0; iu <= u1; iu++) for (let iv = v0; iv <= v1; iv++) {
          const pu = iu * STEP + OFF, pv = iv * STEP + OFF;
          const l1 = ((B[V] - C[V]) * (pu - C[U]) + (C[U] - B[U]) * (pv - C[V])) / det;
          const l2 = ((C[V] - A[V]) * (pu - C[U]) + (A[U] - C[U]) * (pv - C[V])) / det;
          if (l1 < 0 || l2 < 0 || l1 + l2 > 1) continue;
          const h = l1 * A[ax] + l2 * B[ax] + (1 - l1 - l2) * C[ax];
          const key = (iu + 50000) * 100000 + (iv + 50000);
          for (const d of dirs) {
            const m = cells[ax * 2 + d]; let l = m.get(key);
            if (!l) m.set(key, l = []);
            l.push(h, mi);
          }
        }
      }
    }
  });
  const plain = (m) => !m.map && !m.alphaMap && !m.vertexColors && m.color && !m.isShaderMaterial;
  const fights = (i, j) => {
    const [oa, ma] = mats[i], [ob, mb] = mats[j];
    if (plain(ma) && plain(mb) && !ma.transparent && !mb.transparent && ma.color.equals(mb.color)) return false;  // 同色不透明：看不出來
    const po = (m) => (m.polygonOffset ? m.polygonOffsetFactor * 1000 + m.polygonOffsetUnits : 0);
    if (po(ma) !== po(mb)) return false;                                   // 已用 polygonOffset 排好
    if (ma.transparent && mb.transparent && oa !== ob && oa.renderOrder !== ob.renderOrder) {
      const first = oa.renderOrder < ob.renderOrder ? ma : mb;
      if (!first.depthWrite) return false;                                 // 已固定先後順序
    }
    if (ma.transparent && mb.transparent && oa === ob && !ma.depthWrite) return false;   // 同一個網格內順序不會變
    return true;
  };
  const pairs = new Map();
  cells.forEach((map, di) => {
    const ax = di >> 1, dir = di & 1 ? 1 : -1, [U, V] = AX[ax];
    for (const [key, l] of map) {
      if (l.length < 4) continue;
      if (di === 2 && Math.min(...l.filter((_, k) => k % 2 === 0)) < 1.5) { for (let k = l.length - 2; k >= 0; k -= 2) if (l[k] < 1.5) l.splice(k, 2); if (l.length < 4) continue; }   // 離地 1.5 公尺內的底面：鏡頭到不了下面，不算
      const items = [];
      for (let k = 0; k < l.length; k += 2) items.push([l[k] * dir, l[k + 1]]);
      items.sort((p, q) => q[0] - p[0]);                                    // 最外面的在前
      let cover = Infinity;                                                 // 最近的不透明覆蓋面
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length && items[i][0] - items[j][0] < GAP; j++) {
          if (cover - items[i][0] < COVER && cover - items[i][0] >= GAP) break;
          const mi = items[i][1], mj = items[j][1];
          if (mi === mj && plain(mats[mi][1])) continue;
          if (!fights(mi, mj)) continue;
          const id = di + ':' + Math.min(mi, mj) + ':' + Math.max(mi, mj);
          let p = pairs.get(id);
          if (!p) { p = { n: 0, gap: 1, a: mi, b: mj, di, pts: [] }; pairs.set(id, p); }
          p.n++; p.gap = Math.min(p.gap, items[i][0] - items[j][0]);
          const w = [0, 0, 0];
          w[ax] = items[i][0] * dir; w[U] = (Math.floor(key / 100000) - 50000) * STEP + OFF; w[V] = (key % 100000 - 50000) * STEP + OFF;
          if (p.pts.length < 400) p.pts.push(w);
        }
        const im = mats[items[i][1]][1];
        if (!im.transparent) cover = items[i][0];
      }
    }
  });

  // 微移鏡頭實拍：真的在搶前後的地方，鏡頭動 1 公分就會有一大片像素變色
  const rt = new THREE.WebGLRenderTarget(240, 240), cam = new THREE.PerspectiveCamera(30, 1, camera.near, camera.far);
  const shadowAuto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
  const shoot = (p, eye) => {
    cam.position.set(...eye); cam.lookAt(p[0], p[1], p[2]); cam.updateMatrixWorld(true);
    renderer.setRenderTarget(rt); renderer.render(scene, cam);
    const buf = new Uint8Array(240 * 240 * 4); renderer.readRenderTargetPixels(rt, 0, 0, 240, 240, buf); return buf;
  };
  const wobble = (p, ax, dir) => {
    let worst = 0;
    for (const dist of [10, 40, 100]) {
      const eye = ax === 1 ? [p[0] + dist * 0.3, p[1] + dir * dist * 0.9, p[2] + dist * 0.3] : [0, 1, 2].map((k) => p[k] + (k === ax ? dir * dist * 0.9 : k === 1 ? dist * 0.25 : dist * 0.2));
      const base = shoot(p, eye);
      for (const d of [0.01, 0.023]) {
        const q = shoot(p, [eye[0] + d, eye[1] + d, eye[2]]);
        let cnt = 0;
        for (let k = 0; k < q.length; k += 4) if (Math.abs(q[k] - base[k]) + Math.abs(q[k + 1] - base[k + 1]) + Math.abs(q[k + 2] - base[k + 2]) > 30) cnt++;
        worst = Math.max(worst, cnt / (240 * 240));
      }
    }
    return worst;
  };
  // 對照組：把其中一片藏起來再拍一次，扣掉本來就有的鋸齒／細紋雜訊
  const changed = (p, ax, dir, i, j) => {
    const all = wobble(p, ax, dir), o = mats[j][0], layer = o.layers.mask;
    o.layers.mask = 0; const noise = wobble(p, ax, dir); o.layers.mask = layer;
    return all > 0.005 && all > noise * 2 ? all : 0;
  };
  const zone = (o) => {
    const named = [['愛・住宅區', typeof loveEnvGroup !== 'undefined' && loveEnvGroup], ['七大罪・工業區', typeof sinsEnvGroup !== 'undefined' && sinsEnvGroup], ['羞恥・競技場', typeof shameEnvGroup !== 'undefined' && shameEnvGroup], ['虛無', typeof voidEnvGroup !== 'undefined' && voidEnvGroup], ['交界（World）', typeof World !== 'undefined' && World.group]];
    for (let p = o; p; p = p.parent) for (const [k, g] of named) if (g && g === p) return k;
    return '生物或其他';
  };
  const desc = (i) => { const [o, m] = mats[i]; return `${zone(o)} ${o.name || o.geometry.type}${m.color ? ' #' + m.color.getHexString() : ''}${m.transparent ? '（半透明）' : ''}`; };
  const list = [...pairs.values()].filter((p) => p.n * STEP * STEP >= 0.5).sort((p, q) => q.n - p.n);
  const out = list.map((p, k) => {
    const pt = p.pts[p.pts.length >> 1], ax = p.di >> 1, dir = p.di & 1 ? 1 : -1;
    return { area: +(p.n * STEP * STEP).toFixed(1), gap: +p.gap.toFixed(4), face: ax === 1 ? (dir > 0 ? '地面' : '天花板') : '牆面', at: pt.map((v) => +v.toFixed(1)), a: desc(p.a), b: desc(p.b), ratio: k < 25 ? +changed(pt, ax, dir, p.a, p.b).toFixed(4) : null, selftest: mats[p.a][0].name === 'SELFTEST' };
  });
  renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = shadowAuto; rt.dispose();
  return { scanned: meshes.length, pairs: out };
}

// ---------------- 2. 穿模（在網頁裡執行；時間由工具推進） ----------------
function pageClipStart(species, selftest) {
  const merged = typeof SINS_ORIGIN !== 'undefined';       // m5 起：同一張大地圖
  const so = merged ? SINS_ORIGIN : { x: 0, z: 0 }, ho = typeof SHAME_ORIGIN !== 'undefined' ? SHAME_ORIGIN : { x: 0, z: 0 };
  const obs = [];
  if (typeof loveObstacles !== 'undefined') for (const o of loveObstacles) {
    const high = Math.max(o.hw, o.hd) > 3;
    obs.push({ z: 'love', x: o.x, zz: o.z, hw: o.hw, hd: o.hd, rough: o.arena, over: o.over, pit: o.top === -1, top: typeof loveTopOf === 'function' ? loveTopOf(o) : high ? (typeof LOVE_HOUSE_TOP !== 'undefined' ? LOVE_HOUSE_TOP : 99) : (typeof LOVE_LOW_TOP !== 'undefined' ? LOVE_LOW_TOP : 99) });
  }
  if (typeof sinsObstacles !== 'undefined') for (const o of sinsObstacles) obs.push({ z: 'sins', x: o.x + so.x, zz: o.z + so.z, hw: o.hw, hd: o.hd, top: 99 });
  if (typeof SHAME_COLUMN_OBSTACLES !== 'undefined') for (const o of SHAME_COLUMN_OBSTACLES) obs.push({ z: 'shame', x: o.x + ho.x, zz: o.z + ho.z, hw: 0.5, hd: 0.5, top: 99 });
  const list = () => {
    const r = [], on = (k) => merged ? species !== 'void' : species === k;
    if (on('love') && typeof loveAgents !== 'undefined') loveAgents.forEach((a, i) => { if (!a.dead && a.group) r.push({ id: '愛#' + (a.id !== undefined ? a.id : i), z: 'love', g: a.group, y: a.group.position.y }); });
    if (on('shame') && typeof shameAgents !== 'undefined') shameAgents.forEach((a, i) => r.push({ id: '羞恥#' + (i + 1), z: 'shame', g: a.group }));
    if (on('sins') && typeof sinCreatures !== 'undefined') for (const k in sinCreatures) r.push({ id: '七大罪・' + k, z: 'sins', g: sinCreatures[k].group });
    if (on('love') && typeof Recall !== 'undefined' && Recall.group) r.push({ id: '懷念', z: 'love', g: Recall.group });
    return r;
  };
  const st = window.__clip = { stat: {}, w: new THREE.Vector3(), steps: 0, rough: obs.some((o) => o.rough) };
  const render = renderer.render; renderer.render = () => {};      // 快轉時不用畫
  st.stop = () => { renderer.render = render; };
  st.sample = (dt) => {
    st.steps++;
    if (selftest && obs.length) { const f = list()[0]; if (f) { f.g.parent.updateMatrixWorld(true); const o = obs.find((q) => q.z === f.z) || obs[0]; const p = new THREE.Vector3(o.x, 1, o.zz); f.g.parent.worldToLocal(p); f.g.position.copy(p); } }
    for (const c of list()) {
      c.g.updateWorldMatrix(true, false); const p = st.w.setFromMatrixPosition(c.g.matrixWorld);
      const s = st.stat[c.id] || (st.stat[c.id] = { clip: 0, dist: 0, bad: 0, clear: 99, n: 0, eps: 0 });
      s.n++;
      if (!isFinite(p.x + p.y + p.z)) { s.bad++; continue; }
      if (s.px !== undefined) s.dist += Math.hypot(p.x - s.px, p.z - s.pz);
      s.px = p.x; s.pz = p.z;
      let inside = null;
      for (const o of obs) {
        if (!merged && o.z !== c.z) continue;
        if (o.z === 'shame' && c.z !== 'shame' && st.rough) continue;        // 斷柱沒記高度；有量過高度的格子時，別的生物改用格子判斷
        if (o.rough && c.z === 'shame') continue;                       // 1 公尺格子量的，太粗；羞恥有自己精確的柱子／樹清單
        if (o.pit ? c.z !== 'sins' || p.y > 7 : p.y > o.top) continue;   // 地下室的洞：飛的可以過，走路的不行
        if (o.over && p.y < 4.2) continue;                              // 拱門底下走得過去
        const dx = Math.abs(p.x - o.x) - o.hw, dz = Math.abs(p.z - o.zz) - o.hd;
        const d = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
        if (d < s.clear) s.clear = d;
        if (d < -0.02) inside = o;
      }
      if (inside) { s.clip += dt; if (!s.was) s.eps++; if (!s.at) s.at = { t: +(st.steps * dt).toFixed(0), pos: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], zone: inside.z }; }
      s.was = !!inside;
    }
  };
  return { obstacles: obs.length, creatures: list().length };
}

// ---------------- 3. 效能（在網頁裡執行） ----------------
async function pagePerf(ms) {
  const ts = []; let last = performance.now(); const t0 = last, calls = [], tris = [];
  await new Promise((res) => { const f = () => { const t = performance.now(); ts.push(t - last); last = t; calls.push(renderer.info.render.calls); tris.push(renderer.info.render.triangles); if (t - t0 < ms) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  ts.sort((x, y) => x - y);
  return { avg: +(ts.reduce((x, y) => x + y, 0) / ts.length).toFixed(1), p95: +ts[Math.floor(ts.length * 0.95)].toFixed(1), calls: Math.max(...calls), tris: Math.max(...tris) };
}

// ---------------- 主流程 ----------------
(async () => {
  const T0 = Date.now();
  const server = await startServer();
  const url = `http://127.0.0.1:${server.address().port}/${station}/index.html`;
  const label = { love: '愛', shame: '羞恥', sins: '七大罪', void: '虛無', recall: '懷念', null: '主畫面' };
  let fails = 0, warns = 0;
  const errors = new Map();
  const note = (m) => errors.set(m, (errors.get(m) || 0) + 1);

  // 每項檢查各開一個獨立瀏覽器，輸出先收著，跑完一次印出（平行跑也不會混在一起）
  async function task(run) {
    const t0 = Date.now(), lines = [], print = (m) => lines.push(m);
    const say = (mark, msg) => { if (mark === '❌') fails++; if (mark === '⚠️') warns++; print(`${mark} ${msg}`); };
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 300000, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--mute-audio', '--no-first-run', '--no-default-browser-check'] });
    try {
      const page = await browser.newPage();
      await page.setViewport({ width: 1440, height: 900 });
      page.on('pageerror', (e) => note('例外：' + String(e.stack || e.message || e).split('\n').slice(0, 2).join(' ')));
      page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) note('console：' + m.text().slice(0, 300)); });
      page.on('response', (r) => { if (r.status() >= 400 && !/favicon\.ico/.test(r.url())) note(`載不到（${r.status()}）：${r.url().replace(/^http:\/\/127\.0\.0\.1:\d+/, '')}`); });
      page.on('requestfailed', (r) => note(`載不到：${r.url().replace(/^http:\/\/127\.0\.0\.1:\d+/, '').slice(0, 200)}`));
      await page.evaluateOnNewDocument(installHooks, seed);
      const show = async (sp) => { if (sp) { await page.evaluate((s) => setSpecies(s), sp); await sleep(2500); } };
      let fresh = false;   // 剛載入、還沒用過的頁面不必再載一次
      const open = async (sp) => {
        if (fresh) { fresh = false; return show(sp); }
        await page.goto(url, { waitUntil: 'load', timeout: 40000 });
        await sleep(4000);   // 等 3D 模型與場景建好（頁面有長連線，不能等 networkidle）
        await show(sp);
      };
      await open(); fresh = true;
      const info = await page.evaluate(() => ({
        ok: typeof THREE !== 'undefined' && typeof scene !== 'undefined' && !!scene && typeof renderer !== 'undefined' && !!renderer,
        species: typeof setSpecies === 'function' ? ['love', 'shame', 'sins', 'void', 'recall'].filter((s) => new RegExp(`['"]${s}['"]`).test(setSpecies.toString() + document.body.innerHTML)) : [],
        merged: typeof inWorld === 'function',
      }));
      if (!info.ok) throw new Error('這一頁沒有全域的 scene／renderer（three.js），scene-check 不適用');
      await run({ page, open, show, info, tabs: info.species.length ? info.species : [null], print, say });
    } finally { await browser.close(); }
    console.log(lines.join('\n') + `\n   （這項花了 ${Math.round((Date.now() - t0) / 1000)} 秒）`);
  }

  const perfTask = async ({ page, open, show, info, tabs, print, say }) => {
    print('\n── 效能 ──');
    const base = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : {};
    const now = {};
    await open();
    for (const t of tabs) {
      await show(t);
      const r = now[t] = await page.evaluate(pagePerf, 3000);
      const b = base[station] && base[station][t];
      const diff = b ? `（基準：${b.avg}ms、${b.calls} 次、${Math.round(b.tris / 1e4)} 萬）` : '（還沒有基準）';
      const worse = b && (r.calls > b.calls * 1.2 || r.tris > b.tris * 1.2 || r.p95 > b.p95 * 1.5 + 4);
      say(worse ? '⚠️' : '✅', `${label[t]}：每幀平均 ${r.avg}ms、較慢的 5% ${r.p95}ms、繪製 ${r.calls} 次、${Math.round(r.tris / 1e4)} 萬三角形 ${diff}${worse ? ' ← 比基準明顯變重' : ''}`);
    }
    if (has('save')) { base[station] = now; fs.writeFileSync(BASELINE, JSON.stringify(base, null, 2)); print('   已存成新的比較基準'); }
  };

  const flickerTask = async ({ page, open, info, tabs, print, say }) => {
    print('\n── 閃爍（重疊面） ──');
    await page.evaluateOnNewDocument(() => { window.__noBatch = true; });   // m5 的 batch.js 會把零件併在一起、顏色改存在頂點上，這裡要看併之前的（不然認不出同色、會誤報）
    await open();   // 剛載入的那一頁還沒有這個設定，用掉它，下面會重新載入
    const seen = new Set();
    const flickerTabs = info.merged ? tabs.filter((t) => t === tabs[0] || t === 'void') : tabs;   // 大地圖：前三個分頁是同一個場景
    for (const t of flickerTabs) {
      await open(t);
      const r = await page.evaluate(pageFlicker, step, has('selftest'));
      const fresh = r.pairs.filter((p) => { const k = [p.a, p.b, p.at].join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
      const sure = fresh.filter((p) => p.ratio > 0), maybe = fresh.filter((p) => !(p.ratio > 0));
      const line = (p) => `${p.face} (x ${p.at[0]}, y ${p.at[1]}, z ${p.at[2]})　重疊約 ${p.area}㎡、差 ${p.gap}m\n     ${p.a}  ↔  ${p.b}${p.ratio ? `　畫面變動 ${(p.ratio * 100).toFixed(1)}%` : ''}`;
      const head = label[t] + (info.merged && t !== 'void' ? '（大地圖）' : '');
      if (!fresh.length) say('✅', `${head}：掃了 ${r.scanned} 個零件，沒有重疊面`);
      sure.slice(0, 15).forEach((p) => say('❌', `${head} 會閃：${line(p)}`));
      if (sure.length > 15) print(`   …還有 ${sure.length - 15} 處會閃`);
      if (maybe.length) { say('⚠️', `${head}：另有 ${maybe.length} 處疑似重疊，實拍沒看到明顯變動（最大的 5 處）`); maybe.slice(0, 5).forEach((p) => print('   ' + line(p))); }
      if (has('selftest')) say(r.pairs.some((p) => p.selftest && p.ratio > 0) ? '✅' : '❌', `自我測試：故意放的重疊面${r.pairs.some((p) => p.selftest && p.ratio > 0) ? '有抓到' : '沒抓到，工具壞了'}`);
    }
  };

  const clipTask = async ({ page, open, info, tabs, print, say }) => {
    print(`\n── 生物穿模（快轉 ${minutes} 分鐘） ──`);
    const clipTabs = (info.merged ? ['love'] : tabs).filter((t) => t !== 'void' && t !== null);
    if (!clipTabs.length) print('   這一站沒有登記障礙物的生物，略過');
    for (const t of clipTabs) {
      await open(t);
      const n = await page.evaluate(pageClipStart, t, has('selftest'));
      await page.evaluate(() => __sc.takeOver());
      const DT = 1000 / 30, total = Math.round(minutes * 60 * 30);
      for (let i = 0; i < total; i += 300) await page.evaluate((k, dt) => { for (let j = 0; j < k; j++) { __sc.tick(dt); __clip.sample(dt / 1000); } }, Math.min(300, total - i), DT);
      const stat = await page.evaluate(() => { __clip.stop(); return __clip.stat; });
      print(`   ${info.merged ? '大地圖' : label[t]}：${n.creatures} 隻、${n.obstacles} 個登記的障礙物`);
      for (const [id, s] of Object.entries(stat)) {
        const mins = s.n / 30 / 60, perMin = s.dist / Math.max(mins, 0.01);
        const move = `走了 ${s.dist.toFixed(0)}m、離障礙最近 ${s.clear.toFixed(2)}m`;
        if (s.bad) say('❌', `${id}：座標壞掉（NaN）${s.bad} 次`);
        else if (s.clip > 0) say('❌', `${id}：身體中心進到障礙物裡 ${s.eps} 次、共 ${s.clip.toFixed(1)} 秒；第一次在第 ${s.at.t} 秒 (${s.at.pos.join(', ')})，${label[s.at.zone]}區。${move}`);
        else if (mins > 1 && perMin < 1 && !/sloth/.test(id)) say('⚠️', `${id}：幾乎沒動，可能卡住。${move}`);
        else say('✅', `${id}：沒有穿模。${move}`);
      }
      if (has('selftest')) { const hit = Object.values(stat).some((s) => s.clip > 0); say(hit ? '✅' : '❌', `自我測試：故意塞進建築的生物${hit ? '有抓到' : '沒抓到，工具壞了'}`); }
    }
  };

  console.log(`場景體檢：${station}　種子 ${seed}${has('selftest') ? '　【自我測試】' : ''}`);
  try {
    if (only.includes('perf')) await task(perfTask);                 // 效能要單獨跑，數字才準
    const rest = await Promise.allSettled([only.includes('flicker') && task(flickerTask), only.includes('clip') && task(clipTask)].filter(Boolean));
    for (const x of rest) if (x.status === 'rejected') throw x.reason;
    if (!only.some((k) => ['perf', 'flicker', 'clip'].includes(k))) await task(async () => {});
    console.log('\n── 程式錯誤 ──');
    if (!errors.size) console.log('✅ 沒有錯誤訊息，檔案都載得到');
    for (const [m, k] of errors) { fails++; console.log(`❌ ${m}${k > 1 ? `（${k} 次）` : ''}`); }
  } finally { server.close(); }
  console.log(`\n結果：❌ ${fails}　⚠️ ${warns}　花了 ${Math.round((Date.now() - T0) / 1000)} 秒${has('selftest') ? '（自我測試模式：故意放的問題出現 ❌ 是正常的，只看「自我測試」那幾行）' : ''}`);
  process.exitCode = fails ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(2); });
