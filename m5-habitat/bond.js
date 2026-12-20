// =============================================================
// bond.js：羞恥和愛（M5，2026-12-18）
// -------------------------------------------------------------
// 使用者的設定（主軸：善意也是傷害）：
//   ① 愛的本性是靠近、擁抱；羞恥一被碰到就散掉。愛的善意，對羞恥是傷害。
//      愛太近、發出擁抱光 → 羞恥泛紅、逃開；真的碰到 → 解體
//   ② 某一隻愛如果只是停在遠處、待得夠久，羞恥會慢慢不那麼緊張，允許「那一隻」再近一點。
//      只認那一隻，不是所有愛。下次那隻愛又急著衝過來，信任就倒退。
//
// 怎麼做到：
//   - 每隻羞恥心裡各有一份 trust（對哪一隻愛、多信任 0~1），別隻愛的份要從零開始
//   - 信任越高，羞恥能忍受的距離越短（COMFORT：陌生 10.5 公尺 → 很熟 3.5 公尺），但永遠不會是 0
//   - 每隻愛有自己的耐心 patience：有耐心就停在門口等；沒耐心就飛過去想抱
//     抱散過羞恥的愛會變得比較小心；等久了，想抱的本性又會慢慢回來
//   - 沒有計分、沒有成功失敗；使用者點選的愛也照同一套規則
// 羞恥原本的規則（同類相遇 20% 自毀、緩衝、泛紅、護核）都沒有改。
// 座標：愛用世界座標；羞恥用競技場區內座標（世界 = 區內 + SHAME_ORIGIN）
// =============================================================
const Bond = (function () {
  const CFG = {
    FAR: 10.5, NEAR: 3.5,          // 羞恥能忍受愛多近：完全不認識 → 很熟（公尺）
    NOTICE: 11,                    // 比忍受距離再遠這麼多，都還「看得到牠在那裡」
    LEARN: 110,                    // 安靜地待著，大約多少秒才會完全信任（要來好幾次）
    VISITORS: 2,                   // 同時最多幾隻愛去找羞恥
    LONGING: 85,                   // 愛大約多久會想去一次（秒）
    WAIT: [35, 60],                // 一次待多久（秒）
    CURIO: 130,                    // 愛大約多久會想往七大罪區那頭飛一次（秒）
    OUTDOOR: 300,                  // 愛大約多久會想去河邊或樹林一次（秒；同時最多一隻）
    OUTSTAY: [35, 80],             // 在那裡待多久（秒）
    STRAY: [45, 100],              // 在七大罪區待多久（秒）
  };
  const rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const log = (m) => { if (typeof Ecology !== 'undefined' && Ecology.log) Ecology.log(m); };
  const said = {};                 // 同一種觀察筆記不要一直重複
  function note(key, gap, arr) { const t = clock.getElapsedTime(); if (said[key] && t - said[key] < gap) return; said[key] = t; log(pick(arr)); }
  const GATE = { x: SHAME_ORIGIN.x + 13.5, z: 0 }, CITY = { x: -42, z: 0 }, CITY_N = { x: 0, z: 42 }, CITY_E = { x: 42, z: 0 }, CITY_S = { x: 0, z: -42 };   // 競技場的入口通道；回住宅區的兩個路口（競技場那頭、七大罪那頭）
  const _v = new THREE.Vector3();

  // ---------- 愛 ----------
  function mind(a) {
    if (!a.bond) a.bond = { longing: rnd(0.1, 0.8), patience: rnd(0.35, 0.8), curio: rnd(0, 0.9), air: rnd(0, 0.9), v: 0, px: a.group.position.x, pz: a.group.position.z, glow: false, touched: null };
    return a.bond;
  }
  const trustOf = (s, a) => (s.trust && s.trust[a.id]) || 0;
  const inSins = (p) => p.z > 72;                              // 在七大罪區（或出口巷子裡）
  const outside = (p) => inArenaSide(p.x, p.z) || inSins(p) || Nav.inWild(p.x, p.z);               // 離開住宅區了（往競技場的路、競技場、七大罪區）
  // 愛飛得到的範圍：住宅區大圓＋往競技場的路＋競技場裡面＋出口巷子＋七大罪區
  //   pad＝離邊界多遠；巷子前後兩端互相重疊，所以南北向的 pad 最多只算 1
  //   第一個＝大街往西、直直通進競技場缺口的路
  const NORTH = [[SHAME_ORIGIN.x + 5, 0, -8, 8], [-8, 8, 0, 80], [0, 6.8, 76, 88], [SINS_BOUND.x0, SINS_BOUND.x1, SINS_ORIGIN.z + SINS_BOUND.z0, SINS_ORIGIN.z + SINS_BOUND.z1],
    [60, 92, -8, 8], [-8, 8, -92, -60]];                                     // 往東出城到河邊、往南出城到樹林
  function inRange(x, z, pad) {
    if (Math.hypot(x, z) <= LOVE_FOLLOW_RANGE - pad) return true;
    if (Nav.state(x, z) === 1) return true;                                  // 河岸、樹林
    for (const b of NORTH) if (x > b[0] + pad && x < b[1] - pad && z > b[2] + Math.min(pad, 1) && z < b[3] - Math.min(pad, 1)) return true;
    return Math.hypot((x - SHAME_ORIGIN.x) / (SHAME_ARENA_A + 1 - pad), (z - SHAME_ORIGIN.z) / (SHAME_ARENA_B + 1 - pad)) <= 1;
  }
  function clampRange(p) {
    if (inRange(p.x, p.z, 0)) return;
    const c = [], open = Nav.state(p.x, p.z) && Nav.nearOpen(p.x, p.z);
    if (open) c.push([open.x, open.z]);                                      // 在河邊或坡上踩過頭：退回最近的空地
    const d = Math.hypot(p.x, p.z) || 1;
    c.push([p.x / d * LOVE_FOLLOW_RANGE, p.z / d * LOVE_FOLLOW_RANGE]);
    const ex = (p.x - SHAME_ORIGIN.x) / (SHAME_ARENA_A + 1), ez = (p.z - SHAME_ORIGIN.z) / (SHAME_ARENA_B + 1), e = Math.max(1, Math.hypot(ex, ez));
    c.push([SHAME_ORIGIN.x + ex / e * (SHAME_ARENA_A + 1), SHAME_ORIGIN.z + ez / e * (SHAME_ARENA_B + 1)]);
    for (const b of NORTH) c.push([clamp(p.x, b[0], b[1]), clamp(p.z, b[2], b[3])]);
    c.sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.z) - Math.hypot(b[0] - p.x, b[1] - p.z));
    p.x = c[0][0]; p.z = c[0][1];
  }

  function begin(a, phase) {
    const ai = a.ai;
    ai.state = 'visit';
    ai.visit = { phase, t: 0, path: null, focus: null, hugged: false };
  }
  // 漫遊中：想靠近羞恥的心情慢慢累積；回傳 true＝決定出發了
  function longing(a, dt) {
    const m = mind(a);
    if (outside(a.group.position)) { begin(a, 'leave'); return true; }    // 被放在半路上：自己回去
    // 好奇：偶爾有一隻會往七大罪區那頭飛。大家主要還是待在住宅區，同時最多一隻
    m.curio += dt / CFG.CURIO * rnd(0.4, 1.6);
    if (m.curio >= 1 && loveEnergy > 0.7 && !loveAgents.some((o) => o !== a && !o.dead && o.ai.visit && o.ai.visit.stray)) {
      const dest = Nav.spot(1.9, 'sins');
      m.curio = 0;
      if (dest) {
        begin(a, 'stray'); Object.assign(a.ai.visit, { stray: true, dest, stay: rnd(CFG.STRAY[0], CFG.STRAY[1]), look: 0, seen: 0 });
        log(pick(['一隻愛離開了街道，往七大罪住的那頭飛去', '工業區的霧裡有東西在動，一隻愛飛過去看']));
        return true;
      }
    }
    // 到河邊、樹林裡走走：不為了誰
    m.air += dt / CFG.OUTDOOR * rnd(0.4, 1.6);
    if (m.air >= 1 && loveEnergy > 0.7 && !loveAgents.some((o) => o !== a && !o.dead && o.ai.visit && o.ai.visit.place)) {
      const place = Math.random() < 0.5 ? 'river' : 'wood', dest = Nav.spot(1.9, place);
      m.air = 0;
      if (dest) {
        begin(a, 'outdoor'); Object.assign(a.ai.visit, { place, dest, stay: rnd(CFG.OUTSTAY[0], CFG.OUTSTAY[1]), look: 0, seen: 0 });
        log(place === 'river' ? pick(['一隻愛離開街道，往東邊的河飛去', '一隻愛聽見水聲，慢慢飛出了住宅區']) : pick(['一隻愛飛出住宅區，往南邊的樹林去了', '一隻愛離開街道，朝樹林的方向飛去']));
        return true;
      }
    }
    let known = 0;
    for (const s of shameAgents) known = Math.max(known, trustOf(s, a));
    m.longing += dt / CFG.LONGING * (0.7 + known * 0.8);                   // 有牽掛的，比較常想去
    if (m.longing < 1 || loveEnergy < 0.65) return false;
    if (loveAgents.filter((o) => !o.dead && o.ai.state === 'visit').length >= CFG.VISITORS) return false;
    begin(a, 'go');
    log(known > 0.15
      ? pick(['一隻愛又往競技場飛去，牠好像記得那裡有誰', '那隻愛又想起競技場裡的羞恥，慢慢飛了過去'])
      : pick(['一隻愛聽見競技場那頭的騷動，離開住宅區飛了過去', '一隻愛往競技場的方向飛，想去抱抱那些發抖的生物']));
    return true;
  }
  function follow(a, p, dest, dt) {        // 沿著走得通的路飛；到了回傳 true
    const v = a.ai.visit;
    if (!v.path) {
      // FIXED-029: 愛抱完羞恥停在競技場門口偏一側時，腳下不算「離邊界夠遠」→ 找不到回家的路，在原地轉好幾分鐘。起點附近放寬
      const pts = Nav.path(1.9, { x: p.x, z: p.z }, dest, (x, z) => inRange(x, z, 2.5) || (Math.hypot(x - p.x, z - p.z) < 6 && inRange(x, z, 0)))
        || Nav.path(1.9, { x: p.x, z: p.z }, dest);
      v.path = pts ? pts.slice(1) : [dest];
    }
    while (v.path.length && Math.hypot(v.path[0].x - p.x, v.path[0].z - p.z) < 1.8) v.path.shift();
    if (!v.path.length) return true;
    a.ai.target.set(v.path[0].x, 0, v.path[0].z);
    return false;
  }
  // 在七大罪區裡飛：慢慢看、停一下；太靠近哪一隻罪就自己讓開
  function strayTick(a, p, v, dt) {
    const inside = p.z > 88;
    if (inside) v.seen += dt;
    if (v.seen > v.stay || v.t > 200) { v.phase = 'leave'; v.t = 0; v.path = null; note('stray1', 30, ['那隻愛在七大罪區繞了一圈，飛回住宅區了', '愛帶著暗了一點的光，從霧裡飛回來']); return 0; }
    if (v.look > 0) { v.look -= dt; if (v.look <= 0) { v.dest = Nav.spot(1.9, 'sins') || v.dest; v.path = null; v.flee = false; } }
    if (inside && !v.flee) for (const k in sinCreatures) {
      const b = sinCreatures[k].group.userData.basePos, dx = p.x - b.x - SINS_ORIGIN.x, dz = p.z - b.z - SINS_ORIGIN.z;
      if (Math.hypot(dx, dz) > SINS_MOVE[k].r + (k === 'sloth' ? 1.8 : 4) || Math.abs(p.y - b.y) > 6) continue;
      // 挑離那隻罪最遠的去處
      let best = null;
      for (let i = 0; i < 4; i++) { const q = Nav.spot(1.9, 'sins'); if (!q) continue; const d = Math.hypot(q.x - b.x - SINS_ORIGIN.x, q.z - b.z - SINS_ORIGIN.z); if (!best || d > best.d) best = { x: q.x, z: q.z, d }; }
      if (best) { v.dest = best; v.path = null; v.look = 0; v.flee = true; loveEnergy = Math.max(0, loveEnergy - 0.03); }
      note('stray2', 40, ['愛在霧裡撞見了一隻罪，光縮了一下，繞開了', '愛和一隻罪在巷子裡打了照面，愛先讓開了']);
      break;
    }
    if (v.look > 0) return 0;
    if (follow(a, p, v.dest, dt)) { v.look = rnd(2, 7); v.flee = false; return 0; }
    return v.flee ? 3.6 : inside ? 1.9 : 4;
  }
  // 在河邊、樹林裡：飛一小段、停下來看一陣子、再換個地方
  function outdoorTick(a, p, v, dt) {
    const there = Nav.inWild(p.x, p.z);
    if (there) v.seen += dt;
    if (v.seen > v.stay || v.t > 240) { v.phase = 'leave'; v.t = 0; v.path = null; return 0; }
    if (v.look > 0) {
      v.look -= dt;
      if (v.place === 'river') a.heading = loveLerpAngle(a.heading, Math.PI / 2, Math.min(1, dt * 0.8));   // 面向河
      if (v.look <= 0) {
        let best = null;                     // 下一個點挑近的，不要每次都橫越整片樹林
        for (let i = 0; i < 4; i++) { const q = Nav.spot(1.9, v.place); if (!q) continue; const d = Math.abs(Math.hypot(q.x - p.x, q.z - p.z) - 14); if (!best || d < best.d) best = { x: q.x, z: q.z, d }; }
        v.dest = best || v.dest; v.path = null;
      }
      return 0;
    }
    if (follow(a, p, v.dest, dt)) {
      v.look = rnd(5, 14);
      note(v.place, 60, v.place === 'river' ? ['愛停在河岸上，看著水從面前流過去', '愛飛到了河邊，光映在水面上'] : ['愛在樹林裡停了下來，光落在樹幹之間', '愛低低地穿過樹林，翅膀收得很小心']);
      return 0;
    }
    return there ? 2 : 4;
  }
  // 救援：倒下的同伴在別的生態系時，直直飛過去會撞牆 → 每隔幾秒照地圖找一次路。回傳 false＝不需要
  function rescueRoute(a, p, q, dt) {
    if ((!outside(p) && !outside(q)) || Math.hypot(p.x - q.x, p.z - q.z) < 4) return false;
    const r = a.bond.route || (a.bond.route = { t: 0, path: [] });
    r.t -= dt;
    if (r.t <= 0) { r.t = 3; const pts = Nav.path(1.9, { x: p.x, z: p.z }, { x: q.x, z: q.z }, (x, z) => inRange(x, z, 1.5)); r.path = pts ? pts.slice(1) : []; }
    while (r.path.length && Math.hypot(r.path[0].x - p.x, r.path[0].z - p.z) < 1.8) r.path.shift();
    if (!r.path.length) return false;
    a.ai.target.set(r.path[0].x, 0, r.path[0].z);
    return true;
  }
  const worldPos = (s) => ({ x: s.group.position.x + SHAME_ORIGIN.x, y: s.group.position.y, z: s.group.position.z + SHAME_ORIGIN.z });
  function chooseFocus(a) {                // 最熟的那一隻；都不熟就挑最近的
    const p = a.group.position;
    const here = shameAgents.filter((s) => !s.trip);   // 出門在外的不算
    return (here.length ? here : shameAgents).slice().sort((s, q) => (trustOf(q, a) - trustOf(s, a)) * 40 + dist(s, p) - dist(q, p))[0];
  }
  function dist(s, p) { return Math.hypot(s.group.position.x + SHAME_ORIGIN.x - p.x, s.group.position.z + SHAME_ORIGIN.z - p.z); }
  const comfort = (tr) => CFG.FAR + (CFG.NEAR - CFG.FAR) * tr;

  // 愛去找羞恥的這一趟（在 loveThink 裡呼叫，這時全域變數就是這隻愛的）
  function tickLove(a, p, dt) {
    const ai = a.ai, v = ai.visit, m = mind(a);
    let speed = 0, y = LOVE_HOVER_Y + a.hoverOff;
    v.t += dt;
    if (v.focus && v.focus.trip) v.focus = chooseFocus(a);
    loveEnergy = Math.max(0, loveEnergy - LOVE_DRAIN_PER_SEC * 0.5 * dt);
    if (v.phase !== 'leave' && v.phase !== 'sorry' && loveEnergy < 0.38) { v.phase = 'leave'; v.t = 0; v.path = null; }

    if (v.phase === 'stray') speed = strayTick(a, p, v, dt);
    else if (v.phase === 'outdoor') speed = outdoorTick(a, p, v, dt);
    else if (v.phase === 'go') {
      speed = 4;
      if (follow(a, p, GATE, dt)) {
        v.focus = chooseFocus(a);
        v.t = 0;
        if (Math.random() < m.patience) {
          v.phase = 'wait'; v.waitFor = rnd(CFG.WAIT[0], CFG.WAIT[1]);
          note('wait', 40, ['愛停在競技場的門口，沒有再往前', '那隻愛停在很遠的地方，只是看著']);
        } else v.phase = 'rush';
      } else if (v.t > 90) { v.phase = 'leave'; v.t = 0; v.path = null; }
    } else if (v.phase === 'wait') {
      const f = v.focus, w = worldPos(f), d = dist(f, p), want = comfort(trustOf(f, a)) + 1.2;
      const face = Math.atan2(w.x - p.x, w.z - p.z);
      y = LOVE_HOVER_Y - 0.5;
      if (v.creep > 0) {                   // 慢慢往前挪一小段
        v.creep -= dt;
        if (d > want + 0.6 && f.state !== 'burst') { speed = 0.75; ai.target.set(w.x, 0, w.z); } else v.creep = 0;
      } else {
        a.heading = loveLerpAngle(a.heading, face, Math.min(1, dt * 1.2));
        if (trustOf(f, a) > 0.12 && d > want + 2 && Math.random() < dt * 0.35) v.creep = rnd(1.5, 4);
      }
      if (v.t > v.waitFor) {
        m.patience = clamp(m.patience - 0.07, 0.15, 0.92);       // 等久了，想抱的心情又浮上來
        if (Math.random() > m.patience + 0.15 && loveEnergy > 0.5) { v.phase = 'rush'; v.t = 0; note('giveup', 20, ['等了很久的愛，終於忍不住張開翅膀飛過去', '那隻愛忘了要慢，急著往羞恥飛去']); }
        else {
          v.phase = 'leave'; v.t = 0; v.path = null;
          note('bye', 20, trustOf(f, a) > 0.5 ? ['愛安靜地離開了。有一隻羞恥沒有躲，看著牠走'] : ['愛待了一陣子，什麼也沒做，又飛回住宅區']);
        }
      }
    } else if (v.phase === 'rush') {
      const f = v.focus, w = worldPos(f), d = dist(f, p);
      ai.target.set(w.x, 0, w.z);
      y = w.y + 0.3;
      speed = !isLoveAssimilating ? 3.6 : v.hugT < 1.3 ? 4.8 : 1.2;   // 張開翅膀時往前撲抱，抱滿後慢下來
      if (!v.hugged && d < 5 && loveWingMode === 'normal' && !isLoveAssimilating) {
        v.hugged = true; v.hugT = 0;
        triggerLoveAssimilate(true);       // 愛原本的擁抱（不另外扣能量，免得累倒在競技場）
        note('hug', 15, ['愛張開翅膀，想抱住羞恥；羞恥卻只看見一片逼近的光', '擁抱的光亮起來，羞恥整團泛紅']);
      }
      if (v.hugged) v.hugT += dt;
      if (m.touched || (v.hugged && v.hugT > 4.2 && !isLoveAssimilating) || v.t > 18) {
        m.patience = clamp(m.patience + (m.touched ? 0.22 : 0.06), 0.15, 0.92);   // 抱散過一次，下次會小心一點
        v.phase = 'sorry'; v.t = 0;
      }
    } else if (v.phase === 'sorry') {      // 愣在原地，不知道自己做錯了什麼
      if (v.t > 3.5 && !isLoveAssimilating) {
        new TWEEN.Tween(loveGroup.scale).to({ x: 1, y: 1, z: 1 }, 900).start();
        if (m.touched) note('sorry', 20, ['愛停在原地，翅膀慢慢收起來，好像不懂自己做錯了什麼', '愛看著散掉的羞恥，退開了']);
        v.phase = 'leave'; v.t = 0; v.path = null;
      }
    } else {                               // leave：回住宅區
      speed = 3;
      if (!v.home) v.home = inSins(p) ? CITY_N : Nav.inWild(p.x, p.z) ? (p.x > 60 ? CITY_E : CITY_S) : CITY;                        // 從哪一頭出去的，就從哪一頭回來
      if (follow(a, p, v.home, dt) || v.t > 120) {
        if (!v.place) { m.longing = rnd(0, 0.25); m.touched = null; }
        ai.state = isLoveFeeding ? 'forage' : 'wander'; ai.retargetT = 0; ai.visit = null;
      }
    }
    return { speed, y };
  }

  // ---------- 每幀先量一次：每隻愛動多快、有沒有在發擁抱光 ----------
  let near = [];
  function update(dt) {
    near = [];
    for (const a of loveAgents) {
      if (a.dead || a.dying || !a.group) continue;
      const m = mind(a), p = a.group.position;
      if (m.jolt > 0) jump(a, m, p, dt);
      const v = dt > 0 ? Math.min(12, Math.hypot(p.x - m.px, p.z - m.pz) / dt) : 0;
      m.px = p.x; m.pz = p.z; m.v += (v - m.v) * Math.min(1, dt * 4);
      if (Math.hypot(p.x - SHAME_ORIGIN.x, p.z - SHAME_ORIGIN.z) > 55 && !shameAgents.some((s) => s.trip)) continue;   // 有羞恥在外面走動時，城裡的愛也要看
      if (inSinsHome(p.x, p.z)) for (const k in sinCreatures) {                          // 在七大罪區裡不要和罪疊在一起（住宅區那邊由 ecology.js 處理）
        const b = sinCreatures[k].group.userData.basePos, dx = p.x - b.x - SINS_ORIGIN.x, dz = p.z - b.z - SINS_ORIGIN.z, d = Math.hypot(dx, dz) || 0.01, rr = SINS_MOVE[k].r + 1.6;
        if (d < rr && Math.abs(p.y - b.y) < 3) { const q = (rr - d) * Math.min(1, dt * 6); p.x += dx / d * q; p.z += dz / d * q; }
      }
      m.glow = a === loveCur ? isLoveAssimilating : a.assimilating;
      near.push(a);
    }
    Kin.update(dt);
  }

  // ---------- 被羞恥散開的聲音嚇到：往後彈開 ----------
  function startle(w, range, cause) {
    const t = clock.getElapsedTime();
    for (const a of loveAgents) {
      if (a.dead || a.dying || !a.group) continue;
      const p = a.group.position, dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz) || 0.01, m = mind(a), ai = a.ai, v = ai.visit;
      if (d > range || !['wander', 'forage', 'visit'].includes(ai.state) || t < (m.joltAt || 0)) continue;   // 正在救同伴、互相擁抱、倒下的不受影響
      m.joltAt = t + 8;
      m.jolt = 0.9; m.jx = dx / d; m.jz = dz / d;
      if (v && v.phase === 'wait') v.creep = 0;
      if (v && v.phase === 'rush' && !(cause === 'love' && d < 5)) { m.patience = clamp(m.patience + 0.1, 0.15, 0.92); v.phase = 'sorry'; v.t = 0; }   // 還沒抱到就被嚇住（抱到的那隻照原本的規則走）
      if (ai.state === 'wander') ai.retargetT = 0;
      note('jolt', 25, ['羞恥散開時尖細的一聲，把旁邊的愛嚇得往後彈開', '愛被羞恥的聲音嚇了一跳，退遠了一點']);
    }
  }
  function jump(a, m, p, dt) {
    const s = 9 * m.jolt * dt, nx = p.x + m.jx * s, nz = p.z + m.jz * s;
    m.jolt -= dt;
    if (inRange(nx, nz, 1) && !loveBlocked(nx, nz, LOVE_BODY_R)) { p.x = nx; p.z = nz; m.px += m.jx * s; m.pz += m.jz * s; }   // 這一下不算「愛動得很快」，不然羞恥又會更怕
    else m.jolt = 0;
  }

  // ---------- 羞恥：對每一隻愛的反應 ----------
  function feel(s, dt) {
    if (s.fear === undefined) { s.fear = 0; s.trust = {}; s.blush = 0; }
    const p = s.group.position;
    let push = 0, ax = 0, az = 0, calm = 0;
    for (const a of near) {
      const m = a.bond, q = a.group.position, dx = p.x + SHAME_ORIGIN.x - q.x, dz = p.z + SHAME_ORIGIN.z - q.z;
      const d = Math.hypot(dx, dz) || 0.01, tr = trustOf(s, a);
      if (d > CFG.FAR + CFG.NOTICE + 6) continue;
      const reach = 1.1 + 1.15 * a.group.scale.x;                          // 兩邊身體碰在一起的距離
      if (d < reach && Math.abs(p.y - q.y) < reach + 0.4 && shameCanStartle(s)) {
        shameBurst(s, 'love');
        s.trust[a.id] = tr * 0.35;                                          // 信任不會歸零，但要重新慢慢來
        for (const o of shameAgents) if (o !== s && o.trust && o.trust[a.id] && Math.hypot(o.group.position.x - p.x, o.group.position.z - p.z) < 9) o.trust[a.id] *= 0.8;   // 旁邊看到的也會怕
        s.fear = 1; m.touched = s;
        note('touch', 8, !m.glow ? ['羞恥慌亂中擦到了愛，整團散開。愛什麼也沒做', '只是輕輕碰到，羞恥就散了；愛停住，不敢動'] : tr > 0.4
          ? ['本來願意讓牠靠近的羞恥，一碰就散了；牠們之間又變遠了', '那隻愛太急了。好不容易靠近的距離，一下子退了回去']
          : ['愛的翅膀才剛碰到，羞恥就整團散開', '愛抱住了羞恥，懷裡卻只剩散開的線條']);
        continue;
      }
      const R = comfort(tr) * (m.glow ? 1.35 : 1) * (1 + Math.min(0.5, m.v * 0.1)) * (s.trip ? 0.45 : 1) * (s.shelter ? 0.5 : 1);   // 發光、動得快，都會讓羞恥想離更遠
      if (d < R) {
        const k = 1 - d / R, f = k * (0.45 + 0.3 * m.v + (m.glow ? 1.1 : 0)) * (1 - 0.5 * tr);
        push += f; ax += dx / d * f; az += dz / d * f;
        if ((m.v > 1.6 || m.glow) && tr > 0 && s.state !== 'burst') {   // 已經散掉的就不再往下扣：倒退，不是歸零
          s.trust[a.id] = Math.max(0, tr - dt * 0.14 * (0.3 + k));
          if (tr > 0.35) note('back', 25, ['那隻愛這次靠得太快，羞恥又把自己縮遠了']);
        }
      } else if (d < R + CFG.NOTICE && m.v < 1 && !m.glow && s.state !== 'burst') {
        const focus = a.ai.visit && a.ai.visit.focus === s;                // 愛看著的那一隻感受最深
        const t2 = Math.min(1, tr + dt / CFG.LEARN * (focus ? 1 : 0.35));
        s.trust[a.id] = t2;
        if (tr < 0.3 && t2 >= 0.3) note('t1' + s.id, 60, ['有一隻羞恥發抖得沒那麼厲害了，那隻愛一直停在原地', '羞恥偷看了那隻愛好幾次，沒有逃走']);
        if (tr < 0.7 && t2 >= 0.7) note('t2' + s.id, 60, ['羞恥讓那隻愛待在比較近的地方。換作別隻愛，牠早就逃了']);
        calm = Math.max(calm, tr);
      }
    }
    if (s.stiff > 0) s.stiff -= dt;
    const k = Kin.feel(s, dt);                                              // 七大罪的部分在 kin.js
    push += k.push; ax += k.ax; az += k.az; calm = Math.max(calm, k.calm);
    s.fear = clamp(s.fear + (push > 0.02 ? push * 1.4 : -0.4) * dt, 0, 1);
    s.calm = push > 0.02 ? 0 : calm;                                         // 熟悉的愛安靜地在旁邊：比較敢停下來
    s.wary = push > 0.02 ? Math.atan2(ax, az) : null;                        // 想躲開的方向
    if (s.state === 'roam' && s.f < 0.25 && s.wary !== null && !s.trip) {
      if (s.mode === 'bolt' || s.mode === 'scurry') s.aim += _angDiff(s.aim, s.wary) * Math.min(1, dt * 4 * Math.min(1, push * 2));
      else if (s.fear > 0.45 && !(s.stiff > 0)) {
        if (Math.random() < 0.3) { s.stiff = 0.9 + Math.random() * 1.1; s.mode = 'freeze'; s.modeT = s.stiff; }   // 有時嚇到動不了（很多動物被逼近時會僵直）
        else { shameBolt(s, s.wary + (Math.random() - 0.5) * 1.1); s.fear *= 0.75; }
      }
    }
    // 泛紅：越怕越紅（真正的「泛紅」狀態、剛恢復的緩衝期由原本的程式管顏色）
    s.blush += (s.fear - s.blush) * Math.min(1, dt * 5);
    if (!s.flushed && s.state !== 'burst' && s.immuneT < 1.9 && (s.blush > 0.01 || s.blushOn)) {
      const b = s.blush > 0.01 ? s.blush : 0;
      s.blushOn = b > 0;
      s.inkMat.color.setRGB(0.769 + 0.151 * b, 0.118 - 0.088 * b, 0.29 - 0.25 * b);
      [s.faceMat, s.accentMat].forEach((c) => c.color.setRGB(0.078 + 0.4 * b, 0.063, 0.055));
    }
  }

  function init() {
    loveAgents.forEach(mind);
    Kin.init();
    const first = loveAgents[0];           // 開場不久就有一隻愛想去看看（不然要等一分多鐘）
    if (first) { first.bond.longing = 0.9; loveWith(first, () => { loveEnergy = Math.max(loveEnergy, 0.9); }); }
  }
  return { init, update, feel, startle, longing, rescueRoute, inSins, tickLove, begin, outside, inRange, clampRange, trustOf, comfort, CFG };
})();
