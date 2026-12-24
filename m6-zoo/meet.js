// =============================================================
// meet.js：互動關係（M5，2026-12-21）
// -------------------------------------------------------------
// 使用者：「把各生物之間的互動關係規則做成一欄」，用圖像表達，一樣像素風
// 這一頁是固定的規則表，不是事件紀錄（發生過什麼事看「觀察日誌」）：
//   - 上半：關係圖。兩隻之間有線＝牠們會互動，顏色＝哪一種關係
//   - 下半：一條規則一列，用圖示排成「誰 → 做什麼 → 對誰」，下面一句白話
//   - 點圖上的生物＝只看牠的規則，方塊會沿著線從「做的那一方」走到「另一方」；再點一次看全部
// 規則的內容照抄程式裡真的會發生的行為，改了行為要回來改 RULES：
//   愛↔愛 sketch.js（loveShareExchange、loveHealNearby）／羞恥↔羞恥 sketch.js（shameEncounters）、knot.js（糾纏）
//   愛↔羞恥 bond.js／羞恥↔七大罪 kin.js／懷念、愛↔懷念、懷念→虛無 recall.js／怠慢拖慢、罪抬頭看傲慢 feed.js／愛↔七大罪、羞恥的聲音嚇退罪、怠慢擋路 ecology.js
// =============================================================
const Meet = (function () {
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const NAME = { recall: '懷念', love: '愛', shame: '羞恥', void: '虛無', greed: '貪婪', gluttony: '暴食', wrath: '暴怒', sloth: '怠慢', envy: '嫉妒', lust: '慾', pride: '傲慢' };
  const SINS = ['greed', 'gluttony', 'wrath', 'sloth', 'envy', 'lust', 'pride'];
  // 五種關係（顏色在 style.css 的 .k-*）
  const KIND = { warm: '靠近', hurt: '傷害', take: '奪取', fear: '驚嚇', calm: '相安' };
  // [誰, 圖示, 對誰（可以好幾隻）, 哪一種關係, 白話]
  const RULES = [
    ['recall', 'remind', ['love', 'greed', 'gluttony'], 'warm', '住宅區的文明小物全是懷念回想時留下的，像出土的古物。被吃掉只有牠能補，但牠會記錯，自己不知道'],
    ['love', 'share', ['love'], 'warm', '光快用完時，有精神的同伴會抱住牠，把光分給牠'],
    ['love', 'heal', ['love'], 'warm', '同伴累倒了，附近的愛會飛過去抱牠，讓翅膀長回來'],
    ['love', 'mend', ['recall'], 'warm', '懷念的紙用完、散落一地時，愛會飛過來抱住牠，讓原本的那一隻揉回紙團。每救一次就黃一點，救過兩次之後，不一定每次都救得回來'],
    ['recall', 'rest', ['void'], 'calm', '懷念偶爾走很遠的路，到深山裡待在虛無身邊。在那裡牠不揉紙、不回想，也不消耗，靜一陣子才回來'],
    ['love', 'hug', ['shame'], 'hurt', '愛想抱住羞恥，可是一碰到，羞恥就散開'],
    ['shame', 'calm', ['love'], 'calm', '愛停在遠處待得夠久，羞恥會慢慢習慣，但只認那一隻'],
    ['shame', 'scare', ['love'], 'fear', '羞恥散開時尖細的一聲，會把旁邊的愛嚇得彈開'],
    ['wrath', 'pounce', ['love'], 'hurt', '暴怒看到最近的愛，先盯著，再撲上去'],
    ['envy', 'steal', ['love'], 'take', '嫉妒跟著最亮的那隻愛，用綠色光絲偷牠的光'],
    ['lust', 'tangle', ['love'], 'take', '慾繞著愛打轉、纏住牠，兩邊都被消耗'],
    ['greed', 'contest', ['love'], 'take', '跟愛搶同一種食物：文明碎片。貪婪會囤起來帶回家'],
    ['gluttony', 'contest', ['love'], 'take', '也搶文明碎片，暴食當場就吃掉'],
    ['love', 'repel', ['greed', 'gluttony', 'wrath', 'envy', 'lust'], 'fear', '愛張開翅膀發出擁抱的光，附近的罪都會退開'],
    ['wrath', 'shed', ['shame'], 'hurt', '暴怒撲過來，羞恥就嚇散；看到東西四散，牠反而痛快'],
    ['lust', 'gaze', ['shame'], 'fear', '慾盯著發紅的羞恥不放。羞恥越紅，慾靠得越緊'],
    ['pride', 'shrink', ['shame'], 'fear', '羞恥遠遠看到傲慢，就把自己縮小'],
    ['greed', 'shed', ['shame'], 'hurt', '靠太近羞恥會怕，碰到就散開'],
    ['gluttony', 'shed', ['shame'], 'hurt', '靠太近羞恥會怕，碰到就散開'],
    ['envy', 'ignore', ['shame'], 'calm', '嫉妒只看得見發亮的東西。不被看見，羞恥反而安心'],
    ['shame', 'shelter', ['sloth'], 'calm', '怠慢什麼都不看，羞恥夜裡會跑來躲在牠身邊，力氣也被牠慢慢吸走'],
    ['shame', 'scare', ['greed', 'gluttony', 'envy', 'lust'], 'fear', '羞恥散開的那一聲，會把這幾隻罪嚇退'],
    ['shame', 'startle', ['shame'], 'fear', '兩隻羞恥遇到，多半轉身就逃，偶爾才嚇到散開'],
    ['shame', 'knot', ['shame'], 'warm', '累了的羞恥會找同類，纏成一顆大一點的球，兩隻都恢復力氣再分開'],
    ['sloth', 'block', ['greed', 'gluttony', 'wrath', 'envy', 'lust'], 'calm', '怠慢癱在巷子裡時，別的罪擠不過去，只好回家'],
    ['sloth', 'drag', ['love', 'greed', 'gluttony', 'wrath', 'envy', 'lust'], 'take', '越靠近怠慢，動作越慢。慢掉的力氣都沉進牠身體裡'],
    ['pride', 'adore', ['greed', 'gluttony', 'wrath', 'envy', 'lust'], 'take', '傲慢飄過頭頂，牠們會停下來抬頭看。被看著，牠的光環才會亮'],
  ];
  // 七大罪各自怎麼補充能量（2026-12-22 使用者要求）：在圖上點一隻罪，寫在說明的最上面
  //   都是真的會發生的行為：貪婪、暴食、嫉妒、慾、暴怒在 ecology.js、kin.js，怠慢、傲慢在 feed.js
  const ENERGY = {
    recall: '自己不會補充。想一次少一張紙，用完就散落一地，要等愛來擁抱，紙才會回來，而且不是每次都救得回',
    greed: '到住宅區撿文明碎片，一塊一塊抱在身邊，帶回老家囤著',
    gluttony: '到住宅區找文明碎片，找到就吸進嘴裡，當場吃掉',
    wrath: '撲向愛，或把羞恥嚇散。衝撞和四散的動靜，就是牠的熱能',
    sloth: '自己幾乎不動。誰靠近，誰就變慢，慢掉的力氣歸牠',
    envy: '跟在最亮的那隻愛後面，用綠色光絲一點一點偷光',
    lust: '用粉色光絲纏住愛，在互相消耗裡吸取對方的光',
    pride: '不撿也不搶。別的罪抬頭看牠，光環就變亮；沒人看就變暗',
  };
  // 像素圖：# 是有顏色的格子
  const ART = {
    hug: ['.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'],
    share: ['....#....', '....#....', '.#..#..#.', '...###...', '#####.###', '...###...', '.#..#..#.', '....#....', '....#....'],
    heal: ['...###...', '...###...', '...###...', '#########', '#########', '#########', '...###...', '...###...', '...###...'],
    rest: ['.........', '..#####..', '.#.....#.', '#..###..#', '#..###..#', '.#.....#.', '..#####..', '.........', '#########'],
    mend: ['##.....##', '##..#..##', '...###...', '..#####..', '..#####..', '...###...', '##..#..##', '##.....##'],
    shed: ['#...#...#', '.#..#..#.', '.........', '....#....', '##.###.##', '....#....', '.........', '.#..#..#.', '#...#...#'],
    pounce: ['.....###.', '....###..', '...###...', '..######.', '....###..', '...###...', '..##.....', '.##......', '.#.......'],
    steal: ['....#....', '....#....', '...###...', '..#####..', '.###.###.', '.##...##.', '.###.###.', '..#####..'],
    contest: ['...###...', '..#.#.#..', '.#..#..#.', '#########', '.#..#..#.', '..#.#.#..', '...###...', '....#....'],
    tangle: ['.#######.', '#.......#', '#..###..#', '#.#...#.#', '#.#.#.#.#', '#.#..##.#', '#..#....#', '.#..####.'],
    gaze: ['..#####..', '.#.....#.', '#..###..#', '#..###..#', '#..###..#', '.#.....#.', '..#####..'],
    scare: ['......#..', '..#....#.', '.##.#...#', '###..#..#', '###..#..#', '###..#..#', '.##.#...#', '..#....#.', '......#..'],
    shrink: ['#.......#', '.#.....#.', '..#...#..', '.........', '...###...', '.........', '..#...#..', '.#.....#.', '#.......#'],
    startle: ['.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.........', '.##...##.', '.##...##.'],
    drag: ['#########', '.........', '.#######.', '.........', '..#####..', '.........', '...###...', '....#....'],
    adore: ['....#....', '...###...', '..#.#.#..', '....#....', '.........', '..#####..', '.#..#..#.', '#...#...#'],
    remind: ['..#######', '..#.....#', '#######.#', '#.....#.#', '#..#..#.#', '#.###.###', '#.....#..', '#######..'],
    energy: ['.....##..', '....##...', '...##....', '..######.', '....##...', '...##....', '..##.....', '..#......'],
    knot: ['..##.##..', '.#..#..#.', '#..#.#..#', '#.#...#.#', '#..#.#..#', '.#..#..#.', '..##.##..'],
    repel: ['#.......#', '##.....##', '###...###', '####.####', '####.####', '.###.###.', '..##.##..', '...#.#...'],
    block: ['.........', '#########', '#..#..#.#', '#########', '#.#..#..#', '#########', '.........'],
    calm: ['......##.', '......##.', '.........', '...##....', '...##....', '.........', '##.......', '##.......'],
    ignore: ['.........', '#.......#', '.#.....#.', '..#####..', '.#..#..#.', '#...#...#', '....#....'],
    shelter: ['....#....', '...###...', '..#####..', '.#######.', '#########', '.#.....#.', '.#..#..#.', '.#..#..#.'],
  };

  // ---------- 圖示 ----------
  function glyph(act, kind) {                        // 像素圖 → 一格一格的方塊
    const rows = ART[act], w = Math.max(...rows.map((r) => r.length)), ox = Math.floor((12 - w) / 2), oy = Math.floor((12 - rows.length) / 2);
    let d = '';
    rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === '#') d += `M${(x + ox) * 2} ${(y + oy) * 2}h2v2h-2z`; }));
    return `<svg class="px-icon k-${kind}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  }
  const ARROW = '<svg class="meet-arrow" viewBox="0 0 10 14" aria-hidden="true"><path d="M0 6h6v2H0zM4 2h2v10H4zM6 4h2v6H6zM8 6h2v2H8z"/></svg>';
  const LINK = '<svg class="meet-arrow" viewBox="0 0 10 14" aria-hidden="true"><path d="M0 6h10v2H0z"/></svg>';
  function face(who) {                               // 生物圖示沿用介面原本畫好的那一套
    const src = document.querySelector(SINS.includes(who) ? `.sin-nav-btn[data-sin="${who}"] svg` : `#tab-${who} svg`), i = src.cloneNode(true);
    i.classList.add('c-' + who);
    return i;
  }

  // ---------- 關係圖：愛在上、七大罪在中間、羞恥在下；虛無中立，只有懷念會去找牠 ----------
  const W = 260, H = 252, NODE = 36, TALL = 44, ROW = 104, LOW = 208;
  const at = { recall: [172, 0], love: [116, 0], shame: [116, LOW], void: [224, 0] };
  SINS.forEach((k, i) => { at[k] = [4 + i * NODE, ROW]; });
  const cx = (k) => at[k][0] + NODE / 2;
  const pairKey = (a, b) => [a, b].sort().join('|');
  const LOWER = (a, b) => ROW + TALL + (a === 'pride' || b === 'pride' ? 18 : 10);   // 傲慢的線低一層，才不會和怠慢的疊在一起
  // 兩隻之間的線要經過哪些點，方向一律從 a 到 b
  function route(a, b) {
    const i = SINS.indexOf(a), j = SINS.indexOf(b);
    if (a === b) { const x = at[a][0] + NODE, y = at[a][1]; return [[x, y + 8], [x + 14, y + 8], [x + 14, y + 30], [x, y + 30]]; }   // 同類：旁邊繞一圈
    if (i >= 0 && j >= 0) return [[cx(a), ROW + TALL + 2], [cx(a), LOWER(a, b)], [cx(b), LOWER(a, b)], [cx(b), ROW + TALL + 2]];   // 罪和罪：從底下繞
    if (a === 'recall' && b === 'love') return [[172, 38], [152, 38]];
    if (a === 'recall' && b === 'void') return [[204, 38], [224, 38]];
    if (a === 'love' && b === 'recall') return [[152, 38], [172, 38]];
    if (a === 'recall') return [[cx(a), TALL + 2], [cx(b), ROW - 4]];
    if (i < 0 && j < 0) { const p = [[114, 22], [2, 22], [2, LOW + 22], [114, LOW + 22]]; return a === 'love' ? p : p.reverse(); }          // 愛和羞恥：走左邊外側
    const sin = i >= 0 ? a : b, o = i >= 0 ? b : a, n = SINS.indexOf(sin) - 3;
    const p = o === 'love' ? [[cx(o) + n * 4, TALL + 2], [cx(sin), ROW - 4]] : [[cx(o) + n * 4, LOW - 4], [cx(sin), ROW + TALL + 2]];
    return a === sin ? p.reverse() : p;
  }
  function cells(pts) {                              // 折線 → 2px 的格子（斜線會變成階梯）
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], n = Math.max(1, Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / 2);
      for (let t = i ? 1 : 0; t <= n; t++) out.push([Math.round((x0 + (x1 - x0) * t / n) / 2) * 2, Math.round((y0 + (y1 - y0) * t / n) / 2) * 2]);
    }
    return out;
  }

  // ---------- 畫面 ----------
  let focus = null, map, lines;
  const wires = {};                                  // 每一對一條線
  const walkers = [];                                // 每一條規則一顆會走的方塊
  function row([a, act, to, kind, say]) {
    const li = document.createElement('li'), pic = document.createElement('div'), s = document.createElement('p');
    pic.className = 'meet-pic';
    pic.innerHTML = LINK + glyph(act, kind) + (act === 'startle' || act === 'knot' ? LINK : ARROW);   // 互相嚇到：沒有方向
    pic.prepend(face(a)); pic.append(...to.map(face));
    const who = document.createElement('b');
    who.textContent = a === to[0] ? `${NAME[a]}和${NAME[a]}` : `${NAME[a]}對${to.map((k) => NAME[k]).join('、')}`;
    s.textContent = say;
    li.append(pic, who, s);
    return li;
  }
  function feed(k) {                                 // 點了一隻罪：牠怎麼補充能量
    const li = document.createElement('li'), pic = document.createElement('div'), b = document.createElement('b'), s = document.createElement('p');
    li.className = 'meet-energy'; pic.className = 'meet-pic';
    pic.innerHTML = glyph('energy', 'warm'); pic.prepend(face(k));
    b.textContent = k === 'recall' ? '懷念要靠愛才能恢復' : `${NAME[k]}補充能量的方式`; s.textContent = ENERGY[k];
    li.append(pic, b, s);
    return li;
  }
  function draw() {
    const mine = (a, to) => !focus || a === focus || to.includes(focus);
    for (const k in wires) wires[k].classList.toggle('dim', !!focus && !k.split('|').includes(focus));
    walkers.forEach((w) => { w.on = !!focus && (w.a === focus || w.b === focus); w.step = w.start; });
    map.querySelectorAll('.meet-node').forEach((n) => n.setAttribute('aria-pressed', String(n.dataset.k === focus)));
    const show = RULES.filter((r) => mine(r[0], r[2]));
    $('meet-list').replaceChildren(...(ENERGY[focus] ? [feed(focus)] : []), ...show.map(row));
    $('meet-empty').hidden = show.length > 0;
    $('meet-empty').textContent = '虛無保持中立，不和誰互動。';
    $('meet-hint').textContent = focus ? `只看${NAME[focus]}，再點一次看全部` : '點一隻生物，只看牠的關係';
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function walk() {
    const open = LabUI.isOpen('meet') && !still.matches;
    for (const w of walkers) {
      w.dot.style.display = open && w.on ? '' : 'none';
      if (!open || !w.on) continue;
      const [x, y] = w.cells[Math.floor(w.step)];
      w.dot.setAttribute('x', x - 3); w.dot.setAttribute('y', y - 3);
      w.step = (w.step + w.cells.length / 26) % w.cells.length;   // 長短線都走一樣久
    }
  }
  function build() {
    map = $('meet-map');
    lines = document.createElementNS(NS, 'svg');
    lines.setAttribute('viewBox', `0 0 ${W} ${H}`); lines.setAttribute('aria-hidden', 'true');
    map.append(lines);
    const order = {};
    for (const [a, , to, kind] of RULES) for (const b of to) {
      const k = pairKey(a, b), c = cells(route(a, b));
      if (!wires[k]) {                               // 同一對有好幾條規則：線的顏色用排在前面的那一條
        const p = wires[k] = document.createElementNS(NS, 'path');
        p.setAttribute('d', c.map(([x, y]) => `M${x - 2} ${y - 2}h4v4h-4z`).join(''));
        p.setAttribute('class', 'k-' + kind);
        lines.prepend(p);
      }
      const dot = document.createElementNS(NS, 'rect');
      dot.setAttribute('width', 8); dot.setAttribute('height', 8); dot.setAttribute('class', 'meet-dot k-' + kind);
      lines.append(dot);
      order[k] = (order[k] || 0) + 1;
      walkers.push({ a, b, cells: c, dot, on: false, start: ((order[k] - 1) * 0.37 % 1) * c.length, step: 0 });   // 同一條線上的方塊錯開
    }
    for (const k in at) {
      const n = document.createElement('button'), s = document.createElement('span');
      n.className = 'meet-node'; n.dataset.k = k;
      n.style.left = at[k][0] + 'px'; n.style.top = at[k][1] + 'px';
      n.setAttribute('aria-label', `只看${NAME[k]}的互動關係`);
      s.textContent = NAME[k];
      n.append(face(k), s);
      n.addEventListener('click', () => { focus = focus === k ? null : k; draw(); });
      map.append(n);
    }
    $('meet-key').innerHTML = Object.keys(KIND).map((k) => `<li><i class="k-${k}"></i>${KIND[k]}</li>`).join('');
    draw();
    setInterval(walk, 70);
  }
  build();
  return { RULES };
})();
