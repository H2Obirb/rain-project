// =============================================================
// ecology.js：跨物種互動（M5 大地圖，2026-12-16）
// -------------------------------------------------------------
// 使用者的原則：「不要更改到過去的東西」→ 同種之間原本的互動一行都不動。
// 這個檔只做三件事：
//   1. 看位置：誰離誰多近（愛、七大罪的位置本來就在 sketch.js 裡）
//   2. 幫七大罪「排路線」：把要走的點寫進牠們原本就會照著走的 roam.path（走路的程式還是原本那套）
//   3. 觸發各物種「本來就有」的反應：愛的同化擁抱（triggerLoveAssimilate）、愛的能量
//
// 設定稿依據（m1-world 的 PDF）：
//   - 正↔反：對立、競爭關係 → 愛（正）vs 七大罪（反）
//   - 覓食：主要吃人類留下的「文明」→ 大家搶同一種食物（地圖上的文明碎片＝愛原本的遺物）
//   - 生物分布：各地都有，但老家比例高 → 七大罪平常待在老家，偶爾出門到住宅區
//   - 虛無：中立，不幫任何派系（互動方式使用者之後再定，這裡完全不碰虛無）
//
// 這一版做的兩項：
//   ① 搶食：貪婪、暴食出門吃文明碎片；碎片被吃掉之後，要等懷念想起來才會有新的
//          → 碎片變少，愛覓食就變慢（愛原本的覓食速度＝連到幾顆碎片），競爭自然出現
//   ② 愛 vs 七大罪：暴怒來攻擊、嫉妒跟蹤偷能量、慾糾纏互相消耗、傲慢不屑出門、怠慢懶得出門
//
// 2026-12-16 改版（使用者：「我做的是生物，不是遊戲」）：
//   - 不再用計時器、次數、配額決定行為 → 每隻罪心裡有一股「慾望」（drive），隨時間慢慢累積，
//     夜裡累積得比較快（牠們本來就是夜行的）；滿了才出門，被滿足了就回家
//   - 出門後不會「早就鎖定」某隻愛 → 先在街上晃，看得到（感知範圍內）才挑對象：
//     暴怒挑最近的、嫉妒挑最亮（能量最多）的、慾挑最近的
//   - 有遲疑：暴怒撲之前會先停下來盯著；嫉妒看到更亮的愛會換對象
//   - 愛的同化擁抱一亮，附近的罪都會本能地退開（不論是哪一隻、為了什麼）
//   - 事件文字改成觀察筆記：不寫數字、不寫編號
// =============================================================
const Ecology = (function () {
  const CFG = {
    OUT_MAX: 2,                    // 同時最多幾隻罪在外面
    FIRST_COOL: [8, 30],           // 開場後多久開始有罪出門（秒）
    COOL: [30, 70],                // 回家後隔多久才可能再出門（秒）
    TRAVEL_BOOST: 2.0,             // 出遠門時走快一點（在原本的步伐上再加）
    CHASE_BOOST: 2.6,              // 追著愛跑時更快（愛在空中飛，太慢追不上）
    HUNT_RANGE: 8,                 // 暴怒離愛多近就撲上去
    GATE_IN: { x: 3.4, z: -13 },   // 七大罪區通往住宅區的出口（區內座標）
    GATE_OUT: { x: 3.4, z: -21 },
    CITY_ENTRY: { x: 0, z: 76 },   // 住宅區那頭的入口（世界座標，x=0 的南北向街道）
    STREET_X: [-42, 0, 42],        // 住宅區的南北向街道（同 LOVE_CROSS_STREETS）
    STREET_Z: [-42, 0, 42],        // 東西向街道（後街＋主幹道）
    RELIC_FULL: 80, RELIC_MAX: 92,  // 文明小物：少於 FULL 算「有東西不見了」，最多 MAX 件。不會自己長回來，只有懷念能補（recall.js）
    CONTEST_RANGE: 10,             // 愛在這個距離內覓食＝跟罪搶同一區的碎片
    PERCEIVE: 22,                  // 罪在住宅區看得到多遠的愛
    FLINCH: 12,                    // 愛的擁抱光在這個距離內，罪會退開
    REST: [15, 35],                // 回到家後至少歇多久才會再出門（秒）
  };

  // 誰會為了什麼出門
  //   2026-12-18 使用者：「七大罪移動的範圍可以擴張到目前所有生態系」→ 住宅區不再只走街道，競技場也會去；
  //   傲慢也出門了（在高空巡視，不跟誰互動）。怠慢只在老家裡慢慢挪（2026-12-19 使用者決定，不出門）
  const MOTIVE = { pride: 'patrol', greed: 'forage', gluttony: 'forage', wrath: 'hunt', envy: 'stalk', lust: 'court' };
  const NAME = { pride: '傲慢', greed: '貪婪', wrath: '暴怒', envy: '嫉妒', lust: '慾', gluttony: '暴食', sloth: '怠慢' };
  const EAT_TIME = { greed: 3.5, gluttony: 2.2 };
  // 慾望每秒累積多少（大約 1～2 分鐘滿一次；夜裡快、白天慢）
  const DRIVE_RATE = { greed: 1 / 85, gluttony: 1 / 65, wrath: 1 / 100, envy: 1 / 110, lust: 1 / 95, pride: 1 / 120 };

  // 觀察筆記：同一件事有幾種寫法，隨機挑一種，讀起來不像系統訊息
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function timeWord() {
    if (typeof World === 'undefined') return '';
    const t = World.time;
    if (t > 0.44 && t < 0.56) return '黃昏時，';
    if (t > 0.94 || t < 0.06) return '天快亮時，';
    if (World.night > 0.6) return pick(['夜裡，', '入夜後，', '']);
    return pick(['', '午後，', '白天裡，']);
  }
  const night = () => (typeof World === 'undefined' ? 0.5 : World.night);

  const st = {};          // 每隻罪的跨物種狀態
  let gateUser = null;    // 出口巷子很窄：一次只讓一隻罪進出（不然會兩隻互卡）
  let gateT = 0;
  const spare = [];       // 被吃掉的小物留下的空位，懷念做新的時候再用
  let logEl = null;
  let ready = false;

  // ---------- 小工具 ----------
  const rnd = (a, b) => a + Math.random() * (b - a);
  const toLocal = (x, z) => ({ x: x - SINS_ORIGIN.x, z: z - SINS_ORIGIN.z });
  const worldOf = (b) => ({ x: b.x + SINS_ORIGIN.x, z: b.z + SINS_ORIGIN.z });
  const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const liveLoves = () => loveAgents.filter((a) => !a.dead && !a.dying && a.group);
  // 看得到的愛（還醒著的、在感知範圍內）
  const perceive = (here, r) => liveLoves().filter((a) => a.ai.state !== 'burnout' && hdist(here, a.group.position) < r);
  const isEmbracing = (a) => loveWith(a, () => isLoveAssimilating);

  // 讀／改某一隻愛的能量（愛的能量平常放在全域變數，要先「請牠上場」才讀得準）
  function loveEnergyOf(a) { return loveWith(a, () => loveEnergy) || 0; }
  function drainLove(a, amount) {
    loveWith(a, () => {
      loveEnergy = Math.max(0, loveEnergy - amount);
      updateLoveEnergyUI();
    });
  }
  // 愛還能不能反擊：要有翅膀、沒在擁抱中、沒倒下、能量夠
  function loveCanCounter(a, need) {
    if (a.dead || a.dying || a.ai.state === 'burnout') return false;
    return loveWith(a, () => loveWingMode === 'normal' && !isLoveAssimilating && loveEnergy >= need);
  }
  function loveCounter(a) { loveWith(a, () => triggerLoveAssimilate()); }   // 愛原本的「同化擁抱」

  // ---------- 生態事件文字（讓觀眾看得懂發生了什麼）----------
  const history = [];   // 最近 40 則事件（除錯／導覽用：在 console 打 Ecology.history 看）
  function log(msg) {
    history.push(Math.round(clock.getElapsedTime()) + 's ' + msg);
    if (history.length > 40) history.shift();
    if (typeof LabUI !== 'undefined') LabUI.note(msg);   // 寫進紀錄紙的「觀察日誌」
    if (!logEl) return;
    const line = document.createElement('div');
    line.className = 'eco-log-line';
    line.textContent = msg;
    logEl.prepend(line);
    while (logEl.children.length > 2) logEl.lastChild.remove();
    setTimeout(() => line.classList.add('fade'), 9000);
    setTimeout(() => line.remove(), 10500);
  }

  // ---------- 路線：七大罪區內（用七大罪原本的格子地圖找到出口）----------
  function pathToCell(x, z, r, gx, gz, selfKey) {
    const start = sinsNearestCell(x, z, r), goal = sinsNearestCell(gx, gz, r);
    if (start < 0 || goal < 0) return null;
    // 繞開停著的同伴（同 sinsFindPath 的避讓規則），不然窄巷會兩隻互卡
    const avoid = [];
    if (selfKey) for (const k2 in sinCreatures) {
      if (k2 === selfKey) continue;
      const o = sinCreatures[k2].group.userData.basePos;
      if (Math.abs(o.y - sinCreatures[selfKey].group.userData.basePos.y) > 6) continue;
      avoid.push({ x: o.x, z: o.z, need: (r + SINS_MOVE[k2].r) * SINS_PERSONAL + 0.2 });
    }
    const blocked = (px, pz) => avoid.some((o) => { const d = Math.hypot(px - o.x, pz - o.z); return d < o.need && d < Math.hypot(x - o.x, z - o.z); });
    const prev = new Int32Array(sinsGrid.length).fill(-1);
    const queue = [start];
    prev[start] = start;
    for (let h = 0; h < queue.length && prev[goal] < 0; h++) {
      const k = queue[h], i = k % sinsGW, j = (k - i) / sinsGW;
      for (let d = 0; d < 8; d++) {
        const ni = i + [1, -1, 0, 0, 1, 1, -1, -1][d], nj = j + [0, 0, 1, -1, 1, -1, 1, -1][d];
        if (ni < 0 || nj < 0 || ni >= sinsGW || nj >= sinsGH) continue;
        const nk = nj * sinsGW + ni;
        if (prev[nk] >= 0 || sinsGrid[nk] < r || (nk !== goal && blocked(sinsCellX(nk), sinsCellZ(nk)))) continue;
        prev[nk] = k;
        queue.push(nk);
      }
    }
    if (prev[goal] < 0) return null;
    const cells = [];
    for (let k = goal; k !== start; k = prev[k]) cells.push(k);
    cells.reverse();
    // 拉直：能直走就直走（同 sinsFindPath 的做法）
    const path = [];
    let cx = x, cz = z, i = 0;
    while (i < cells.length) {
      let j = Math.min(cells.length - 1, i + 60);
      while (j > i && !sinsLineClear(cx, cz, sinsCellX(cells[j]), sinsCellZ(cells[j]), r - 0.1)) j -= j - i > 12 ? 6 : 1;
      cx = sinsCellX(cells[j]); cz = sinsCellZ(cells[j]);
      path.push({ x: cx, z: cz });
      i = j + 1;
    }
    return path;
  }

  // ---------- 路線：住宅區（沿著街道走，不穿房子）----------
  // 把一個點吸到最近的街道上；need＝這段「街道→點」的直線要不要確認沒擋到房子
  function snapToStreet(p, r, need) {
    const cands = [];
    for (const xs of CFG.STREET_X) cands.push({ x: xs, z: p.z, axis: 'x', d: Math.abs(p.x - xs) });
    for (const zs of CFG.STREET_Z) cands.push({ x: p.x, z: zs, axis: 'z', d: Math.abs(p.z - zs) });
    cands.sort((a, b) => a.d - b.d);
    for (const c of cands) {
      c.x = Math.max(-64, Math.min(64, c.x)); c.z = Math.max(-46, Math.min(76, c.z));
      if (!need || segmentClear(c, p, r)) return c;
    }
    return null;
  }
  function segmentClear(a, b, r) {
    const n = Math.ceil(hdist(a, b) / 0.8);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (loveBlocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, r)) return false;
    }
    return true;
  }
  // 兩個街道上的點之間，沿街道走的轉角點（棋盤街：最多轉兩次彎）
  function streetRoute(A, B) {
    const pts = [];
    if (A.axis === 'x' && B.axis === 'x') {
      if (A.x !== B.x) {
        const zs = CFG.STREET_Z.reduce((best, z) => (Math.abs(A.z - z) + Math.abs(B.z - z) < Math.abs(A.z - best) + Math.abs(B.z - best) ? z : best));
        pts.push({ x: A.x, z: zs }, { x: B.x, z: zs });
      }
    } else if (A.axis === 'z' && B.axis === 'z') {
      if (A.z !== B.z) {
        const xs = CFG.STREET_X.reduce((best, x) => (Math.abs(A.x - x) + Math.abs(B.x - x) < Math.abs(A.x - best) + Math.abs(B.x - best) ? x : best));
        pts.push({ x: xs, z: A.z }, { x: xs, z: B.z });
      }
    } else if (A.axis === 'x') pts.push({ x: A.x, z: B.z });
    else pts.push({ x: B.x, z: A.z });
    pts.push({ x: B.x, z: B.z });
    return pts;
  }
  const ENTRY = () => ({ x: CFG.CITY_ENTRY.x, z: CFG.CITY_ENTRY.z, axis: 'x' });
  const inCity = (w) => !inSinsHome(w.x, w.z - 1);   // 老家以外（住宅區、競技場都算）
  // 出口巷子前後這一段（世界座標）：一次只讓一隻通過
  const nearGate = (w) => w.z > CFG.CITY_ENTRY.z - 4 && w.z < SINS_ORIGIN.z + CFG.GATE_IN.z + 6 && Math.abs(w.x - CFG.GATE_IN.x) < 14;

  // 寫進罪原本的路線（區內座標），罪自己的走路程式會照著走
  //   記下「這是我排的路線」：罪原本的漫遊程式被同伴擋太久時會丟掉路線、自己另找 → 比對得出來，馬上重排
  function setPathWorld(c, worldPts) {
    const m = c.group.userData.roam;
    m.path = worldPts.map((p) => toLocal(p.x, p.z));
    m.rest = 0;
    c.group.userData.ecoPath = m.path;
  }
  function hold(c, sec) {
    const m = c.group.userData.roam;
    m.path = [];
    m.rest = sec;
    c.group.userData.ecoPath = m.path;
  }
  // 路線被原本的漫遊換掉了 → 依目前階段重排
  function replan(key, c, s) {
    const here = worldOf(c.group.userData.basePos);
    if (s.phase === 'return') { planReturn(key, c); return; }
    if (s.phase !== 'out') { hold(c, 0.3); s.replanT = 0; return; }
    let target = null;
    if (s.relic) target = { x: s.relic.position.x, z: s.relic.position.z };
    else if (s.victim && !s.victim.dead) target = { x: s.victim.group.position.x, z: s.victim.group.position.z };
    else if (s.prowl) target = s.prowl;   // 還沒看到愛：繼續在街上晃
    if (!target) { planReturn(key, c); return; }
    const ok = inCity(here)
      ? planInCity(key, c, target, !!s.relic)
      : planOutbound(key, c, snapToStreet(target, 1, !!s.relic) || ENTRY(), s.relic ? target : null);
    if (!ok) planReturn(key, c);
  }

  // 用整張地圖找路（住宅區＋競技場，不限街道）；找不到回傳 null，再退回原本沿街道走的算法
  function navTo(key, from, to) {
    const pts = Nav.path(key, from, to);
    if (!pts) return null;
    const way = pts.slice(1), end = pts[pts.length - 1];
    if (hdist(end, to) > 0.5 && hdist(end, to) < 8 && key !== 'pride' && segmentClear(end, to, SINS_MOVE[key].r * 0.5)) way.push({ x: to.x, z: to.z });
    return way.length ? way : [{ x: to.x, z: to.z }];
  }
  // 從老家出發到住宅區某個街道點
  function planOutbound(key, c, streetTarget, finalPoint) {
    const b = c.group.userData.basePos, r = SINS_MOVE[key].r + 0.12;
    // 先試繞開同伴的路；被擋死了就不管同伴（原本的漫遊會在碰到時停下等）
    const inside = pathToCell(b.x, b.z, r, CFG.GATE_IN.x, CFG.GATE_IN.z, key) || pathToCell(b.x, b.z, r, CFG.GATE_IN.x, CFG.GATE_IN.z, null);
    if (!inside) return false;
    const pts = inside.map((p) => worldOf(p));
    pts.push(worldOf(CFG.GATE_OUT));
    const way = navTo(key, { x: CFG.GATE_OUT.x, z: 78 }, finalPoint || streetTarget);
    if (way) pts.push(...way);
    else if (inArenaSide((finalPoint || streetTarget).x, (finalPoint || streetTarget).z) || Nav.inWild((finalPoint || streetTarget).x, (finalPoint || streetTarget).z)) return false;
    else { pts.push(...streetRoute(ENTRY(), streetTarget)); if (finalPoint) pts.push(finalPoint); }
    setPathWorld(c, pts);
    return true;
  }
  // 在住宅區裡從目前位置走到另一個點
  function planInCity(key, c, target, needClear) {
    const r = SINS_MOVE[key].r * 0.5;
    const here = worldOf(c.group.userData.basePos);
    const way = navTo(key, here, target);
    if (way) { setPathWorld(c, way); return true; }
    if (inArenaSide(target.x, target.z) || inArenaSide(here.x, here.z) || Nav.inWild(target.x, target.z) || Nav.inWild(here.x, here.z)) return false;   // 競技場那頭只能照地圖走，不能退回街道算法（會穿牆）
    if (hdist(here, target) < 16 && segmentClear(here, target, r)) { setPathWorld(c, [target]); return true; }
    const A = snapToStreet(here, r, false), B = snapToStreet(target, r, needClear);
    if (!A || !B) return false;
    const pts = [{ x: A.x, z: A.z }, ...streetRoute(A, B)];
    if (hdist(B, target) > 0.5) pts.push(target);
    setPathWorld(c, pts);
    return true;
  }
  // 回家：街道 → 入口 → 出口 → 區內（到了出口就交還給罪原本的漫遊）
  function restoreY(c, s) {
    if (s.baseY0 !== undefined) { c.group.userData.basePos.y = s.baseY0; s.baseY0 = undefined; }
  }
  function planReturn(key, c) {
    const s = st[key];
    restoreY(c, s);
    const here = worldOf(c.group.userData.basePos);
    // 還沒走出老家（還在出口巷子裡面）：不用繞，直接交還給原本的漫遊
    if (here.z > SINS_ORIGIN.z + SINS_BOUND.z0 - 1) {
      goHome(key, c);
      return;
    }
    const pts = [];
    const way = inCity(here) ? navTo(key, here, { x: CFG.GATE_OUT.x, z: 78 }) : null;
    if (way) pts.push(...way);
    else if (inCity(here)) {
      const A = snapToStreet(here, SINS_MOVE[key].r * 0.5, false) || ENTRY();
      pts.push({ x: A.x, z: A.z }, ...streetRoute(A, ENTRY()));
    }
    pts.push(worldOf(CFG.GATE_OUT), worldOf(CFG.GATE_IN));
    setPathWorld(c, pts);
    s.phase = 'return';
    s.victim = null;
    clearBeam(s);
  }

  // 到家：囤的碎片化掉、讓出巷子、隔一段時間才會再出門；路線交還給罪原本的漫遊
  function goHome(key, c) {
    const s = st[key], m = c.group.userData.roam;
    if (s.carry && s.carry.length) { s.carry.forEach(consumeRelic); s.carry = []; }
    if (s.relic) { s.relic.userData.ecoReserved = null; s.relic = null; }
    if (gateUser === key) gateUser = null;
    clearBeam(s);
    s.phase = 'home';
    c.group.userData.hurry = c.group.userData.chase = false; c.group.userData.boost = 1;
    s.victim = null;
    s.waitGate = false; s.aside = 0;
    s.prowl = null;
    s.flinched = false;
    s.cool = rnd(CFG.REST[0], CFG.REST[1]) + (s.extraRest || 0);   // 歇一下；之後出不出門看慾望
    s.extraRest = 0;
    s.thr = rnd(0.75, 1);   // 下一次慾望要累積到多少才出門（每次不一樣）
    m.path = [];
    m.rest = 0.5;
  }

  // ---------- 文明碎片（愛原本的遺物）----------
  function takeRelic(relic) {
    const i = loveRelics.indexOf(relic);
    if (i >= 0) loveRelics.splice(i, 1);   // 從清單拿掉：愛就連不到牠了
    relic.userData.ecoTaken = true;
    relic.userData.ecoFrom = { x: relic.position.x, z: relic.position.z, rotY: relic.rotation.y };
  }
  function giveBackRelic(relic) {
    relic.position.set(relic.userData.ecoFrom.x, relic.userData.baseY, relic.userData.ecoFrom.z);
    relic.scale.setScalar(2.0);
    relic.visible = true;
    relic.userData.ecoTaken = false;
    if (!loveRelics.includes(relic)) loveRelics.push(relic);
  }
  function consumeRelic(relic) {
    relic.visible = false;
    spare.push(relic);
  }
  // 懷念留下一件新的文明小物（樣子由 relic.js 做）
  function recallAt(x, z, opt) {
    if (loveRelics.length >= CFG.RELIC_MAX) return null;
    let relic = spare.pop();
    if (!relic) { relic = new THREE.Group(); relic.userData.baseY = 0.02; loveEnvGroup.add(relic); }
    Relic.make(relic, Relic.kind(), opt);
    relic.position.set(x, relic.userData.baseY, z); relic.rotation.set(0, Math.random() * Math.PI * 2, 0); relic.scale.setScalar(2);
    relic.visible = true; relic.userData.ecoTaken = false; relic.userData.ecoReserved = null;
    loveRelics.push(relic); Relic.rise(relic);
    return relic;
  }
  // 挑一顆好走到的碎片（離入口近的優先）
  function pickRelic(key) {
    const r = SINS_MOVE[key].r * 0.5;
    const free = (rel) => !rel.userData.ecoTaken && !rel.userData.ecoReserved && rel.visible;
    const far = loveRelics.filter((rel) => free(rel) && inArenaSide(rel.position.x, rel.position.z) && Nav.path(key, { x: CFG.GATE_OUT.x, z: 78 }, rel.position));
    const me = sinCreatures[key].group.userData.basePos, near = inArenaSide(me.x + SINS_ORIGIN.x, me.z + SINS_ORIGIN.z);   // 已經在競技場附近：先看這邊的
    if (far.length && Math.random() < (near ? 0.9 : 0.3)) { const rel = pick(far); return { relic: rel, street: { x: rel.position.x, z: rel.position.z, axis: 'x' } }; }
    const cands = loveRelics
      .filter((rel) => !rel.userData.ecoTaken && !rel.userData.ecoReserved && rel.visible)
      .map((rel) => ({ rel, d: Math.abs(rel.position.x) + Math.abs(CFG.CITY_ENTRY.z - rel.position.z) - (rel.userData.fresh && clock.getElapsedTime() - rel.userData.fresh < 90 ? 30 : 0) }))   // 懷念剛想起來的，味道比較濃
      .sort((a, b) => a.d - b.d)
      .slice(0, 14);
    for (let t = 0; t < 8 && cands.length; t++) {
      const k = Math.floor(Math.random() * Math.min(6, cands.length));
      const { rel } = cands.splice(k, 1)[0];
      const p = { x: rel.position.x, z: rel.position.z };
      const S = snapToStreet(p, r, true);
      if (S) return { relic: rel, street: S };
    }
    return null;
  }

  // ---------- 光絲（嫉妒偷能量、慾的糾纏）----------
  function ensureBeam(s, color) {
    if (s.beam) return s.beam;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    s.beam = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
    s.beam.frustumCulled = false;
    scene.add(s.beam);
    return s.beam;
  }
  function updateBeam(s, from, to, opacity) {
    const a = s.beam.geometry.attributes.position.array;
    a[0] = from.x; a[1] = from.y; a[2] = from.z; a[3] = to.x; a[4] = to.y; a[5] = to.z;
    s.beam.geometry.attributes.position.needsUpdate = true;
    s.beam.material.opacity = opacity;
    s.beam.visible = true;
  }
  function clearBeam(s) {
    if (s.beam) { scene.remove(s.beam); s.beam.geometry.dispose(); s.beam.material.dispose(); s.beam = null; }
  }

  // ---------- 出門 ----------
  // 隨便挑一個住宅區街道上的點（還沒看到愛時，就在街上晃、找）
  function prowlPoint(key) {
    // 偶爾走出城：到河邊或樹林裡晃（怠慢太慢，不去）
    const out = key && key !== 'sloth' && Math.random() < 0.15 && Nav.spot(key, Math.random() < 0.6 ? 'river' : 'wood');
    const P = out || (key && Nav.spot(key, Math.random() < 0.45 ? 'arena' : 'city'));
    if (P) return { x: P.x, z: P.z, axis: 'x' };
    for (let t = 0; t < 10; t++) {
      const S = snapToStreet({ x: rnd(-60, 60), z: rnd(-40, 70) }, 1, false);
      if (S) return S;
    }
    return ENTRY();
  }
  function tryGoOut(key, c) {
    const s = st[key], motive = MOTIVE[key];
    if (motive === 'forage') {
      const found = pickRelic(key);
      if (!found) return false;
      if (!planOutbound(key, c, found.street, { x: found.relic.position.x, z: found.relic.position.z })) return false;
      s.relic = found.relic; s.relic.userData.ecoReserved = key;
      log(timeWord() + pick([
        `${NAME[key]}餓了，慢慢晃出老家，往住宅區去找人類留下的東西`,
        `${NAME[key]}離開工業區，聞著文明碎片的氣味往住宅區走`,
      ]));
    } else {
      // 出門時還不知道會遇到誰：先往住宅區走，看到了再說
      s.prowl = prowlPoint(key);
      if (!planOutbound(key, c, s.prowl, null)) { s.prowl = null; return false; }
      s.victim = null;
      log(timeWord() + {
        patrol: pick([`${NAME[key]}升到高處，離開老家，慢慢飄過整片廢墟`, `${NAME[key]}飄出老家，居高臨下地看著底下的一切`]),
        hunt: pick([`${NAME[key]}躁動起來，從巷口鑽出老家`, `${NAME[key]}按捺不住，往住宅區的方向走去`]),
        stalk: pick([`${NAME[key]}望著住宅區那頭的光，悄悄離開了老家`, `${NAME[key]}又想起住宅區裡那些發光的生物，出門了`]),
        court: pick([`${NAME[key]}被住宅區那頭的溫度吸引，飄出了老家`, `${NAME[key]}心神不寧，往住宅區晃過去`]),
      }[motive]);
    }
    s.phase = 'out';
    s.replanT = 0;
    s.actT = 0;
    s.prowlT = 0;
    return true;
  }

  // 傲慢：在高空巡視整張地圖，看幾個地方就回家；不追誰、不吃東西、也不回應底下的事
  function patrolTick(key, c, s, dt) {
    const m = c.group.userData.roam;
    if (m.path.length) { s.looked = false; return; }
    if (!s.looked) { s.looked = true; s.pause = rnd(3, 9); s.stops = (s.stops || 0) + 1; }
    s.pause -= dt;
    if (s.pause > 0) { hold(c, 0.5); return; }
    if (Feed.hungry()) { s.stops = 0; s.drive *= 0.5; log(pick(['底下沒有誰抬頭，傲慢的光環暗了下來。牠轉身回老家，那裡有會看牠的罪', '外面沒有觀眾，傲慢收起變暗的光環，往老家飄'])); planReturn(key, c); return; }
    if (s.stops >= 4 || Math.random() < 0.15) { s.stops = 0; s.drive = 0; log(pick(['傲慢看夠了，轉身飄回老家', '傲慢巡視完，沒有為誰停下來，回去了'])); planReturn(key, c); return; }
    s.prowl = prowlPoint(key);
    if (!planInCity(key, c, s.prowl, false)) planReturn(key, c);
  }
  // 獵食型（暴怒／嫉妒／慾）還沒找到對象：在街上晃，看到愛就挑一隻
  //   回傳 true＝這一幀還在找，不用往下做
  const farOff = (q) => q && (inArenaSide(q.x, q.z) || Nav.inWild(q.x, q.z));   // 競技場、河邊、樹林：路比較遠
  function searchTick(key, c, s, dt) {
    if (s.victim) return false;
    const here = worldOf(c.group.userData.basePos), m = c.group.userData.roam;
    if (!inCity(here)) return true;
    if (s.pause > 0) { s.pause -= dt; hold(c, 0.5); return true; }   // 剛失去對象：先愣一下，不會馬上換下一隻
    s.prowlT += dt * (m.path.length && farOff(s.prowl) ? 0.4 : 1);   // 去競技場、野外比較遠，多給一點時間
    // 別的罪已經纏上的愛，不去搶
    const taken = new Set(Object.values(st).filter((o) => o !== s && o.victim).map((o) => o.victim));
    const bound = farOff(s.prowl) && hdist(here, s.prowl) > 24 && m.path.length;   // 正要去競技場：除非愛就在旁邊，不然不會分心
    const seen = perceive(here, bound ? 8 : CFG.PERCEIVE).filter((a) => !taken.has(a));
    if (seen.length) {
      const motive = MOTIVE[key];
      if (motive === 'stalk') seen.sort((a, b) => loveEnergyOf(b) - loveEnergyOf(a));         // 嫉妒：最亮的
      else seen.sort((a, b) => hdist(here, a.group.position) - hdist(here, b.group.position));  // 其他：最近的
      s.victim = seen[0];
      s.prowl = null;
      s.replanT = 0;
      log({
        hunt: pick([`${NAME[key]}看見一隻愛，停下腳步，身上的熱慢慢升起來`, `${NAME[key]}注意到附近有一隻愛在飛`]),
        stalk: pick([`${NAME[key]}在一群愛裡找到最亮的那一隻，遠遠地跟了上去`, `${NAME[key]}盯著一隻發著光的愛，眼神移不開`]),
        court: pick([`${NAME[key]}找到一隻愛，繞著牠慢慢靠近`, `${NAME[key]}被一隻愛的光吸引過去`]),
      }[motive]);
      return false;
    }
    if (s.prowlT > 50) {   // 晃了很久都沒遇到：慾望消了一點，回家
      s.drive *= 0.6;
      log(`${NAME[key]}在街上繞了好一陣子，什麼也沒遇到，回老家去了`);
      planReturn(key, c);
      return true;
    }
    if (!m.path.length && Nav.inWild(here.x, here.z) && !s.lull) { s.lull = true; s.pause = rnd(6, 14); hold(c, 0.5); return true; }   // 難得走到城外：停一下再走
    if (!m.path.length) { s.lull = false; s.prowl = prowlPoint(key); planInCity(key, c, s.prowl, false); }
    return true;
  }

  // 對象倒下、或已經走遠了 → 放棄
  function lostVictim(key, c, s) {
    const v = s.victim;
    if (v && v.ai.state === 'burnout') log(`那隻愛累倒在地上，${NAME[key]}看了一會兒，轉身走開`);
    s.victim = null;
    restoreY(c, s);
    clearBeam(s);
    if (s.drive > 0.35) { s.prowl = prowlPoint(key); s.phase = 'out'; s.pause = rnd(5, 10); s.prowlT = 0; hold(c, 0.5); }
    else planReturn(key, c);
  }

  // ---------- 每一種動機在外面做什麼 ----------
  function forageTick(key, c, s, dt) {
    const b = c.group.userData.basePos, m = c.group.userData.roam;
    const here = worldOf(b);
    const rel = s.relic;
    if (!rel) { planReturn(key, c); return; }

    if (s.phase === 'out') {
      // 走到碎片旁邊就開始吃
      if (hdist(here, { x: rel.position.x, z: rel.position.z }) < SINS_MOVE[key].r + 2 || (!m.path.length && hdist(here, { x: rel.position.x, z: rel.position.z }) < 6)) {
        if (rel.userData.ecoTaken || !loveRelics.includes(rel)) { nextRelicOrHome(key, c, s); return; }   // 被別人先吃了
        takeRelic(rel);
        s.phase = 'eat'; s.actT = 0; s.contested = null;
        hold(c, 99);
        // 搶食：附近正在覓食的愛
        const rival = liveLoves().find((a) => a.ai.state === 'forage' && hdist(a.group.position, rel.position) < CFG.CONTEST_RANGE);
        if (rival) {
          s.contested = rival;
          log(pick([`${NAME[key]}和一隻正在覓食的愛，看上了同一塊文明碎片`, `一隻愛也在這附近覓食，${NAME[key]}卻不管，低頭就吃`]));
          // 愛越有精神，越可能張開翅膀把碎片搶回來
          if (loveCanCounter(rival, 0.45) && Math.random() < loveEnergyOf(rival) * 0.6) s.counterAt = rnd(0.8, 1.8);
        }
      } else if (!m.path.length) {
        hold(c, 0.5);
        if (!planInCity(key, c, { x: rel.position.x, z: rel.position.z }, true)) nextRelicOrHome(key, c, s);
      }
      return;
    }

    if (s.phase === 'eat') {
      s.actT += dt;
      hold(c, 99);
      // 碎片被吸過去、慢慢縮小
      const k = Math.min(1, s.actT / EAT_TIME[key]);
      rel.position.x += (here.x - rel.position.x) * Math.min(1, dt * 1.2);
      rel.position.z += (here.z - rel.position.z) * Math.min(1, dt * 1.2);
      rel.position.y += ((b.y || 1) + 0.4 - rel.position.y) * Math.min(1, dt * 1.5);
      rel.rotation.y += dt * 3;
      rel.scale.setScalar(2 * (1 - k * (key === 'greed' ? 0.6 : 0.98)));
      // 搶食中的愛：能量被分走
      if (s.contested && !s.contested.dead && hdist(s.contested.group.position, here) < CFG.CONTEST_RANGE + 4) drainLove(s.contested, 0.05 * dt);
      if (s.counterAt !== undefined) {
        s.counterAt -= dt;
        if (s.counterAt <= 0) {
          s.counterAt = undefined;
          const v = s.contested;
          if (v && loveCanCounter(v, 0.3)) {
            loveCounter(v);
            giveBackRelic(rel);
            rel.userData.ecoReserved = null;
            s.relic = null;
            s.flinched = true;
            log(pick([`那隻愛張開翅膀，光一亮，${NAME[key]}嘴邊的碎片掉回地上；牠縮了一下，退回老家`, `愛的翅膀展開，把碎片護了回去，${NAME[key]}悻悻地離開`]));
            planReturn(key, c);
            return;
          }
        }
      }
      if (k >= 1) {
        rel.userData.ecoReserved = null;
        if (key === 'greed') { s.carry = s.carry || []; s.carry.push(rel); s.drive -= rnd(0.25, 0.45); }   // 貪婪：囤起來帶回家
        else { consumeRelic(rel); s.drive -= rnd(0.2, 0.4); }                                            // 暴食：當場吃掉
        s.relic = null;
        nextRelicOrHome(key, c, s);
      }
    }
  }
  function nextRelicOrHome(key, c, s) {
    const carrying = s.carry ? s.carry.length : 0;
    // 還不滿足就再找下一塊（貪婪抱不動太多）
    if (s.drive > 0.2 && carrying < 3) {
      const pick2 = pickRelic(key);
      if (pick2 && planInCity(key, c, { x: pick2.relic.position.x, z: pick2.relic.position.z }, true)) {
        s.relic = pick2.relic; s.relic.userData.ecoReserved = key;
        s.phase = 'out';
        return;
      }
    }
    if (key === 'greed' && carrying) log(pick([`${NAME[key]}抱著撿來的碎片，心滿意足地回老家`, `${NAME[key]}把碎片圍在身邊，一路護著帶回家`]));
    else if (key === 'gluttony' && s.drive < 0.5) log(pick([`${NAME[key]}吃飽了，慢吞吞地往回走`, `${NAME[key]}肚子撐了，晃回工業區`]));
    planReturn(key, c);
  }

  // 暴怒：靠近 → 停下來盯著（遲疑）→ 撲一次 → 看愛怎麼反應
  function huntTick(key, c, s, dt) {
    if (Kin.prey(key, c, s, dt, KIT)) return;   // 遇到羞恥（kin.js）
    if (searchTick(key, c, s, dt)) return;
    const v = s.victim, b = c.group.userData.basePos, m = c.group.userData.roam;
    if (!v || v.dead || v.dying || v.ai.state === 'burnout') { lostVictim(key, c, s); return; }
    const here = worldOf(b), vp = v.group.position;
    const d = hdist(here, vp);
    if (s.phase === 'out') {
      s.replanT -= dt;
      if (d > CFG.PERCEIVE * 1.6) { log(`那隻愛飛遠了，${NAME[key]}跟丟了`); lostVictim(key, c, s); return; }
      if (inCity(here) && d < 11) { s.phase = 'stare'; s.actT = 0; s.stareFor = rnd(1.5, 4); hold(c, 99); return; }
      if (inCity(here) && (s.replanT <= 0 || !m.path.length)) { s.replanT = 2.5; planInCity(key, c, { x: vp.x, z: vp.z }, false); }
      return;
    }
    if (s.phase === 'stare') {
      hold(c, 99);
      s.actT += dt;
      if (d > 16) { s.phase = 'out'; s.replanT = 0; return; }   // 愛飛開了，再跟上去
      if (s.actT >= s.stareFor) {
        // 愛很有精神的話，暴怒也會猶豫、最後放棄
        if (Math.random() < loveEnergyOf(v) * 0.35) {
          s.drive *= 0.5;
          log(pick([`${NAME[key]}盯著那隻愛好一陣子，最後沒有撲上去，掉頭走了`, `那隻愛的光太亮，${NAME[key]}遲疑了一下，退開了`]));
          planReturn(key, c);
          return;
        }
        s.phase = 'attack'; s.actT = 0; s.hit = false;
      }
      return;
    }
    if (s.phase === 'attack') {
      hold(c, 99);
      s.actT += dt;
      // 撲擊動作：往愛的方向衝出去再彈回來（只動畫面位置，不改牠原本的路線）
      const k = s.actT < 0.5 ? Math.sin(Math.PI * s.actT / 0.5) : 0;
      if (!isSinsFrenzy && !SINS_SWARM.active && d > 0.01) {
        const reach = Math.min(7, Math.max(0, d - 2));   // 撲到愛的身邊（愛在空中，往上也要撲）
        c.group.position.x += (vp.x - here.x) / d * reach * k;
        c.group.position.z += (vp.z - here.z) / d * reach * k;
        // 高度：牠自己的浮動動畫每幀用 basePos.y 重算高度 → 撲擊時暫時抬高 basePos.y，撲完放回
        if (s.baseY0 === undefined) s.baseY0 = b.y;
        b.y = s.baseY0 + k * Math.max(1.5, vp.y - s.baseY0 - 1);
      }
      if (s.actT >= 0.25 && !s.hit) {
        s.hit = true;
        drainLove(v, 0.12);
        s.drive -= rnd(0.3, 0.5);   // 發洩了一次
        log(pick([`${NAME[key]}猛地撲向那隻愛，愛的光暗了一下`, `${NAME[key]}撞上一隻愛，愛被撞得晃了好幾下`]));
        // 愛還有力氣的話，會張開翅膀（越有精神越可能）
        if (loveCanCounter(v, 0.3) && Math.random() < 0.35 + loveEnergyOf(v) * 0.5) s.counterAt = rnd(0.4, 0.9);
      }
      if (s.counterAt !== undefined) {
        s.counterAt -= dt;
        if (s.counterAt <= 0) {
          s.counterAt = undefined;
          if (loveCanCounter(v, 0.3)) {
            loveCounter(v);
            s.flinched = true;
            restoreY(c, s);
            log(pick([`那隻愛張開翅膀，擁抱的光把${NAME[key]}逼退了`, `被撞的愛沒有逃，展開翅膀發出光；${NAME[key]}往後縮，退回老家`]));
            planReturn(key, c);
            return;
          }
        }
      }
      if (s.actT > 2.6) {
        restoreY(c, s);
        if (s.drive < 0.3) { log(pick([`${NAME[key]}的火氣消了，慢慢走回老家`, `發洩完的${NAME[key]}安靜下來，轉身回去`])); planReturn(key, c); return; }
        s.phase = 'out'; s.replanT = 0;   // 還沒消氣：退開一點，再找機會
      }
    }
  }

  // 嫉妒：遠遠跟著最亮的愛，用綠色光絲偷能量；看到更亮的就換對象
  function stalkTick(key, c, s, dt) {
    if (searchTick(key, c, s, dt)) { if (s.beam) s.beam.visible = false; return; }
    const v = s.victim, b = c.group.userData.basePos, m = c.group.userData.roam;
    if (!v || v.dead || v.dying || v.ai.state === 'burnout') { if (s.beam) s.beam.visible = false; lostVictim(key, c, s); return; }
    const here = worldOf(b), vp = v.group.position, d = hdist(here, vp);
    s.replanT -= dt;
    if (inCity(here) && (s.replanT <= 0 || !m.path.length)) {
      s.replanT = 1.5;
      // 跟在愛後面 7 公尺（不貼上去）
      const ux = (here.x - vp.x) / (d || 1), uz = (here.z - vp.z) / (d || 1);
      const follow = { x: vp.x + ux * 7, z: vp.z + uz * 7 };
      if (d > 8.5) planInCity(key, c, follow, false); else hold(c, 0.6);
      // 眼角瞄到一隻明顯更亮的 → 換對象
      const brighter = perceive(here, CFG.PERCEIVE).find((a) => a !== v && loveEnergyOf(a) > loveEnergyOf(v) + 0.25);
      if (brighter && Math.random() < 0.3) {
        s.victim = brighter;
        if (s.phase === 'steal') s.phase = 'out';
        log(`${NAME[key]}看到另一隻更亮的愛，丟下原本那隻，換了跟蹤的對象`);
        return;
      }
    }
    if (inCity(here) && d < 13) {
      if (s.phase === 'out') { s.phase = 'steal'; s.actT = 0; s.tick = 0; log(pick([`${NAME[key]}伸出細細的綠光絲，搭在那隻愛身上`, `${NAME[key]}躲在後面，悄悄從那隻愛身上吸走一點光`])); }
      s.actT += dt;
      s.tick += dt;
      if (s.tick >= 0.5) { drainLove(v, 0.010 * s.tick); s.drive -= 0.035 * s.tick; s.tick = 0; }
      ensureBeam(s, 0x8be04e);
      updateBeam(s, { x: here.x, y: (b.y || 1) + 0.6, z: here.z }, vp, 0.45 + 0.35 * Math.sin(s.actT * 6));
      // 愛有時會察覺（越有精神越敏感）
      if (Math.random() < dt * 0.06 * loveEnergyOf(v) && loveCanCounter(v, 0.5)) {
        loveCounter(v);
        s.flinched = true;
        clearBeam(s);
        log(pick([`那隻愛察覺到背後的綠光，轉身張開翅膀；${NAME[key]}嚇得縮回暗處`, `被跟著的愛發現了，翅膀一展，${NAME[key]}的光絲斷了`]));
        planReturn(key, c); return;
      }
      if (s.drive < 0.15 || loveEnergyOf(v) < 0.25) {
        log(pick([`${NAME[key]}收回光絲，滿足地溜回老家`, `那隻愛的光淡了下來，${NAME[key]}失去興趣，悄悄離開`]));
        planReturn(key, c);
      }
    } else if (s.beam) s.beam.visible = false;
  }

  // 慾：繞著愛打轉，兩邊都被消耗；慾望耗盡了才回家（回去要休息比較久）
  function courtTick(key, c, s, dt) {
    if (Kin.prey(key, c, s, dt, KIT)) { if (s.beam) s.beam.visible = false; return; }   // 遇到羞恥（kin.js）
    if (searchTick(key, c, s, dt)) { if (s.beam) s.beam.visible = false; return; }
    const v = s.victim, b = c.group.userData.basePos, m = c.group.userData.roam;
    if (!v || v.dead || v.dying || v.ai.state === 'burnout') { if (s.beam) s.beam.visible = false; lostVictim(key, c, s); return; }
    const here = worldOf(b), vp = v.group.position, d = hdist(here, vp);
    s.replanT -= dt;
    if (inCity(here) && d < 9) {
      if (s.phase === 'out') { s.phase = 'court'; s.actT = 0; s.tick = 0; s.ang = Math.atan2(here.x - vp.x, here.z - vp.z); log(pick([`${NAME[key]}繞著那隻愛打轉，粉色的光絲把兩邊纏在一起`, `${NAME[key]}貼近一隻愛，兩邊的光都暗了一些`])); }
      s.actT += dt;
      s.ang += dt * 0.6;
      if (s.replanT <= 0 || !m.path.length) {
        s.replanT = 0.8;
        const p = { x: vp.x + Math.sin(s.ang) * 4.5, z: vp.z + Math.cos(s.ang) * 4.5 };
        if (segmentClear(here, p, SINS_MOVE[key].r * 0.5)) setPathWorld(c, [p]); else hold(c, 0.4);
      }
      s.tick += dt;
      if (s.tick >= 0.5) { drainLove(v, 0.008 * s.tick); s.drive -= 0.045 * s.tick; s.tick = 0; }
      ensureBeam(s, 0xff6fae);
      updateBeam(s, { x: here.x, y: (b.y || 1) + 0.6, z: here.z }, vp, 0.35 + 0.35 * Math.abs(Math.sin(s.actT * 2.4)));
      // 愛被纏得不耐煩了（有精神時才推得開）
      if (Math.random() < dt * 0.04 * loveEnergyOf(v) && loveCanCounter(v, 0.5)) {
        loveCounter(v);
        s.flinched = true;
        clearBeam(s);
        log(`那隻愛張開翅膀，把纏著牠的${NAME[key]}推開了`);
        planReturn(key, c); return;
      }
      if (s.drive < 0.15) { s.extraRest = 25; log(pick([`${NAME[key]}和那隻愛都沒了力氣，${NAME[key]}拖著光絲回老家休息`, `糾纏了好一陣子，${NAME[key]}終於鬆開，慢慢飄回去`])); planReturn(key, c); }
    } else if (inCity(here) && (s.replanT <= 0 || !m.path.length)) {
      s.replanT = 2.5;
      planInCity(key, c, { x: vp.x, z: vp.z }, false);
    }
  }

  // 愛的擁抱光（不論為了什麼抱）一亮，附近在外面的罪都會本能地退開
  function flinchCheck() {
    const glowing = liveLoves().filter((a) => inCity(a.group.position) && isEmbracing(a));
    if (!glowing.length) return;
    for (const key in st) {
      const s = st[key], c = sinCreatures[key];
      if (!c || key === 'pride' || s.phase === 'home' || s.phase === 'return' || s.flinched) continue;
      const here = worldOf(c.group.userData.basePos);
      if (!inCity(here)) continue;
      const g = glowing.find((a) => hdist(here, a.group.position) < CFG.FLINCH);
      if (!g) continue;
      s.flinched = true;
      s.drive *= 0.6;
      if (s.relic && s.phase === 'eat') { giveBackRelic(s.relic); s.relic.userData.ecoReserved = null; s.relic = null; }
      else if (s.relic) { s.relic.userData.ecoReserved = null; s.relic = null; }
      clearBeam(s);
      restoreY(c, s);
      log(pick([`附近一隻愛張開翅膀發光，${NAME[key]}縮了一下，退開了`, `擁抱的光亮起來，${NAME[key]}本能地避開，往老家退`]));
      planReturn(key, c);
    }
  }

  // 羞恥散開的那一聲（kin.js 的 alarm 呼叫）：附近的罪退開一段，過幾秒才繼續
  const SCARED = { greed: ['貪婪被羞恥的聲音嚇到，抱緊自己退開了', '尖細的一聲，貪婪立刻縮手往後退'], gluttony: ['羞恥散開的聲音很尖，暴食連吃的都不顧，退開了', '暴食被嚇了一跳，轉身就走'],
    envy: ['嫉妒看不見羞恥，卻被牠的聲音嚇得退開', '不知道哪裡傳來尖細的一聲，嫉妒繞開了'], lust: ['羞恥散開的聲音刺了慾一下，牠鬆開目光退遠了', '慾被那一聲嚇得縮了回去'] };
  function startle(w, range, by) {
    if (!ready || isSinsActionRunning) return;
    const t = clock.getElapsedTime();
    for (const key in SCARED) {
      const s = st[key], c = sinCreatures[key];
      if (!s || !c) continue;
      const b = c.group.userData.basePos, here = worldOf(b), d = hdist(here, w);
      if (d > range || t < (s.scareAt || 0) || s.phase === 'return' || nearGate(here) || s.waitGate) continue;   // 巷口很窄，在那裡不亂跑
      // 往反方向找一個走得到的地方
      const away = Math.atan2(here.x - w.x, here.z - w.z);
      let ok = false, to = null;
      for (const [off, far] of [11, 6].flatMap((q) => [0, 0.5, -0.5, 1, -1, 1.5, -1.5].map((o) => [o, q]))) {   // 先找遠的，窄的地方就退近一點
        to = { x: here.x + Math.sin(away + off) * far, z: here.z + Math.cos(away + off) * far };
        if (s.phase === 'home') {
          const q = toLocal(to.x, to.z);
          if (!sinsInside(q) || sinsClear(q.x, q.z) < SINS_MOVE[key].r) continue;
          const way = pathToCell(b.x, b.z, SINS_MOVE[key].r + 0.12, q.x, q.z, key);
          if (way && way.length) { c.group.userData.roam.path = way; c.group.userData.roam.rest = 0; ok = true; }
        } else if (Nav.clearAt(key, to.x, to.z) >= SINS_MOVE[key].r * 0.8) ok = planInCity(key, c, to, false);
        if (ok) break;
      }
      if (s.phase === 'home' && !ok) continue;                 // 老家巷子窄，沒路可退就算了
      s.scareAt = t + 15;                                      // 剛被嚇過，一陣子內不會再嚇到
      log(pick(SCARED[key]));
      if (s.phase === 'home') continue;
      if (!ok) hold(c, 2);
      if (s.phase === 'eat' && s.relic) { giveBackRelic(s.relic); s.relic.userData.ecoReserved = null; s.relic = null; }   // 吃到一半的掉回地上
      s.counterAt = undefined; s.contested = null;
      clearBeam(s); restoreY(c, s);
      s.victim = null; s.prey = null; s.preyCd = 12; s.pause = 2.5;
      s.prowl = { x: to.x, z: to.z, axis: 'x' };
      s.phase = 'out'; s.scared = 4; s.replanT = 0;
    }
  }

  function giveWay(key, c, s) {
    s.waitT = 0;
    log(`巷口被堵著，${NAME[key]}等了一會兒，轉身回去了`);
    goHome(key, c);
    s.cool = rnd(8, 16);          // 沒有真的出去：很快會再試
  }

  const KIT = { hold, planInCity, planReturn };   // 借給 kin.js 用

  // ---------- 主更新 ----------
  // 在城外：地有高低，把身體墊到地面上；剛走到的時候記一筆
  function onGround(dt) {
    if (isSinsActionRunning) return;
    for (const key in sinCreatures) {
      if (key === 'sloth') continue;
      const c = sinCreatures[key], w = worldOf(c.group.userData.basePos), s = st[key];
      c.group.position.y += Nav.groundY(w.x, w.z);             // 動畫每幀都從 basePos.y 重算，所以不會越加越高
      const out = Nav.inWild(w.x, w.z);
      if (out && !s.wild) log(w.z < -70 ? pick([`${NAME[key]}走進了南邊的樹林`, `${NAME[key]}離開街道，身影沒進樹林裡`]) : pick([`${NAME[key]}晃到了城外的河邊`, `${NAME[key]}走出街道的盡頭，往河邊去了`]));
      s.wild = out;
    }
  }
  function update(t, dt) {
    if (!ready || typeof sinCreatures === 'undefined') return;

    if (isSinsActionRunning) return;   // 狂宴／漩渦進行中：整群定格，跨物種互動也暫停

    let outCount = 0;
    for (const key in st) if (key !== 'pride' && st[key].phase !== 'home') outCount++;   // 傲慢走空路，不佔名額
    const ll = liveLoves();
    const avgLoveEnergy = ll.length ? ll.reduce((sum, a) => sum + loveEnergyOf(a), 0) / ll.length : 0;
    flinchCheck();

    for (const key in st) {
      const s = st[key], c = sinCreatures[key];
      if (!c) continue;
      const b = c.group.userData.basePos, m = c.group.userData.roam;

      if (s.phase === 'home') {
        // 慾望慢慢累積：夜裡快、白天慢；嫉妒在愛們越亮的時候越坐不住
        let rate = DRIVE_RATE[key] * (0.55 + 0.9 * night());
        if (key === 'envy') rate *= 0.5 + avgLoveEnergy;
        s.drive = Math.min(1.2, s.drive + rate * dt);
        s.cool -= dt;
        if (s.cool <= 0 && s.drive >= s.thr && (key === 'pride' ? Feed.wantsOut() : outCount < CFG.OUT_MAX)) {
          if (tryGoOut(key, c)) { if (key !== 'pride') outCount++; }
          else s.cool = rnd(8, 15);
        }
        continue;
      }

      if (s.aside > 0) {
        s.aside -= dt;
        if (m.path.length && s.aside > 0) continue;
        s.aside = 0; s.waitGate = false; replan(key, c, s);
      }
      // 出口巷子（出口前後一小段）一次只過一隻：快到巷口先排隊，走出這一段就讓出
      const hereW = worldOf(b);
      if (gateUser === key) {
        gateT += dt;
        if (!nearGate(hereW)) gateUser = null;
        else if (gateT > 30) {                                  // 30 秒還沒過＝卡住了，先讓別隻
          gateUser = null;
          if (s.phase === 'out' && hereW.z > 84) { giveWay(key, c, s); continue; }
        }
      } else if (key !== 'pride' && nearGate(hereW) && (s.phase === 'out' || s.phase === 'return')) {
        if (!gateUser) {
          gateUser = key; gateT = 0;
          if (s.waitGate) { s.waitGate = false; replan(key, c, s); }
          s.waitT = 0;
        } else {
          // FIXED-031: 兩隻在巷子裡互相等：一隻等輪到牠、另一隻被牠擋著過不去，可以對峙一分多鐘 → 還在老家這頭的等久了就先回去
          s.waitGate = true; s.waitT = (s.waitT || 0) + dt; hold(c, 0.5);
          if (s.waitT > 12 && s.phase === 'out' && hereW.z > 84) giveWay(key, c, s);
          else if (s.waitT > 6 && hereW.z <= 84) {              // 在住宅區這頭等的：退到旁邊空地，把巷口讓出來，過一會兒再回來
            s.waitT = 0;
            if (planInCity(key, c, { x: hereW.x + (hereW.x < CFG.GATE_IN.x ? -9 : 9), z: 68 }, false)) s.aside = 12;
          }
          continue;
        }
      }

      if (m.path !== c.group.userData.ecoPath) replan(key, c, s);

      // 卡住太久就作罷（常見原因：怠慢慢吞吞地堵在出口巷子裡，大隻的過不去）
      // TODO-007: 同時三隻以上在外面時（OUT_MAX 調大），出口巷子會塞住、有的罪等一分多鐘才放棄；目前 OUT_MAX=2 較少發生
      if (s.phase === 'out' || s.phase === 'return') {
        if (!s.lastW || hdist(s.lastW, hereW) > 0.6) { s.lastW = hereW; s.stuckT = 0; }
        else s.stuckT += dt;
        if (s.stuckT > 15) {
          s.stuckT = 0; s.lastW = null;
          const sl = sinCreatures.sloth && sinCreatures.sloth.group.userData.basePos;
          const slothNear = sl && Math.hypot(sl.x - b.x, sl.z - b.z) < 8;
          if (hereW.z > SINS_ORIGIN.z + SINS_BOUND.z0 - 1) {
            if (s.phase === 'out') log(slothNear ? `怠慢癱在出口的巷子裡，${NAME[key]}擠不過去，只好轉身回去` : `${NAME[key]}在巷子裡繞來繞去，最後放棄出門`);
            goHome(key, c);
            continue;
          }
          if (s.phase === 'out') { planReturn(key, c); continue; }
          replan(key, c, s);
        }
      }

      // 趕路：在牠原本的步伐上再多走一點（只在路上，吃東西、攻擊時不加；追愛的時候再快一點）
      // 趕路：由身體的力學（gait.js）自己走快一點，不再從外面額外推一把
      const ud = c.group.userData, road = (s.phase === 'out' || s.phase === 'return') && m.path.length > 0;
      ud.hurry = road; ud.chase = road && !!s.victim;   // 追著對象時不停下來休息
      ud.boost = !road ? 1 : s.phase === 'out' && s.victim ? CFG.CHASE_BOOST : CFG.TRAVEL_BOOST;

      // 貪婪帶著囤到的碎片：碎片繞著牠飄
      if (s.carry && s.carry.length) {
        s.carry.forEach((rel, i) => {
          const a = t * 1.4 + i * Math.PI;
          rel.position.set(c.group.position.x + SINS_ORIGIN.x + Math.cos(a) * 2.4, (b.y || 1) + 1.6, c.group.position.z + SINS_ORIGIN.z + Math.sin(a) * 2.4);
          rel.rotation.y += dt * 2;
        });
      }

      if (s.phase === 'return') {
        if (!m.path.length) goHome(key, c);   // 回到出口：交還給原本的漫遊
        continue;
      }

      // 追著的愛往七大罪區飛：跟到巷口就不追了，順路回家（不然會呆站在巷口，把路堵住）
      if (s.victim && s.victim.group && Bond.inSins(s.victim.group.position)) {
        log(`那隻愛往七大罪區飛去，${NAME[key]}跟著走了一段，就順路回家了`);
        s.drive *= 0.5; planReturn(key, c);
        continue;
      }
      if (s.scared > 0) {                                      // 被羞恥嚇到：先跑遠一點，別的事等一下
        s.scared -= dt; ud.boost = CFG.CHASE_BOOST; ud.chase = road;
        if (!m.path.length) hold(c, 0.3);
        continue;
      }
      const motive = MOTIVE[key];
      if (motive === 'forage') forageTick(key, c, s, dt);
      else if (motive === 'patrol') patrolTick(key, c, s, dt);
      else if (motive === 'hunt') huntTick(key, c, s, dt);
      else if (motive === 'stalk') stalkTick(key, c, s, dt);
      else if (motive === 'court') courtTick(key, c, s, dt);

      // 走在住宅區的罪不要和愛疊在一起：把愛輕輕推開（只推位置，不改愛的想法）
      const here = worldOf(b);
      if (inCity(here)) {
        const rr = SINS_MOVE[key].r + 1.6;
        for (const a of liveLoves()) {
          const p = a.group.position, dx = p.x - here.x, dz = p.z - here.z, d = Math.hypot(dx, dz);
          if (d > 0.01 && d < rr && Math.abs(p.y - (b.y || 1)) < 3) {
            p.x += dx / d * (rr - d) * 0.5;
            p.z += dz / d * (rr - d) * 0.5;
          }
        }
      }
    }
  }

  function init() {
    for (const key in MOTIVE) {
      if (!sinCreatures[key]) continue;
      // 開場時每隻的慾望已經累積了一些（不然要等很久才有動靜）
      st[key] = { phase: 'home', cool: rnd(CFG.FIRST_COOL[0], CFG.FIRST_COOL[1]), drive: rnd(0.45, 0.85), thr: rnd(0.75, 1), victim: null, relic: null, beam: null };
    }
    logEl = document.createElement('div');
    logEl.className = 'eco-log';
    document.body.appendChild(logEl);
    ready = true;
  }

  function onSpecies(species) {
    if (logEl) logEl.style.display = species === 'void' ? 'none' : '';   // 虛無那裡要安靜：不跳鎮上的消息（日誌照記）
  }

  return { init, update, recallAt, missing: () => Math.max(0, CFG.RELIC_FULL - loveRelics.length), startle, onGround, onSpecies, log, pathToCell, CFG, history, _state: st };
})();
