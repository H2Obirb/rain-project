// =============================================================
// view.js：看這張大地圖的鏡頭（M5，2026-12-18）
// -------------------------------------------------------------
// 使用者：「移動視角時要讓我可以完整移到所有生態系」「點別的生態系的生物時會換到牠那裡，
//          點上方角色欄才會回到基地」
//   - 鏡頭可以在整張地圖上自由移動（右鍵拖曳、WASD、方向鍵），住宅區、七大罪區、競技場都到得了
//   - 點任何一隻生物：飛到「牠現在所在的地方」跟著牠，面板換成牠的物種；不會先跳回牠的老家
//   - 移動視角＝放開牠，停在原地自由看；只有點上方角色欄（或「重置視角」）才回到那個物種的基地
// 虛無還是獨立場景，這裡不管牠。
// =============================================================
const View = (function () {
  const RANGE = { x0: -150, x1: 66, z0: -84, z1: 132, y0: 0, y1: 18 };   // 注視點可以到的範圍：整張地圖
  const FAR = 110;                       // 最遠可以拉多遠
  const clamp = THREE.MathUtils.clamp;
  let shameSel = null, grace = null;     // 跟著的羞恥；剛點到的那隻（游標離開之前先不算「碰到」）
  let fly = 0, from = new THREE.Vector3(), fromT = new THREE.Vector3(), off = new THREE.Vector3();
  const at = new THREE.Vector3();        // 羞恥會突然竄出去，鏡頭跟著「慢半拍」的位置，才不會晃
  let busy = 0;                          // 鏡頭正在飛過去：這段時間先不吃鍵盤
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();

  const following = () => (currentSpecies === 'love' ? loveSelected : currentSpecies === 'shame' ? shameSel : currentSpecies === 'sins' ? sinCreatures[currentSelectedSin] : null) || null;

  // 還在飛的鏡頭動畫先停掉（不然新舊兩段會搶同一個鏡頭）
  function stop() { TWEEN.getAll().forEach((t) => { if (t._object === camera.position || t._object === controls.target) TWEEN.remove(t); }); busy = 0; }

  // 放開正在跟的那隻，鏡頭停在原地
  function release() {
    stop();
    if (currentSpecies === 'love' && loveSelected) selectLove(null);
    if (currentSpecies === 'sins' && sinCreatures[currentSelectedSin]) selectSin('all', false);
    shameSel = null; fly = 0;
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
    stop();
    if (currentSpecies !== kind) setSpecies(kind, true);
    if (kind === 'love') selectLove(who);
    else if (kind === 'sins') { controls.maxDistance = FAR; selectSin(who, true); busy = 0.9; }
    else {
      shameSel = who; grace = who;
      who.group.getWorldPosition(at);
      // 從現在這個方向看過去；被房子擋住就換一個角度
      off.set(camera.position.x - at.x, 0, camera.position.z - at.z);
      if (off.lengthSq() < 0.01) off.set(0, 0, 1);
      off.setLength(13).setY(4.5);
      off.copy(angle(at, off));
      from.copy(camera.position); fromT.copy(controls.target);
      fly = 1; busy = 1;
      refreshShameHud();
    }
  }

  function pan(dt) {
    const k = loveKeys, driving = currentSpecies === 'love' && loveSelected;   // 跟著愛的時候，WASD 是帶牠走
    const dx = (k.arrowright || (!driving && k.d) ? 1 : 0) - (k.arrowleft || (!driving && k.a) ? 1 : 0);
    const dz = (k.arrowup || (!driving && k.w) ? 1 : 0) - (k.arrowdown || (!driving && k.s) ? 1 : 0);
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
    if (currentSpecies === 'shame' && shameSel) {
      const w = shameSel.group.getWorldPosition(move), px = at.x, py = at.y, pz = at.z;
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
    }
    // 不會跑出地圖，也不會鑽到地底下
    const t = controls.target, x = clamp(t.x, RANGE.x0, RANGE.x1), y = clamp(t.y, RANGE.y0, RANGE.y1), z = clamp(t.z, RANGE.z0, RANGE.z1);
    camera.position.x += x - t.x; camera.position.y += y - t.y; camera.position.z += z - t.z;
    t.set(x, y, z);
    if (camera.position.y < 0.6) camera.position.y = 0.6;
  }

  // 切換物種時（setSpecies 呼叫）：stay＝鏡頭留在原地
  function onSpecies(stay) {
    shameSel = null; fly = 0;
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
    let down = null;
    dom.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, pan: e.button === 2 || (e.button === 0 && (e.ctrlKey || e.metaKey || e.shiftKey)) };
    });
    dom.addEventListener('pointermove', (e) => {          // 真的開始拖著平移了：放開正在跟的那隻
      if (down && down.pan && inWorld() && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 && following()) release();
    });
    dom.addEventListener('pointerup', (e) => {            // 拖曳旋轉鏡頭不算點選
      const d = down; down = null;
      if (!d || d.pan || e.button !== 0 || !inWorld() || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
      const r = dom.getBoundingClientRect();
      p.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(p, camera);
      const list = loveAgents.filter((a) => !a.dead && !a.dying).map((a) => a.hit).concat(shameAgents.map((a) => a.hit));
      for (const k in sinCreatures) if (sinCreatures[k].hit) list.push(sinCreatures[k].hit);
      const h = raycaster.intersectObjects(list, false)[0];
      if (!h) return;
      const u = h.object.userData;
      if (u.loveAgent) pick('love', u.loveAgent); else if (u.shameAgent) pick('shame', u.shameAgent); else if (u.sinKey) pick('sins', u.sinKey);
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && inWorld() && following()) release(); });
    window.addEventListener('blur', () => { for (const k in loveKeys) loveKeys[k] = false; });   // 切到別的視窗時放開按鍵，不然回來會一直滑
  }

  return {
    init, update, onSpecies, pick, release, stop, angle, following, RANGE,
    get shame() { return shameSel; },
    get grace() { return grace; }, set grace(v) { grace = v; },
  };
})();
