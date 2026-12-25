// =============================================================
// world.js：M5 大地圖的「環境」（2026-12-16）
// -------------------------------------------------------------
// 使用者要求：
//   1. 白天黑夜統一：整張地圖共用一個時間，日夜會輪替
//   2. 各生態系原本的氣氛濾鏡要保留：住宅區＝暖色晴空、工業區＝綠色霧霾、競技場（羞恥）＝灰米色陰天
//      → 每一區各有「白天／黃昏／夜晚」三組顏色，依鏡頭看的位置在兩區之間漸變
//   3. 不同生態系的交界要自然：不要一刀切的地面
//      → 底下鋪一整片大地（顏色從草地漸變到工業區的泥地）、交界兩側互相「侵入」的
//        煤灰與青苔斑塊、住宅區街道一路延伸到工業區巷口、殘破圍籬、瓦礫、野草、枯樹
// 這個檔只管光線、天空、地面與交界的擺設，不碰任何生物的行為。
// =============================================================
const World = (function () {
  const DAY_LEN = 360;     // 一整天幾秒（6 分鐘：白天約一半、晨昏各一小段、其餘是夜晚）
  let dayT = 0.40;         // 一天中的時刻：0＝日出、0.25＝正午、0.5＝日落、0.75＝午夜（從午後開始）
  let ready = false;

  // ---------- 每一區的氣氛濾鏡（白天／黃昏／夜晚）----------
  // fog＝霧色（也是地平線的顏色）、dens＝霧濃度、exp＝曝光、amb＝環境光、hemi＝天光/地光、sun＝主光（夜晚是月光）
  const ZONES = {
    love: {   // 住宅區：晴朗暖色；夜晚是清澈的藍夜
      day:   { fog: 0xbcd6e9, dens: 0.008, exp: 0.9,  amb: [0xdde8f6, 0.30], hemi: [0x9fc4ee, 0xa9a38a, 0.36], sun: [0xfff4e2, 2.3], haze: 0.0 },
      dusk:  { fog: 0xe2a27a, dens: 0.009, exp: 0.95, amb: [0xe8b494, 0.30], hemi: [0xf0a878, 0x6a5040, 0.30], sun: [0xffa262, 1.5], haze: 0.0 },
      night: { fog: 0x111b2e, dens: 0.011, exp: 1.15, amb: [0x3a4c78, 0.42], hemi: [0x2e3f6e, 0x141410, 0.30], sun: [0xa8bce8, 0.50], haze: 0.0 },
    },
    sins: {   // 工業區：化技綠霧霾；夜晚就是原本七大罪的樣子
      day:   { fog: 0x72877a, dens: 0.014, exp: 1.0,  amb: [0x92a892, 0.55], hemi: [0xa8ba9e, 0x3a4436, 0.30], sun: [0xd8e2b4, 1.1], haze: 0.7 },
      dusk:  { fog: 0x64613e, dens: 0.013, exp: 1.15, amb: [0x7e7c52, 0.55], hemi: [0xb49c62, 0x30301c, 0.28], sun: [0xd6904c, 0.8], haze: 0.75 },
      night: { fog: 0x0e1713, dens: 0.011, exp: 1.35, amb: [0x243328, 0.90], hemi: [0xbfdcff, 0x7a6a55, 0.25], sun: [0x99aa88, 0.35], haze: 0.8 },
    },
    shame: {  // 羅馬競技場：白天就是羞恥原本的陰天（灰米色霧、亮度比愛低一階）；黃昏偏灰玫瑰、夜晚是灰藍的陰夜
      day:   { fog: 0x9e988d, dens: 0.014, exp: 1.35, amb: [0xa8a094, 0.55], hemi: [0xbfdcff, 0x7a6a55, 0.30], sun: [0xffe6c4, 0.85], haze: 0.9 },
      dusk:  { fog: 0x9a8078, dens: 0.014, exp: 1.3,  amb: [0xa48a80, 0.50], hemi: [0xc8a090, 0x5a4a40, 0.28], sun: [0xe8a078, 0.60], haze: 0.85 },
      night: { fog: 0x22222a, dens: 0.014, exp: 1.35, amb: [0x4c4c62, 0.55], hemi: [0x404860, 0x1a1814, 0.25], sun: [0x9aa6c8, 0.35], haze: 0.75 },
    },
  };
  const C = (hex) => new THREE.Color(hex);
  const AMBER = C(0xf59e0b), ROSE = C(0xf43f5e), PINK = C(0xec4899), RED = C(0xef4444), PURPLE = C(0xa855f7);
  // 把十六進位顏色先轉成 THREE.Color，混色時才不用每幀重建
  for (const z in ZONES) for (const k in ZONES[z]) {
    const p = ZONES[z][k];
    p.fogC = C(p.fog); p.ambC = C(p.amb[0]); p.hemiS = C(p.hemi[0]); p.hemiG = C(p.hemi[1]); p.sunC = C(p.sun[0]);
  }
  function blank() {
    return { fogC: new THREE.Color(), dens: 0, exp: 0, ambC: new THREE.Color(), amb: 0, hemiS: new THREE.Color(), hemiG: new THREE.Color(), hemi: 0, sunC: new THREE.Color(), sun: 0, haze: 0 };
  }
  // out = a 和 b 之間 k 的位置
  function mixInto(out, a, b, k) {
    out.fogC.copy(a.fogC).lerp(b.fogC, k);
    out.dens = a.dens + (b.dens - a.dens) * k;
    out.exp = a.exp + (b.exp - a.exp) * k;
    out.ambC.copy(a.ambC).lerp(b.ambC, k); out.amb = a.amb + (b.amb - a.amb) * k;
    out.hemiS.copy(a.hemiS).lerp(b.hemiS, k); out.hemiG.copy(a.hemiG).lerp(b.hemiG, k); out.hemi = a.hemi + (b.hemi - a.hemi) * k;
    out.sunC.copy(a.sunC).lerp(b.sunC, k); out.sun = a.sun + (b.sun - a.sun) * k;
    out.haze = a.haze + (b.haze - a.haze) * k;
    return out;
  }
  // 原始三組 → 只有數字的版本（mixInto 吃的格式）
  function flat(p) { return { fogC: p.fogC, dens: p.dens, exp: p.exp, ambC: p.ambC, amb: p.amb[1], hemiS: p.hemiS, hemiG: p.hemiG, hemi: p.hemi[2], sunC: p.sunC, sun: p.sun[1], haze: p.haze }; }
  for (const z in ZONES) for (const k of ['day', 'dusk', 'night']) ZONES[z][k + 'F'] = flat(ZONES[z][k]);

  const tmpA = blank(), tmpB = blank(), tmpL = blank(), tmpS = blank(), tmpH = blank(), cur = blank();
  function zoneAt(zone, D, K, out) {
    const Z = ZONES[zone];
    mixInto(out, Z.nightF, Z.dayF, D);            // 白天 ↔ 夜晚
    mixInto(tmpA, out, Z.duskF, K * 0.85);        // 太陽貼近地平線時染上黃昏色
    return mixInto(out, tmpA, tmpA, 0);
  }

  // ---------- 天空：同一片天空，日夜、黃昏、星星、月亮，再依區域蒙上霧霾 ----------
  const sunDir = new THREE.Vector3(), moonDir = new THREE.Vector3();
  let skyMat = null;
  function buildSky() {
    if (!loveSkyDome) return;
    skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3() }, uMoonDir: { value: new THREE.Vector3() },
        uSunRad: { value: LOVE_SUN_ANGULAR_RADIUS },
        uDay: { value: 1 }, uDusk: { value: 0 }, uNight: { value: 0 },
        uHaze: { value: 0 }, uVoid: { value: 0 }, uFogCol: { value: new THREE.Color() },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec3 vDir; uniform vec3 uSunDir; uniform vec3 uMoonDir; uniform float uSunRad;',
        'uniform float uDay; uniform float uDusk; uniform float uNight; uniform float uHaze; uniform float uVoid; uniform vec3 uFogCol;',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float h = clamp(d.y, 0.0, 1.0);',
        // 白天：跟原本「愛」的天空一模一樣的漸層
        '  vec3 dayC = mix(vec3(0.74, 0.85, 0.94), vec3(0.45, 0.69, 0.92), smoothstep(0.0, 0.28, h));',
        '  dayC = mix(dayC, vec3(0.22, 0.46, 0.84), smoothstep(0.25, 0.95, h));',
        '  vec3 nightC = mix(vec3(0.06, 0.09, 0.16), vec3(0.01, 0.02, 0.06), smoothstep(0.0, 0.6, h));',
        '  vec3 duskC = mix(vec3(0.98, 0.62, 0.38), vec3(0.58, 0.46, 0.56), smoothstep(0.0, 0.3, h));',
        '  duskC = mix(duskC, vec3(0.18, 0.22, 0.42), smoothstep(0.3, 0.95, h));',
        '  vec3 sky = mix(nightC, dayC, uDay);',
        '  sky = mix(sky, duskC, uDusk * 0.85);',
        // 太陽：暈光＋圓盤（沉到地平線下就看不到）
        '  float above = smoothstep(-0.06, 0.03, uSunDir.y);',
        '  float ang = acos(clamp(dot(d, normalize(uSunDir)), -1.0, 1.0));',
        '  vec3 glowC = mix(vec3(1.0, 0.96, 0.88), vec3(1.0, 0.62, 0.32), uDusk);',
        '  sky += glowC * (exp(-ang * 7.0) * 0.6 + exp(-ang * 2.2) * 0.18) * above;',
        '  float r = ang / uSunRad;',
        '  vec3 disk = mix(mix(vec3(1.0, 1.0, 0.97), vec3(1.0, 0.95, 0.84), pow(clamp(r, 0.0, 1.0), 3.0)), vec3(1.0, 0.55, 0.3), uDusk * 0.7);',
        '  sky = mix(sky, disk, (1.0 - smoothstep(0.96, 1.0, r)) * above * step(0.0, d.y));',
        // 月亮與星星（夜晚才有）
        '  float ma = acos(clamp(dot(d, normalize(uMoonDir)), -1.0, 1.0));',
        '  sky += vec3(0.75, 0.82, 1.0) * exp(-ma * 9.0) * 0.25 * uNight;',
        '  sky = mix(sky, vec3(0.88, 0.91, 1.0), (1.0 - smoothstep(0.024, 0.028, ma)) * uNight * step(0.0, d.y));',
        '  vec3 cell = floor(d * 260.0);',
        '  float star = fract(sin(dot(cell, vec3(12.9898, 78.233, 45.164))) * 43758.5453);',
        '  sky += vec3(0.85, 0.9, 1.0) * step(0.9965, star) * uNight * smoothstep(0.04, 0.3, h) * (1.0 - uHaze * 0.8);',
        // 區域霧霾（工業區）：越接近地平線越濃
        '  sky = mix(sky, uFogCol, uHaze * (1.0 - 0.45 * h));',
        // 虛無上方：白天也沒有天空，只剩很淡的星星
        '  sky = mix(sky, vec3(0.022, 0.014, 0.034) + vec3(0.5, 0.55, 0.8) * step(0.9965, star) * smoothstep(0.1, 0.5, h), uVoid);',
        '  gl_FragColor = vec4(sky, 1.0);',
        '}',
      ].join('\n'),
    });
    loveSkyDome.material = skyMat;
  }

  // ---------- 地面與交界 ----------
  const LOVE_GRASS = 0xb5cb6f, SINS_GROUND = 0x3a392f, SAND_COLOR = 0x968868;   // 羞恥競技場外圈夯土的顏色
  const rnd = (a, b) => a + Math.random() * (b - a);
  // 一張「斑塊」貼圖：很多柔邊圓點，密度沿著 v 方向（0→1）由 dens(v) 決定
  function blotchTexture(w, h, color, count, dens) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const col = new THREE.Color(color);
    const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
    for (let i = 0; i < count; i++) {
      const v = Math.random();
      if (Math.random() > dens(v)) continue;
      const x = Math.random() * w, y = (1 - v) * h, r = rnd(6, 34) * (w / 512);
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      const a = rnd(0.25, 0.7) * dens(v);
      grd.addColorStop(0, `rgba(${rgb},${a})`);
      grd.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grd;
      g.beginPath(); g.ellipse(x, y, r, r * rnd(0.5, 1), Math.random() * Math.PI, 0, Math.PI * 2); g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }
  // 把貼圖左右兩邊淡掉（k＝淡掉幾成），斑塊的外緣才不會是一刀切的直線
  function featherSides(tex, k) {
    const c = tex.image, g = c.getContext('2d'), grd = g.createLinearGradient(0, 0, c.width, 0);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(k, '#000'); grd.addColorStop(1 - k, '#000'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'destination-in'; g.fillStyle = grd; g.fillRect(0, 0, c.width, c.height);
    return tex;
  }
  function decal(tex, w, d, x, z, y, order) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({
      map: tex, transparent: true, depthWrite: false, roughness: 1,
      polygonOffset: true, polygonOffsetFactor: -1 - order, polygonOffsetUnits: -1 - order,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    // FIXED-020: 交界又閃爍：這些貼地的半透明斑塊和七大罪原本的泥濘／青苔圓盤（也是半透明）疊在一起，
    //   半透明物件每幀依「離鏡頭遠近」重排先後，鏡頭一動誰蓋誰就跳來跳去 → 固定讓這些大斑塊永遠最先畫
    m.renderOrder = -20 + order;
    return m;
  }

  // 底下一整片大地：住宅區外是草地，越靠近工業區越變成泥地；兩區的地面都蓋在它上面
  function buildBaseTerrain(G) {
    // 城鎮外面一路長成草坡和山：高度與顏色問 nature.js，城鎮範圍內維持平的
    const S = Nature.GRID.size, N = Nature.GRID.n;
    const geo = new THREE.PlaneGeometry(S, S, N, N);
    geo.rotateX(-Math.PI / 2);
    geo.translate(Nature.GRID.x, 0, Nature.GRID.z);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    const grass = C(LOVE_GRASS), dirt = C(SINS_GROUND), sand = C(SAND_COLOR), c = new THREE.Color();
    const sz0 = SINS_ORIGIN.z - 20, sz1 = SINS_ORIGIN.z + 40;   // 工業區地面的範圍（世界 z 80~140）
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const dx = Math.max(0, Math.abs(x) - 40), dz = Math.max(0, sz0 - z, z - sz1);
      const dSins = Math.hypot(dx, dz);                           // 離工業區多遠
      const wob = (Math.sin(x * 0.21) * Math.cos(z * 0.17) + Math.sin(x * 0.07 + z * 0.11)) * 0.12;
      let k = 1 - THREE.MathUtils.smoothstep(dSins, 0, 38);        // 1＝工業泥地、0＝草地
      k = Math.min(1, Math.max(0, k + wob));
      // 競技場那頭：沙地外面也慢慢變成同色的沙土，沙地的邊才看不出來
      const dShame = Math.hypot(Math.max(0, SHAME_SAND.x0 - x, x - SHAME_SAND.x1), Math.max(0, SHAME_SAND.z0 - z, z - SHAME_SAND.z1));
      let kh = Math.min(1, Math.max(0, 1 - THREE.MathUtils.smoothstep(dShame, 0, 30) + wob));
      // FIXED-036: 加了山、遠景的霧變薄之後，住宅區草地的外緣露出一條直線（草地直接接到泥地／沙地）
      //   → 貼著住宅區的地方一律是同色的草，往外才慢慢變成泥和沙；工業區旁的青苔貼片兩側也淡掉
      const dLove = Math.hypot(Math.max(0, Math.abs(x) - 80), Math.max(0, Math.abs(z) - 80));
      k *= THREE.MathUtils.smoothstep(dLove, 0, 22);
      kh *= THREE.MathUtils.smoothstep(dLove / (dLove + dShame + 0.01), 0, 0.6);
      c.copy(grass).lerp(dirt, k).lerp(sand, dShame === 0 ? 1 : kh * (1 - k)).multiplyScalar(0.94 + Math.random() * 0.08);
      pos.setY(i, Nature.heightAt(x, z)); Nature.tint(c, x, z);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // FIXED-025: 競技場中央有地下室（地板挖洞、往下 2.5 公尺），這層大地鋪在 -0.08 會把洞整個封住 →
    //   競技場自己有沙地，底下這層在場地正下方不需要：把靠近場地中央的三角形拿掉，挖出一個洞（沙地範圍以內，不會露餡）
    const idx = geo.index.array, keep = [];
    const under = (k) => Math.hypot(pos.getX(k) - SHAME_ORIGIN.x, pos.getZ(k) - SHAME_ORIGIN.z) < 30;
    for (let t = 0; t < idx.length; t += 3) {
      if (under(idx[t]) && under(idx[t + 1]) && under(idx[t + 2])) continue;
      keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    geo.setIndex(keep);
    // 比各區的地面低一點，只在各區以外的地方露出來；畫的時候再往後推，遠看也不會跟上面的地面搶
    const m = new THREE.Mesh(geo, Nature.airy(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4, userData: { kind: 'ground' } })));
    m.name = 'land';   // 要跟山一起用自己的霧，不跟別的零件合併
    m.position.y = -0.08;
    m.receiveShadow = true;
    G.add(m);
  }

  // 住宅區 x=0 的街道一路延伸到工業區巷口（同一種柏油材質），越往工業區越破、越髒
  function extendStreet(G) {
    let street = null;
    loveEnvGroup.traverse((o) => {
      const p = o.isMesh && o.geometry.parameters;
      if (p && p.width === 8 && p.height === 84 && Math.abs(o.position.x) < 0.5) street = o;
    });
    if (!street) return null;
    // 北：從後街一路接到七大罪的巷口
    road(G, street, 46, SINS_ORIGIN.z - 16, 0x6f8a3c);
    // 西：住宅區的大街（z=0）往西延伸，直直通進競技場的缺口
    road(westward(G), street, -67, SHAME_ORIGIN.x + 20, 0x8a7c58);
    // 東：同一條大街往另一頭出城，過了斷橋之後進山（後半段在 nature.js）
    road(westward(G), street, 67, 110, 0x6f8a3c);
    return street.material;
  }
  // 往西的那一組東西：照 -Z 方向擺好，再整組轉到 -X
  function westward(G) { const g = new THREE.Group(); g.rotation.y = Math.PI / 2; G.add(g); return g; }
  // 一段延伸的路：near＝住宅區這頭、far＝另一區那頭；越往 far 越破、越被那一區的東西（青苔／沙土）蓋過
  function road(G, street, near, far, overgrowth) {
    const len = Math.abs(far - near), mid = (near + far) / 2;
    const mat = street.material.clone();
    mat.map = street.material.map.clone();
    mat.map.needsUpdate = true;
    mat.map.repeat.set(street.material.map.repeat.x, len / 6);
    const r = new THREE.Mesh(new THREE.PlaneGeometry(8, len), mat);
    r.rotation.x = -Math.PI / 2;
    // FIXED-021: 路伸進工業區那 4 公尺（z 80~84），原本高度 0.024 跟七大罪地上的裂縫（頂面 0.025）幾乎同高 → 閃爍；
    //   整條路抬到 0.034，蓋過工業區地上所有貼地小東西（跟住宅區街道 0.024 的落差肉眼看不出來）
    const roadY = 0.034;
    r.position.set(0, roadY, mid);
    r.receiveShadow = true;
    G.add(r);
    // 路面的裂縫與雜生：靠近住宅區少、越往另一區越多
    //   （斑塊貼圖的 v=1 那端在世界的 -Z；路往 +Z 延伸時要把貼片轉 180°，「多」的那端才在遠方）
    const flip = far > near ? Math.PI : 0;
    const crack = decal(blotchTexture(128, 512, 0x2a2a24, 260, (v) => 0.2 + 0.8 * v), 8.6, len, 0, mid, roadY + 0.004, 2);
    crack.rotation.z = flip;
    G.add(crack);
    const grow = decal(blotchTexture(128, 512, overgrowth, 220, (v) => 0.1 + 0.7 * v * v), 9, len, 0, mid, roadY + 0.006, 3);
    grow.rotation.z = flip;
    G.add(grow);
  }

  // 交界兩側互相「侵入」：住宅區草地上爬進工業煤灰，工業區地面長出青苔野草
  function buildSeamDecals(G) {
    const seamZ = SINS_ORIGIN.z - 20;   // 兩區地面的接縫（世界 z=80）
    // FIXED-034: 煤灰貼反了（最濃的一邊在住宅區那頭，v=1 其實朝 -Z），從競技場那條路看過去像一塊深色方形地毯 → 轉回來，兩側也淡掉
    const soot = featherSides(blotchTexture(1024, 256, SINS_GROUND, 2600, (v) => Math.pow(1 - v, 1.6)), 0.2);
    G.add(decal(soot, 100, 34, 0, seamZ - 15, 0.006, 0));          // 住宅區這側：越靠近接縫越髒
    const moss = featherSides(blotchTexture(1024, 256, 0x7d9548, 2200, (v) => Math.pow(1 - v, 1.8)), 0.15);
    G.add(decal(moss, 96, 30, 0, seamZ + 13, 0.009, 1));          // 工業區這側：越靠近接縫越多青苔
    const grassBack = featherSides(blotchTexture(1024, 256, LOVE_GRASS, 1400, (v) => Math.pow(1 - v, 2.2) * 0.9), 0.15);
    G.add(decal(grassBack, 96, 20, 0, seamZ + 8, 0.011, 2));       // 草皮一路蔓延過接縫，把直線打散
  }

  // 擺設：殘破圍籬、瓦礫、生鏽油桶、野草、枯樹（避開街道 |x|<6，免得擋到通道）
  function buildSeamProps(G) {
    const seamZ = SINS_ORIGIN.z - 20;
    const concrete = new THREE.MeshStandardMaterial({ color: 0x8a8578, roughness: 0.95 });
    const darkConcrete = new THREE.MeshStandardMaterial({ color: 0x5b5850, roughness: 0.95 });
    const rust = new THREE.MeshStandardMaterial({ color: 0x7a3f22, roughness: 0.8, metalness: 0.3 });
    const weed = new THREE.MeshStandardMaterial({ color: 0x5f7a34, roughness: 1, flatShading: true });
    const dryWeed = new THREE.MeshStandardMaterial({ color: 0x8c8450, roughness: 1, flatShading: true });
    const bark = new THREE.MeshStandardMaterial({ color: 0x4a3d33, roughness: 1 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x6d6f6a, roughness: 0.6, metalness: 0.6 });
    const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; G.add(mesh); return mesh; };
    const offRoad = (x) => Math.abs(x) > 6.5;
    const lowObstacle = (x, z, r) => { if (z < 70) loveObstacles.push({ x, z, hw: r, hd: r }); };   // 愛飛得到的範圍才登記

    // 鐵絲網圍籬（殘破、有缺口、歪斜）
    const fenceTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); g.strokeStyle = 'rgba(160,160,150,0.9)'; g.lineWidth = 2;
      for (let i = -64; i < 128; i += 12) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    })();
    for (let x = -44; x <= 44; x += 4) {
      if (!offRoad(x) || Math.random() < 0.3) continue;   // 缺口
      const z = seamZ - 7 + rnd(-0.4, 0.4);
      const tilt = rnd(-0.25, 0.25);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), metal), x, 1.1, z).rotation.z = tilt * 0.6;
      if (Math.random() < 0.75) {
        const tex = fenceTex.clone(); tex.needsUpdate = true; tex.repeat.set(4 / 1.2, 2 / 1.2);
        const panel = add(new THREE.Mesh(new THREE.PlaneGeometry(4, rnd(1.2, 2)), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.6 })), x + 2, 1, z);
        panel.rotation.set(0, rnd(-0.08, 0.08), tilt);
        panel.castShadow = false;
      }
    }
    // 瓦礫堆、碎水泥塊
    for (let i = 0; i < 70; i++) {
      const x = rnd(-70, 70), z = rnd(seamZ - 22, seamZ + 6) + (Math.abs(x) > 40 ? rnd(0, 40) : 0);
      if (!offRoad(x)) continue;
      const s = rnd(0.3, 1.3);
      const m = add(new THREE.Mesh(new THREE.BoxGeometry(s * rnd(0.8, 2), s * rnd(0.3, 0.8), s * rnd(0.8, 1.6)), Math.random() < 0.5 ? concrete : darkConcrete), x, s * 0.2, z);
      m.rotation.set(rnd(-0.3, 0.3), Math.random() * 3, rnd(-0.3, 0.3));
      lowObstacle(x, z, s);
    }
    // 工業區兩側外圍的大瓦礫丘（讓工業區看起來往外延伸，而不是突然結束）
    for (let i = 0; i < 26; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = side * rnd(44, 90), z = rnd(seamZ - 4, SINS_ORIGIN.z + 50);
      const s = rnd(1.5, 4.5);
      const m = add(new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), darkConcrete), x, -s * 0.45, z);
      m.scale.set(rnd(1, 1.8), rnd(0.4, 0.7), rnd(1, 1.6));
      m.rotation.y = Math.random() * 3;
    }
    // 生鏽油桶（工業區流出來的東西）
    for (let i = 0; i < 18; i++) {
      const x = rnd(-46, 46), z = rnd(seamZ - 14, seamZ + 4);
      if (!offRoad(x)) continue;
      const b = add(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.2, 10), rust), x, 0.6, z);
      if (Math.random() < 0.4) { b.rotation.z = Math.PI / 2; b.position.y = 0.45; b.rotation.y = Math.random() * 3; }
      lowObstacle(x, z, 0.6);
    }
    // 野草叢（綠的在草地側、枯黃的在工業側）
    for (let i = 0; i < 160; i++) {
      const x = rnd(-80, 80), z = rnd(seamZ - 26, seamZ + 22);
      if (!offRoad(x) && Math.random() < 0.7) continue;
      const k = (z - (seamZ - 26)) / 48;
      const tuft = add(new THREE.Mesh(new THREE.ConeGeometry(rnd(0.15, 0.4), rnd(0.5, 1.4), 5), Math.random() < k ? dryWeed : weed), x, 0.35, z);
      tuft.rotation.set(rnd(-0.3, 0.3), 0, rnd(-0.3, 0.3));
      tuft.castShadow = false;
    }
    // 枯樹（住宅區的綠樹越往工業區越少、越乾）
    for (let i = 0; i < 16; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = side * rnd(10, 75), z = rnd(seamZ - 18, seamZ + 30) + (Math.abs(x) < 40 ? -10 : 0);
      const h = rnd(3, 6);
      const trunk = add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.25, h, 6), bark), x, h / 2, z);
      trunk.rotation.z = rnd(-0.15, 0.15);
      for (let j = 0; j < 3; j++) {
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.09, h * 0.4, 5), bark);
        br.position.set(0, h * rnd(0.1, 0.35), 0);
        br.rotation.set(rnd(-0.9, 0.9), Math.random() * 3, rnd(0.5, 1.1) * (Math.random() < 0.5 ? -1 : 1));
        br.castShadow = true;
        trunk.add(br);
      }
      lowObstacle(x, z, 0.5);
    }
  }

  // 住宅區 ↔ 羅馬競技場 的交界（住宅區地面的西緣 x=-80）：
  //   草地上被吹進沙土、沙地上長出草；散落從競技場崩落滾出來的石灰華石塊、倒下的柱段，
  //   路兩旁各一根斷柱（像古代的門），外圍幾棵柏樹、乾草叢 —— 跟競技場本身用同一種石頭與樹的顏色
  //   這整段照「競技場在 -Z 那頭」的方向寫，最後整組轉 90° 到西邊（-X）：區內 (x, z) → 世界 (z, -x)
  function buildShameSeam(G0) {
    const G = westward(G0);
    const edge = -80;
    // 草地（黃綠）和沙地（灰米）色差很大 → 兩邊的斑塊都要又密又寬，直線才會被打散
    // FIXED-035: 整片鋪過去會把通往競技場的路蓋掉一截（斑塊為了不閃爍，畫的時候會往前推）→ 分成路的左右兩片，中間留給路
    //   每種斑塊的高度和先後都和工業區那幾片錯開，轉角重疊處才不會閃
    const bothSides = (color, count, dens, d, z, y, order) => [-1, 1].forEach((s) =>
      G.add(decal(blotchTexture(1024, 512, color, count, dens), 76, d, s * 42.2, z, y, order)));
    bothSides(SAND_COLOR, 1400, (v) => 0.75 * Math.pow(v, 1.15), 28, edge + 14, 0.0075, 0.5);        // 住宅區這側：越靠近邊緣沙越多
    bothSides(LOVE_GRASS, 1000, (v) => 0.75 * Math.pow(1 - v, 1.4), 24, edge - 12, 0.010, 1.5);      // 沙地這側：草一路蔓延過邊緣
    bothSides(0xa5a067, 2600, (v) => Math.pow(Math.sin(Math.PI * v), 1.6), 16, edge, 0.014, 3.5);    // 草地 ↔ 沙地的直線蓋一條中間色

    const trav = new THREE.MeshStandardMaterial({ color: 0xd3c7a9, roughness: 0.95 });
    const travDark = new THREE.MeshStandardMaterial({ color: 0xa99b7c, roughness: 1 });
    const cypress = new THREE.MeshStandardMaterial({ color: 0x3f5035, roughness: 1, flatShading: true });
    const trunk = new THREE.MeshStandardMaterial({ color: 0x6b5340, roughness: 1 });
    const dry = new THREE.MeshStandardMaterial({ color: 0x9c8a58, roughness: 1, flatShading: true });
    const green = new THREE.MeshStandardMaterial({ color: 0x6f7a3c, roughness: 1, flatShading: true });
    const add = (mesh, x, y, z, shadow) => { mesh.position.set(x, y, z); mesh.castShadow = shadow !== false; mesh.receiveShadow = true; G.add(mesh); return mesh; };
    const offRoad = (x) => Math.abs(x) > 6.5;
    const obstacle = (x, z, r) => { if (z > -82) loveObstacles.push({ x: z, z: -x, hw: r, hd: r }); };

    // 崩落滾出來的石灰華石塊（越靠近競技場越多）
    for (let i = 0; i < 46; i++) {
      const x = rnd(-60, 60), z = edge - Math.pow(Math.random(), 0.7) * 26 + 6;
      if (!offRoad(x)) continue;
      const s = rnd(0.4, 1.4);
      const b = add(new THREE.Mesh(new THREE.BoxGeometry(s * rnd(1, 2.2), s * rnd(0.5, 0.9), s * rnd(0.8, 1.5)), Math.random() < 0.6 ? trav : travDark), x, s * 0.25, z);
      b.rotation.set(rnd(-0.2, 0.2), Math.random() * 3, rnd(-0.2, 0.2));
      obstacle(x, z, s);
    }
    // 倒下的柱段
    for (let i = 0; i < 9; i++) {
      const x = rnd(-40, 40), z = rnd(edge - 24, edge - 4);
      if (!offRoad(x)) continue;
      const r = rnd(0.5, 0.85), l = rnd(1.2, 2.6);
      const c = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 14), trav), x, r, z);
      c.rotation.set(0, Math.random() * 3, Math.PI / 2);
    }
    // 路兩旁的兩根斷柱（一高一矮），像古代的門
    [[-7.5, 4.8], [7.5, 2.6]].forEach(([x, h]) => {
      const z = SHAME_ORIGIN.x + 32;
      add(new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 2.0), travDark), x, 0.25, z);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, h, 16), trav), x, 0.5 + h / 2, z).rotation.z = rnd(-0.04, 0.04);
      for (let k = 0; k < 3; k++) add(new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(0.2, 0.4), 0), trav), x + rnd(-1.5, 1.5), 0.15, z + rnd(-1.5, 1.5));
    });
    // 柏樹（羅馬的天際線）
    for (let i = 0; i < 12; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = side * rnd(14, 62), z = rnd(edge - 22, edge - 2);
      const h = rnd(6, 9.5);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 1.2, 6), trunk), x, 0.6, z);
      add(new THREE.Mesh(new THREE.ConeGeometry(rnd(0.9, 1.2), h, 8), cypress), x, 1 + h / 2, z).scale.x = rnd(0.8, 1.1);
      obstacle(x, z, 1);
    }
    // 乾草叢
    for (let i = 0; i < 120; i++) {
      const x = rnd(-75, 75), z = rnd(edge - 26, edge + 12);
      if (!offRoad(x) && Math.random() < 0.8) continue;
      const t = add(new THREE.Mesh(new THREE.ConeGeometry(rnd(0.12, 0.32), rnd(0.4, 1.1), 5), Math.random() < 0.6 ? dry : green), x, 0.3, z, false);
      t.rotation.set(rnd(-0.3, 0.3), 0, rnd(-0.3, 0.3));
    }
  }

  // ---------- 每幀：時間往前走 → 算出這一刻、這個位置的光線 ----------
  let zoneW = 0, shameW = 0, voidW = 0;
  const DEEP = new THREE.Vector3(Nature.BASIN.x, Nature.BASIN.y + 12.8, Nature.BASIN.z);   // 虛無的位置
  // 虛無身邊的光：原本獨立場景時的樣子（接近全黑，只有紫和青兩盞燈）
  const VOID_MOOD = { fogC: C(0x060308), dens: 0.010, exp: 1.35, ambC: C(0x2a2036), amb: 1.2, hemiS: C(0x30304a), hemiG: C(0x08060c), hemi: 0.25, sunC: C(0x8f93c0), sun: 0.12, haze: 0 };
  const VIOLET = C(0x7c3aed), CYAN = C(0x06b6d4), lp = new THREE.Vector3();
  // 走到虛無那裡，四周全黑：鎮上的房子反正看不到 → 不畫（只關掉繪製，燈和生物照常，材質不用重算）
  let townMeshes = null, townOn = true;
  function showTown(on) {
    if (on === townOn) return;
    if (!townMeshes) { townMeshes = []; [loveEnvGroup, sinsEnvGroup, shameEnvGroup].forEach((g) => g.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) townMeshes.push([o, o.layers.mask]); })); }
    townOn = on;
    townMeshes.forEach(([o, m]) => { o.layers.mask = on ? m : 0; });
  }
  const snapT = new THREE.Vector3(), lf = new THREE.Vector3(), lr = new THREE.Vector3(), lu = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function update(dt) {
    if (!ready) return;
    dayT = (dayT + dt / DAY_LEN) % 1;
    const a = dayT * Math.PI * 2;                 // 太陽繞一圈
    const sunH = Math.sin(a);                     // 太陽高度（>0 白天）
    sunDir.set(Math.cos(a), Math.sin(a) * 1.4, -0.9).normalize();
    moonDir.set(-Math.cos(a), -Math.sin(a) * 1.2, -0.7).normalize();
    const D = THREE.MathUtils.smoothstep(sunH, -0.12, 0.22);   // 白天程度
    const K = Math.exp(-Math.pow(sunH / 0.16, 2));            // 黃昏／清晨（太陽貼著地平線）
    const N = 1 - D;                                           // 夜晚程度

    // 鏡頭看哪一區：住宅區北邊是工業區、西邊是競技場（交界一段慢慢換濾鏡）
    const tz = controls.target.z;
    const want = THREE.MathUtils.smoothstep(tz, 66, 96);
    zoneW += (want - zoneW) * Math.min(1, dt * 2);
    const wantH = THREE.MathUtils.smoothstep(-Math.hypot(controls.target.x - SHAME_ORIGIN.x, tz - SHAME_ORIGIN.z), -50, -28);
    shameW += (wantH - shameW) * Math.min(1, dt * 2);

    zoneAt('love', D, K, tmpL);
    zoneAt('sins', D, K, tmpS);
    zoneAt('shame', D, K, tmpH);
    mixInto(cur, tmpL, tmpS, zoneW);
    mixInto(cur, cur, tmpH, shameW);
    // 深山：越靠近虛無越暗，不管白天晚上
    const T0 = controls.target, dv = Math.hypot(T0.x - DEEP.x, T0.z - DEEP.z), far = camera.position.distanceTo(DEEP);
    voidW += (1 - THREE.MathUtils.smoothstep(dv, 14, 150) - voidW) * Math.min(1, dt * 2.5);
    mixInto(cur, cur, VOID_MOOD, voidW);
    voidGroup.visible = far < 300;
    voidMembrane.visible = far < 130;             // 這層膜會把整個畫面多畫一次，遠看只留線框
    showTown(!(voidW > 0.96 && far < 120));

    // 霧＋背景
    if (!scene.fog || !scene.fog.isFogExp2) scene.fog = new THREE.FogExp2(0, 0.01);
    scene.fog.color.copy(cur.fogC);
    // 拉遠看整個城鎮時霧變薄（不然鎮上的霧比後面的山還濃）；靠近看生物時維持各區原本的濃度
    //   工業區和競技場的霧霾是牠們的氣氛，只變薄一點點
    scene.fog.density = cur.dens * (1 - 0.6 * (1 - 0.65 * cur.haze) * THREE.MathUtils.smoothstep(camera.position.distanceTo(controls.target), 25, 85) * (1 - voidW));
    if (scene.background && scene.background.isColor) scene.background.copy(cur.fogC);
    renderer.toneMappingExposure = cur.exp;

    const amb = scene.getObjectByName('ambientLight'), hemi = scene.getObjectByName('hemiLight');
    const sun = scene.getObjectByName('sunLight');
    if (amb) { amb.color.copy(cur.ambC); amb.intensity = cur.amb; }
    if (hemi) { hemi.color.copy(cur.hemiS); hemi.groundColor.copy(cur.hemiG); hemi.intensity = cur.hemi; }
    if (sun) {
      // 白天是太陽、晚上是月亮（同一盞平行光），影子框跟著鏡頭看的地方走（對齊格子避免影子抖動）
      const useSun = sunH > -0.08;
      const dir = useSun ? sunDir : moonDir;
      const lift = useSun ? THREE.MathUtils.smoothstep(sunH, -0.08, 0.06) : THREE.MathUtils.smoothstep(-sunH, 0.08, 0.25);
      // FIXED-022: 影子框原本以 8 公尺為一格跳 → 鏡頭一移影子邊緣就抖。改成對齊「影子貼圖的像素格」
      //   （在光的視角下，把中心點吸到最近的一個影子像素上），影子就不會跟著鏡頭爬動
      const sc = sun.shadow.camera, texel = (sc.right - sc.left) / sun.shadow.mapSize.x;
      lf.copy(dir).negate(); lr.crossVectors(UP, lf).normalize(); lu.crossVectors(lf, lr);
      const T = controls.target;
      const a = Math.round(T.dot(lr) / texel) * texel, b = Math.round(T.dot(lu) / texel) * texel, c = T.dot(lf);
      snapT.copy(lr).multiplyScalar(a).addScaledVector(lu, b).addScaledVector(lf, c);
      sun.position.copy(snapT).addScaledVector(dir, 70);
      sun.target.position.copy(snapT);
      sun.color.copy(cur.sunC);
      sun.intensity = cur.sun * lift;
      sun.shadow.radius = 1.6;
      // FIXED-024: 太陽／月亮貼近地平線時，光幾乎平平掃過地面 → 地面自己遮自己，出現一條條明暗斜紋（shadow acne）
      //   光越低，影子判定往外推越多（normalBias），斜紋就不會出現；正午維持原本的 0.03
      sun.shadow.normalBias = 0.03 + 0.14 * (1 - THREE.MathUtils.smoothstep(dir.y, 0.08, 0.5));
    }
    // 生物身上的點光（愛的琥珀／桃紅、七大罪的琥珀／紅、羞恥原本的玫瑰／紫，而且羞恥那邊比較暗）跟著鏡頭看的地方
    const main = scene.getObjectByName('mainLight'), back = scene.getObjectByName('backLight');
    if (main) {
      main.position.set(controls.target.x + 8, 12, controls.target.z + 10);
      main.color.copy(AMBER).lerp(ROSE, shameW);
      main.intensity = 3.8 + (1.1 - 3.8) * shameW;
      // 靠近虛無：兩盞燈移到牠身邊，變成紫色和青色
      main.position.lerp(lp.set(DEEP.x + 8 * VOID_SCALE, DEEP.y + 12 * VOID_SCALE, DEEP.z + 10 * VOID_SCALE), voidW);
      main.color.lerp(VIOLET, voidW); main.distance = 40 + (40 * VOID_SCALE - 40) * voidW;
      main.intensity += voidFlashLight ? voidFlashLight.intensity * voidW : 0;   // 核心爆閃時整塊地跟著亮
    }
    if (back) {
      back.position.set(controls.target.x - 10, -6, controls.target.z - 8);
      back.color.copy(PINK).lerp(RED, zoneW).lerp(PURPLE, shameW);
      back.intensity = 3.2 + (0.6 - 3.2) * shameW;
      back.position.lerp(lp.set(DEEP.x - 10 * VOID_SCALE, DEEP.y - 4 * VOID_SCALE, DEEP.z - 8 * VOID_SCALE), voidW);
      back.color.lerp(CYAN, voidW); back.distance = 35 + (35 * VOID_SCALE - 35) * voidW;
    }

    if (loveSkyDome) {
      loveSkyDome.visible = true;
      if (skyMat) {
        const u = skyMat.uniforms;
        u.uSunDir.value.copy(sunDir); u.uMoonDir.value.copy(moonDir);
        u.uDay.value = D; u.uDusk.value = K; u.uNight.value = N;
        u.uHaze.value = cur.haze; u.uVoid.value = voidW; u.uFogCol.value.copy(cur.fogC);
      }
    }
    World.lampLevel = 0.12 + 0.88 * Math.min(1, N + K * 0.5);   // 工業區的化技燈：夜晚全亮、白天幾乎熄掉
    World.night = N;
    Look.update({ day: D, dusk: K, zone: zoneW, shame: shameW, deep: voidW, haze: cur.haze, sunDir });   // 【M6】look.js
    Nature.update(dt, cur.haze, skyMat && skyMat.uniforms);
  }

  function init() {
    const G = new THREE.Group();
    G.name = 'worldSeam';
    scene.add(G);
    buildBaseTerrain(G);
    const street = extendStreet(G);
    buildSeamDecals(G);
    buildSeamProps(G);
    buildShameSeam(G);
    buildSky();
    Nature.init(street);   // 山、樹林、河、出城的路（nature.js）
    World.group = G;
    ready = true;
  }

  return {
    init, update,
    lampLevel: 1, get deep() { return voidW; }, night: 0, group: null,
    get time() { return dayT; }, set time(v) { dayT = ((v % 1) + 1) % 1; },   // 測試用：World.time = 0.75 直接跳到午夜
  };
})();
