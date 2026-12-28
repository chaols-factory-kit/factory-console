# 實作任務 — article-wide-blocks

兩筆子任務。先做 1，再做 2。2 要有 1 的初始資料才錄得到畫面。

## 比設計多寫的兩件

拆任務時查現在的程式才看到的。核准 tasks 就是一併同意。

| 事情 | 不做會怎樣 | 寫在哪 |
|---|---|---|
| 預覽的證據清單也要列出照尺寸產的圖 | 清單只列得出實際的檔案。`#9785` 的驗證站會寫「檔案沒有留下來」，證據截圖會拍到 | 1.1 |
| 錄影的八成高限制改在 1440 × 500 量 | 預覽的錄影高 450px。設計寫的 1440 × 600 上限是 480px，量不出有沒有生效 | 2 的驗證站證據 |

- [x] 1. 預覽內容

- [x] 1.1 預覽照尺寸產 PNG
  - 新增 `src/server/source/seed-png.ts`：`seedPng(width, height)`。用 Node 內建的 `zlib`，不加套件。
  - 圖的四邊有框線，中間有一條對角線。
  - `seed.ts` 的 `readEvidence`：要的圖檔不在，而有同名加 `.size.json` 的檔案，就照裡面的寬高產圖。
  - `seed.ts` 的 `listEvidence`：那一個尺寸檔列成那一張圖的名稱與大小，不列 `.size.json` 本身。
  - 路徑檢查照現在的，不放寬。尺寸檔用 `readJsonCached` 讀。
  - 只有 `seed.ts` 用 `seedPng`。
  - 可觀察完成狀態：`seed-png.test.ts` 看到 PNG 檔頭，寬高跟傳入的一樣。測試看到：只有尺寸檔時，`readEvidence` 回那個寬高的 PNG，`listEvidence` 列出圖名而沒有 `.size.json`；有實際圖檔時回原檔；圖檔與尺寸檔都沒有、或路徑含 `..`，回 `undefined`。`npm run check:fs-reads` 通過。
  - _Requirements: 3.1, 3.2, 3.5_
  - _Boundary: 預覽內容_

- [x] 1.2 補初始資料
  - 新增 `seed/issues/9785.json`，停在 `fac-evidence`。
  - 任務內文放：原稿的 6 欄表格、兩欄短字表格、長句子表格、長指令、清單裡的表格、一張比整欄寬的流程圖、一張縮到六成還放不下的流程圖、寬圖、長圖、一段「文字下一行就是圖」的段落。
  - 任務內文至少三個標題，目錄按鈕才會出現。圖的寫法照 `#9782`。
  - 留言放一則分辨站的路線說明，裡面有一張寬表格，並寫一次 `#9785`。按它可以開抽屜。
  - 新增 `seed/pulls/9794.json`：`#9785` 的 PR。證據文章有「待確認」與「驗證紀錄」兩章，章裡各有一張寬表格。證據標題的 commit 是 `head_sha` 的前七碼。風險說明也有一張寬表格。
  - 新增 `seed/evidence/pr-9794/shots/wide.png.size.json`（1600 × 900）與 `tall.png.size.json`（600 × 1600）。
  - `seed/specs/image-demo/requirements.md` 加一張 6 欄表格與一行長指令。
  - `seed/design/seed-demo/notes.md` 加一張 6 欄表格。
  - 可觀察完成狀態：`npm run seed:verify` 與 `npm test` 通過。上面列的每一種內容都在 `seed/` 裡找得到。
  - _Requirements: 2.7, 2.8, 3.1, 3.2, 3.4, 3.5, 4.1, 4.2, 4.3_
  - _Boundary: 預覽內容_
  - _偏離原計畫：design 第 5 節沒列出數「待決定」任務的地方。多一筆停在驗證關卡的 #9785 之後它們對不上，所以 `seed/poll/clear.json`、`src/server/routes.tasks.test.ts`、`scripts/seed-verify.test.mjs` 各補上 #9785，沒有放寬任何檢查_

- [x] 1.3 登記預覽情境
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加一條。
  - `name`：`文章寬度：表格、程式碼、流程圖、圖片`。
  - `how`：seed 模式。任務內文 `#/task/9785/body`、留言 `#/task/9785/triage`、風險說明 `#/task/9785/review`、證據 `#/task/9785/verify`、手機 `#/m/task/9785`。規格文件 `#/task/9782/spec/requirements`。設計稿的 `.md`：`#/task/9113` 展開 `docs/design/seed-demo/` 的 `notes.md`。抽屜：按留言裡的 `#9785`。
  - `from`：`specs/article-wide-blocks/`。
  - 可觀察完成狀態：`contract.json` 讀得出這一條，`npm test` 通過。
  - 驗證站證據：情境「文章寬度：表格、程式碼、流程圖、圖片」。`#/task/9785/body` 的寬圖與長圖畫得出來，沒有「圖片未載入」。`#/task/9785/verify` 沒有「檔案沒有留下來」。
  - _Requirements: 4.1, 4.2, 4.3_
  - _Boundary: 預覽內容_
  - _偏離原計畫：`#9113` 是關掉的任務，打開停在「分辨」那一步，看不到設計稿。`how` 多寫一步「點「內文」」_

- [x] 2. 文章寬度

- [x] 2.1 中間欄的寬度規則
  - 新增 `src/web/task/articleWidth.module.css`，照 `design.md` 第 6 節「寬度規則」那張表。
  - 放寬的那幾條要蓋得過「直接子元素」那一條。全部靠左。
  - `TaskPage.tsx` 的中間欄掛這個 class。
  - `styles.css` 的 `.three-col-mid .text` 拿掉 `max-width: 40em`。字級與行高不動。
  - `choiceQuestionCss.test.ts` 的比對基準改成新檔的 `--read`。
  - 開工時 `#3071` 的左右對照已經在預設分支，就把它加進放寬那一組。
  - 可觀察完成狀態：`articleWidth.test.ts` 看到那張表的每一列都在，中間欄有掛那個 class，手機版、規格頁、更新日誌沒有掛。`reading.test.tsx` 的字級 17px、行高 1.9 照樣通過。`npm test`、`npm run build`、`npm run check:css-dup` 通過。
  - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.4, 5.5_
  - _Boundary: 文章寬度_

- [x] 2.2 有圖的段落放寬
  - `Text.tsx`：段落裡有證據的圖片或錄影（含包著它的連結）時，`p` 加 `data-has-media`，`data-src` 照留。
  - 圖片之外的每一段連續內容包一個 `<span data-read="">`。圖片本身不包。
  - 被擋下的外部圖片不算。
  - 可觀察完成狀態：`Text.test.tsx` 看到有圖段落有 `data-has-media` 與 `data-read`，圖片沒有被包。沒有圖與只有外部圖的段落，輸出跟現在一樣。段落的文字內容不變。
  - _Requirements: 1.1, 3.1_
  - _Boundary: 文章寬度_

- [x] 2.3 錄影照比例縮
  - `ArticleVideo.tsx` 讀到尺寸後，多給 `--video-width` 與 `--video-ratio`。還沒讀到尺寸時不給。
  - 寬度規則裡錄影那一列要蓋過元素上寫死的寬。
  - 可觀察完成狀態：測試看到讀到尺寸後兩個變數都在，800 × 450 的錄影是 `800px` 與 16/9；讀到之前沒有。
  - _Requirements: 3.5, 3.6_
  - _Boundary: 文章寬度_

- [x] 2.4 目錄按鈕的留白
  - 在 `articleWidth.module.css` 加一條：`.reading-toc-float` 後面的每一個兄弟元素，右邊留 44px。
  - 現有的全域規則不動。
  - 可觀察完成狀態：`articleWidth.test.ts` 看到這一條。`readingTocCss.test.ts` 照樣通過。
  - _Requirements: 5.2_
  - _Boundary: 文章寬度_

- [x] 2.5 標註卡片不跑出欄外
  - 新增 `src/web/article-annotate/clampLeft.ts`：回 `0` 與 `hostWidth - width` 之間的值。欄比卡片窄回 `0`。
  - `AnnotatableText.tsx` 的卡片與「加標註」鈕用它。卡片寬用實際畫出來的寬，量不到用 340。
  - 手機版固定在底部的卡片不走這一條。
  - 可觀察完成狀態：`clampLeft.test.ts` 涵蓋靠右緣、靠左緣、欄比卡片窄三種。現有的標註測試通過。
  - 驗證站證據：以下各項的情境，沒有另外寫的都是「文章寬度：表格、程式碼、流程圖、圖片」。
  - 驗證站證據：1920 × 1080，`#/task/9785/body`。段落 680px。6 欄表格的檔名不斷成兩行。兩欄短字表格 680px。長句子表格每一格不超過 680px。清單裡的表格不超出清單。寬圖到整欄。全部靠左，頁面沒有橫向捲軸。
  - 驗證站證據：1920 × 1080，留言、風險說明、證據的「待確認」與「驗證紀錄」、規格文件、設計稿的 `notes.md` 各一張，寬表格都放寬。抽屜裡的任務內文套同一套寬度，沒有橫向捲軸。
  - 驗證站證據：1440 × 900。寬表格、長指令、大流程圖到整欄。比整欄寬的在自己那一塊裡左右捲，頁面不橫著捲。
  - 驗證站證據：1440 × 600，長圖高不超過 480px，比例跟原本一樣。
  - 驗證站證據：1440 × 500，情境「證據文章：分章、其他截圖與錄影、錄影封面」，`#/task/9784/verify`。按 ▶ 之前與之後，錄影高不超過 400px，寬高比是 16:9。
  - 驗證站證據：800 × 900，`#/task/9785/body`。中間欄不到 680px，全部照欄寬。
  - 驗證站證據：1920 × 1080，`#/task/9785/body` 捲一遍，目錄按鈕沒有蓋住任何表格、程式碼或圖。圖片與流程圖按放大鈕照樣開光箱。
  - 驗證站證據：1920 × 1080，`#/task/9785/verify`，在寬表格靠右的字上選字加標註。卡片整張在中間欄裡。
  - 驗證站證據：360 寬，`#/m/task/9785` 的內文與證據，跟合併前一樣。
  - 驗證站證據：規格頁與更新日誌的寬度跟合併前一樣。1920 × 1080，情境「慢頁讀取慢」，不加參數，開更新日誌一則已上線任務的「看規格」；更新日誌頁本身用情境「光箱：很多張的縮圖列，沒有標註」。
  - 驗證站證據：`#3063` 已經合併的話，打開一份設計稿的 README。灰底、貼在頂端的那兩條、放寬的表格三個都正常。
  - _Requirements: 3.7, 5.1, 5.3_
  - _Boundary: 文章寬度_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。它加的是展示版的情境，這一份加的是文章寬度的情境 | 不用等 |
