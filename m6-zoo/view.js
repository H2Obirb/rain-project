// =============================================================
// view.js：看這張大地圖的鏡頭（M5，2026-12-18）
// -------------------------------------------------------------
// 使用者：「移動視角時要讓我可以完整移到所有生態系」「點別的生態系的生物時會換到牠那裡，
//          點上方角色欄才會回到基地」
//   - 鏡頭可以在整張地圖上自由移動（右鍵拖曳、WASD、方向鍵），住宅區、七大罪區、競技場都到得了
//   - 點任何一隻生物：飛到「牠現在所在的地方」跟著牠，面板換成牠的物種；不會先跳回牠的老家
//   - 移動視角＝放開牠，停在原地自由看；只有點上方角色欄（或「重置視角」）才回到那個物種的基地
//   - 虛無在東邊深山裡（2026-12-18）：往東移到路的盡頭，或點牠、按左邊圖示都會飛過去
// =============================================================
const View = (function () {
  const RANGE = { x0: -150, x1: 385, z0: -84, z1: 132, y0: 0, y1: 18 };   // 注視點可以到的範圍：整張地圖
  const FAR = 110;                       // 最遠可以拉多遠
  const clamp = THREE.MathUtils.clamp, ss = THREE.MathUtils.smoothstep;
  let extra = null;                      // 跟著的懷念
  let shameSel = null, grace = null;     // 跟著的羞恥；剛點到的那隻（游標離開之前先不算「碰到」）
  let fly = 0, from = new THREE.Vector3(), fromT = new THREE.Vector3(), off = new THREE.Vector3();
  const at = new THREE.Vector3();        // 羞恥會突然竄出去，鏡頭跟著「慢半拍」的位置，才不會晃
  let tour = null, voidHit = null;       // 飛去深山的那段路；虛無的點選範圍
  const deep = new THREE.Vector3(Nature.BASIN.x, Nature.BASIN.y + 5.8 * VOID_SCALE, Nature.BASIN.z);
  let busy = 0;                          // 鏡頭正在飛過去：這段時間先不吃鍵盤
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();

  const following = () => extra || (currentSpecies === 'love' ? loveSelected : currentSpecies === 'shame' ? shameSel : currentSpecies === 'sins' ? sinCreatures[currentSelectedSin] : null) || null;

  // 還在飛的鏡頭動畫先停掉（不然新舊兩段會搶同一個鏡頭）
  function stop() { TWEEN.getAll().forEach((t) => { if (t._object === camera.position || t._object === controls.target) TWEEN.remove(t); }); busy = 0;
    if (!tour) return;
    tour = null; controls.maxDistance = FAR;             // 飛到一半停下來：注視點拉回鏡頭前面，畫面才不會跳
    const d = camera.position.distanceTo(controls.target);
    if (d > 60) controls.target.lerp(camera.position, 1 - 60 / d);
  }

  // 飛到虛無那裡：先升高越過山，再降到空地上
  function toVoid() {
    stop();
    tour = { k: 0, p: camera.position.clone(), t: controls.target.clone(), to: deep.clone().add(new THREE.Vector3(-29, 5, -20)), up: Math.min(70, camera.position.distanceTo(deep) * 0.25), ms: clamp(camera.position.distanceTo(deep) / 110, 0.9, 3.2) };
    if (tour.up < 20) tour.up = 0;
    controls.maxDistance = 9999;
    busy = tour.ms;
  }
  function travel(dt) {
    tour.k = Math.min(1, tour.k + dt / tour.ms);
    const k = tour.k, e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(tour.p, tour.to, e); camera.position.y += Math.sin(Math.PI * e) * tour.up;
    controls.target.lerpVectors(tour.t, deep, Math.min(1, e * 1.25));
    camera.lookAt(controls.target);
    if (k >= 1) { tour = null; controls.maxDistance = FAR; }
  }

  // 放開正在跟的那隻，鏡頭停在原地
  function release() {
    stop();
    if (currentSpecies === 'love' && loveSelected) selectLove(null);
    if (currentSpecies === 'sins' && sinCreatures[currentSelectedSin]) selectSin('all', false);
    shameSel = null; extra = null; fly = 0;
    controls.maxDistance = FAR;
  }

  // 從哪個角度看得到牠：真的從牠身上拉一條線到鏡頭，碰到樹、牆就換角度；都不行就靠近一點
  //   （只在點下去的那一刻算，一條線要掃過整區的模型，不能每幀做）
  const ray = new THREE.Raycaster(), dir = new THREE.Vector3();
  function angle(t, o) {
    const env = inSinsHome(t.x, t.z) ? sinsEnvGroup : t.x < -84 ? shameEnvGroup : loveEnvGroup;
    const R = Math.hypot(o.x, o.z), a0 = Math.atan2(o.x, o.z), lift = o.y / R;
    ray.camera = camera;
    for (const k of [1, 0.7, 0.45]) for (const i of [0, 1, -1, 2, -2, 3]) {
      const a = a0 + i * Math.PI / 3, r = R * k;
      dir.set(Math.sin(a) * r, Math.max(r * lift, 1), Math.cos(a) * r);
      const d = dir.length();
      ray.set(t, dir.clone().normalize()); ray.near = 1.2; ray.far = d + 0.5;
      if (!ray.intersectObject(env, true).some((h) => h.object.isMesh && h.object.visible)) return dir;
    }
    return dir.copy(o).multiplyScalar(0.45);
  }

  // 點到一隻：換成牠的物種（鏡頭不回基地），再飛過去跟著牠
  function pick(kind, who) {
    stop(); extra = null;
    if (currentSpecies !== kind) setSpecies(kind, true);
    if (kind === 'recall') { extra = who; controls.maxDistance = FAR; chase(who, 8.5, 3); return; }
    if (kind === 'void') { toVoid(); return; }
    if (kind === 'love') selectLove(who);
    else if (kind === 'sins') { controls.maxDistance = FAR; selectSin(who, true); busy = 0.9; }
    else {
      shameSel = who; grace = who;
      chase(who, 13, 4.5);
      refreshShameHud();
    }
  }
  function chase(who, far, up) {
      who.group.getWorldPosition(at); if (who === extra) at.y += 1.2;
      // 從現在這個方向看過去；被房子擋住就換一個角度
      off.set(camera.position.x - at.x, 0, camera.position.z - at.z);
      if (off.lengthSq() < 0.01) off.set(0, 0, 1);
      off.setLength(far).setY(up);
      off.copy(angle(at, off));
      from.copy(camera.position); fromT.copy(controls.target);
      fly = 1; busy = 1;
  }

  // 正在跟著牠的話，鏡頭繞到牠背後，讓後面的 (x, z) 也在畫面裡（懷念到虛無身邊時用；沒在跟就不動鏡頭）
  function frame(who, x, z, far, up) {
    if (extra !== who || !inWorld()) return;
    who.group.getWorldPosition(at); at.y += 1.2;
    off.set(at.x - x, 0, at.z - z).applyAxisAngle(camera.up, 0.5).setLength(far).setY(up);
    from.copy(camera.position); fromT.copy(controls.target); fly = 1; busy = 1;
  }

  // FIXED-054: 跟著懷念時房子擋在中間，畫面只剩一面牆 → 擋住超過半秒，就繞到最近的、看得到牠的角度
  //   用登記過的障礙物（方塊）來算，很省；使用者正在拖曳視角時不插手
  function blocked(c) {                                    // 從牠到鏡頭的線有沒有穿過房子
    const dx = c.x - at.x, dy = c.y - at.y, dz = c.z - at.z;
    for (const o of loveObstacles) {
      if (o.top === -1 || o.tree || (o.hw < 0.8 && o.hd < 0.8)) continue;                // 地下室、樹、燈柱不算
      let t0 = 0.08, t1 = 1;
      for (const [s, d, m, h] of [[at.x, dx, o.x, o.hw + 0.3], [at.z, dz, o.z, o.hd + 0.3]]) {
        if (Math.abs(d) < 1e-6) { if (Math.abs(s - m) > h) t1 = -1; continue; }
        const a = (m - h - s) / d, b = (m + h - s) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      }
      if (t0 < t1 && Math.min(at.y + dy * t0, at.y + dy * t1) < loveTopOf(o) + 0.4) return true;
    }
    return false;
  }
  let look = 0, hidden = 0, dragging = false;
  function clearView(dt) {
    if ((look -= dt) > 0) return; look = 0.25;
    if (dragging || fly > 0 || !blocked(camera.position)) { hidden = 0; return; }
    if ((hidden += 0.25) < 0.5) return;
    hidden = 0;
    const x = camera.position.x - at.x, y = camera.position.y - at.y, z = camera.position.z - at.z, R = clamp(Math.hypot(x, y, z), 5, 30), a0 = Math.atan2(x, z), e0 = clamp(Math.asin(clamp(y / Math.hypot(x, y, z), -1, 1)), 0.2, 1.1);
    for (const [k, e] of [[1, e0], [0.7, e0], [1, 0.95], [0.6, 0.95]]) for (let i = 0; i <= 12; i++) {
      const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 6, r = R * k;
      off.set(Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r, Math.cos(a) * Math.cos(e) * r);
      if (blocked(dir.copy(at).add(off))) continue;
      from.copy(camera.position); fromT.copy(controls.target); fly = 1; busy = 1; return;
    }
  }

  function pan(dt) {
    const k = loveKeys;
    const dx = (k.arrowright || k.d ? 1 : 0) - (k.arrowleft || k.a ? 1 : 0);
    const dz = (k.arrowup || k.w ? 1 : 0) - (k.arrowdown || k.s ? 1 : 0);
    if (!dx && !dz) return;
    if (following()) release(); else if (busy > 0) stop();
    loveCamBlend = 1;                     // 愛的鏡頭還在轉場：使用者說了算
    camera.getWorldDirection(fwd); fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0);
    fwd.normalize(); right.set(-fwd.z, 0, fwd.x);
    const v = clamp(camera.position.distanceTo(controls.target) * 0.8, 9, 46) * (k.shift ? 2 : 1);   // 拉得越遠，移得越快
    move.set(0, 0, 0).addScaledVector(fwd, dz).addScaledVector(right, dx).setLength(v * dt);
    camera.position.add(move); controls.target.add(move);
  }

  // 每幀：畫面畫出來之前最後跑
  function update(dt) {
    if (!inWorld()) return;
    if (busy > 0) busy -= dt;
    pan(dt);
    if (tour) travel(dt);
    // 在虛無身邊時鏡頭慢慢繞著牠轉；壓成紙片、或自己移開視角時就停
    controls.autoRotate = currentSpecies === 'void' && !tour && !isVoidFlat && controls.target.distanceToSquared(deep) < 4;
    const sel = extra || (currentSpecies === 'shame' && shameSel);
    if (sel) {
      const w = sel.group.getWorldPosition(move); if (sel === extra) w.y += 1.2;
      const px = at.x, py = at.y, pz = at.z;
      at.lerp(w, 1 - Math.exp(-4 * dt));
      if (fly > 0) {
        fly = Math.max(0, fly - dt);
        const k = 1 - fly, e = k * k * (3 - 2 * k);
        camera.position.lerpVectors(from, right.copy(at).add(off), e);
        controls.target.lerpVectors(fromT, at, e);
      } else {
        camera.position.x += at.x - px; camera.position.y += at.y - py; camera.position.z += at.z - pz;
        controls.target.copy(at);
      }
      if (sel === extra) clearView(dt);
    }
    // 不會跑出地圖，也不會鑽到地底下
    //   過了東邊的河就只剩山路那一帶可以走（一路到虛無的空地），注視點跟著山坡升高
    const t = controls.target, x = clamp(t.x, RANGE.x0, RANGE.x1), e = ss(x, 120, 190);
    const z = clamp(t.z, RANGE.z0 - 46 * e, RANGE.z1 - 120 * e), g = Math.max(0, Nature.heightAt(x, z)) * ss(x, 100, 140);
    const y = tour ? t.y : clamp(t.y, RANGE.y0 + g, RANGE.y1 + g);
    camera.position.x += x - t.x; camera.position.y += y - t.y; camera.position.z += z - t.z;
    t.set(x, y, z);
    const floor = Math.max(0, Nature.heightAt(camera.position.x, camera.position.z));   // 拉到城外時不會鑽進山坡裡
    if (camera.position.y < floor + 0.6 + Math.min(2, floor)) camera.position.y = floor + 0.6 + Math.min(2, floor);
  }

  // 切換物種時（setSpecies 呼叫）：stay＝鏡頭留在原地
  function onSpecies(stay) {
    shameSel = null; extra = null; fly = 0;
    if (!stay) grace = null;
    busy = stay ? 0 : 0.95;
    controls.screenSpacePanning = !inWorld();   // 大地圖：平移是貼著地面走，不是把鏡頭往天上推
    if (inWorld()) {
      controls.maxDistance = FAR;
      if (currentSpecies !== 'love') hoverHintText.innerHTML += ' ｜ <b>點任何生物</b>：飛過去跟著牠';   // 愛的提示在 loveRefreshHud 裡
    } else controls.maxDistance = 42;
  }

  function init() {
    const dom = renderer.domElement, p = new THREE.Vector2();
    voidHit = new THREE.Mesh(new THREE.SphereGeometry(4.5, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    scene.getObjectByName('voidHome').add(voidHit);
    let down = null;
    ['pointerup', 'pointercancel', 'blur'].forEach((n) => window.addEventListener(n, () => { dragging = false; }));
    dom.addEventListener('pointerdown', (e) => {
      dragging = true;
      down = { x: e.clientX, y: e.clientY, pan: e.button === 2 || (e.button === 0 && (e.ctrlKey || e.metaKey || e.shiftKey)) };
    });
    dom.addEventListener('pointermove', (e) => {          // 真的開始拖著平移了：放開正在跟的那隻
      if (down && down.pan && inWorld() && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { if (following()) release(); else if (tour) stop(); }
    });
    dom.addEventListener('pointerup', (e) => {            // 拖曳旋轉鏡頭不算點選
      const d = down; down = null;
      if (!d || d.pan || e.button !== 0 || !inWorld() || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
      const r = dom.getBoundingClientRect();
      p.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(p, camera);
      const list = loveAgents.filter((a) => !a.dead && !a.dying).map((a) => a.hit).concat(shameAgents.map((a) => a.hit));
      for (const k in sinCreatures) if (sinCreatures[k].hit) list.push(sinCreatures[k].hit);
      if (voidGroup.visible) list.push(voidHit);
      if (Recall.group.visible) list.push(Recall.hit);
      const h = raycaster.intersectObjects(list, false)[0];
      if (!h) return;
      const u = h.object.userData;
      if (h.object === voidHit) { pick('void'); return; }
      if (u.recall) { pick('recall', Recall); return; }
      if (u.loveAgent) pick('love', u.loveAgent); else if (u.shameAgent) pick('shame', u.shameAgent); else if (u.sinKey) pick('sins', u.sinKey);
    });
    document.getElementById('tab-recall').addEventListener('click', () => pick('recall', Recall));
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && inWorld() && following()) release(); });
    window.addEventListener('blur', () => { for (const k in loveKeys) loveKeys[k] = false; });   // 切到別的視窗時放開按鍵，不然回來會一直滑
  }

  return {
    init, update, onSpecies, pick, toVoid, release, stop, angle, frame, blocked, following, RANGE,
    get shame() { return shameSel; },
    get grace() { return grace; }, set grace(v) { grace = v; },
  };
})();
