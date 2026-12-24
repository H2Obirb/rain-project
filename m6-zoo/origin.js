// =============================================================
// origin.js：標本檔案的標題區（M5，2026-12-23）
// -------------------------------------------------------------
// 每個物種同一套版面：中文名｜陣營、英文名、兩行副標
// 七大罪點選其中一隻時，整個標題區換成那一隻
// （英文字源的說明做過，使用者決定不要，只留英文名）
// =============================================================
const Origin = (function () {
  const DATA = {
    love: ['愛', 'Love'], shame: ['羞恥', 'Shame'], void: ['虛無', 'Void'], recall: ['懷念', 'Nostalgia'],
    all: ['七大罪', 'Seven Sins'], pride: ['傲慢', 'Pride'], greed: ['貪婪', 'Greed'], wrath: ['暴怒', 'Wrath'],
    envy: ['嫉妒', 'Envy'], lust: ['慾', 'Lust'], gluttony: ['暴食', 'Gluttony'], sloth: ['怠慢', 'Sloth'],
  };
  const $ = (id) => document.getElementById(id);
  function show(key, subtitle) {
    $('species-title').textContent = DATA[key][0];
    $('species-en').textContent = DATA[key][1];
    // 副標固定兩行：從｜的地方斷開，不會只掉一兩個字到下一行
    $('species-subtitle').replaceChildren(...subtitle.split(' ｜ ').map((t) => { const s = document.createElement('span'); s.textContent = t; return s; }));
  }
  return { show };
})();
