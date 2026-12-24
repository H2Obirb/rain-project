// =============================================================
// ui.js：介面（M5，2026-12-18 改版：生物實驗室紀錄、早期 Windows 視窗造型）
// -------------------------------------------------------------
// 只管「怎麼顯示」，不碰生物的行為：
//   1. 紀錄視窗：每一頁各自一個，可以同時開著；再按一次左邊圖示收起；記住上次開著哪幾個；抓標題列可以拖動
//   2. 圖示提示：滑鼠移到圖示上（或用 Tab 鍵選到）顯示補充說明
//   3. 觀察日誌：ecology.js 每發生一件事就呼叫 LabUI.note()
//   4. 底部工作列：把標本檔案裡的即時狀態抄一份過來，收起檔案也看得到
//   5. 聲音開關：右下角的喇叭展開每個物種，各自開關，會記住
// =============================================================
const LabUI = (function () {
  const $ = (id) => document.getElementById(id);
  const tip = $('tip'), logBtn = $('open-log');
  const store = {                                   // 有些瀏覽器會擋儲存，擋了就當作沒記住
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 不記也沒關係 */ } },
  };
  const NAME = { love: '愛', shame: '羞恥', void: '虛無', sins: '七大罪', recall: '懷念' };
  const STATE = { love: 'love-energy-text', shame: 'current-state-text', void: 'void-state-text', sins: 'sin-state-text', recall: 'recall-state-text' };

  // ---------- 1. 紀錄視窗：每一頁各自一個，可以同時開著 ----------
  const TITLE = { file: '標本檔案', log: '觀察日誌', meet: '互動關係', story: '背景故事', help: '操作說明' };
  const film = $('story-video');                    // 背景故事短片
  const wins = {};                                  // 每一頁的視窗
  const narrow = () => innerWidth <= 720;           // 手機寬度放不下兩個：一次只開一個，位置固定
  let top = 0;
  const opened = () => Object.keys(wins).filter((k) => !wins[k].hidden);
  const isOpen = (k) => !!wins[k] && !wins[k].hidden;
  const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  function raise(k) {                               // 移到最前面；標題列有顏色的就是最前面那個
    wins[k].style.zIndex = ++top;
    for (const q in wins) wins[q].classList.toggle('front', q === k);
  }
  function place(w, x, y) {                         // 不會跑出畫面
    w.style.left = Math.max(0, Math.min(innerWidth - w.offsetWidth, x)) + 'px';
    w.style.top = Math.max(0, Math.min(innerHeight - 70, y)) + 'px';
  }
  // 新視窗放哪裡：從左邊開始找沒被佔用的一欄；都滿了就疊上去、錯開一點，露出後面的標題列
  function arrange(k) {
    const w = wins[k];
    if (w.dataset.moved && !narrow()) { place(w, parseFloat(w.style.left), parseFloat(w.style.top)); return; }   // 使用者拖過的：留在他放的地方
    w.style.left = w.style.top = '';
    if (narrow()) return;
    const x0 = w.offsetLeft, y0 = w.offsetTop, step = w.offsetWidth + 8;
    const others = opened().filter((q) => q !== k).map((q) => wins[q]);
    for (let x = x0; x + w.offsetWidth <= innerWidth; x += step) {
      if (others.every((o) => o.offsetLeft >= x + w.offsetWidth || o.offsetLeft + o.offsetWidth <= x)) { place(w, x, y0); return; }
    }
    let n = 1;
    while (n < 4 && others.some((o) => Math.abs(o.offsetLeft - x0 - n * 26) < 10 && Math.abs(o.offsetTop - y0 - n * 26) < 10)) n++;
    place(w, x0 + n * 26, y0 + n * 26);
  }
  function sync() {
    document.querySelectorAll('.sheet-btn').forEach((b) => b.setAttribute('aria-expanded', String(isOpen(b.dataset.page))));
    document.body.classList.toggle('log-open', isOpen('log'));
    if (isOpen('log')) logBtn.classList.remove('unread');
    if (!isOpen('story')) film.pause();             // 關掉視窗，影片就停
    store.set('lab-page', opened().join(','));
  }
  function open(k) {
    if (!wins[k]) return;
    if (narrow()) opened().forEach((q) => { wins[q].hidden = true; });
    if (wins[k].hidden) { wins[k].hidden = false; arrange(k); }
    raise(k); sync();
  }
  function close(k) {
    wins[k].hidden = true;
    const next = opened().sort((a, b) => wins[b].style.zIndex - wins[a].style.zIndex)[0];
    if (next) raise(next);
    sync();
  }
  // 把 index.html 裡的四頁各自裝進一個視窗
  document.querySelectorAll('#windows > .page').forEach((page) => {
    const k = page.dataset.page, w = document.createElement('section'), bar = $('sheet-bar').content.firstElementChild.cloneNode(true);
    w.className = 'sheet'; w.dataset.page = k; w.hidden = true; w.setAttribute('aria-label', TITLE[k]);
    bar.querySelector('span').textContent = TITLE[k];
    const x = bar.querySelector('button');
    x.dataset.tip = '關閉' + TITLE[k]; x.setAttribute('aria-label', x.dataset.tip);
    x.addEventListener('click', () => close(k));
    page.before(w); w.append(bar, page);
    wins[k] = w;
    w.addEventListener('pointerdown', () => raise(k), true);
    let grab = null;                                // 抓著標題列可以拖動
    bar.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button') || narrow()) return;
      const r = w.getBoundingClientRect();
      grab = { x: e.clientX - r.left, y: e.clientY - r.top };
      bar.setPointerCapture(e.pointerId);
    });
    bar.addEventListener('pointermove', (e) => { if (grab) { w.dataset.moved = '1'; place(w, e.clientX - grab.x, e.clientY - grab.y); } });
    ['pointerup', 'pointercancel'].forEach((n) => bar.addEventListener(n, () => { grab = null; }));
  });
  // 左欄按鈕：沒開→打開；開著但被別的視窗蓋住→拿到前面；否則→關掉
  document.querySelectorAll('.sheet-btn').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.page;
    if (!isOpen(k)) { open(k); return; }
    const r = wins[k].getBoundingClientRect(), z = +wins[k].style.zIndex;
    if (opened().some((q) => +wins[q].style.zIndex > z && hit(r, wins[q].getBoundingClientRect()))) raise(k); else close(k);
  }));
  (store.get('lab-page') || '').split(',').forEach(open);          // 上次開著哪幾個
  // 畫面大小變了：重新排好，免得留在畫面外
  let wasNarrow = narrow();
  window.addEventListener('resize', () => {
    const list = opened().sort((a, b) => wins[a].offsetLeft - wins[b].offsetLeft);
    if (narrow() && !wasNarrow) list.forEach((k) => { if (!wins[k].classList.contains('front')) wins[k].hidden = true; });
    wasNarrow = narrow();
    const left = opened().sort((a, b) => list.indexOf(a) - list.indexOf(b));
    left.forEach((k) => { wins[k].hidden = true; });
    left.forEach((k) => { wins[k].hidden = false; arrange(k); });
    sync();
  });

  const hideUI = (on) => { document.body.classList.toggle('ui-hidden', on); hideTip(); if (on) film.pause(); };
  $('btn-hide-ui').addEventListener('click', () => hideUI(true));
  $('btn-show-ui').addEventListener('click', () => hideUI(false));

  // ---------- 2. 圖示提示 ----------
  function showTip(el) {
    if (el.id === 'btn-sound' && !$('sound-menu').hidden) { hideTip(); return; }   // 選單開著時不要蓋住它
    const body = el.querySelector('.btn-body');     // 實驗按鈕的名字寫在按鈕裡（維度瞬移會變成「返回三維」，所以每次重讀）
    const name = body ? body.querySelector('.btn-text').textContent : el.dataset.tip;
    const sub = body ? body.querySelector('small').textContent : el.dataset.sub;
    // 名字已經寫在圖示旁邊 → 只顯示補充說明；名字沒露出來時（小螢幕、只有圖示的按鈕）才顯示名字
    const label = el.querySelector('.name, .btn-text'), named = label && label.offsetParent !== null;
    if (named && !sub) { hideTip(); return; }
    tip.textContent = named ? '' : name;
    if (sub) { const s = document.createElement('small'); s.textContent = sub; tip.append(s); }
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let x, y;
    if (el.closest('.rail') || el.id === 'btn-show-ui') { x = r.right + 10; y = r.top + (r.height - h) / 2; }      // 圖示欄：往右
    else if (el.closest('.tag')) { x = r.left + (r.width - w) / 2; y = r.top - h - 8; }                           // 底部：往上
    else { x = r.left + (r.width - w) / 2; y = r.bottom + 6; }                                                   // 紀錄紙裡：往下
    tip.style.transform = `translate(${Math.round(Math.max(6, Math.min(innerWidth - w - 6, x)))}px, ${Math.round(Math.max(6, Math.min(innerHeight - h - 6, y)))}px)`;
    tip.classList.add('on');
  }
  function hideTip() { tip.classList.remove('on'); }
  const target = (e) => (e.target.closest ? e.target.closest('[data-tip], .action-btn') : null);
  document.addEventListener('pointerover', (e) => { const el = e.pointerType !== 'touch' && target(e); if (el) showTip(el); else hideTip(); });
  document.addEventListener('focusin', (e) => { const el = target(e); if (el && el.matches(':focus-visible')) showTip(el); });
  document.addEventListener('focusout', hideTip);
  document.querySelectorAll('.action-btn').forEach((b) => b.setAttribute('aria-label', b.querySelector('.btn-text').textContent));
  // 用滑鼠按完就放開焦點，不然之後按空白鍵（讓愛上升）會變成再按一次按鈕
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button'); if (b && e.detail) { b.blur(); if (!b.matches('.action-btn')) hideTip(); } });

  // ---------- 3. 觀察日誌 ----------
  const hhmm = () => {                              // 棲地裡的時間：World.time 0＝日出，當作早上六點
    if (typeof World === 'undefined') return '';
    const m = Math.floor(((World.time * 24 + 6) % 24) * 60);
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  };
  function note(msg) {
    const li = document.createElement('li'), t = document.createElement('time'), s = document.createElement('span');
    t.textContent = hhmm(); s.textContent = msg;
    li.append(t, s);
    $('log-list').prepend(li);
    while ($('log-list').children.length > 40) $('log-list').lastChild.remove();
    if (!isOpen('log')) logBtn.classList.add('unread');
  }

  // ---------- 4. 底部標籤 ----------
  const bar = $('tag-bar').firstElementChild, loveBar = $('love-energy-bar');
  const put = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  function refresh() {
    const sp = currentSpecies;
    put($('tag-name'), sp === 'sins' && currentSelectedSin !== 'all' ? SINS_DATA[currentSelectedSin].title.split('（')[0] : NAME[sp]);
    put($('tag-time'), sp === 'void' ? '' : hhmm());
    const text = $(STATE[sp]).textContent;
    put($('tag-state'), text); $('tag-state').title = text;
    const full = sp === 'love' ? loveBar : sp === 'recall' ? $('recall-paper-bar') : null;   // 愛的能量、懷念剩下的紙
    $('tag-bar').hidden = !full;
    if (full) { bar.className = full.className; bar.style.width = full.style.width; }
  }
  setInterval(refresh, 300);

  // 操作提示換了（換物種、選到一隻愛）→ 在底部浮出幾秒
  const hint = $('hover-hint-text'), pop = $('hint-pop');
  let popT = 0, last = '';
  function popHint() {
    if (hint.textContent === last) return;
    last = hint.textContent;
    pop.innerHTML = hint.innerHTML;
    pop.classList.add('on');
    clearTimeout(popT); popT = setTimeout(() => pop.classList.remove('on'), 6000);
  }
  new MutationObserver(popHint).observe(hint, { childList: true, characterData: true, subtree: true });

  // ---------- 5. 聲音開關 ----------
  const VOICE = { love: LoveVoice, recall: RecallVoice, shame: ShameVoice, sins: SinsVoice, void: VoidVoice };
  const SOUND_NOTE = { love: '門鈴', recall: '揉紙', shame: '收音機雜訊', sins: '七種工廠聲', void: '哼鳴、嚎叫' };
  const soundBtn = $('btn-sound'), menu = $('sound-menu');
  const spk = (on) => `<svg class="px-icon spk" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 9h4v6H2zm4-2h2v10H6zm2-2h2v14H8zm2-2h2v18h-2z${on ? 'M15 9h2v6h-2zM19 6h2v12h-2z' : 'M14 8h2v2h-2zM20 8h2v2h-2zM16 10h4v4h-4zM14 14h2v2h-2zM20 14h2v2h-2z'}"/></svg>`;
  const off = new Set((store.get('lab-mute') || '').split(',').filter((k) => k in SOUND_NOTE));
  menu.innerHTML = '<div class="titlebar"><span>聲音</span></div>';
  Object.keys(SOUND_NOTE).forEach((k) => {
    const row = document.createElement('button'), icon = $('tab-' + k).querySelector('svg').cloneNode(true);
    row.className = 'sound-row'; row.dataset.k = k;
    row.setAttribute('role', 'switch'); row.setAttribute('aria-label', NAME[k] + '的聲音');
    icon.classList.add('who');
    row.innerHTML = `<span>${NAME[k]}<small>${SOUND_NOTE[k]}</small></span><span class="sw"></span><b></b>`;
    row.prepend(icon);
    row.addEventListener('click', () => { if (!off.delete(k)) off.add(k); store.set('lab-mute', [...off].join(',')); drawSound(); });
    menu.append(row);
  });
  function drawSound() {
    menu.querySelectorAll('.sound-row').forEach((row) => {
      const on = !off.has(row.dataset.k);
      row.setAttribute('aria-checked', String(on));
      row.querySelector('.sw').innerHTML = spk(on);
      row.querySelector('b').textContent = on ? '開' : '關';
    });
    Object.keys(VOICE).forEach((k) => VOICE[k].setMuted(off.has(k) || !film.paused));   // 播短片時生物先安靜，不和影片的聲音打架
    soundBtn.innerHTML = spk(Object.keys(VOICE).some((k) => !off.has(k)));   // 有聲音的全關了，喇叭才打叉
  }
  function openSound(on) { menu.hidden = !on; soundBtn.setAttribute('aria-expanded', String(on)); }
  soundBtn.addEventListener('click', () => openSound(menu.hidden));
  // 點選單以外的地方就收起來
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !e.target.closest('#sound-menu, #btn-sound')) openSound(false); }, true);
  drawSound();
  ['play', 'pause', 'ended'].forEach((n) => film.addEventListener(n, drawSound));
  film.addEventListener('keydown', (e) => e.stopPropagation());   // 影片上按空白鍵＝播放／暫停，不要變成控制生物

  return { note, open, isOpen };
})();
