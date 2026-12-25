// =============================================================
// FIXED-039: 畫面卡：一幀要叫顯示卡畫 3500 次（房子玻璃、競技場零件、羽毛都一個一個畫）→ 打包後約 1000 次，愛的全景 72→33ms，前後逐點比對畫面相同
// M5：少跑幾趟，畫面不變（batch.js）
//   顯示卡很快，慢的是「一個零件叫它畫一次」。這裡把可以一起畫的東西打包：
//   1. 不會動的場景零件：外觀一樣（只差顏色）的併成一個大模型，顏色改存在每個頂點上
//   2. 半透明的零件（玻璃、窗簾）：分區打包，打包後仍然由遠到近畫，疊起來的樣子才會一樣
//   3. 愛的羽毛：一邊翅膀 80 根，原本一根畫一次 → 一邊翅膀畫一次；每根照樣各自擺動、發光、飄落
// =============================================================
const Batch = (function () {
  const CELL = 12;                 // 半透明零件每隔幾公尺分一區
  const ids = new WeakMap(); let nextId = 1;
  const idOf = (o) => { if (!ids.has(o)) ids.set(o, nextId++); return ids.get(o); };
  const IGNORE = new Set(['uuid', 'name', 'version', 'userData', '_listeners', 'color']);

  // ---------- 材質的「長相」：除了顏色以外每一項設定都相同，才能併在一起 ----------
  function look(m) {
    const out = [m.type];
    for (const k of Object.keys(m)) {
      if (IGNORE.has(k) || (k === 'opacity' && m.transparent)) continue;
      const v = m[k];
      if (v === null || v === undefined) continue;
      if (v.isColor) out.push(k + v.r + ',' + v.g + ',' + v.b);
      else if (v.isTexture) out.push(k + [idOf(v.image || v), v.repeat.x, v.repeat.y, v.offset.x, v.offset.y, v.rotation, v.center.x, v.center.y, v.wrapS, v.wrapT, v.magFilter, v.minFilter, v.anisotropy, v.encoding, v.mapping, v.flipY].join());
      else if (k === 'defines') out.push(k + JSON.stringify(v));
      else if (v.isVector2) out.push(k + v.x + ',' + v.y);
      else if (typeof v === 'object' || typeof v === 'function') out.push(k + idOf(v));
      else out.push(k + v);
    }
    return out.join('|');
  }

  // ---------- 把一組零件併成一個模型（座標相對於 origin）----------
  const M = new THREE.Matrix4(), N3 = new THREE.Matrix3(), v = new THREE.Vector3();
  function bake(list, inv, origin, rgba) {
    list.forEach(Look.coat);                                 // 【M6】材質種類（look.js）跟著零件走
    const parts = list.map((o) => (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry));
    const total = parts.reduce((s, g) => s + g.attributes.position.count, 0), cs = rgba ? 4 : 3;
    const P = new Float32Array(total * 3), N = new Float32Array(total * 3), U = new Float32Array(total * 2), C = new Float32Array(total * cs), F = new Float32Array(total * 4).fill(1);
    const ranges = [];
    let k = 0;
    parts.forEach((g, i) => {
      const o = list[i], m = o.material, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, ca = m.vertexColors && g.attributes.color;
      M.multiplyMatrices(inv, o.matrixWorld); N3.getNormalMatrix(M);
      const flip = M.determinant() < 0;                      // 鏡像擺放的零件：三角形的正反面要換過來
      ranges.push([k, pa.count]);
      for (let j = 0; j < pa.count; j++, k++) {
        const q = flip && j % 3 ? j + (j % 3 === 1 ? 1 : -1) : j;
        v.fromBufferAttribute(pa, q).applyMatrix4(M).sub(origin).toArray(P, k * 3);
        v.fromBufferAttribute(na, q).applyMatrix3(N3).normalize().toArray(N, k * 3);
        if (ua) { U[k * 2] = ua.getX(q); U[k * 2 + 1] = ua.getY(q); }
        C[k * cs] = m.color.r * (ca ? ca.getX(q) : 1); C[k * cs + 1] = m.color.g * (ca ? ca.getY(q) : 1); C[k * cs + 2] = m.color.b * (ca ? ca.getZ(q) : 1);
        if (rgba) C[k * 4 + 3] = m.opacity;
        if (g.attributes.aSurf) for (let e = 0; e < 4; e++) F[k * 4 + e] = g.attributes.aSurf.array[q * 4 + e];
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(C, cs));
    geo.setAttribute('aSurf', new THREE.BufferAttribute(F, 4));
    return { geo, ranges };
  }

  const panes = [];                // 半透明的包裹：每次鏡頭動了要重排先後
  // skip＝會被搬動的東西；live＝執行中會改變的材質（會閃的燈）
  function merge(root, skip, live) {
    root.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), groups = new Map();
    (function walk(o) {
      if (o !== root && (!o.visible || (skip && skip.has(o)))) return;
      const m = o.material, g = o.geometry;
      if (o.isMesh && !o.isInstancedMesh && !Array.isArray(m) && m.visible && m.color && !(live && live.has(m)) && !m.transmission
        && o.name !== 'land' && g.attributes.normal && g.attributes.position && g.drawRange.count === Infinity
        && (g.attributes.uv || !(m.map || m.alphaMap || m.normalMap || m.bumpMap || m.roughnessMap || m.emissiveMap))) {
        let key = look(m) + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '') + o.renderOrder;
        if (m.transparent) { v.setFromMatrixPosition(o.matrixWorld); key += '@' + Math.floor(v.x / CELL) + ',' + Math.floor(v.z / CELL); }
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(o);
      }
      for (const c of o.children) walk(c);
    })(root);
    groups.forEach((list) => {
      if (list.length < 2) return;
      const first = list[0], glass = first.material.transparent, origin = new THREE.Vector3(), centers = [];
      if (glass) {
        list.forEach((o) => { const c = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); centers.push(c); origin.add(c); });
        origin.multiplyScalar(1 / list.length).applyMatrix4(inv);
      }
      const { geo, ranges } = bake(list, inv, origin, glass);
      const mat = first.material.clone();
      mat.onBeforeCompile = first.material.onBeforeCompile;
      mat.color.setRGB(1, 1, 1); mat.vertexColors = true;
      if (glass) mat.opacity = 1;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin);
      mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.renderOrder = first.renderOrder;
      mesh.userData.noShadow = first.userData.noShadow;
      if (glass) {
        geo.setIndex(new THREE.BufferAttribute(new Uint32Array(geo.attributes.position.count), 1));
        const pane = { mesh, ranges, centers, order: list.map((_, i) => i), depth: new Float32Array(list.length) };
        fill(pane); panes.push(pane);
      }
      list.forEach((o) => {
        if (o.children.length) {                             // 底下還掛著別的東西（燈、光暈）：留一個空架子在原位
          const g = new THREE.Group();
          g.position.copy(o.position); g.quaternion.copy(o.quaternion); g.scale.copy(o.scale);
          o.parent.add(g); while (o.children.length) g.add(o.children[0]);
        }
        o.parent.remove(o);
      });
      mesh.updateMatrix(); mesh.matrixAutoUpdate = false;      // 不會動：不用每幀重算位置
      root.add(mesh);
    });
  }
  function fill(p) {
    const a = p.mesh.geometry.index.array; let k = 0;
    for (const i of p.order) for (let j = 0, [s, n] = p.ranges[i]; j < n; j++) a[k++] = s + j;
    p.mesh.geometry.index.needsUpdate = true;
  }

  // ---------- 羽毛 ----------
  const near = new THREE.Vector3(), eye = new THREE.Vector3(), G = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere();
  function makeWing(w, a) {
    const f0 = w.feathers[0], n = w.feathers.length, geo = new THREE.BufferGeometry();
    geo.setIndex(f0.geometry.index);
    for (const k in f0.geometry.attributes) geo.setAttribute(k, f0.geometry.attributes[k]);
    const look2 = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);   // 每根羽毛：發光、透明度、哪一種羽毛
    look2.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('plume', look2);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    const other = w.feathers.find((f) => f.material.map !== f0.material.map), map2 = (other || f0).material.map;
    const mat = f0.material.clone();
    mat.emissiveIntensity = 1; mat.opacity = 1;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.map2 = { value: map2 };
      const two = (t) => `mix( texture2D( ${t}, vUv ), texture2D( map2, vUv ), vPlume.z )`;
      sh.vertexShader = 'attribute vec3 plume;\nvarying vec3 vPlume;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPlume = plume;');
      sh.fragmentShader = 'uniform sampler2D map2;\nvarying vec3 vPlume;\n' + sh.fragmentShader
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity * vPlume.y );')
        .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vPlume.x;')
        .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vUv )', two('map')))
        .replace('#include <emissivemap_fragment>', THREE.ShaderChunk.emissivemap_fragment.replace('texture2D( emissiveMap, vUv )', two('emissiveMap')));
    };
    const inst = new THREE.InstancedMesh(geo, mat, n);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.raycast = () => {};
    inst.receiveShadow = f0.receiveShadow;
    w.feathers.forEach((f) => { f.isMesh = false; f.matrixAutoUpdate = false; });         // 羽毛本身只留著算位置，不再一根一根畫
    a.group.add(inst);
    return { inst, map0: f0.material.map, at: w.feathers.map(() => new THREE.Vector3()), mats: w.feathers.map(() => new THREE.Matrix4()), depth: new Float32Array(n), order: [] };
  }
  function wingTick(w, a) {
    const b = w.batch || (w.batch = makeWing(w, a)), inst = b.inst, te = a.group.matrixWorld.elements;
    w.pivot.updateMatrix();
    near.set(0, 0, 0); b.order.length = 0;
    w.feathers.forEach((f, i) => {
      if (!f.visible) return;
      f.updateMatrix();
      const m = b.mats[i];
      if (f.parent === w.pivot) m.multiplyMatrices(w.pivot.matrix, f.matrix); else m.copy(f.matrix);
      near.add(b.at[i].setFromMatrixPosition(m));
      b.order.push(i);
    });
    const n = b.order.length;
    inst.visible = n > 0; inst.count = n;
    if (!n) return;
    inst.position.copy(near.multiplyScalar(1 / n));
    inst.scale.x = w.side;                                    // 左翼是鏡像
    let far = 0;
    for (const i of b.order) far = Math.max(far, b.at[i].distanceTo(inst.position));
    inst.geometry.boundingSphere.radius = far + 2.5;
    ball.center.copy(inst.position).applyMatrix4(a.group.matrixWorld);
    ball.radius = (far + 2.5) * a.group.matrixWorld.getMaxScaleOnAxis();
    if (!frustum.intersectsSphere(ball)) return;              // 不在畫面裡就不用排
    for (const i of b.order) { const c = b.at[i]; b.depth[i] = (te[0] * c.x + te[4] * c.y + te[8] * c.z) * eye.x + (te[1] * c.x + te[5] * c.y + te[9] * c.z) * eye.y + (te[2] * c.x + te[6] * c.y + te[10] * c.z) * eye.z; }
    b.order.sort((i, j) => b.depth[j] - b.depth[i] || i - j);   // 由遠到近
    const ia = inst.instanceMatrix.array, pl = inst.geometry.attributes.plume, p = inst.position, s = w.side;
    b.order.forEach((i, k) => {
      const e = G.copy(b.mats[i]).elements;
      e[12] -= p.x; e[13] -= p.y; e[14] -= p.z;
      e[0] *= s; e[4] *= s; e[8] *= s; e[12] *= s;
      G.toArray(ia, k * 16);
      const m = w.feathers[i].material;
      pl.setXYZ(k, m.emissiveIntensity, m.opacity, m.map === b.map0 ? 0 : 1);
    });
    inst.instanceMatrix.needsUpdate = true; pl.needsUpdate = true;
  }

  // 在不在畫面裡（用上一幀的鏡頭，所以 r 要留寬一點）
  let ready = false;
  function seen(p, r) { if (!ready) return true; ball.center.copy(p); ball.radius = r; return frustum.intersectsSphere(ball); }

  // ---------- 省電：看不出來的不算、不畫 ----------
  const plain = THREE.Object3D.prototype.updateMatrixWorld;
  // 沒在畫面裡的時候，底下的零件不用重算位置
  function rest(group, awake) { group.updateMatrixWorld = function (force) { if (awake()) plain.call(this, force); else { if (this.matrixAutoUpdate) this.updateMatrix(); if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix); } }; }
  let bits = [], tick = 0;                                  // 罪身上的小零件：遠到不足 2 個像素就不畫
  function thrift() {
    [scene, loveEnvGroup, sinsEnvGroup, shameEnvGroup].forEach((g) => { g.updateMatrix(); g.matrixAutoUpdate = false; });
    const at = new THREE.Vector3();
    shameAgents.forEach((a) => rest(a.group, () => seen(at.setFromMatrixPosition(a.group.matrixWorld), 12)));
    scene.updateMatrixWorld(true);
    for (const k in sinCreatures) {
      const g = sinCreatures[k].group, parts = [];
      g.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh || !o.geometry.attributes.position || !o.layers.mask) return;
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const r = o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() * 1.4;
        if (r < 0.5) parts.push({ o, r, mask: o.layers.mask });
      });
      bits.push({ g, parts });
    }
  }
  function trim() {
    if (tick++ % 8) return;
    const px = window.innerHeight / 2 / Math.tan(camera.fov * Math.PI / 360);
    for (const b of bits) {
      const d = Math.max(0.1, near.setFromMatrixPosition(b.g.matrixWorld).distanceTo(camera.position) - 4);
      for (const p of b.parts) p.o.layers.mask = p.r * px / d < 2 ? 0 : p.mask;
    }
  }

  // ---------- 每次畫之前 ----------
  function update() {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(G.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    camera.getWorldDirection(eye);
    ready = true;
    trim();
    for (const a of loveAgents) {
      if (a.dead || !a.group.visible || !a.wings || (a.wings[0].batch && !seen(a.group.position, 9))) continue;
      a.group.updateWorldMatrix(true, false);
      a.wings.forEach((w) => wingTick(w, a));
    }
    for (const p of panes) {
      let sorted = true;
      p.centers.forEach((c, i) => { p.depth[i] = c.dot(eye); });
      for (let i = 1; i < p.order.length; i++) if (p.depth[p.order[i]] > p.depth[p.order[i - 1]] + 1e-4) { sorted = false; break; }
      if (sorted) continue;
      p.order.sort((i, j) => p.depth[j] - p.depth[i]);
      fill(p);
    }
  }
  // 場景都擺好、量完路、打好反光之後才打包
  function init() {
    const skip = new Set([shameLeafMesh, shameStoneMesh, shameDust, loveFeedGroup]), live = new Set(sinsLamps.map((l) => l.bulbMat));
    const relics = loveRelics.slice();
    relics.forEach((r) => skip.add(r));
    [loveEnvGroup, sinsEnvGroup, shameEnvGroup, World.group].forEach((g) => merge(g, skip, live));
    relics.forEach((r) => { const n = panes.length; merge(r, null, live); panes.length = n; });   // 文明碎片會被搬走：每一顆自己併自己的
    thrift();
  }
  return { init, update, merge, seen, rest, _panes: panes };
})();
