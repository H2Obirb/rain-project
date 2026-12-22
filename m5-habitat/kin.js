// =============================================================
// kin.js：羞恥和七大罪、羞恥和日夜（M5，2026-12-18）
// -------------------------------------------------------------
// 使用者的設定：有的是威脅，有的意外成了庇護
//   慾：被泛紅的羞恥吸引、纏上去；那種目光讓羞恥越紅越想逃，羞恥越紅慾越興奮，兩邊互相加劇
//   暴怒：撲擊和躁動會把附近的羞恥直接嚇散；看到東西四散，牠反而痛快（怒氣消掉）
//   嫉妒：只盯最亮的東西，完全看不見羞恥；羞恥因為「不被看見」而安心
//   怠慢：什麼都不看。羞恥會靠過去躲著休息，兩邊互不打擾
//   傲慢：要被看的 vs 怕被看的。羞恥遠遠看到傲慢就縮小、避開
//   日夜：白天容易被看見，躲著；夜裡才敢出來走動
// 貪婪、暴食使用者沒有指定 → 維持「靠太近會怕、碰到會散」的基本反應。
//
// 怠慢幾乎不動，羞恥要自己去找牠：入夜後偶爾有一隻溜出競技場，壓低身體，跑跑停停穿過住宅區，
// 躲到怠慢身邊；或是躲進住宅區、七大罪區的牆角。天亮了還沒走，就一直躲到下一個晚上。
// 所以別的生態系裡多半找得到一兩隻羞恥，但大多數還是待在競技場。
// 座標：羞恥的 group.position 一律是競技場區內座標（世界 = 區內 + SHAME_ORIGIN），出門在外也一樣。
// =============================================================
const Kin = (function () {
  const CFG = { OUT_MAX: 3, OUT_GAP: [12, 30], ALARM: 13, REST: [45, 90], HIDE: [50, 160], SIGHT: 14, PRIDE_SIGHT: 34, SHELTER: 6.5 };
  const rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const said = {};
  function note(key, gap, arr) { const t = clock.getElapsedTime(); if (said[key] && t - said[key] < gap) return; said[key] = t; Ecology.log(pick(arr)); }
  const W = (s) => ({ x: s.group.position.x + SHAME_ORIGIN.x, z: s.group.position.z + SHAME_ORIGIN.z });
  const sinW = (k) => { const b = sinCreatures[k].group.userData.basePos; return { x: b.x + SINS_ORIGIN.x, y: b.y, z: b.z + SINS_ORIGIN.z }; };
  const night = () => (typeof World === 'undefined' ? 1 : World.night);
  const shy = () => 1 - night();                            // 白天＝1：容易被看見，比較躲
  const GATE_X = 3.4;                                        // 七大罪老家的出口巷子

  // ---------- 羞恥對每一隻罪的感覺（bond.js 的 feel 每幀呼叫）----------
  function feel(s, dt) {
    const p = W(s), r = { push: 0, ax: 0, az: 0, calm: 0 };
    let small = 0;
    const sl = sinW('sloth');
    s.shelter = Math.hypot(p.x - sl.x, p.z - sl.z) < CFG.SHELTER;
    const away = s.trip ? 0.5 : 1, hush = s.shelter ? 0.1 : 1;  // 在外面時壓低身體偷偷走；躲在怠慢旁邊時幾乎不怕
    const add = (dx, dz, d, f) => { f *= hush; r.push += f; r.ax += dx / d * f; r.az += dz / d * f; };
    for (const k in sinCreatures) {
      const o = sinW(k), dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 0.01, rad = SINS_MOVE[k].r;
      if (d > 36) continue;
      if (k === 'sloth') { if (s.shelter) r.calm = 1; continue; }
      if (k === 'pride') {                                    // 不必靠近：遠遠看到就縮起來，慢慢往反方向挪
        small = clamp((CFG.PRIDE_SIGHT - d) / 12, 0, 1);
        if (d < 20 && !s.trip) add(dx, dz, d, 0.22 * (1 - d / 20));
        if (small > 0.7) note('pride', 45, ['傲慢從高處飄過，羞恥把自己縮得很小', '一個要被看見，一個怕被看見。傲慢經過時，羞恥全縮了起來']);
        continue;
      }
      if (k === 'envy') {                                     // 嫉妒看不見羞恥：不怕、不會被嚇散，只是讓開一點
        if (d < 8) { r.calm = Math.max(r.calm, 0.6); note('envy', 60, ['嫉妒從羞恥身邊走過，一眼也沒有看牠', '嫉妒只看得見發亮的東西。羞恥待在牠旁邊，難得安靜下來']); }
        if (d < rad + 1.1) { s.group.position.x += dx / d * (rad + 1.1 - d) * Math.min(1, dt * 5); s.group.position.z += dz / d * (rad + 1.1 - d) * Math.min(1, dt * 5); }
        continue;
      }
      if (s.shelter) { if (d < rad + 5) add(dx, dz, d, 0.3); continue; }
      const touch = d < rad * 0.7 + 1, stomp = k === 'wrath' && d < 4.4 && SinGait._state.wrath.air;   // 暴怒跳來跳去的躁動，光是落在旁邊就夠了
      if ((touch || stomp) && shameCanStartle(s)) { shameBurst(s, k === 'wrath' ? 'wrath' : 'object', k); s.fear = 1; if (k === 'wrath') note('stomp', 25, ['暴怒只是經過，旁邊的羞恥就嚇散了']); continue; }
      const R = (rad + (k === 'wrath' ? 9 : 6.5)) * away;
      if (d < R) add(dx, dz, d, (1 - d / R) * 2);
    }
    // 慾的注視：被盯著就會一直紅上去
    if (s.gaze > 0) {
      s.fear = Math.min(1, s.fear + dt * (0.45 + 0.6 * s.gaze));
      s.stim += dt * (0.05 + 0.12 * s.gaze);
      if (s.stim >= SHAME_FLUSH_AT && s.blush > 0.7 && shameCanStartle(s)) {
        shameSetFlush(s, true, SHAME_FLUSH_TIME + Math.random() * 4);
        note('flush', 20, ['羞恥在慾的目光裡整團燒紅，慾反而靠得更近', '越紅就越被看，越被看就越紅。羞恥失控地亂竄']);
      }
      s.gaze = 0;                                             // 每幀由慾重新給；沒被看著就沒有
    }
    s.small = (s.small || 0) + (Math.max(small, s.trip && !s.shelter ? 0.35 : 0, 0.25 * shy()) - (s.small || 0)) * Math.min(1, dt * 2.5);
    return r;
  }

  // ---------- 暴怒、慾在外面遇到羞恥（ecology.js 的 huntTick / courtTick 先問這裡）----------
  //   回傳 true＝這一幀由這裡接手
  function canSee(key, here) {
    return shameAgents.filter((s) => s.state !== 'burst' && !s.shelter && s.f < 0.2 && Math.hypot(W(s).x - here.x, W(s).z - here.z) < CFG.SIGHT);
  }
  function prey(key, c, s, dt, E) {
    const b = c.group.userData.basePos, here = { x: b.x + SINS_ORIGIN.x, z: b.z + SINS_ORIGIN.z };
    s.preyCd = Math.max(0, (s.preyCd || 0) - dt);
    if (s.phase === 'out' && !s.victim && !s.preyCd && here.z < 74) {
      const seen = canSee(key, here);
      if (!seen.length) return false;
      const near = (q) => Math.hypot(W(q).x - here.x, W(q).z - here.z);
      if (key === 'lust') seen.sort((x, y) => (y.blush - x.blush) * 12 + near(x) - near(y));        // 慾：最紅的那一隻
      else seen.sort((x, y) => near(x) - near(y));                                                    // 暴怒：最近的
      s.prey = seen[0]; s.actT = 0; s.hit = false; s.excite = 0.15; s.replanT = 0;
      s.phase = key === 'lust' ? 'gaze' : 'glare';
      s.stareFor = rnd(0.7, 2);
      E.hold(c, 99);
      if (key === 'lust') note('gaze0', 20, ['慾發現了一團發紅的羞恥，慢慢纏了過去', '慾的目光落在羞恥身上，移不開']);
    }
    if (s.phase !== 'gaze' && s.phase !== 'glare' && s.phase !== 'smash') return false;
    s.actT += dt;
    const q = s.prey, w = W(q), d = Math.hypot(w.x - here.x, w.z - here.z) || 0.01;
    const done = (cd) => { s.prey = null; s.preyCd = cd; if (s.drive < 0.3) { E.planReturn(key, c); return; } s.phase = 'out'; s.prowl = { x: here.x, z: here.z, axis: 'x' }; E.hold(c, 1.5); };

    if (s.phase === 'glare') {
      E.hold(c, 99);
      if (q.state === 'burst' || d > CFG.SIGHT + 4) { done(3); return true; }
      if (s.actT > s.stareFor) { s.phase = 'smash'; s.actT = 0; s.dir = { x: (w.x - here.x) / d, z: (w.z - here.z) / d, reach: clamp(d - 1, 1, 5.5) }; while (s.dir.reach > 0 && Nav.clearAt('wrath', here.x + s.dir.x * s.dir.reach, here.z + s.dir.z * s.dir.reach) < 1) s.dir.reach -= 0.5; s.dir.reach = Math.max(0, s.dir.reach); }
      return true;
    }
    if (s.phase === 'smash') {
      E.hold(c, 99);
      const k = s.actT < 0.55 ? Math.sin(Math.PI * s.actT / 0.55) : 0;
      if (!isSinsFrenzy && !SINS_SWARM.active) {
        c.group.position.x += s.dir.x * s.dir.reach * k; c.group.position.z += s.dir.z * s.dir.reach * k;
        if (s.baseY0 === undefined) s.baseY0 = b.y;
        b.y = s.baseY0 + k * 2;
      }
      if (s.actT > 0.28 && !s.hit) {
        s.hit = true;
        let n = 0;
        const hx = here.x + s.dir.x * s.dir.reach, hz = here.z + s.dir.z * s.dir.reach;
        for (const a of shameAgents) if (!a.shelter && shameCanStartle(a) && Math.hypot(W(a).x - hx, W(a).z - hz) < 7.5) { shameBurst(a, 'wrath'); a.fear = 1; n++; }
        s.drive -= n ? 0.15 + 0.15 * n : 0.08;
        if (n) note('smash', 6, n > 1 ? ['暴怒一撲，附近的羞恥同時炸開；牠看著四散的線條，好像很痛快', '羞恥一團接一團散掉，暴怒身上的火反而順了'] : ['暴怒撲了過去，羞恥還沒被碰到就散了；暴怒看起來很痛快', '羞恥在暴怒面前整團散開，暴怒抖了抖身上的火']);
      }
      if (s.actT > 1.8) { if (s.baseY0 !== undefined) { b.y = s.baseY0; s.baseY0 = undefined; } done(rnd(5, 11)); }
      return true;
    }
    // 慾：繞在 4.5 公尺外盯著。羞恥越紅 → 慾越興奮、跟得越緊 → 羞恥更紅
    if (q.state === 'burst' || q.shelter || d > CFG.SIGHT + 8 || s.actT > 45) {
      if (q.state === 'burst') note('gaze1', 20, ['羞恥散掉了，慾的目光一下子沒有了落點']);
      if (q.shelter) note('gaze2', 20, ['羞恥躲進怠慢的影子裡，慾找不到牠了']);
      done(rnd(6, 14)); return true;
    }
    s.excite = clamp(s.excite + (q.blush - 0.2) * dt * 0.22, 0.1, 1);
    q.gaze = s.excite * clamp(1.4 - d / CFG.SIGHT, 0.2, 1);
    s.drive -= dt * 0.018 * (1 + 2 * s.excite);
    s.replanT -= dt;
    if (s.replanT <= 0) {
      s.replanT = 0.6;
      const a = Math.atan2(here.x - w.x, here.z - w.z) + 0.5;
      if (!E.planInCity(key, c, { x: w.x + Math.sin(a) * 4.5, z: w.z + Math.cos(a) * 4.5 }, false)) E.hold(c, 0.5);
    }
    const ud = c.group.userData; ud.hurry = ud.chase = true; ud.boost = 1.2 + 2 * s.excite;
    if (s.drive < 0.15) { s.prey = null; s.extraRest = 25; note('gaze3', 10, ['慾看到累了才鬆開目光，羞恥還紅著，很久沒有退', '慾耗盡了力氣離開；那團羞恥還在發燙']); E.planReturn(key, c); }
    return true;
  }

  // ---------- 羞恥散開的那一聲：嚇退其他物種（2026-12-20 使用者）----------
  //   愛：往後彈開；正要衝過來抱的就停下來
  //   貪婪、暴食、嫉妒、慾：放下手上的事，退開一段才敢停。嫉妒看不見羞恥，但是聽得見
  //   暴怒：照原本的設定，看到東西四散反而痛快，不怕。怠慢什麼都不理、傲慢在高空，也不受影響
  function alarm(s, cause, by) {
    const w = W(s);
    ShameVoice.scatter(w.x, w.z);
    Bond.startle(w, CFG.ALARM, cause);
    Ecology.startle(w, CFG.ALARM, by);
  }

  // ---------- 夜裡出門：競技場 → 住宅區 → 怠慢身邊 ----------
  let gap = 4;
  function update(dt) {
    gap -= dt;
    if (gap > 0 || night() < 0.75 || World.time > 0.8 || isSinsActionRunning) return;   // 太晚就不出門了，不然半路會天亮
    gap = rnd(CFG.OUT_GAP[0], CFG.OUT_GAP[1]);
    if (shameAgents.filter((s) => s.trip).length >= CFG.OUT_MAX) return;
    const c = shameAgents.filter((s) => !s.trip && !s.knot && s.state === 'roam' && s.f < 0.1 && s.fear < 0.2 && !s.gaze);
    if (!c.length) return;
    const s = pick(c);
    // 去找怠慢，或是在別的生態系找個牆角躲著
    //   偶爾不往有人的地方去，跑進城外的樹林，縮在樹幹旁邊
    const wood = Math.random() < 0.25 ? Nav.spot(1.3, 'wood', 2.4) : null;
    const hide = wood || (Math.random() < 0.45 ? null : Nav.spot(1.3, Math.random() < 0.65 ? 'city' : 'sins', 2.4));
    // FIXED-040: 這裡曾多留一個 'leave' → 日誌從英文字裡挑一個字母，寫出「l」「e」
    if (plan(s, 'out', hide)) note(wood ? 'leaveW' : 'leave', 10, wood ? ['天黑了，一隻羞恥溜出競技場，沒有往有光的地方去，往樹林跑了'] : ['天黑了，一隻羞恥貼著牆，悄悄溜出競技場', '夜色夠深了。一隻羞恥壓低身體，往住宅區那頭跑去']);
  }
  function spot(s) {                                          // 怠慢旁邊的空位；兩隻就各躲一邊（怠慢不一定在老家，所以用整張地圖量）
    const b = sinW('sloth');
    const other = shameAgents.find((o) => o !== s && o.trip && o.trip.side !== undefined);
    let best = null;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, x = b.x + Math.sin(a) * 3.7, z = b.z + Math.cos(a) * 3.7, cl = clear(x, z);
      if (cl < 1.2 || (other && Math.abs(_angDiff(a, other.trip.side)) < 1.3)) continue;
      const score = Math.min(cl, 2.5) - (s.trip && s.trip.side !== undefined ? Math.abs(_angDiff(a, s.trip.side)) * 3 : 0);
      if (!best || score > best.score) best = { x, z, a, score };
    }
    return best;
  }
  // hide＝要躲的牆角（世界座標）；沒給＝去找怠慢
  function plan(s, phase, hide) {
    const p = W(s), old = s.trip || {};
    let to = { x: SHAME_ORIGIN.x + 9.5, z: 0 }, side;
    if (phase === 'out') {
      to = hide || spot(s); if (!to) return false;
      if (!hide) side = to.a;
    }
    const pts = Nav.path(1.3, p, to) || Nav.path(1, p, to);      // 場內亂石擋著時，擠窄一點的縫過去
    if (!pts) return false;
    s.trip = { phase, hide: phase === 'out' ? hide || null : null, path: pts.slice(1), side, t: old.phase === phase ? old.t : 0, still: 0, run: 0, pause: 0.3, lx: p.x, lz: p.z };
    if (!s.trip.path.length) s.trip.path.push({ x: to.x, z: to.z });
    s.group.position.away = true;
    return true;
  }
  // 取代平常的亂竄：跑一段、蹲下來聽、再跑
  function travel(s, dt) {
    const T = s.trip, p = W(s);
    T.t += dt;
    if (T.phase === 'rest') {
      T.rest -= dt;
      // 躲在牆角被發現了：換一個離得遠的牆角（躲在怠慢身邊的不會被嚇走）
      if (T.hide && s.fear > 0.55) {
        let far = null;
        for (let i = 0; i < 5; i++) {
          const q = Nav.spot(1.3, inSinsHome(p.x, p.z) ? 'sins' : Nav.inWild(p.x, p.z) ? 'wood' : 'city', 2.4); if (!q) continue;
          const d = Math.hypot(q.x - p.x, q.z - p.z), away = s.wary === null || s.wary === undefined ? 0 : Math.cos(_angDiff(s.wary, Math.atan2(q.x - p.x, q.z - p.z))), sc = away * 20 - Math.abs(d - 18);
          if (!far || sc > far.sc) far = { x: q.x, z: q.z, sc };
        }
        if (far && plan(s, 'out', { x: far.x, z: far.z })) { s.trip.pause = 0; s.trip.run = 2; return; }
      }
      const t = T.hide || spot(s);
      if (t) { const d = Math.hypot(t.x - p.x, t.z - p.z); shameDrive(s, Math.atan2(t.x - p.x, t.z - p.z), d > 0.4 ? Math.min(0.8, d) : 0, 6, dt); }
      else shameDrive(s, s.heading, 0, 10, dt);
      if (T.rest <= 0 && night() > 0.7 && World.time > 0.55 && World.time < 0.84 && plan(s, 'back')) note('back', 10, T.hide ? ['躲了很久的羞恥從牆角出來，趁天還黑著跑回競技場'] : ['休息夠了，羞恥離開怠慢身邊，趁天還黑著往回跑']);
      return;
    }
    while (T.path.length && Math.hypot(T.path[0].x - p.x, T.path[0].z - p.z) < 1.1) T.path.shift();
    if (!T.path.length) {
      if (T.phase === 'out' && T.hide) { T.phase = 'rest'; T.rest = rnd(CFG.HIDE[0], CFG.HIDE[1]); note('hide', 20, Nav.inWild(p.x, p.z) ? ['一隻羞恥縮在樹林裡的樹幹旁邊，這裡沒有誰會看牠'] : inSinsHome(p.x, p.z) ? ['一隻羞恥縮進工業區的牆角，把自己藏在霧裡'] : ['一隻羞恥躲進住宅區的牆角，一動也不動', '羞恥貼著廢墟的牆停下來，把自己縮得很小']); }
      else if (T.phase === 'out') { T.phase = 'rest'; T.rest = rnd(CFG.REST[0], CFG.REST[1]); note('rest', 10, ['羞恥靠到怠慢旁邊停了下來。怠慢沒有看牠，什麼也沒說', '怠慢什麼都不看，羞恥躲在牠身邊，第一次沒有發抖']); }
      else { s.trip = null; s.group.position.away = false; shameSetRoam(s); }
      return;
    }
    // 卡住：重排；拖太久就先往另一頭走
    if (Math.hypot(p.x - T.lx, p.z - T.lz) > 1.5) { T.lx = p.x; T.lz = p.z; T.still = 0; } else T.still += dt;
    if (T.still > 7) { const ph = T.t > 150 ? (T.phase === 'out' ? 'back' : 'out') : T.phase; if (!plan(s, ph, T.hide)) T.still = 0; return; }
    const g = T.path[0], far = Math.hypot(g.x - p.x, g.z - p.z);
    let ang = Math.atan2(g.x - p.x, g.z - p.z);
    if (T.pause > 0) { T.pause -= dt; if (T.pause <= 0) T.run = rnd(0.8, 3.2); if (!(s.fear > 0.4)) { shameDrive(s, s.heading, 0, 24, dt); return; } }
    else { T.run -= dt; if (T.run <= 0) T.pause = 0.15 + Math.pow(Math.random(), 2) * 1.6; }
    if (s.wary !== null && s.wary !== undefined) ang += clamp(_angDiff(ang, s.wary), -1.1, 1.1) * Math.min(1, s.fear * 1.2);   // 有威脅：繞開一點，但還是往前
    const bend = Math.abs(_angDiff(s.heading, ang));
    shameDrive(s, ang, (s.fear > 0.4 ? 8 : 6.5) * (1 - 0.5 * Math.min(1, bend / 1.4)) * clamp(far / 2.5, 0.45, 1), 34, dt);
  }
  // 在外面時不穿牆（取代競技場的橢圓邊界）：走不過去就沿著牆滑
  function clear(x, z) {
    if (z > 77.5 && z < 86.5) return 1.6 - Math.abs(x - GATE_X) + 1;
    return z >= 86.5 ? sinsClear(x - SINS_ORIGIN.x, z - SINS_ORIGIN.z) : Nav.clearAt(1, x, z);
  }
  function resolve(p) {
    const x = p.x + SHAME_ORIGIN.x, z = p.z + SHAME_ORIGIN.z;
    if (p.ox === undefined || Math.hypot(p.ox - x, p.oz - z) > 4) { p.ox = x; p.oz = z; }
    const need = Math.min(1, clear(p.ox, p.oz) - 0.001);
    let nx = x, nz = z, hit = false;
    if (clear(x, z) < need) {
      hit = true;
      if (clear(x, p.oz) >= need) nz = p.oz; else if (clear(p.ox, z) >= need) nx = p.ox; else { nx = p.ox; nz = p.oz; }
    }
    p.x = nx - SHAME_ORIGIN.x; p.z = nz - SHAME_ORIGIN.z; p.ox = nx; p.oz = nz;
    return hit;
  }
  // 開場就有一隻已經躲在住宅區的牆角（不然要等到入夜才看得到牠們在別的地方）
  function init() {
    const s = pick(shameAgents), h = Nav.spot(1.3, 'city', 2.4);
    if (!s || !h) return;
    s.group.position.x = h.x - SHAME_ORIGIN.x; s.group.position.z = h.z - SHAME_ORIGIN.z; s.group.position.away = true;
    s.trip = { phase: 'rest', hide: h, rest: rnd(CFG.HIDE[0], CFG.HIDE[1]), path: [], t: 0, still: 0, run: 0, pause: 0, lx: h.x, lz: h.z };
  }
  const hoverY = (s) => (s.trip ? (s.trip.phase === 'rest' ? 1.6 : 2.0) + Nav.groundY(s.group.position.x + SHAME_ORIGIN.x, s.group.position.z + SHAME_ORIGIN.z) : SHAME_HOVER_Y);
  return { init, feel, alarm, prey, update, travel, resolve, hoverY, shy, plan, CFG };
})();
