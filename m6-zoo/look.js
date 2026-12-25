// =============================================================
// look.js：讓場景的光影和材質更像真實世界（M6，2026-12-25）
// -------------------------------------------------------------
// 使用者：「我想優化整體光影材質感 像真實世界 注意效能管控」
// 原則：不加後製（SSAO、光暈那類要把整個畫面多算幾遍）、不多畫任何東西，只改「環境材質怎麼算光」。
//   1. 生物身上的燈不再把整條街染色：愛的琥珀燈、桃紅燈原本照得到房子和馬路，連半夜都是黃的、影子也被沖淡
//      → 環境只留一點點（各區比例見 KEEP），生物自己照樣被照亮
//   2. 角落變暗（環境遮蔽）：開場時從正上方拍一張「高度圖」並暈開，之後每個點只查一次圖：
//      四周東西比自己高＝光比較難進來＝暗一點。牆腳、車底、樹下因此有重量
//   3. 每種材質有自己的長相（使用者：「感覺是直接套上某個紋理，我不喜歡這樣」→ 不再全部蓋同一張噪點）：
//      木頭順著木料方向長紋、屋頂是一片片瓦、磚有磚縫、樹皮是直裂、葉子一簇簇而且會透光、鐵鏽是剝落的斑……
//      花紋記在「物件自己的座標」上（公尺），木料轉個方向紋路跟著轉，不會像投影上去的；每個物件的花紋都錯開
//   4. 空氣：看向太陽的方向，霧會被照亮
//   效能：繪製次數不變；多出來的計算用「照不到的小燈跳過不算」抵掉
//   5. 晚上的玻璃和車漆不再映出白天的天空
// 只碰環境材質，生物的材質不動。想對照原本的樣子：Console 輸入 Look.on(false)
// =============================================================
const Look = (function () {
  const CFG = {
    KEEP: { love: 0.05, sins: 0.4, shame: 0.45, deep: 1 },   // 生物的燈照到環境上剩幾成（深山裡虛無的燈維持原樣）
    AO: 0.62, BUMP: 1, GLOW: 0.3,             // 角落多暗、凹凸多深（1＝照配方）、霧被太陽照多亮
    AREA: [-200, -90, 100, 210], SIZE: 1024,                  // 高度圖範圍（x0,z0,x1,z1：三個城區）和解析度
  };
  const U = {
    lkDetail: { value: null }, lkHeight: { value: null }, lkKeep: { value: 0.05 }, lkDay: { value: 1 },
    lkArea: { value: new THREE.Vector4() }, lkSun: { value: new THREE.Vector3(0, 1, 0) }, lkGlow: { value: new THREE.Color(0, 0, 0) },
  };
  const dressed = [];              // 每個材質的開關

  // ---------- 材質種類 ----------
  const KINDS = ['', 'plain', 'asphalt', 'concrete', 'siding', 'wood', 'roof', 'brick', 'stone', 'bark', 'leaf', 'ground', 'sand', 'metal', 'rust', 'paint', 'masonry'];
  const K = {}; KINDS.forEach((n, i) => { K[n] = i; });
  // 材質表：想調某一種材質，改這一列就好。真實材質遠看都很安靜，數字不要大
  //   size  花紋一輪多大（公尺）：細紋 橫、直，大片變化 橫、直。直＝木料／樹幹的長邊
  //   tone  深淺差：大片、細紋、顆粒；褪成灰色幾成
  //   bump  凹凸（公尺）：細紋、顆粒；看得清楚的最小尺寸；一格一格的高低（磚、瓦）
  //   shine 粗糙度（-1＝照原本的）、粗糙度的大片變化、金屬感剩幾成
  //   grid  一塊多寬、多高（0＝沒有分塊）、每塊深淺差多少、縫多暗（負的＝縫比較淺，灰漿）
  const TABLE = {
    plain:    { size: [1, 1, 4, 4],         tone: [0, 0, 0, 0],             bump: [0, 0, 0.03, 0],          shine: [-1, 0, 1],       grid: [0, 0, 0, 0] },
    asphalt:  { size: [0.5, 0.5, 6, 6],     tone: [0.20, 0.10, 0.34, 0],    bump: [0.0008, 0.0016, 0.012, 0], shine: [0.88, 0.08, 1],  grid: [0, 0, 0, 0] },       // 柏油：碎石顆粒，曝曬後偏灰
    concrete: { size: [0.9, 0.9, 3, 5],     tone: [0.22, 0.06, 0.12, 0],    bump: [0.0008, 0.0006, 0.02, 0], shine: [0.86, 0.10, 1],  grid: [0, 0, 0, 0] },       // 水泥：平，靠水漬分深淺
    siding:   { size: [2.4, 0.10, 0.9, 9],  tone: [0.14, 0.07, 0.03, 0.22], bump: [0.0008, 0, 0.03, 0],     shine: [0.64, 0.20, 1],  grid: [999, 0.2, 0.09, 0] },  // 油漆木板：每條曬褪不同，雨痕往下拖
    wood:     { size: [0.45, 5, 1.1, 5],    tone: [0.16, 0.30, 0.10, 0.36], bump: [0.0025, 0.0004, 0.03, 0], shine: [0.84, 0, 1],     grid: [0, 0, 0, 0] },       // 裸木：順著長邊的木紋，曬久發灰
    roof:     { size: [0.4, 0.4, 5, 7],     tone: [0.20, 0.06, 0.24, 0],    bump: [0.0006, 0.0010, 0.03, 0.006], shine: [0.95, 0, 1],  grid: [0.32, 0.2, 0.30, 0.42] }, // 屋瓦：一片片錯開，下緣壓著影子
    brick:    { size: [0.5, 0.5, 3, 3],     tone: [0.22, 0.06, 0.14, 0],    bump: [0.0008, 0.0012, 0.03, 0.005], shine: [0.92, 0, 1],  grid: [0.23, 0.078, 0.34, -0.5] }, // 磚：灰漿縫凹進去、顏色淺
    stone:    { size: [1.6, 0.7, 4, 3],     tone: [0.20, 0.12, 0.10, 0],    bump: [0.007, 0.0015, 0.05, 0], shine: [0.90, 0.06, 1],  grid: [0, 0, 0, 0] },       // 石頭：水平的層理
    bark:     { size: [0.7, 4, 1.5, 3],     tone: [0.18, 0.42, 0.10, 0.22], bump: [0.022, 0.001, 0.05, 0],  shine: [0.97, 0, 1],     grid: [0, 0, 0, 0] },       // 樹皮：直向的裂紋
    leaf:     { size: [1.3, 1.3, 5, 5],     tone: [0.16, 0.36, 0.18, 0],    bump: [0.05, 0.003, 0.05, 0],   shine: [0.74, 0, 1],     grid: [0, 0, 0, 0] },       // 葉叢：每一小簇受光不同，會透光
    ground:   { size: [0.8, 0.8, 11, 11],   tone: [0.20, 0.24, 0.34, 0],    bump: [0.012, 0.008, 0.03, 0],  shine: [1, 0, 1],        grid: [0, 0, 0, 0] },       // 草地和土：大片慢慢變，有枯有茂
    sand:     { size: [0.7, 0.7, 8, 8],     tone: [0.20, 0.08, 0.14, 0],    bump: [0.004, 0.001, 0.03, 0],  shine: [0.98, 0, 1],     grid: [0, 0, 0, 0] },
    metal:    { size: [1.2, 1.2, 2.2, 3.4], tone: [0.20, 0.06, 0.02, 0],    bump: [0.0010, 0, 0.08, 0],     shine: [0.34, 0.42, 0.8], grid: [0, 0, 0, 0] },      // 金屬：平，差別在反光（摸過的亮、氧化的霧）
    rust:     { size: [1.1, 1.1, 3, 5],     tone: [0.40, 0.18, 0.16, 0],    bump: [0.0016, 0.001, 0.03, 0], shine: [0.95, 0, 0.35],  grid: [0, 0, 0, 0] },       // 鐵鏽：是氧化物，不再是金屬
    paint:    { size: [1, 1, 2.6, 2.6],     tone: [0.08, 0, 0, 0.06],       bump: [0, 0, 0.03, 0],          shine: [0.30, 0.10, 0],  grid: [0, 0, 0, 0] },       // 車漆：漆不是金屬；積灰、下緣鏽
    masonry:  { size: [0.45, 0.45, 5, 4],   tone: [0.22, 0.05, 0.14, 0],    bump: [0.0008, 0.0012, 0.03, 0], shine: [0.93, 0, 1],     grid: [0, 0, 0, 0] },      // 貼圖已經畫好縫的牆
  };
  ['size', 'tone', 'bump', 'shine', 'grid'].forEach((k) => { U['lk_' + k] = { value: KINDS.map((n) => new THREE.Vector4(...(n ? TABLE[n][k] : [1, 1, 1, 1]).concat(0).slice(0, 4))) }; });

  // 這個顏色和質地看起來是什麼（建場景時有寫明 userData.kind 或貼圖有寫明 surf 的優先）
  function guess(c, m, geo) {
    const { r, g, b } = c, t = geo ? geo.type : '', long = /Cylinder|Cone/.test(t);
    if (t === 'PlaneGeometry') return g > r * 1.03 && g > b * 1.18 ? 'leaf' : 'plain';         // 單片薄面：布條、紙、招牌
    if (t === 'CylinderGeometry' && g > r * 1.03 && geo.parameters.radiusTop > 0.14) return 'paint';   // 綠色的桶子不是葉子
    if (m.metalness >= 0.2) return m.roughness >= 0.72 && r > b * 1.3 ? 'rust' : m.isMeshPhysicalMaterial ? 'paint' : 'metal';
    if (Math.max(r, g, b) < 0.13) return 'plain';                                  // 洞、陰影
    if (g > r * 1.03 && g > b * 1.18) return 'leaf';
    if (g > b * 1.35 && g > r * 0.93 && r < 0.62) return 'leaf';                   // 乾草
    if (r > b * 1.22 && r < 0.6) return long ? 'bark' : 'wood';
    if (m.roughness < 0.86) return 'plain';                                        // 塑膠、搪瓷這類平滑的東西
    return 'stone';
  }
  const RAW = new Set(['siding', 'roof', 'brick', 'stone', 'masonry', 'concrete', 'paint']);   // 這幾種照物件本來的上下左右；其他的把長邊轉成「直」
  let serial = 0, toys = null;
  // 在零件上記下：每個點在物件自己座標上的位置（公尺）＋材質種類。要在合併之前做，合併時跟著帶走（mergeStaticMeshes、Batch）
  function coat(o) {
    const geo = o.geometry, p = geo && geo.attributes.position, m = o.material;
    if (!p || !m || !m.color || geo.attributes.aSurf) return;
    const img = m.map && m.map.image, vc = m.vertexColors && geo.attributes.color, seed = 0.05 + 0.85 * ((++serial * 0.618034) % 1);
    if (!toys) { toys = new Set(); loveRelics.forEach((q) => q.traverse((x) => toys.add(x))); }     // 文明碎片（照片、玩具……）本來就各有做工 → 不加細節
    let name = toys.has(o) ? 'plain' : m.userData.kind || (img && img.surf) || (m.transparent || m.emissive && m.emissive.getHex() && m.emissiveIntensity > 0.1 || m.roughness < 0.3 || (m.map && !img.surf) ? 'plain' : null);
    if (!name && !vc) name = guess(m.color, m, geo);
    const flatGround = name && /ground|sand|asphalt/.test(name) || (name === 'concrete' && geo.type === 'PlaneGeometry');
    const S = new THREE.Vector3().setFromMatrixScale(o.matrixWorld), v = new THREE.Vector3(), out = new Float32Array(p.count * 4), c = new THREE.Color();
    if (!geo.boundingBox) geo.computeBoundingBox();
    const box = geo.boundingBox.getSize(new THREE.Vector3()).multiply(S), axis = name && RAW.has(name) || flatGround ? 1 : (box.x > box.y && box.x >= box.z ? 0 : box.z > box.y ? 2 : 1);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (flatGround) v.applyMatrix4(o.matrixWorld); else v.multiply(S);
      const kind = name || guess(c.setRGB(vc.getX(i), vc.getY(i), vc.getZ(i)), m, null).replace('wood', 'bark');
      out[i * 4] = axis === 0 ? v.y : v.x; out[i * 4 + 1] = axis === 0 ? v.x : axis === 2 ? v.z : v.y; out[i * 4 + 2] = axis === 2 ? v.y : v.z;
      out[i * 4 + 3] = K[kind] + (flatGround ? 0.05 : seed);
    }
    const g = o.isInstancedMesh ? geo : geo.clone();          // 形狀常常是共用的，大小和材質卻不同 → 各記各的
    g.setAttribute('aSurf', new THREE.BufferAttribute(out, 4)); o.geometry = g;
  }

  // ---------- 材料圖（可以無縫重複）：R＝柔和起伏、G＝離最近顆粒中心多遠、B＝這一顆的編號（亂數）、A＝細粒 ----------
  function detailTexture() {
    const S = 512, N = 16, data = new Uint8Array(S * S * 4), R = new Float32Array(S * S), A = new Float32Array(S * S);
    let seed = 11;                                            // 自己的亂數：不動到場景擺設用的 Math.random
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
    const add = (out, cells, amp) => {
      const g = Array.from({ length: cells * cells }, rnd), k = cells / S, s = (u) => u * u * (3 - 2 * u);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v), a = s(u - i), b = s(v - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells;
        out[y * S + x] += amp * ((g[j * cells + i] * (1 - a) + g[j * cells + i1] * a) * (1 - b) + (g[j1 * cells + i] * (1 - a) + g[j1 * cells + i1] * a) * b);
      }
    };
    add(R, 5, 0.42); add(R, 11, 0.28); add(R, 23, 0.18); add(R, 47, 0.12);
    add(A, 64, 0.35); add(A, 128, 0.35); add(A, 256, 0.3);
    const px = Array.from({ length: N * N }, rnd), py = Array.from({ length: N * N }, rnd), id = Array.from({ length: N * N }, rnd), byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S * N, v = y / S * N, i = Math.floor(u), j = Math.floor(v);
      let best = 9, who = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = ((j + b + N) % N) * N + (i + a + N) % N, d = Math.hypot(i + a + px[q] - u, j + b + py[q] - v); if (d < best) { best = d; who = q; } }
      const k = (y * S + x) * 4;
      data[k] = byte(0.5 + (R[y * S + x] - 0.5) * 1.8); data[k + 1] = byte(best); data[k + 2] = byte(id[who]); data[k + 3] = byte(0.5 + (A[y * S + x] - 0.5) * 1.5);
    }
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true;
    return t;
  }

  // ---------- 高度圖：開場拍一次，暈開成「附近」和「大範圍」兩種平均高度，之後不再更新 ----------
  function heightTexture(groups) {
    const [x0, z0, x1, z1] = CFG.AREA, opt = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    const target = (depth) => new THREE.WebGLRenderTarget(CFG.SIZE, CFG.SIZE, Object.assign({ depthBuffer: depth, stencilBuffer: false }, opt));
    const raw = target(true), mid = target(false), out = target(false);
    const cam = new THREE.OrthographicCamera((x0 - x1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, (z0 - z1) / 2, 1, 120);
    cam.position.set((x0 + x1) / 2, 80, (z0 + z1) / 2); cam.up.set(0, 0, -1); cam.lookAt(cam.position.x, 0, cam.position.z);
    const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
      vertexShader: 'varying float vY;\nvoid main(){ vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\np = modelMatrix * p; vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: 'varying float vY; void main(){ gl_FragColor = vec4(vec3(clamp((vY + 2.0) / 8.0, 0.0, 1.0)), 1.0); }' });   // 存 -2～6 公尺
    const keep = new Set(groups), hidden = [];
    scene.children.forEach((o) => { if (!keep.has(o) && o.visible) { hidden.push(o); o.visible = false; } });
    const shown = groups.map((g) => g.visible), bg = scene.background, alpha = renderer.getClearAlpha(), col = renderer.getClearColor(new THREE.Color()), auto = renderer.shadowMap.autoUpdate, need = renderer.shadowMap.needsUpdate;
    groups.forEach((g) => { g.visible = true; });
    scene.background = null; scene.overrideMaterial = mat; renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
    renderer.setClearColor(0x404040, 1);                      // 0.25＝高度 0
    renderer.setRenderTarget(raw); renderer.clear(); renderer.render(scene, cam);
    scene.overrideMaterial = null; scene.background = bg;
    hidden.forEach((o) => { o.visible = true; }); groups.forEach((g, i) => { g.visible = shown[i]; });
    // 兩個方向各暈一次：R＝半徑約 0.7 公尺、G＝約 3 公尺
    const m = (x1 - x0) / CFG.SIZE, blur = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, first: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 d; void main(){ vec2 s = vec2(0.0); float a = 0.0, b = 0.0;
        for (int i = -10; i <= 10; i++) { float x = float(i); vec2 c = texture2D(t, vUv + d * x).rg; float p = exp(-x * x * ${(m * m / (2 * 0.45 * 0.45)).toFixed(5)}), q = exp(-x * x * ${(m * m / (2 * 1.7 * 1.7)).toFixed(5)}); s += vec2(c.r * p, c.g * q); a += p; b += q; }
        gl_FragColor = vec4(s / vec2(a, b), 0.0, 1.0); }` });
    const qs = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur), qc = new THREE.Camera();
    quad.frustumCulled = false; qs.add(quad);
    [[raw, mid, 1, 0], [mid, out, 0, 1]].forEach(([from, to, dx, dy]) => { blur.uniforms.t.value = from.texture; blur.uniforms.d.value.set(dx / CFG.SIZE, dy / CFG.SIZE); renderer.setRenderTarget(to); renderer.render(qs, qc); });
    renderer.setRenderTarget(null); renderer.setClearColor(col, alpha); renderer.shadowMap.autoUpdate = auto; renderer.shadowMap.needsUpdate = need;
    raw.dispose(); mid.dispose(); mat.dispose(); blur.dispose(); quad.geometry.dispose();
    U.lkArea.value.set(x0, z1, 1 / (x1 - x0), 1 / (z0 - z1));   // 圖的上方是 -z
    return out.texture;
  }

  // ---------- 把上面幾件事接進材質 ----------
  // FIXED-055: 房子變粉紅、半夜馬路發黃、影子很淡：生物的琥珀燈／桃紅燈照到整條街 → 環境只留幾成（lkKeep），生物照樣被照亮
  // FIXED-056: 第一次開網頁要等 20 秒：three.js 把每盞小燈的算式都複製一份，每支 shader 都很長，顯示卡編譯很久
  //   → 改成真的迴圈（算出來一樣），照不到這一點的燈直接跳過。這一段是全部材質共用的，生物也受惠
  const POINTS = (() => {
    const src = THREE.ShaderChunk.lights_fragment_begin, a = src.indexOf('#pragma unroll_loop_start'), b = src.indexOf('#pragma unroll_loop_end', a) + '#pragma unroll_loop_end'.length;
    const loop = (keep) => src.slice(0, a) + `
	int lkCount = cameraPosition.y > 1e8 ? 1 : NUM_POINT_LIGHTS;   // 其實永遠是全部；寫成這樣編譯器才不會又把迴圈展開
	for ( int i = 0; i < lkCount; i ++ ) {
		pointLight = pointLights[ i ];
		getPointDirectLightIrradiance( pointLight, geometry, directLight );
		${keep}
		if ( directLight.visible ) { RE_Direct( directLight, geometry, material, reflectedLight ); }
	}` + src.slice(b);
    if (!/pointLights\[ i \]/.test(src.slice(a, b))) return src;   // three.js 換版本、內容不一樣時就不動它
    THREE.ShaderChunk.lights_fragment_begin = loop('');
    return loop('if ( i < 2 ) directLight.color *= lkKeep;');       // 前兩盞點光＝生物的燈（initScene 最先加的）
  })();
  const HEAD = `
    varying vec3 vLW; varying vec4 vSurf; uniform vec4 lk_size[17], lk_tone[17], lk_bump[17], lk_shine[17], lk_grid[17]; float lkH, lkRough, lkMetal, lkLeaf;
    uniform sampler2D lkDetail, lkHeight; uniform float lkKeep, lkDay; uniform vec4 lkArea; uniform vec3 lkSun, lkGlow;`;
  // 每種材質的配方。看得到的東西只有四個：顏色、高低（lkH，公尺）、粗糙、是不是金屬
  //   a＝細紋、b＝大片變化；near＝離得夠近、細紋大於一個像素才畫（不然遠處會閃）
  // 開網頁時每一支 shader 都要編譯約半秒 → 支數要少、程式要短：
  //   所有材質走同一條公式，差別全在上面的材質表；白天、範圍這些差別用數字傳進去，不另外編譯
  const COAT = `
    {
      int kind = int(vSurf.w); float seed = fract(vSurf.w); vec3 p = vSurf.xyz, q = abs(cross(dFdx(p), dFdy(p)));
      vec4 tone = lk_tone[kind], bump = lk_bump[kind], shine = lk_shine[kind], grid = lk_grid[kind], size = lk_size[kind];
      vec2 uv = q.y > max(q.x, q.z) ? p.xz : (q.x > q.z ? p.zy : p.xy), off = seed * vec2(7.31, 3.17);     // 看這一面朝哪裡，就用哪兩個方向
      float px = max(length(dFdx(p)), length(dFdy(p))), n = 1.0 - smoothstep(bump.z * 0.35, bump.z * 1.1, px);     // 細紋比一個像素還小就不畫，遠處才不會閃
      float up = normalize(cross(dFdx(vLW), dFdy(vLW))).y, wall = 1.0 - smoothstep(0.35, 0.75, abs(up));
      vec4 a = texture2D(lkDetail, uv / size.xy + off), b = texture2D(lkDetail, uv / size.zw + off.yx);
      vec3 c = diffuseColor.rgb; float grey = dot(c, vec3(0.3, 0.59, 0.11)), low = 1.0 - smoothstep(0.0, 0.5 + b.r * 0.9, vLW.y);
      // 每一種材質都有的：褪色、大片深淺、細紋、顆粒、凹凸、粗糙度
      c = mix(c, vec3(grey) * vec3(1.03, 1.0, 0.95), tone.w * (0.5 + b.r));
      c *= 1.0 + (b.r - 0.5) * tone.x + (a.r - 0.5) * tone.y * (0.35 + 0.65 * n) + (a.a - 0.5) * tone.z * n;
      lkH = (a.r * bump.x + a.a * bump.y) * n; lkRough = shine.x < 0.0 ? roughness : shine.x + b.r * shine.y; lkMetal = metalness * shine.z; lkLeaf = 0.0;
      // 一塊一塊的：瓦、磚、木板
      if (grid.y > 0.0) {
        vec2 t = (kind == 6 ? vec2(p.x, abs(p.z)) : uv) / grid.xy; t.x += mod(floor(t.y), 2.0) * 0.5 + 0.25; vec2 f = fract(t), e = min(f, 1.0 - f) * grid.xy;
        float gn = 1.0 - smoothstep(grid.y * 0.3, grid.y * 0.8, px), one = fract(sin(dot(floor(t), vec2(12.99, 78.23)) + seed * 40.0) * 43758.5), gap = 1.0 - smoothstep(0.004, 0.012, min(e.x, e.y));
        c *= 1.0 + (one - 0.5) * grid.z * gn; c = grid.w < 0.0 ? mix(c, vec3(0.60, 0.57, 0.50) * (0.45 + grey), gap * gn * 0.8) : c * (1.0 - gap * grid.w * gn);
        lkH += (1.0 - gap) * bump.w * gn;
      }
      if (kind == 16) lkH += grey * 0.008 * n;                 // 貼圖畫好的縫是深色 → 當成凹進去
      if (kind == 10) {                                        // 葉叢：朝上的亮、底下暗；會透光（不要在這裡用 discard：shader 是共用的，整個城鎮都會變慢）
        c *= mix(vec3(0.82, 0.82, 0.86), vec3(1.12, 1.08, 0.92), clamp(up * 0.5 + 0.5, 0.0, 1.0)); lkLeaf = 0.6 + a.r * 0.5;
      }
      if (kind == 11) c = mix(c, c * mix(vec3(0.80, 0.92, 0.74), vec3(1.08, 0.99, 0.80), smoothstep(0.25, 0.75, b.r)), smoothstep(0.02, 0.16, c.g - c.b));   // 草：茂的深綠、枯的偏黃
      if (kind == 15) {                                        // 車漆：朝上的面積灰變霧，貼地的下緣慢慢鏽上來
        float dust = smoothstep(0.3, 0.95, up) * (0.55 + b.r * 0.35), rot = (1.0 - smoothstep(0.22, 0.62, vLW.y + (b.r - 0.5) * 0.35)) * wall;
        c = mix(mix(c, vec3(0.60, 0.57, 0.50) * (0.5 + grey * 0.6), dust * 0.3), vec3(0.36, 0.23, 0.15) * (0.6 + grey * 0.6), rot * 0.75); lkRough = mix(lkRough + dust * 0.35, 0.92, rot);
      } else if (kind == 3 || kind == 4 || kind == 7 || kind == 8 || kind == 16) c *= mix(vec3(1.0), vec3(0.72, 0.67, 0.58), low * wall * 0.45);   // 牆腳濺起的泥
      diffuseColor.rgb = c;
    }`;
  // 從高低算出表面朝向（Mikkelsen 2010，不需要貼圖座標）
  const BUMP = `
    { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), lkA1 = cross(sy, normal), lkA2 = cross(normal, sx); float det = dot(sx, lkA1);
      vec3 g = sign(det) * (dFdx(lkH) * lkA1 + dFdy(lkH) * lkA2) * ${CFG.BUMP.toFixed(2)}; float lim = abs(det) * 1.2, len = length(g); if (len > lim) g *= lim / len;
      if (abs(det) > 0.0) normal = normalize(abs(det) * normal - g); }`;
  // 葉子透光：太陽在背面時，光穿過葉片變成黃綠色
  const THRU = `
    #if NUM_DIR_LIGHTS > 0
      reflectedLight.directDiffuse += lkLeaf * diffuseColor.rgb * vec3(1.15, 1.1, 0.45) * directionalLights[0].color * clamp(-dot(normal, directionalLights[0].direction) * 0.7 + 0.2, 0.0, 1.0) * 0.22;
    #endif`;
  const SHADE = `
    vec2 lkQ = (vLW.xz - lkArea.xy) * lkArea.zw, lkIn = step(0.0, lkQ) * step(lkQ, vec2(1.0));   // 圖外面不算
    vec2 lkH = (texture2D(lkHeight, lkQ).rg * 8.0 - 2.0 - vLW.y) * lkIn.x * lkIn.y;
    float lkAo = 1.0 - ${CFG.AO.toFixed(2)} * (1.0 - (1.0 - 0.6 * clamp(lkH.x / 1.1, 0.0, 1.0)) * (1.0 - 0.7 * clamp(lkH.y / 2.6, 0.0, 1.0)));
    reflectedLight.indirectDiffuse *= lkAo; reflectedLight.indirectSpecular *= lkAo; reflectedLight.directDiffuse *= mix(1.0, lkAo, 0.45);`;
  const SKY = '\n#if defined( RE_IndirectSpecular )\n radiance *= lkDay; iblIrradiance *= lkDay;\n#endif\n';
  const GLOW = 'vec3 lkFog = fogColor + lkGlow * pow(max(dot(normalize(vLW - cameraPosition), lkSun), 0.0), 6.0);\n';

  // town＝城區（查角落、全部配方）；day＝反射的是白天的天空
  function dress(m, town, day) {
    const own = Object.assign({}, U, { lkDay: day ? U.lkDay : { value: 1 } });
    const base = m.onBeforeCompile, key = m.customProgramCacheKey();
    const hook = (sh, r) => {
      base.call(m, sh, r);
      Object.assign(sh.uniforms, own);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSurf; varying vec4 vSurf; varying vec3 vLW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvec4 lkP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nlkP = instanceMatrix * lkP;\n#endif\nvLW = (modelMatrix * lkP).xyz;');
      let f = sh.fragmentShader.replace('#include <common>', '#include <common>' + HEAD);
      f = f.replace('#include <color_fragment>', '#include <color_fragment>' + COAT)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(lkRough, 0.05, 1.0);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = lkMetal;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>' + THRU)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + BUMP);
      f = f.replace('#include <lights_fragment_begin>', POINTS);
      f = f.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>' + SKY);
      if (town) f = f.replace('#include <aomap_fragment>', '#include <aomap_fragment>' + SHADE);
      f = f.includes('#include <fog_fragment>')
        ? f.replace('#include <fog_fragment>', '#ifdef USE_FOG\n' + GLOW + THREE.ShaderChunk.fog_fragment.replace(/#ifdef USE_FOG|#endif\s*$/g, '').replace('gl_FragColor.rgb, fogColor', 'gl_FragColor.rgb, lkFog') + '\n#endif')
        : f.replace('float nf = ', GLOW + 'float nf = ').replace('gl_FragColor.rgb, fogColor', 'gl_FragColor.rgb, lkFog');   // 遠山自己的霧（nature.js）
      sh.fragmentShader = f;
    };
    // 沒有這行，three.js 會以為不同材質是同一支程式而共用錯的
    dressed.push((yes) => {
      m.onBeforeCompile = yes ? hook : base;
      m.customProgramCacheKey = () => (yes ? ['look', town, key].join('|') : key);
      m.needsUpdate = true;
    });
    dressed[dressed.length - 1](true);
  }

  function init() {
    if (window.__noLook) return;
    scene.updateMatrixWorld(true);
    const towns = [loveEnvGroup, sinsEnvGroup, shameWorld, World.group].filter(Boolean), nature = scene.getObjectByName('nature'), done = new Set(), creatures = new Set(shameAgents.map((a) => a.group));
    const inTown = towns.concat(nature || []).filter((g) => g.parent === scene);
    U.lkDetail.value = detailTexture();
    const off = shameAgents.filter((a) => a.group.visible); off.forEach((a) => { a.group.visible = false; });   // 羞恥住在競技場那一組裡，拍高度圖時先藏起來
    U.lkHeight.value = heightTexture(inTown);
    off.forEach((a) => { a.group.visible = true; });
    inTown.forEach((g) => g.traverse((o) => { if (o.isMesh && !creatures.has(o.parent)) coat(o); }));   // 沒有被合併過的零件，在這裡補記
    inTown.forEach((g) => (function walk(o) {
      if (creatures.has(o)) return;
      [].concat(o.material || []).forEach((m) => {
        if (!m.isMeshStandardMaterial || done.has(m)) return;
        done.add(m);
        dress(m, g !== nature, g === loveEnvGroup);
      });
      o.children.forEach((c) => walk(c));
    })(g));
  }

  // 每幀只改幾個數字（world.js 算好日夜之後呼叫）
  function update(o) {
    const K = CFG.KEEP;
    U.lkKeep.value = THREE.MathUtils.lerp(THREE.MathUtils.lerp(THREE.MathUtils.lerp(K.love, K.sins, o.zone), K.shame, o.shame), K.deep, o.deep);
    U.lkDay.value = 0.12 + 0.88 * o.day;
    U.lkSun.value.copy(o.sunDir);
    const up = THREE.MathUtils.smoothstep(o.sunDir.y, -0.08, 0.05) * CFG.GLOW * (1 - o.haze * 0.6) * (1 - o.deep);
    U.lkGlow.value.setRGB(1, 0.94 - 0.3 * o.dusk, 0.82 - 0.5 * o.dusk).multiplyScalar(up);
  }
  // 對照用：瀏覽器按 F12，在 Console 輸入 Look.on(false) 看原本的樣子、Look.on(true) 換回來
  const on = (yes) => { dressed.forEach((f) => f(yes)); };
  return { init, update, on, coat, CFG, KINDS };
})();
