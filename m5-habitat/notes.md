# M5 筆記

## 懷念：研究紀錄（2026-12-22，AI 整理，關鍵事實請回原始出處查證）

概念由 AI 提案，我選定三件事：又暖又痛、牠不知道自己記錯了、忘光後散成相片再重新開始。

### 查到什麼，變成什麼

| 查到的 | 來源 | 用在懷念身上 |
|---|---|---|
| 回想會改寫記憶：之後記得的，會偏向「上次想起來的樣子」 | [Bridge & Paller 2012](https://pmc.ncbi.nlm.nih.gov/articles/PMC3459586)、[西北大學新聞稿](https://news.northwestern.edu/stories/2012/09/your-memory-is-like-the-telephone-game) | 每想一次，相片和碎片就多走樣一點，而且從走樣後的版本繼續 |
| 一再複製，誤差會累積：Alvin Lucier 1969 的錄音作品，以及後來的影片、Instagram 版 | [PetaPixel](https://petapixel.com/2010/06/04/i-am-sitting-in-a-room-youtube-style/)、[I am sitting in stagram](https://art.peteashton.com/sitting-in-stagram/) | 相片「翻拍再翻拍」：程式把圖畫回自己身上 |
| Basinski《The Disintegration Loops》：舊磁帶一邊播放一邊剝落 | [Futility Closet](https://www.futilitycloset.com/2017/04/13/the-disintegration-loops/) | 「回想」本身就是消耗，想一次少一張 |
| 彩色相片的染料褪色速度不同，青色先褪會偏紅（順序依相紙與年代而異） | [RIT 影像保存中心](https://www.rit.edu/ipi/dp3/fade)、[加拿大文物保存中心](https://www.canada.ca/en/conservation-institute/services/conservation-preservation-publications/canadian-conservation-institute-notes/care-colour-photographic-materials.html) | 越後期越偏紅、邊緣焦黑 |

### 文明小物改成出土古物、加上揉紙聲（同一天）

我的設定：住宅區的小物都是懷念做出來的；人類消失 500 年了，東西不會完整，要像出土的古物；牠不時回想，過一下就留下新的。聲音採用 AI 建議的揉紙聲試試。

| 查到的 | 來源 | 怎麼用 |
|---|---|---|
| 陶瓷和部分石材最耐埋；木頭、皮、布這類有機物，只有很乾、很濕、結冰或缺氧才留得住 | [加拿大文物保存中心：考古藏品](https://www.canada.ca/en/conservation-institute/services/preventive-conservation/guidelines-collections/archaeological-collections.html) | 紙、布、花本來不該留到 500 年後；牠們還在，是因為懷念一直在做 |
| 土壤的酸鹼決定什麼留得下來 | [英國 Forest Research](https://www.forestresearch.gov.uk/fr/infd-5wbfn3) | 每件小物越靠近地面的地方沾得越髒（原本有土堆，我拿掉了） |
| 揉紙聲是一個個分開的脆響，能量是冪次分布，指數約 1.3～1.6 | [Houle & Sethna 1996](https://arxiv.org/abs/cond-mat/9512055) | 聲音用同樣的分布產生：大多很小聲，偶爾很大聲 |

（以上只看了搜尋摘要，沒有打開全文，請回原文查證。）

### 外觀改版（同一天）

我決定改掉相片造型：一張一張白紙疊加、揉捏，變成不規則、參差不齊的立體團塊。上表的「翻拍再翻拍」現在只用在碎片走樣；身體改用「越揉越皺、越來越黃」表現。

### 翻頁做法比較（第一版相片用的，已換掉）

| 做法 | 優點 | 缺點 | 結論 |
|---|---|---|---|
| [turngl](https://github.com/oguzhanT/turngl)（MIT，three.js 捲頁） | 現成的捲頁效果 | 為閱讀 PDF 設計，要多載 PDF.js | 不用，只參考「頁面沿圓弧彎」的概念 |
| [StPageFlip](https://github.com/Nodlik/StPageFlip) | 翻頁電子書用的函式庫 | 是網頁元件，不是 3D 場景裡的物體 | 不用 |
| 自己算圓弧彎曲 | 不加任何套件，可以跟著走路和回想變化 | 要自己調手感 | 採用 |

（這些 repo 我只看了搜尋摘要，沒有逐一打開確認程式和授權。）

## 懷念被愛抱回來（2026-12-23）

我的設定：懷念能量耗盡、散成一地的紙時，愛會過來擁抱牠，讓牠重新變回紙團。是把原本的那一隻復活，不再生成新的懷念。

AI 定的細節：散落後約 4 秒，最近、還有力氣的一隻愛才會發現；愛會用掉自己的光；沒有愛能來，紙就一直躺著等；形狀不變，泛黃退掉、紙回到 12 張。

## 懷念的一生：虛無、痕跡、救不回來（2026-12-23）

我選定的設定：
- 懷念偶爾離開住宅區，走去深山，在虛無身邊平靜下來，再走回來。
- 每被愛救回一次，紙就留下一點淡淡的黃。
- 不是每次都救得回來，也沒有人知道會是哪一次。
- 救不回來時，紙留在原地；30 秒後在別處出現另一隻全新的懷念（原本是很久以後，我改短了）。

AI 定的細節：斷橋那段被風托著飄過去；前兩次一定救得回，第三次起有 25% 救不回，之後每次再加 15%；平均隔十幾分鐘才去一次深山，在那裡待 1～1.5 分鐘。
