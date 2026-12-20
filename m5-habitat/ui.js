// =============================================================
// ui.js：介面（M5，2026-12-18 改版：生物實驗室紀錄、早期 Windows 視窗造型）
// -------------------------------------------------------------
// 只管「怎麼顯示」，不碰生物的行為：
//   1. 紀錄紙：按左邊圖示打開一頁，再按一次收起；記住上次開著哪一頁；抓標題列可以拖動
//   2. 圖示提示：滑鼠移到圖示上（或用 Tab 鍵選到）顯示補充說明
//   3. 觀察日誌：ecology.js 每發生一件事就呼叫 LabUI.note()
//   4. 底部工作列：把標本檔案裡的即時狀態抄一份過來，收起檔案也看得到
//   5. 聲音開關：右下角的喇叭展開四個生態系，各自開關，會記住
// =============================================================
const LabUI = (function () {
  const $ = (id) => document.getElementById(id);
  const sheet = $('sheet'), tip = $('tip'), logBtn = $('open-log');
  const store = {                                   // 有些瀏覽器會擋儲存，擋了就當作沒記住
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 不記也沒關係 */ } },
  };
  const NAME = { love: '愛', shame: '羞恥', void: '虛無', sins: '七大罪' };
  const STATE = { love: 'love-energy-text', shame: 'current-state-text', void: 'void-state-text', sins: 'sin-state-text' };

  // ---------- 1. 紀錄紙 ----------
  const TITLE = { file: '標本檔案', log: '觀察日誌', meet: '互動關係', help: '操作說明' };
  function open(page) {
    sheet.hidden = !page;
    sheet.dataset.page = page || '';
    document.querySelectorAll('.sheet-btn').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.page === page)));
    $('sheet-title').textContent = TITLE[page] || '';
    document.body.classList.toggle('log-open', page === 'log');
    if (page === 'log') logBtn.classList.remove('unread');
    store.set('lab-page', page || '');
  }
  document.querySelectorAll('.sheet-btn').forEach((b) => b.addEventListener('click', () => open(sheet.dataset.page === b.dataset.page ? '' : b.dataset.page)));
  $('sheet-close').addEventListener('click', () => open(''));
  open(store.get('lab-page') || '');

  // 抓著標題列可以拖動視窗（拖不出畫面；手機寬度位置固定）
  const sheetBar = $('sheet-bar');
  let grab = null;
  function place(x, y) {
    sheet.style.left = Math.max(0, Math.min(innerWidth - sheet.offsetWidth, x)) + 'px';
    sheet.style.top = Math.max(0, Math.min(innerHeight - 70, y)) + 'px';
  }
  sheetBar.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('button') || innerWidth <= 720) return;
    const r = sheet.getBoundingClientRect();
    grab = { x: e.clientX - r.left, y: e.clientY - r.top };
    sheetBar.setPointerCapture(e.pointerId);
  });
  sheetBar.addEventListener('pointermove', (e) => { if (grab) place(e.clientX - grab.x, e.clientY - grab.y); });
  ['pointerup', 'pointercancel'].forEach((n) => sheetBar.addEventListener(n, () => { grab = null; }));
  // 視窗大小變了：放回原本的位置，免得留在畫面外
  window.addEventListener('resize', () => { sheet.style.left = sheet.style.top = ''; });

  const hideUI = (on) => { document.body.classList.toggle('ui-hidden', on); hideTip(); };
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
    if (sheet.dataset.page !== 'log') logBtn.classList.add('unread');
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
    $('tag-bar').hidden = sp !== 'love';            // 只有愛有能量條
    if (sp === 'love') { bar.className = loveBar.className; bar.style.width = loveBar.style.width; }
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
  const VOICE = { love: LoveVoice, shame: ShameVoice, sins: SinsVoice, void: VoidVoice };
  const SOUND_NOTE = { love: '門鈴', shame: '收音機雜訊', sins: '七種工廠聲', void: '哼鳴、嚎叫' };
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
    Object.keys(VOICE).forEach((k) => VOICE[k].setMuted(off.has(k)));
    soundBtn.innerHTML = spk(Object.keys(VOICE).some((k) => !off.has(k)));   // 有聲音的全關了，喇叭才打叉
  }
  function openSound(on) { menu.hidden = !on; soundBtn.setAttribute('aria-expanded', String(on)); }
  soundBtn.addEventListener('click', () => openSound(menu.hidden));
  // 點選單以外的地方就收起來
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !e.target.closest('#sound-menu, #btn-sound')) openSound(false); }, true);
  drawSound();

  return { note, open };
})();
