// =============================================================
// gait.js：七大罪的身體力學（M5，2026-12-18 第二版）
// -------------------------------------------------------------
// 使用者：「移動的方式還是有點像遊戲，去找找生物的移動物理」
// 第一版的問題：姿勢是一條固定曲線、每一步都一樣、走直線、到定點才停 → 像播放動畫。
// 這一版改成力學：肌肉只負責「出力」，速度、傾斜、晃動都是力算出來的結果。
//
// 依據（研究紀錄）：
//   1. 走走停停：動物移動時平均將近一半時間在停頓，停下來才看得清楚
//      Kramer & McLaughlin 2001, The Behavioral Ecology of Intermittent Locomotion
//   2. 轉彎會變慢：速度和路徑彎曲程度有固定關係（冪次律）
//      Zago, Lacquaniti & Gomez-Marin 2016 (PMC5095195)
//   3. 水母：收縮時加速、放鬆時還會被自己留下的渦環再推一小段，然後停頓滑行
//      Gemmell et al. 2013 PNAS (PMC3816424)                                → 慾
//   4. 毛蟲：內臟先往前滑，身體外壁才跟上 Simon et al. 2010 Current Biology   → 暴食
//   5. 章魚爬行：手臂沒有固定節奏，前進方向和身體朝向互相獨立
//      Levy, Flash & Hochner 2015 Current Biology                           → 貪婪
//   6. 一節一節的身體：後一節只管和前一節保持距離，就會自然甩尾
//      argonautcode/animal-proc-anim（MIT）的 Chain 做法                     → 嫉妒
//   7. 移動分層（決定去哪／怎麼轉向／身體怎麼動）：Reynolds 1999 Steering Behaviors
//   （數值大小是依造型調的，不是量自真的動物）
//
// 分工：sketch.js 決定要去哪、會不會撞到；這裡的 drive() 算這一刻身體能移動多少；update() 算姿勢。
// =============================================================
const SinGait = (function () {
  // T＝出力週期（秒，每一步會隨機長短）；drag＝阻力（小＝會滑行、大＝一停就停）
  // turn＝每秒最多轉幾弧度；wander＝路線自然飄移；bout＝走幾步會停一下；pause＝停幾秒
  // f、z＝身體彈簧的頻率與阻尼（z 小＝肉多、會晃）
  const CFG = {
    pride:    { T: 5.0, drag: 0.7, turn: 0.5, wander: 0.16, bout: [2, 5],  pause: [1.5, 4],   f: 0.6, z: 0.8 },
    greed:    { T: 1.2, drag: 4.5, turn: 2.6, wander: 0.30, bout: [4, 12], pause: [0.4, 1.8], f: 2.4, z: 0.5 },
    wrath:    { T: 1.2, drag: 8.0, turn: 5.0, wander: 0.22, bout: [2, 7],  pause: [0.4, 1.6], f: 3.4, z: 0.28 },
    envy:     { T: 1.1, drag: 4.0, turn: 3.2, wander: 0.25, bout: [1, 3],  pause: [0.7, 3],   f: 2.2, z: 0.5 },
    lust:     { T: 1.9, drag: 1.1, turn: 1.1, wander: 0.35, bout: [3, 8],  pause: [0.8, 2.5], f: 1.3, z: 0.35 },
    gluttony: { T: 1.8, drag: 3.2, turn: 0.9, wander: 0.18, bout: [3, 7],  pause: [0.8, 2.8], f: 1.7, z: 0.22 },
    sloth:    { T: 7.0, drag: 1.6, turn: 0.2, wander: 0,    bout: [2, 5],  pause: [1, 6],     f: 0.9, z: 0.6 },
  };
  const TAU = Math.PI * 2, G = 9.8;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const seg = (p, a, b) => smooth((p - a) / (b - a));
  const hump = (p, a, b) => (p <= a || p >= b ? 0 : Math.sin(Math.PI * (p - a) / (b - a)));
  const ease = (k, dt) => 1 - Math.exp(-k * dt);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const skew = (a, b) => a + (b - a) * Math.pow(Math.random(), 2);      // 大多很短、偶爾很長（真的停頓就是這樣分布）
  const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

  // 彈簧：被拉向目標，會衝過頭再彈回來（慣性的來源）
  function spring(o, name, target, f, z, dt) {
    const w = TAU * f, s = o[name] || (o[name] = { x: target, v: 0 });
    const n = Math.max(1, Math.ceil(dt * f * 12));
    for (let i = 0, h = dt / n; i < n; i++) { s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * h; s.x += s.v * h; }
    return s.x;
  }

  // 一步之中肌肉什麼時候出力（p：0→1 走完一步）
  const PUSH = {
    pride: (p) => 1 + 0.6 * Math.sin(p * TAU),
    greed: () => 1,                                                     // 貪婪看「幾隻腳踩著地」，見 drive
    wrath: () => 0,                                                     // 暴怒是起跳那一下，見 drive
    envy: (p) => hump(p, 0, 0.55),
    lust: (p) => hump(p, 0.02, 0.26) + 0.22 * hump(p, 0.45, 0.72),      // 收縮的主推力＋放鬆時渦環的小推力
    gluttony: (p) => hump(p, 0.32, 0.7),                                // 內臟先動（0～0.3），身體才出力
    sloth: (p) => hump(p, 0.40, 0.82),                                  // 撐很久，才沉沉地滑動一下
  };
  const MEAN = {};
  for (const k in PUSH) { let m = 0; for (let i = 0; i < 200; i++) m += PUSH[k]((i + 0.5) / 200) / 200; MEAN[k] = m || 1; }

  const S = {};
  let ready = false;

  function init() {
    for (const key in sinCreatures) {
      const g = sinCreatures[key].group, rig = new THREE.Group(), b = g.userData.basePos;
      g.children.slice().forEach((o) => rig.add(o));
      g.add(rig);
      S[key] = {
        rig, sp: {}, ph: Math.random(), T: CFG[key].T, pow: 1, side: 1, left: 3, rest: 0,
        v: 0, h: Math.random() * TAU, yaw: 0, amp: 0, n1: Math.random() * 99, t: Math.random() * 99,
        x: b.x, z: b.z, vx: 0, vz: 0, aF: 0, aL: 0, om: 0, gaze: 0, gazeT: 0,
        air: false, y: 0, vy: 0, crouch: 0.3, kick: 0,
      };
    }
    const gr = S.greed;
    if (gr) gr.feet = sinCreatures.greed.claws.map((m) => ({ ang: m.userData.angle, x: 0, z: 0, sx: 0, sz: 0, tx: 0, tz: 0, k: 1, dur: 0.3, lift: 0, tol: rnd(0.4, 0.8), set: false }));
    if (S.envy) S.envy.chain = sinCreatures.envy.ghostFires.map((_, i) => ({ x: S.envy.x - 0.5 * i, z: S.envy.z }));
    ready = true;
  }

  // 下一步：長短、力道每次都不一樣；走夠了就停下來看看四周
  function nextStep(key, s, u) {
    const cfg = CFG[key];
    s.T = cfg.T * rnd(0.78, 1.3) / Math.sqrt(u.boost || 1);
    s.pow = rnd(0.7, 1.3);
    s.side = -s.side;
    if (--s.left <= 0) {
      s.left = Math.round(rnd(cfg.bout[0], cfg.bout[1]) * (u.hurry ? 1.8 : 1));
      if (!u.chase) s.rest = skew(cfg.pause[0], cfg.pause[1]) * (u.hurry ? 0.5 : 1);   // 趕路時停得短；追著愛的時候不停
    }
  }

  // ---------- 身體這一刻能移動多少 ----------
  // dx,dz＝想去的方向（null＝不想走了，靠慣性滑完）；far＝離目標多遠；free＝路線可不可以自然飄
  const _mv = { x: 0, z: 0 };
  function drive(key, dt, dx, dz, far, free) {
    if (!ready) init();
    const s = S[key], cfg = CFG[key], u = sinCreatures[key].group.userData, cruise = SINS_MOVE[key].speed * (u.boost || 1);
    let thrust = 0, drag = cfg.drag;
    const go = dx !== null && s.rest <= 0;
    s.driven = dx !== null;
    if (s.rest > 0) s.rest -= dt;

    if (dx !== null) {
      // 轉向：有最大轉速；離目標越遠，路線越自由地飄
      s.n1 += dt;
      const drift = free ? cfg.wander * (Math.sin(s.n1 * 0.61) + Math.sin(s.n1 * 1.13 + 2) * 0.7 + Math.sin(s.n1 * 0.27 + 5)) * clamp(far / 4 - 0.3, 0, 1) : 0;
      const snake = key === 'envy' && free ? 0.75 * Math.sin(s.ph * TAU * 1.5 + s.side) * clamp(s.v / cruise, 0, 1) : 0;   // 嫉妒：真的走出 S 形
      const err = angDiff(s.h, Math.atan2(dx, dz) + drift + snake);
      const grip = key === 'wrath' && s.air ? 0.08 : 1;                  // 騰空時沒東西可以蹬，轉不了彎
      const turn = clamp(err * 5, -cfg.turn, cfg.turn) * grip;
      s.h += turn * dt;
      // 轉得越急走得越慢（速度 ∝ 彎度的 -1/3 次方）；方向差太多就先轉身再走
      const slow = Math.pow(1 + 6 * Math.abs(turn) / (1 + s.v), -1 / 3) * clamp(1.25 + Math.cos(err), 0.15, 1);

      if (key === 'wrath') {
        // 撲躍：蹲（蓄力）→ 起跳那一下給速度 → 空中只受重力 → 落地煞車
        if (!s.air && go) {
          s.crouch -= dt;
          if (s.crouch <= 0 && Math.abs(err) < 0.9) {
            s.air = true; s.vy = rnd(2.7, 4.1); s.v = cruise * rnd(1.7, 2.3) * slow;
            s.v = Math.min(s.v, Math.max(1, far * 1.6));                 // 快到了就跳小步
          }
        }
        if (s.air) drag = 0.25;
      } else if (go) {
        s.ph += dt / s.T;
        if (s.ph >= 1) { s.ph -= 1; nextStep(key, s, u); }
        let push = PUSH[key](s.ph) / MEAN[key] * s.pow;
        if (key === 'greed') { const down = s.feet.filter((f) => f.k >= 1).length; push = down >= 5 ? 1.35 : down === 4 ? 1.05 : 0.55; push *= s.pow; }   // 踩著地的腳越多，拉得越有力
        thrust = cruise * drag * push * slow;
      }
    }
    s.v += (thrust - drag * s.v) * dt;
    s.v = Math.max(0, s.v);
    if (key === 'sloth') s.v = 0.1 * Math.tanh(s.v / 0.1);                      // 怠慢：每秒最多 10 公分
    _mv.x = Math.sin(s.h) * s.v * dt; _mv.z = Math.cos(s.h) * s.v * dt;
    return _mv;
  }
  const speed = (key) => (S[key] ? S[key].v : 0);
  function halt(key, sec) { const s = S[key]; if (s) { s.v = 0; s.rest = Math.max(s.rest, sec); } }   // 被擋到：停一下再試

  // 停下來時看哪裡：吃東西看食物、遇到愛看著愛
  function focusOf(key) {
    const st = typeof Ecology !== 'undefined' && Ecology._state[key];
    if (!st || st.phase === 'home' || st.phase === 'return') return null;
    const p = st.phase === 'eat' && st.relic ? st.relic.position : st.victim && st.victim.group ? st.victim.group.position : null;
    return p ? { x: p.x - SINS_ORIGIN.x, z: p.z - SINS_ORIGIN.z } : null;
  }

  // ---------- 姿勢：每隻只說「想要的姿勢」，真正的姿勢由彈簧帶過去 ----------
  const _v = new THREE.Vector3(), _r = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
  const pose = { y: 0, x: 0, zz: 0, pitch: 0, roll: 0, len: 0, yaw: 0 };   // len：+拉長 / -壓扁

  const WANT = {
    pride(c, s, a) {
      pose.y = a * 0.25 * Math.sin(s.ph * TAU);
      pose.pitch = -0.10 - a * 0.10;                                       // 不肯低頭
    },
    greed(c, s, a) {
      // 身體掛在六隻腳中間：腳踩哪裡，重心就被拉到哪裡
      let mx = 0, mz = 0, n = 0;
      s.feet.forEach((f) => { if (f.k >= 1 && f.set) { mx += f.x - s.x; mz += f.z - s.z; n++; } });
      if (n) { pose.x = a * 0.35 * mx / n; pose.zz = a * 0.35 * mz / n; }
      pose.y = a * (-0.20 + 0.03 * (n - 4));
      pose.worldXZ = true;
    },
    wrath(c, s, a) {
      const wind = !s.air && s.rest <= 0 && s.driven ? clamp(1 - s.crouch / 0.35, 0, 1) : 0;
      pose.y = -0.30 * wind;
      pose.pitch = s.air ? clamp(s.vy * -0.10, -0.35, 0.4) : 0.16 * wind;  // 上升抬頭、下墜低頭
      pose.len = s.air ? 0.16 : -0.22 * wind;
    },
    envy(c, s, a) {
      const k = clamp(s.v / 2, 0, 1);
      pose.y = a * -0.45 * k + (s.rest > 0 ? 0.22 : 0);                     // 竄時壓低、停下探頭
      pose.pitch = 0.22 * k; pose.len = 0.30 * k;
    },
    lust(c, s, a) {
      const close = s.close || 0;
      pose.y = a * (0.30 * hump(s.ph, 0.05, 0.8) - 0.10);
      pose.pitch = a * 0.22 + clamp(s.v * 0.05, 0, 0.2);
      pose.len = 0; pose.tall = 0.18 * close;
    },
    gluttony(c, s, a) {
      const body = hump(s.ph, 0.32, 0.75), gather = hump(s.ph, 0.02, 0.34);
      pose.y = a * (-0.80 + 0.40 * s.pow * body);
      pose.roll = a * s.side * 0.20 * body;
      pose.pitch = a * (0.16 * body - 0.08 * gather);
      pose.len = a * (0.20 * body - 0.16 * gather);
    },
    sloth() {},
  };

  // 零件：被身體拖著走的東西、腳、內臟
  const PARTS = {
    pride(c, s, a, dt) {
      const lag = spring(s.sp, 'halo', clamp(s.v * 0.28, 0, 0.6), 0.5, 0.3, dt), lag2 = spring(s.sp, 'halo2', clamp(s.v * 0.4, 0, 0.8), 0.35, 0.3, dt);
      c.halo1.position.z = -lag; c.halo2.position.z = -lag2;
      c.halo1.position.y = -0.5 * (s.sp.y ? s.sp.y.v : 0) * 0.4;           // 身體往上，光環先留在下面
      c.crownGroup.rotation.x = -s.rig.rotation.x * 0.7;                   // 王冠永遠端正
    },

    greed(c, s, a, dt) {
      const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), hy = c.group.position.y + s.rig.position.y;
      const swinging = s.feet.filter((f) => f.k < 1).length;
      // 哪隻腳離它該在的位置最遠，就先動哪隻（沒有固定順序，像章魚）
      let worst = null, we = 0;
      s.feet.forEach((f) => {
        const c0 = Math.cos(f.ang) * 1.2, s0 = Math.sin(f.ang) * 1.2;
        f.rx = s.x + c0 * cy + s0 * sy; f.rz = s.z - c0 * sy + s0 * cy;
        if (!f.set || Math.hypot(f.x - s.x, f.z - s.z) > 4) { f.x = f.rx; f.z = f.rz; f.set = true; f.k = 1; }
        const e = Math.hypot(f.x - f.rx, f.z - f.rz) / f.tol;
        if (f.k >= 1 && e > 1 && e > we) { we = e; worst = f; }
      });
      if (worst && (swinging < 2 || (we > 1.7 && swinging < 3))) {
        worst.k = 0; worst.sx = worst.x; worst.sz = worst.z;
        worst.dur = rnd(0.16, 0.30) / Math.sqrt(1 + s.v * 0.25); worst.tol = rnd(0.35, 0.85); worst.high = rnd(0.2, 0.5);
      }
      s.rig.updateMatrix();
      _qi.copy(s.rig.quaternion).invert();
      c.claws.forEach((m, i) => {
        const f = s.feet[i], curl = m.rotation.z;
        if (f.k < 1) {
          f.k = Math.min(1, f.k + dt / f.dur);
          const k = smooth(f.k), lead = 0.22;                               // 往前多踩一點，等身體跟上來
          f.x = f.sx + (f.rx + s.vx * lead - f.sx) * k; f.z = f.sz + (f.rz + s.vz * lead - f.sz) * k;
        }
        const lift = f.k < 1 ? Math.sin(Math.PI * f.k) * f.high : 0;
        _v.set(f.x - s.x - s.rig.position.x, 0.06 + lift - hy, f.z - s.z - s.rig.position.z).applyQuaternion(_qi);
        _r.set(Math.cos(f.ang) * 1.3, 0.35, Math.sin(f.ang) * 1.3);         // 爪子最外側的關節＝腳
        const len = clamp(_v.length() / _r.length(), 0.75, 1.35);
        m.rotation.set(0, 0, curl);
        _q.setFromUnitVectors(_r.normalize(), _v.normalize());
        m.quaternion.slerp(_q, a);                                          // 走路時踩地；休息時收回成握起來的手
        m.scale.setScalar(1 + (len - 1) * a);
      });
    },

    wrath(c, s, a, dt) {
      c.flamesGroup.rotation.x = -clamp(spring(s.sp, 'fire', s.v * 0.10, 1.8, 0.35, dt), -0.3, 0.8);
      c.flamesGroup.position.y = clamp(spring(s.sp, 'fireY', -s.vy * 0.03, 2, 0.35, dt), -0.2, 0.2);
    },

    envy(c, s, a, dt) {
      // 鬼火排成一條尾巴：每一節只和前一節保持距離，頭一轉、尾巴就跟著甩
      let px = s.x, pz = s.z, gap = 0.95;
      s.chain.forEach((j) => {
        let dx = j.x - px, dz = j.z - pz, d = Math.hypot(dx, dz);
        if (d > 8) { j.x = px; j.z = pz - gap; dx = 0; dz = -gap; d = gap; }
        if (d > gap) { j.x = px + dx / d * gap; j.z = pz + dz / d * gap; }
        px = j.x; pz = j.z; gap = 0.42;
      });
      _qi.copy(s.rig.quaternion).invert();
      const a2 = s.tail = (s.tail || 0) + (a - (s.tail || 0)) * ease(1.5, dt);   // 停久了才慢慢散開、繞回身邊
      c.ghostFires.forEach((d, i) => {
        const j = s.chain[i];
        _v.set(j.x - s.x - s.rig.position.x, d.position.y * 0.5 - 0.35 - i * 0.03, j.z - s.z - s.rig.position.z).applyQuaternion(_qi);
        d.position.lerp(_v, a2);
      });
    },

    lust(c, s, a, dt) {
      // 肌肉：收得快；放鬆靠彈性，慢慢彈開
      const want = s.driven && s.rest <= 0 ? hump(s.ph, 0.0, 0.34) * s.pow : 0;
      s.close = (s.close || 0) + (want - (s.close || 0)) * ease(want > (s.close || 0) ? 14 : 2.6, dt);
      c.blades.forEach((b, i) => {
        const k = spring(s.sp, 'bl' + i, 0.40 * s.close - 0.18 * a * (1 - s.close), 2.2 + i * 0.12, 0.35, dt);
        b.rotation.z += k;
      });
      // 誘引絲：像繩子，被身體的加速甩來甩去
      c.lures.forEach((l, i) => {
        const fwd = -Math.sin(l.rotation.y), side = Math.cos(l.rotation.y);
        l.rotation.z += clamp(spring(s.sp, 'lu' + i, (s.v * 0.14 + s.aF * 0.05) * fwd + s.aL * 0.06 * side, 0.75 + i * 0.1, 0.16, dt), -0.7, 0.7);
      });
    },

    gluttony(c, s, a, dt) {
      // 內臟（三張嘴）先滑到前面，外皮（囊袋）才跟上；跟上的時候內臟又落到後面
      const gut = hump(s.ph, 0.02, 0.45) - 0.6 * hump(s.ph, 0.5, 0.95);
      c.maws.forEach((m, i) => {
        m.position.z = spring(s.sp, 'mz' + i, a * 0.34 * gut, 1.9 - i * 0.3, 0.3, dt);
        m.position.x = spring(s.sp, 'mx' + i, -s.aL * 0.05 + a * 0.06 * s.side, 1.5, 0.25, dt);
        m.position.y = (i - 1) * 0.3 + spring(s.sp, 'my' + i, 0, 2, 0.2, dt);
      });
      c.sac.position.z = spring(s.sp, 'sac', a * -0.14 * gut, 1.4, 0.3, dt);
    },

    sloth(c, s, a, dt) {
      // 一邊手臂伸出去壓住地面 → 撐著不動、力氣慢慢累積 → 突然滑動一下
      const p = s.ph, strain = seg(p, 0.22, 0.45) * (1 - seg(p, 0.45, 0.55));
      c.arms.forEach((arm, i) => {
        const dir = i ? 1 : -1, act = dir === s.side ? 1 : 0;
        const reach = act * seg(p, 0.02, 0.2) * (1 - seg(p, 0.46, 0.7));
        arm.position.z = spring(s.sp, 'ar' + i, a * 0.46 * reach, 0.9, 0.7, dt);
        arm.position.y = a * 0.14 * act * hump(p, 0.02, 0.2);
        arm.rotation.y += a * -dir * 0.10 * reach;
      });
      c.body.position.z = spring(s.sp, 'bz', a * (-0.10 * strain + s.v * 2.2), 0.8, 0.45, dt);
      c.body.rotation.x = spring(s.sp, 'bx', a * (0.10 * strain + s.v * 0.4), 0.8, 0.4, dt);
      c.body.rotation.z = spring(s.sp, 'br', -a * s.side * 0.07 * (strain + hump(p, 0.45, 0.8)), 0.6, 0.5, dt);
      c.body.position.x = a * strain * 0.012 * Math.sin(s.t * 31);           // 用力撐的時候微微發抖
    },
  };

  function update(dt) {
    if (!ready) init();
    if (dt <= 0) return;
    const show = isSinsActionRunning || isSinsFrenzy || SINS_SWARM.active;    // 狂宴、漩渦有自己的編舞：淡出
    for (const key in S) {
      const s = S[key], c = sinCreatures[key], cfg = CFG[key], u = c.group.userData, b = u.basePos, m = u.roam;
      s.t += dt;
      // 從實際位移量出速度與加速度（不管是誰推的）
      let vx = (b.x - s.x) / dt, vz = (b.z - s.z) / dt;
      if (Math.hypot(vx, vz) > 40) { vx = 0; vz = 0; }                         // 瞬移不算
      s.x = b.x; s.z = b.z;
      const ax = (vx - s.vx) / dt, az = (vz - s.vz) / dt;
      s.vx = vx; s.vz = vz;
      const sv = Math.hypot(vx, vz), sn = Math.sin(s.yaw), cs = Math.cos(s.yaw);
      s.aF += (clamp(ax * sn + az * cs, -30, 30) - s.aF) * ease(12, dt);        // 前後加速度
      s.aL += (clamp(ax * cs - az * sn, -30, 30) - s.aL) * ease(12, dt);        // 左右加速度
      const active = !show && s.driven;
      s.amp += ((active ? 1 : 0) - s.amp) * ease(show ? 8 : active ? 3 : 1.6, dt);

      // 身體朝向：走路時轉向前進方向；停下來時一下一下地張望（看一眼、停住、再看別處）
      const before = s.yaw;
      if (key !== 'sloth') {
        const f = !show && focusOf(key);
        if (show) s.goal = 0;
        else if (f && sv < 0.3) s.goal = Math.atan2(f.x - b.x, f.z - b.z);
        else if (sv > 0.25) { s.goal = Math.atan2(vx, vz); s.gazeT = 0.3; }
        else if ((s.gazeT -= dt) <= 0) {
          s.goal = s.h + rnd(-1, 1) * (key === 'envy' ? 1.5 : 0.8);
          s.gazeT = skew(0.4, 3) * (key === 'envy' ? 0.5 : key === 'pride' ? 2 : 1);
        }
        const k = key === 'greed' ? 0.9 : key === 'envy' ? 7 : cfg.turn * 1.6;   // 貪婪：身體朝向和前進方向是兩回事
        s.yaw += clamp(angDiff(s.yaw, s.goal || 0) * ease(k, dt), -6 * dt, 6 * dt);
      }
      s.om += ((s.yaw - before) / dt - s.om) * ease(8, dt);

      // 暴怒：真的拋物線（重力）
      if (key === 'wrath') {
        if (s.air) {
          s.vy -= G * dt; s.y += s.vy * dt;
          if (s.y <= 0 && s.vy < 0) {
            s.air = false; s.y = 0;
            if (s.sp.len) s.sp.len.v -= Math.abs(s.vy) * 0.9;                    // 落地衝擊 → 壓扁，之後彈簧自己彈
            if (s.sp.y) s.sp.y.v -= Math.abs(s.vy) * 0.6;
            s.vy = 0; s.ph = 0;
            nextStep(key, s, u);
            s.crouch = skew(0.18, 0.7) / Math.sqrt(u.boost || 1);
          } else s.ph = clamp(0.5 - s.vy / 8, 0.05, 0.95);
        }
      }

      pose.x = pose.y = pose.zz = pose.pitch = pose.roll = pose.len = pose.tall = 0; pose.worldXZ = false;
      const a = s.amp;
      WANT[key](c, s, a);
      const keep = show ? 0 : 1, R = s.rig, Q = s.sp;
      const breath = 0.018 * Math.sin(s.t * (1.6 + 0.5 * a) + s.n1 * 0) + 0.008 * Math.sin(s.t * 0.73);
      const y = spring(Q, 'y', pose.y * keep, cfg.f, cfg.z, dt);
      // 起步往後仰、煞車往前衝；過彎往內傾（離心力）
      const pitch = spring(Q, 'pitch', (pose.pitch - clamp(s.aF * 0.022, -0.25, 0.25)) * keep, cfg.f, cfg.z, dt);
      const roll = spring(Q, 'roll', (pose.roll - clamp(sv * s.om / G * 1.6, -0.4, 0.4)) * keep, cfg.f, cfg.z, dt);
      const len = clamp(spring(Q, 'len', pose.len * keep, cfg.f, cfg.z, dt), -0.34, 0.34);
      const tall = pose.tall || 0;
      const px = spring(Q, 'px', pose.x * keep, cfg.f, cfg.z, dt), pz = spring(Q, 'pz', pose.zz * keep, cfg.f, cfg.z, dt);
      R.position.set(px, Math.max(y, key === 'wrath' ? -0.55 : -9) + (show ? 0 : s.y), pz);
      R.rotation.set(clamp(pitch, -0.6, 0.6), s.yaw, clamp(roll, -0.5, 0.5), 'YXZ');
      if (key === 'wrath' && len < 0) R.scale.set(1 - len * 0.5, 1 + len, 1 - len * 0.5);   // 落地：往下壓扁、往四周攤
      else R.scale.set((1 - len * 0.45) * (1 - tall * 0.6), (1 - len * 0.45) * (1 + tall), (1 + len) * (1 - tall * 0.6));
      if (key !== 'sloth') R.scale.multiplyScalar(1 + breath * keep);
      PARTS[key](c, s, a * keep, dt);
      if (!s.driven) s.v *= Math.exp(-cfg.drag * dt);
      s.driven = false;
    }
  }

  return { update, drive, speed, halt, _state: S };
})();
