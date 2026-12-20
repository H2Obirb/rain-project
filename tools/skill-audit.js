// 技能健康檢查（不花 AI 用量的純腳本）
//   node tools/skill-audit.js          → 在終端機印出報告
//   node tools/skill-audit.js --hook   → 給 Claude Code 的 SessionStart hook 用：有問題才把報告塞進對話開頭
//
// 檢查三件事：
//   1. AI 揭露缺口：各站 README「AI 揭露欄」最後一筆日期之後，還有沒有沒記錄到的 commit／未 commit 的改動
//   2. ship-pages 出錯的痕跡：最近的 commit 有沒有混進 Claude 署名、作者不是使用者
//   3. skill 本身壞掉：SKILL.md 提到的 npm 指令／工具還在不在
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const STATIONS = ['m0-outfit', 'm1-world', 'm2-species', 'm3-creature', 'm4-population', 'm5-habitat', 'm6-zoo'];
const OWNER = 'H2Obirb';
const HOOK = process.argv.includes('--hook');

const sh = (cmd) => {
  try { return execSync(cmd, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\s+$/, ''); }
  catch (e) { return null; }
};

// 用本地日期；toISOString 會換成 UTC，在台灣會少一天
const ymd = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

const issues = []; // { area, msg, fix }

// ---- 1. AI 揭露缺口 ----
for (const st of STATIONS) {
  const readme = path.join(ROOT, st, 'README.md');
  if (!fs.existsSync(readme)) continue;
  const text = fs.readFileSync(readme, 'utf8');
  const dates = [...text.matchAll(/\|\s*日期(?:（第\s*(\d+)\s*次）)?\s*\|\s*(\d{4})\/(\d{1,2})\/(\d{1,2})\s*\|/g)];
  // 表格完全空白也要往下查：只要這站有程式 commit 就算缺口（m4、m5 曾因此漏報）
  const lastNo = Math.max(0, ...dates.map((m) => +(m[1] || 1)));
  let last = null;
  for (const m of dates) {
    const d = new Date(+m[2], +m[3] - 1, +m[4]);
    if (!last || d > last) last = d;
  }
  // 最後一筆那天結束之後的 commit 才算「沒記到」（同一天的無法分辨，交給 Claude 對照）
  const since = last ? new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1) : null;
  const log = sh(`git log --format=%h%x09%ad%x09%s --date=short ${since ? `--since="${since.toISOString()}"` : ''} -- ${st}`);
  // 使用者自己從網頁上傳的檔案、建資料夾的 commit 不算 AI 工作
  // 只動到 .url 捷徑檔（本機捷徑，現已 gitignore）的 commit 也不算 AI 工作
  const onlyShortcuts = (c) => {
    const files = sh(`git show --name-only --format= ${c.split('\t')[0]} -- ${st}`).split('\n').filter(Boolean);
    return files.length > 0 && files.every((f) => /\.url$/i.test(f));
  };
  const commits = log ? log.split('\n').filter(Boolean).filter((c) => !/via upload|\tUpload |補上里程碑/i.test(c) && !onlyShortcuts(c)) : [];
  const dirty = sh(`git status --porcelain -- ${st}`);
  const dirtyFiles = dirty ? dirty.split('\n').filter((l) => !/README\.md$|notes\.md$/.test(l)) : [];
  if (commits.length || dirtyFiles.length) {
    const parts = [];
    if (commits.length) parts.push(`${commits.length} 個 commit 在最後一筆紀錄（${last ? ymd(last) : '無'}，第 ${lastNo} 次）之後：${commits.slice(0, 5).map((c) => c.split('\t').slice(1).join(' ')).join('；')}${commits.length > 5 ? '…' : ''}`);
    if (dirtyFiles.length) parts.push(`${dirtyFiles.length} 個檔案改了還沒 commit（${dirtyFiles.slice(0, 4).map((l) => l.slice(3)).join('、')}${dirtyFiles.length > 4 ? '…' : ''}）`);
    issues.push({ area: `AI 揭露缺口・${st}`, msg: parts.join('；'), fix: `用 ai-disclosure skill 從第 ${lastNo + 1} 次開始補記，寫完給使用者確認` });
  }
}

// ---- 2. ship-pages 出錯的痕跡 ----
const recent = sh('git log -20 --format=%h%x09%an%x09%B%x1e');
if (recent) {
  for (const rec of recent.split('\x1e').map((s) => s.trim()).filter(Boolean)) {
    const [hash, author, body] = rec.split('\t');
    if (/co-authored-by:\s*claude|generated with \[?claude code/i.test(body || '')) {
      issues.push({ area: 'ship-pages', msg: `commit ${hash} 帶有 Claude 署名`, fix: '依 ship-pages「疑難排解」處理（改寫歷史前先問使用者），並在 SKILL.md 踩坑紀錄記下這次怎麼漏掉的' });
    }
    if (author && author !== OWNER) {
      issues.push({ area: 'ship-pages', msg: `commit ${hash} 作者是 ${author}（不是 ${OWNER}）`, fix: '確認 git config user.name，必要時修正 SKILL.md' });
    }
  }
}

// ---- 3. skill 本身：提到的指令還在不在 ----
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const skillDir = path.join(ROOT, '.claude', 'skills');
if (fs.existsSync(skillDir)) {
  for (const name of fs.readdirSync(skillDir)) {
    const f = path.join(skillDir, name, 'SKILL.md');
    if (!fs.existsSync(f)) continue;
    const md = fs.readFileSync(f, 'utf8');
    if (!/^---[\s\S]*?\nname:\s*\S+[\s\S]*?\ndescription:\s*\S+[\s\S]*?\n---/.test(md)) {
      issues.push({ area: `skill:${name}`, msg: 'SKILL.md 開頭的 name／description 格式壞了，skill 可能載入不到', fix: '修正 frontmatter' });
    }
    for (const m of md.matchAll(/npm run ([\w-]+)/g)) {
      if (!pkg.scripts || !pkg.scripts[m[1]]) issues.push({ area: `skill:${name}`, msg: `提到 npm run ${m[1]}，但 package.json 沒有這個指令`, fix: '更新 SKILL.md 或補回指令' });
    }
    for (const m of md.matchAll(/`(tools\/[\w./-]+\.js)`/g)) {
      if (!fs.existsSync(path.join(ROOT, m[1]))) issues.push({ area: `skill:${name}`, msg: `提到 ${m[1]}，但檔案不存在`, fix: '更新 SKILL.md' });
    }
  }
}
if (/ship-pages|ai-disclosure/.test(fs.readdirSync(skillDir).join(' ')) && sh('gh --version') === null) {
  issues.push({ area: 'skill:ship-pages', msg: 'gh（GitHub CLI）找不到，部署確認步驟會失敗', fix: '改用 curl 比對網站檔案，並更新 SKILL.md' });
}

// ---- 輸出 ----
const dedup = [...new Map(issues.map((i) => [i.area + i.msg, i])).values()];
const report = dedup.map((i, n) => `${n + 1}. [${i.area}] ${i.msg}\n   → 修法：${i.fix}`).join('\n');

if (HOOK) {
  if (!dedup.length) process.exit(0);
  const ctx = '【skill 健康檢查（tools/skill-audit.js，會話開始自動執行）】發現以下問題。請在第一次回覆時用一兩句告訴使用者，'
    + 'skill 本身的錯誤（SKILL.md）可直接修正並在該 skill 的「踩坑紀錄」記一行；AI 揭露缺口請先草擬、給使用者確認後再寫入；'
    + '任何 commit／push／改寫歷史都要先問。\n' + report;
  process.stdout.write(JSON.stringify({
    systemMessage: `skill 健康檢查：發現 ${dedup.length} 個待處理項目（AI 揭露缺口／skill 錯誤）`,
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: ctx },
  }));
} else {
  console.log(dedup.length ? `發現 ${dedup.length} 個問題：\n${report}` : '✅ skill 健康檢查：沒有發現問題');
}
