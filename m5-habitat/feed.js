// =============================================================
// feed.js：怠慢和傲慢怎麼補充能量（M5，2026-12-22）
// -------------------------------------------------------------
// 依使用者標本檔案的設定（sketch.js 的 SINS_DATA.forage），做成場景裡看得到的行為：
//   怠慢「吸收靠近之物的動能與時間」
//     - 靠近牠的生物都會變慢，越近越慢；慢掉的那份力氣變成紫色的圈，沉進牠身體裡
//     - 夜裡躲在牠身邊休息的羞恥，力氣也會一點一點被吸走（庇護不是免費的）
//     - 吸到東西時岩縫的紫光變亮，沒有誰靠近就慢慢暗下來
//   傲慢「專門吸收其餘六罪散溢的崇拜波紋維持光環」
//     - 從別的罪頭上飄過時，牠們會停下來抬頭看；金色的圈從牠們身上升上去，傲慢的光環變大、變亮
//     - 沒有誰看牠，光環就縮小、變暗。夠亮才出門巡視，暗了就回老家找觀眾
//     - 怠慢從不抬頭；正在吃、追、打的罪也沒空看牠
// 只做「靠近時的影響」，牠們原本的走路、找路都不改。
// TODO-009: 手感待使用者確認（CFG：變慢多少、光環多久暗掉、多常抬頭）
// =============================================================
const Feed = (function () {
  const CFG = {
    REACH: 8.5, NEAR: 3.5, SLOW: 0.55,   // 怠慢：多近開始變慢、多近變最慢（公尺）；最多慢掉幾成
    FULL: 0.03, FADE: 1 / 90,            // 吸到的動能換成多少飽足；每秒消退
    SIP: 1 / 110, SIP_MIN: 0.12,         // 躲著的羞恥每秒被吸走多少力氣；最少留多少
    SEE: 14, LOOK: [2.5, 4], AGAIN: [30, 55],   // 傲慢：多近會被看見；看幾秒；同一隻隔多久才再看
    GLORY: 0.22, DIM: 1 / 110,           // 每被看一次加多少；每秒暗掉多少
    PROUD: 0.5, HUNGRY: 0.22,            // 光環多亮才想出門；多暗就回家
  };
  const LOOKERS = ['greed', 'gluttony', 'wrath', 'envy', 'lust'], NAME = { greed: '貪婪', gluttony: '暴食', wrath: '暴怒', envy: '嫉妒', lust: '慾' };
  const clamp = THREE.MathUtils.clamp, rand = (a, b) => a + Math.random() * (b - a), pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const said = {}, look = {}, last = new Map(), waves = [];
  let full = 0.4, flow = 0, glory = 0.6, waveT = 0;
  function note(key, gap, arr) { const t = clock.getElapsedTime(); if (said[key] && t - said[key] < gap) return; said[key] = t; Ecology.log(pick(arr)); }
  const W = (k) => { const b = sinCreatures[k].group.userData.basePos; return { x: b.x + SINS_ORIGIN.x, y: b.y, z: b.z + SINS_ORIGIN.z }; };

  // ---------- 看得見的波紋：一個圈從這裡移到那裡 ----------
  function wave(from, to, gold) {
    let w = waves.find((o) => o.t >= 1);
    if (!w) {
      if (waves.length >= 10) return;
      w = { mesh: new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 40), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })), a: new THREE.Vector3() };
      w.mesh.rotation.x = Math.PI / 2; scene.add(w.mesh); waves.push(w);
    }
    w.t = 0; w.a.set(from.x, from.y, from.z); w.to = to; w.gold = gold;
    w.mesh.material.color.setHex(gold ? 0xffc93c : 0x9a52e0); w.mesh.visible = true;
  }
  function moveWaves(dt) {
    for (const w of waves) {
      if (w.t >= 1) continue;
      w.t = Math.min(1, w.t + dt / (w.gold ? 2.2 : 1.8));
      const q = w.to(), k = w.t * w.t * (3 - 2 * w.t);
      w.mesh.position.set(w.a.x + (q.x - w.a.x) * k, w.a.y + (q.y - w.a.y) * k, w.a.z + (q.z - w.a.z) * k);
      w.mesh.scale.setScalar(w.gold ? 0.8 + 0.8 * k : 1.3 - 0.7 * k);
      w.mesh.material.opacity = Math.sin(Math.PI * w.t) * 0.8;
      if (w.t >= 1) w.mesh.visible = false;
    }
  }

  // ---------- 怠慢 ----------
  function slothTick(dt) {
    const o = W('sloth'), near = (p) => clamp((CFG.REACH - Math.hypot(p.x - o.x, p.z - o.z)) / (CFG.REACH - CFG.NEAR), 0, 1);
    let got = 0, best = null, bv = 0;
    const take = (p, y, v) => { got += v; if (v > bv) { bv = v; best = { x: p.x, y, z: p.z }; } };
    // 別的罪：腳力變小（gait.js 讀 slow）。傲慢在高空，不受影響
    for (const k of LOOKERS) {
      const p = W(k), n = near(p);
      sinCreatures[k].group.userData.slow = 1 - CFG.SLOW * n;
      if (n > 0) take(p, 0.6, n * SinGait.speed(k));
    }
    // 愛和羞恥：這一幀移動的距離被拖短
    const drag = (who, p, ox, oz) => {
      const w = { x: p.x + ox, z: p.z + oz }, n = near(w), q = last.get(who);
      if (n > 0 && q) {
        const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
        if (d < 1.5) { p.x -= dx * CFG.SLOW * n; p.z -= dz * CFG.SLOW * n; take(w, p.y - 0.8, n * Math.min(6, d / dt)); }
      }
      if (q) { q.x = p.x; q.z = p.z; } else last.set(who, { x: p.x, z: p.z });
      return n;
    };
    for (const a of loveAgents) if (a.group && !a.dead && !a.dying && drag(a, a.group.position, 0, 0) > 0.3) note('love', 60, ['愛飛過怠慢身邊，翅膀越拍越慢，像在水裡']);
    for (const s of shameAgents) {
      drag(s, s.group.position, SHAME_ORIGIN.x, SHAME_ORIGIN.z);
      if (s.shelter && s.trip && s.trip.phase === 'rest' && s.power > CFG.SIP_MIN) {
        s.power = Math.max(CFG.SIP_MIN, s.power - CFG.SIP * dt);
        take({ x: s.group.position.x + SHAME_ORIGIN.x, z: s.group.position.z + SHAME_ORIGIN.z }, s.group.position.y - 0.6, 0.8);
        note('sip', 60, ['羞恥躲在怠慢身邊睡著了，身上的線條一條一條變少', '怠慢讓羞恥靠著，也慢慢吸走牠的力氣']);
      }
    }
    flow += (Math.min(1, got / 1.5) - flow) * Math.min(1, dt * 1.5);
    full = clamp(full + (got * CFG.FULL - CFG.FADE) * dt, 0, 1);
    waveT -= dt;
    if (best && bv > 0.3 && waveT <= 0) {
      waveT = 1.4;
      wave(best, () => { const q = W('sloth'); return { x: q.x, y: 0.8, z: q.z }; }, false);
      if (full > 0.5) note('slow', 50, ['從怠慢旁邊經過的，腳步都變重了。牠沒有動，岩縫裡的光卻亮了一點', '怠慢什麼也沒做，靠近牠的時間自己慢了下來']);
    }
    // 外觀：岩縫的紫光、地上收縮的重力圈（sketch.js 每幀會先設回基本值，這裡再乘上去）
    const sl = sinCreatures.sloth, u = sl.bodyMat.uniforms;
    if (u && u.uFrenzy) u.uFrenzy.value += 0.9 * full + 0.6 * flow;
    sl.rings.forEach((r) => { r.material.opacity = Math.min(1, r.material.opacity * (0.6 + 1.6 * flow + 0.6 * full)); });
  }

  // ---------- 傲慢 ----------
  function canLook(k) {
    const s = Ecology._state[k], w = W(k);
    if (!s || s.phase === 'return' || s.waitGate || s.aside > 0 || s.scared > 0) return false;
    if (s.phase !== 'home' && (s.phase !== 'out' || s.victim || s.prey)) return false;
    return !(w.z > 70 && w.z < 92 && Math.abs(w.x - 3.4) < 14);          // 出口巷子很窄，不在那裡停下來擋路
  }
  function prideTick(dt) {
    const p = W('pride');
    let seen = 0;
    for (const k of LOOKERS) {
      const L = look[k] || (look[k] = { t: 0, cd: rand(0, 15), w: 0, k: 0 }), ud = sinCreatures[k].group.userData, w = W(k), d = Math.hypot(w.x - p.x, w.z - p.z);
      L.cd -= dt;
      if (L.t <= 0 && L.cd <= 0 && d < CFG.SEE && canLook(k)) {
        L.t = L.len = rand(CFG.LOOK[0], CFG.LOOK[1]); L.cd = rand(CFG.AGAIN[0], CFG.AGAIN[1]); L.w = 0.4;
        ud.roam.rest = Math.max(ud.roam.rest, L.t);
        note('look', 25, [`傲慢從頭上飄過，${NAME[k]}停下來抬頭看牠。牠的光環亮了一點`, `${NAME[k]}仰著頭，看傲慢慢慢飄過去；傲慢沒有低頭，但是知道`]);
      }
      if (L.t > 0) {
        L.t -= dt; L.w -= dt; seen++;
        if (!canLook(k) || d > CFG.SEE + 6) L.t = 0;                      // 被別的事打斷就不看了
        glory = Math.min(1, glory + CFG.GLORY / L.len * dt);
        if (L.w <= 0) { L.w = 1.1; wave({ x: w.x, y: w.y + 1, z: w.z }, () => { const q = W('pride'); return { x: q.x, y: sinCreatures.pride.group.position.y, z: q.z }; }, true); }
      }
      L.k += ((L.t > 0 ? 1 : 0) - L.k) * Math.min(1, dt * 3);
      ud.look = L.k; ud.lookAt = L.t > 0 ? sinCreatures.pride.group.userData.basePos : null;   // gait.js 讀：身體往後仰、轉向牠
    }
    if (!seen) glory = Math.max(0, glory - CFG.DIM * dt);
    if (glory < 0.12) note('dim', 90, ['很久沒有誰抬頭了，傲慢的光環縮得又小又暗', '沒有觀眾的傲慢，暗得幾乎看不見']);
    const c = sinCreatures.pride;
    c.halo1.scale.setScalar(0.72 + 0.4 * glory);
    c.halo1.material.emissiveIntensity = 0.08 + 1.9 * glory;
    c.glowMat.emissiveIntensity *= 0.35 + 1.1 * glory;
  }

  function update(dt) {
    if (dt <= 0 || !sinCreatures.sloth || !sinCreatures.pride) return;
    moveWaves(dt);
    if (isSinsActionRunning || isSinsFrenzy || SINS_SWARM.active) return;   // 狂宴、漩渦演出中：暫停
    slothTick(dt); prideTick(dt);
  }
  return { update, wantsOut: () => glory >= CFG.PROUD, hungry: () => glory < CFG.HUNGRY, CFG, look, get glory() { return glory; }, set glory(v) { glory = v; }, get full() { return full; }, get flow() { return flow; } };
})();
