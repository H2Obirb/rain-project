// =============================================================
// knot.js：羞恥和羞恥，互相糾纏（M5，2026-12-22）
// -------------------------------------------------------------
// 使用者的概念：「和愛一樣互相擁抱充電，但是是兩顆羞恥球互相糾纏成一顆大一點的球，然後再分開」
//
//   每隻羞恥有自己的力氣（power 0~1）：平常慢慢用掉，散開一次掉一截。
//   力氣少的時候：身上的線條變稀疏、跑得慢。
//   太累了 → 找一隻離得近的同類：
//     seek  兩隻停停走走地靠近
//     wind  線條先伸過去勾住對方，兩顆球繞著彼此越纏越近
//     hold  合成一顆大一點的球，兩隻的力氣一起回來
//     part  慢慢分開，還勾著的線被拉長，最後才鬆掉
//   本性沒有變：碰到的那一刻仍然可能嚇到散開（SHAME_SCARE_CHANCE，這一對只判定一次）；
//   途中太害怕會鬆開逃走；其中一隻被嚇散，另一隻也跟著散。
//   纏在一起的時候，葉子、石塊碰到不會散（愛、罪、滑鼠還是會）。
// 只在競技場裡發生；溜出去的羞恥不會糾纏。座標一律是競技場區內座標。
// TODO-008: 糾纏的手感待使用者確認（CFG 的秒數、多久會累、球變多大）
// =============================================================
const Knot = (function () {
  const CFG = {
    DRAIN: 1 / 240,        // 每秒用掉多少力氣
    BURST_COST: 0.12,      // 散開一次掉多少
    TIRED: 0.35,           // 低於這個就想找同類
    GAIN: 0.6,             // 糾纏一次，兩隻各恢復多少
    RANGE: 20, TOUCH: 2.5, // 多近才會去找；多近算碰到（公尺）
    SEEK_MAX: 30,          // 走這麼久還沒碰面就算了
    WIND: 3.5, HOLD: 5, PART: 3,   // 三個階段的秒數
    BIG: 0.42,             // 合成一顆時每一團放大多少
    MAX: 2,                // 同時最多幾對
  };
  const knots = [], said = {};
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)], smooth = (x) => x * x * (3 - 2 * x);
  function note(key, gap, arr) { const t = clock.getElapsedTime(); if (said[key] && t - said[key] < gap) return; said[key] = t; Ecology.log(pick(arr)); }
  const free = (s) => s.state === 'roam' && !s.knot && !s.trip && s.f < 0.1 && s.mode !== 'bolt' && !(s.fear > 0.25) && !(s.knotCd > 0);
  const tangled = (s) => !!s.knot && s.knot.phase !== 'seek';

  function begin(a) {
    let best = null, bd = CFG.RANGE;
    for (const o of shameAgents) {
      if (o === a || !free(o)) continue;
      const d = Math.hypot(o.group.position.x - a.group.position.x, o.group.position.z - a.group.position.z);
      if (d < bd) { bd = d; best = o; }
    }
    if (!best) return;
    const K = { a, b: best, phase: 'seek', t: 0, ang: 0, c: { x: 0, z: 0 } };
    for (const s of [a, best]) { s.knot = K; s.mode = 'freeze'; s.stepT = 0; s.stepOn = false; }
    knots.push(K);
    note('seek', 30, ['一隻線條稀疏的羞恥停停走走，往另一隻羞恥靠過去', '有一隻羞恥累了。牠沒有逃，慢慢挪向同類']);
  }
  function end(K, cd) {
    knots.splice(knots.indexOf(K), 1);
    for (const s of [K.a, K.b]) { s.knot = null; s.knotCd = cd; s.tie = null; s.vx = s.vz = 0; }
    const i = shameAgents.indexOf(K.a), j = shameAgents.indexOf(K.b);
    shameMet[Math.min(i, j) + '-' + Math.max(i, j)] = true;            // 剛分開還很近：不算「又遇到」
  }
  const flee = (s, o) => shameBolt(s, Math.atan2(s.group.position.x - o.group.position.x, s.group.position.z - o.group.position.z) + (Math.random() - 0.5) * 0.8);

  // seek 時的走法（updateShameAgent 在 roam 狀態呼叫，取代亂竄）；纏住之後的位置由 step 直接決定
  function move(s, dt) {
    const K = s.knot;
    if (K.phase !== 'seek') { s.vx = s.vz = 0; s.speed = 0; return; }
    const o = K.a === s ? K.b : K.a, p = s.group.position, q = o.group.position;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    s.stepT -= dt;
    if (s.stepT <= 0) {
      s.stepOn = !s.stepOn;
      s.stepT = s.stepOn ? 0.3 + Math.random() * 0.5 : 0.15 + Math.random() * (d < 6 ? 0.9 : 0.4);   // 越近越猶豫
      s.aim = Math.atan2(q.x - p.x, q.z - p.z) + (Math.random() - 0.5) * (d > 5 ? 1.3 : 0.5);         // 走歪一點，也才繞得過柱子
    }
    const eager = s === K.a ? 1 : d < 8 ? 0.6 : 0;                      // 累的那隻主動；另一隻先不動，等牠近了才靠過去
    shameDrive(s, s.aim, s.stepOn ? (d < 5 ? 1.6 : 3.2) * eager : 0, 14, dt);
  }

  // 兩顆合起來比較大：中心離牆、柱子、樹遠一點
  function keepClear(c) {
    for (const o of SHAME_COLUMN_OBSTACLES) {
      const m = (o.m || SHAME_COLUMN_MARGIN) + 0.6, dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz);
      if (d < m && d > 0.001) { c.x = o.x + dx / d * m; c.z = o.z + dz / d * m; }
    }
    const e = Math.hypot(c.x / SHAME_ARENA_A, c.z / SHAME_ARENA_B) / 0.94;
    if (e > 1) { c.x /= e; c.z /= e; }
  }

  function step(K, dt) {
    const { a, b } = K, pa = a.group.position, pb = b.group.position;
    K.t += dt;
    // 其中一隻被嚇散（愛、罪、滑鼠、按鈕）或泛紅
    const broke = [a, b].filter((s) => s.state !== 'roam');
    if (broke.length) {
      const was = K.phase; end(K, 12);
      if (was !== 'seek') {
        for (const s of [a, b]) if (s.state === 'roam') shameBurst(s, 'creature');
        note('broke', 15, ['纏在一起的兩隻羞恥被驚動，同時散開，分不出哪條線是誰的']);
      }
      return;
    }
    // 太害怕（bond.js、滑鼠會把 mode 改成 bolt）：鬆開，各自逃
    if (a.mode === 'bolt' || b.mode === 'bolt') {
      if (K.phase !== 'seek') note('slip', 20, ['有東西靠近，兩隻羞恥還沒纏完就鬆開，各自逃走']);
      end(K, 10); flee(a, b); flee(b, a);
      return;
    }
    const dx = pb.x - pa.x, dz = pb.z - pa.z, d = Math.hypot(dx, dz) || 0.001;
    if (K.phase === 'seek') {
      if (K.t > CFG.SEEK_MAX) { end(K, 8); return; }
      if (d > CFG.TOUCH) return;
      if (Math.random() < SHAME_SCARE_CHANCE) {
        end(K, 12); shameBurst(a, 'creature'); flee(b, a);
        note('fail', 15, ['好不容易靠到同類身邊，羞恥還是在碰到的那一刻散開了']);
        return;
      }
      K.phase = 'wind'; K.t = 0; K.from = d; K.ang = Math.atan2(dx, dz); K.dir = Math.random() < 0.5 ? -1 : 1;
      K.c.x = (pa.x + pb.x) / 2; K.c.z = (pa.z + pb.z) / 2;
      note('wind', 20, ['兩隻羞恥的線條勾在一起，繞著彼此越纏越近', '一條線先伸了過去，另一隻沒有躲。兩團塗鴉開始打結']);
    }
    let sep = 0, u = 0;                                                  // sep＝兩顆的距離；u＝合成一顆的程度
    if (K.phase === 'wind') {
      u = smooth(Math.min(1, K.t / CFG.WIND)); sep = K.from * (1 - u);
      if (K.t >= CFG.WIND) { K.phase = 'hold'; K.t = 0; note('hold', 20, ['兩隻羞恥纏成了一顆大一點的球，線條慢慢變密', '只有同類碰牠，牠才沒有散。兩團羞恥分不出彼此']); }
    } else if (K.phase === 'hold') {
      u = 1;
      for (const s of [a, b]) s.power = Math.min(1, s.power + CFG.GAIN / CFG.HOLD * dt);
      if (K.t >= CFG.HOLD) { K.phase = 'part'; K.t = 0; }
    } else {
      const k = smooth(Math.min(1, K.t / CFG.PART)); u = 1 - k; sep = 3.8 * k;
      if (K.t >= CFG.PART) {
        end(K, 25);
        for (const s of [a, b]) { shameSetRoam(s); s.mode = 'scurry'; s.modeT = 1.2 + Math.random(); s.stepT = 0; }
        a.aim = K.ang + Math.PI; b.aim = K.ang;
        note('part', 20, ['大球鬆開，又變回兩隻羞恥。最後一條勾著的線拉得很長才斷', '兩隻羞恥分開了，身上的線條比剛才密，跑起來也有了力氣']);
        return;
      }
    }
    K.ang += K.dir * (0.5 + 1.5 * u) * (K.phase === 'part' ? u : 1) * dt;
    keepClear(K.c);
    const w = K.phase === 'hold' ? 0.12 * Math.sin(K.t * 5) : 0;          // 合在一起時還在微微扭動
    const hx = Math.sin(K.ang) * (sep / 2 + w), hz = Math.cos(K.ang) * (sep / 2 + w), r = Math.min(1, dt * 8);
    pa.x += (K.c.x - hx - pa.x) * r; pa.z += (K.c.z - hz - pa.z) * r;
    pb.x += (K.c.x + hx - pb.x) * r; pb.z += (K.c.z + hz - pb.z) * r;
    const y = (pa.y + pb.y) / 2; pa.y += (y - pa.y) * u; pb.y += (y - pb.y) * u;
    const reach = K.phase === 'wind' ? Math.min(1, K.t / 0.8) : 1;        // 線條伸向對方多少
    a.tie = { x: (pb.x - pa.x) * reach, z: (pb.z - pa.z) * reach, big: u, spin: K.dir };
    b.tie = { x: (pa.x - pb.x) * reach, z: (pa.z - pb.z) * reach, big: u, spin: -K.dir };
  }

  function update(dt) {
    for (const s of shameAgents) {
      s.knotCd = Math.max(0, (s.knotCd || 0) - dt);
      if (!tangled(s)) s.power = Math.max(0, s.power - CFG.DRAIN * dt);
      if (s.state === 'burst' && s.wasState !== 'burst') s.power = Math.max(0, s.power - CFG.BURST_COST);
      s.wasState = s.state;
    }
    for (const K of knots.slice()) step(K, dt);
    if (knots.length < CFG.MAX && Math.random() < dt * 0.6) {
      const tired = shameAgents.filter((s) => s.power < CFG.TIRED && free(s)).sort((x, y) => x.power - y.power);
      if (tired.length) begin(tired[0]);
    }
  }
  // 外觀（animateShameAgent 呼叫）：big＝放大程度、tx/tz＝線條往對方伸的距離。都是慢慢變，中斷時才不會跳
  function look(s, dt) {
    const L = s.knotLook || (s.knotLook = { big: 0, tx: 0, tz: 0 }), T = s.tie, k = Math.min(1, dt * 5), k2 = Math.min(1, dt * 9);
    L.big += ((T ? T.big : 0) - L.big) * k;
    L.tx += ((T ? T.x : 0) - L.tx) * k2; L.tz += ((T ? T.z : 0) - L.tz) * k2;
    if (T) s.group.rotation.y += T.spin * 1.4 * T.big * dt;               // 兩團往相反方向轉，看起來才像在打結
    return L;
  }
  const pep = (s) => 0.6 + 0.4 * s.power;                                 // 沒力氣跑得慢
  const inky = (s, i) => s.f > 0.15 || i < 64 * (0.42 + 0.58 * Math.min(1, s.power * 1.25));   // 沒力氣時線條變少；散開時照常全部出現
  return { update, move, look, pep, inky, tangled, begin, knots, CFG };
})();
