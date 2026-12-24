// =============================================================
// power.js：效能管控（M5，2026-12-22）
// -------------------------------------------------------------
//   1. 幀數上限：高更新率螢幕（120、165Hz）不必全速跑，約 60 就夠順；視窗沒在用時降到約 30
//   2. 影子：每兩幀重畫一次（影子要把整個場景再畫一遍，是最貴的一步）
//   3. 解析度：連續跑不到約 42 幀時降一級；降了沒變快就還原（代表卡的不是解析度）；順了一陣子再試著調回來
//   鏡頭外的羽毛、塗鴉線條不算（Batch.seen，用在 sketch.js、batch.js、recall.js）
//   想看現在的狀態：瀏覽器按 F12，在 Console 輸入 Power.info()
// =============================================================
const Power = (function () {
  const CFG = { FPS: 60, IDLE_FPS: 30, SHADOW_EVERY: 2, SLOW: 24, STEPS: [1, 0.85, 0.72, 0.6], MIN: 0.75 };
  let last = 0, frames = 0, focus = true, level = 0, sum = 0, n = 0, avg = 0, trial = null, hold = 0, calm = 0;
  window.addEventListener('blur', () => { focus = false; });
  window.addEventListener('focus', () => { focus = true; sum = n = 0; });

  const full = () => Math.min(window.devicePixelRatio, 2);
  function apply(to) { level = to; renderer.setPixelRatio(Math.max(Math.min(CFG.MIN, full()), full() * CFG.STEPS[level])); }
  function judge(now) {                       // 每 1.5 秒看一次平均
    avg = sum / n; sum = n = 0;
    if (trial) {                              // 剛降過一級：有沒有比較快？
      if (avg > trial.avg * 0.94) { apply(trial.from); hold = now + 60000; }
      trial = null; calm = 0; return;
    }
    if (avg > CFG.SLOW) { calm = 0; if (now > hold && level < CFG.STEPS.length - 1) { trial = { from: level, avg }; apply(level + 1); } }
    else if (level && avg < CFG.SLOW - 4 && ++calm >= 16) { calm = 0; hold = now + 5000; apply(level - 1); }
  }
  return {
    // 這一次要不要畫（animate 開頭呼叫）
    due() {
      const now = performance.now(), gap = now - last;
      if (gap >= 0 && gap < 1000 / (focus ? CFG.FPS : CFG.IDLE_FPS) - 3) return false;
      last = now; frames++;
      renderer.shadowMap.autoUpdate = false;
      if (frames % CFG.SHADOW_EVERY === 0 || frames < 3) renderer.shadowMap.needsUpdate = true;
      if (focus && gap > 0 && gap < 200) { sum += gap; n++; if (sum > 1500 && now > 8000) judge(now); }   // 剛載入的 8 秒不算
      return true;
    },
    info: () => ({ 每秒幾幀: avg ? Math.round(1000 / avg) : '還在量', 解析度: Math.round(CFG.STEPS[level] * 100) + '%', 視窗使用中: focus }),
    CFG, _apply: apply,
  };
})();
