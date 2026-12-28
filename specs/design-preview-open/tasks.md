# 實作任務 — design-preview-open

依序做：1 → 2 → 3。2 與 3 改同一支元件，不並行。

- [x] 1. 預覽內容

- [x] 1.1 補初始資料
  - 新增 `seed/design/open-demo/`：`README.md`、`mock.html`、`shot.svg`、`inner/long.md`。
  - `README.md` 至少三個畫面高。裡面有標題、行內程式碼、程式碼區塊、6 欄表格、引用。
  - `inner/long.md` 至少兩個畫面高。
  - 新增 `seed/issues/9116.json`，已關，形狀照 `#9113`。「廠主附的設計稿」依序列：`docs/design/open-demo/`、`docs/design/seed-demo/`、單一檔案 `docs/design/open-demo/inner/long.md`。
  - `#9116` 的內文至少三個標題，長到可以捲。
  - 新增 `seed/issues/9117.json`，已關。第一個資料夾是 `docs/design/seed-fail/folder/`。內文寫一次 `#9116`。
  - `#9113` 不改。
  - `scripts/seed-verify.test.mjs` 把已關任務的編號寫死。「沒有子單的主單」與「只有一筆的脈絡」兩列補上 `#9116`、`#9117`。design 第 5 節沒列這一支。其他測試有同樣寫死的清單也一起補，不放寬任何檢查。
  - 可觀察完成狀態：`npm run seed:verify` 與 `npm test` 通過。測試看到 `#9116` 的三個路徑與順序，`#9117` 的第一個路徑是 `docs/design/seed-fail/folder/`。
  - _Requirements: 1.4, 1.6, 3.2_
  - _Boundary: 預覽內容_

- [x] 1.2 登記預覽情境
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加一條。其他條不改。
  - `name`：`設計稿預設打開`。
  - `how`：seed 模式。任務內文 `#/task/9116/body`（手機開 `#/m/task/9116`，點「內文」）：有 `README.md` 的資料夾、第二個資料夾、單一檔案、內層資料夾、長文件。`#/task/9117/body`：第一個資料夾讀取失敗，按內文的 `#9116` 開抽屜。`#/task/9113/body`：第一個資料夾沒有 `README.md`。
  - `from`：`specs/design-preview-open/`。
  - 可觀察完成狀態：`contract.json` 讀得出這一條，`npm test` 通過。
  - 驗證站證據：情境「設計稿預設打開」。`#/task/9116/body` 的設計稿區有三列，展開看得到 `README.md`、網頁、圖片與 `inner/long.md`。`#/task/9117/body` 展開第一個資料夾寫「讀取失敗」與「重試」。
  - _Requirements: 1.4, 1.6, 3.2_
  - _Boundary: 預覽內容_

- [x] 2. 打開與點擊

- [x] 2.1 自動打開第一個資料夾與 README
  - 照 `design.md` 6.2「哪一列自動打開」的兩張表。
  - `README.md` 只認自動打開的資料夾第一層、檔名完全相同的那一個。
  - 原稿在 `docs/design/design-preview-open/`，效力是必須遵循。
  - 自動打開的讀取不登記「這一欄還在讀」。
  - `DesignPreview.test.tsx` 現有「沒點時 0 次讀取」那一類測試，照 `design.md` 第 9 節的請求預算改。
  - 可觀察完成狀態：`DesignPreview.test.tsx` 看到：第一個資料夾與 `README.md` 打開，其他檔案、其他資料夾、內層資料夾收著；沒有 `README.md` 時只列檔案；單一檔案收著；前面排著單一檔案時照樣打開第一個資料夾；讀取中、讀取失敗、尚未合併照舊；按「重試」讀到清單後 `README.md` 打開。3 個資料夾列掛上時剛好 1 次列清單加 1 次讀檔，重畫不增加。
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 3.1, 3.2, 3.3, 3.4, 3.5, 7.1_
  - _Boundary: 打開與點擊_

- [x] 2.2 記住收起來的路徑
  - 新增 `src/web/task/design/designClosed.ts`，照 `design.md` 6.2「記住收起的路徑」。
  - `TaskPage.tsx` 的 `TaskPageBody` 與 `MobileTask.tsx` 的 `TaskBody` 提供記錄。
  - 可觀察完成狀態：`DesignPreview.test.tsx` 看到：收起後卸掉再掛（同一份記錄）不打開，也 0 次讀取；換一份記錄又打開；再打開過的那一列照常自動打開。
  - _Requirements: 2.1, 2.2, 2.3, 1.8_
  - _Boundary: 打開與點擊_

- [x] 2.3 整條能點
  - 照 `design.md` 6.2「整條能點」那張表。
  - 高度用 `--head-h`：電腦 38px；寬 600px 以下與手機外殼裡 44px。
  - 可觀察完成狀態：`DesignPreview.test.tsx` 看到：按那一條的路徑字與標籤都能開收；`aria-label` 帶那一列顯示的字；不能預覽的與連結照舊；樣式檔有 `--head-h` 的兩個值。`npm test`、`npm run build`、`npm run check:css-dup` 通過。
  - 驗證站證據：情境「設計稿預設打開」，1920 × 1080。`#/task/9116/body` 進頁面就打開資料夾與 `README.md`，其他收著。點那一條的空白處收起 `README.md`，換到別一步再回內文，還是收著。回首頁再進來，又打開。
  - 驗證站證據：同一情境，`#/task/9113/body` 只列檔案。`#/task/9117/body` 寫「讀取失敗」與「重試」，任務內文照常。
  - 驗證站證據：同一情境，360 寬，`#/m/task/9116` 的內文。進頁面就打開，整條能點，整頁不左右捲。
  - _Requirements: 6.1, 6.3, 6.4, 7.1_
  - _Boundary: 打開與點擊_

- [x] 3. 灰底與貼在頂端

- [x] 3.1 打開後的內容是灰底
  - 照 `design.md` 6.3「灰底」的兩張表。顏色全部用 Mantine 的變數。
  - 照原稿 `docs/design/design-preview-open/` 的 `README.md`、`mock.html`、`light.png`、`dark.png`、`360.png`。
  - 可觀察完成狀態：`DesignPreview.test.tsx` 看到只有內容畫出來才掛灰底的 class，讀取中、讀取失敗、尚未合併、沒有設計稿預覽、檔案那一條與資料夾都不掛。`designPreviewCss.test.ts` 看到底色、兩種寬度的留白、程式碼底色、灰色小字與深色框線的規則。
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_
  - _Boundary: 灰底與貼在頂端_

- [x] 3.2 資料夾與檔案那一條貼在頂端
  - 照 `design.md` 6.3「貼在頂端」那張表與「目錄按鈕」。
  - 抽屜裡的 `--sticky-base` 是 `-12px`。偏移量在真瀏覽器量過：那一條貼在標頭正下方，上面不露出捲過的內容。
  - 灰底裡的標題加 `scroll-margin-top`。
  - `articleWidth.module.css` 已經在預設分支、44px 的留白涵蓋到這一區的話，不另寫。
  - 可觀察完成狀態：`designPreviewCss.test.ts` 看到 `isolation`、`top`、`z-index`、固定高度、不透的底色、`scroll-margin-top` 與 44px 留白的規則（留白寫在哪一支都算）。
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.9, 5.10, 6.2_
  - _Boundary: 灰底與貼在頂端_

- [x] 3.3 收合貼住的列
  - 新增 `src/web/task/design/collapseStuck.ts`，照 `design.md` 6.3「收合貼住的列」。
  - 可觀察完成狀態：`collapseStuck.test.ts` 用寫死的位置看到：貼住時捲動「列的上緣減 `line`」；沒貼住時不捲；捲動的那一層是內層容器與整個視窗兩種都對。
  - _Requirements: 5.7, 5.8_
  - _Boundary: 灰底與貼在頂端_
  - _偏離原計畫：只捲「列的上緣減 `line`」不夠。設計稿區在內文最下面，收合之後頁面變短，瀏覽器卡在最底，那一條掉到畫面中下方（在預覽量到 38px 變 818px）。改成捲不到時把設計稿區的最低高度撐高差的那一截再捲；`.section` 加 `display: flow-root`。代價是收合後設計稿區下面可能多一段空白，再打開內容就填掉。_

- [x] 3.4 手機版貼得住
  - 照 `design.md` 6.3「手機外殼」那張表，改 `src/web/mobile/mobile.css`。原本的 `.m-shell` 規則不改。
  - `design.md` 這一段是照 CSS 規則推的，沒有量過。在真瀏覽器量一次。
  - PR 內文的「給其他任務」那一節：開 PR 時 #3068 的放寬還沒合併的話，寫「#3068 驗證時要在 `#/task/9116/body` 的 `README.md` 一起看灰底、貼住的兩條、放寬的表格」。
  - 可觀察完成狀態：`designPreviewCss.test.ts` 看到手機外殼那三條規則，只選到有設計稿區的 `.m-shell`。`npm test`、`npm run build`、`npm run check:css-dup` 通過。
  - 驗證站證據：情境「設計稿預設打開」，1920 × 1080，亮色與深色。`#/task/9116/body` 的文件、圖片、網頁都是灰底，檔案那幾列沒有。表格、程式碼、檔名、灰色小字看得清楚。
  - 驗證站證據：同一情境，捲到 `README.md` 一半，兩條貼住；按收合，那一條留在原位，下一個檔案緊接在下面，點得到。展開內層資料夾，疊三條。捲過尾端跟著離開。
  - 驗證站證據：同一情境，目錄按鈕與決定列不蓋住貼住的列，也沒有被蓋住。按目錄跳到的標題看得到。
  - 驗證站證據：同一情境，360 寬，`#/m/task/9116` 的內文。貼得住，整頁不左右捲，頂端那一條與底部分頁列照舊。
  - 驗證站證據：同一情境，`#/task/9117/body` 按內文的 `#9116`。抽屜裡那一條貼在抽屜標頭正下方。
  - 驗證站證據：#3068 的放寬已經在預設分支的話，`#/task/9116/body` 的 `README.md` 灰底、貼住的兩條、放寬的表格三個都正常。
  - _Requirements: 5.11, 7.1, 7.2, 8.1_
  - _Boundary: 灰底與貼在頂端_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3068 article-wide-blocks | 目錄按鈕的 44px 是同一件事：它讓按鈕後面的每一個元素留白，設計稿區也在內。其他只是改同一個檔案 | 不用等。兩邊數值一樣，疊起來不加倍。它先合併的話，這一筆不另寫那一條 |
| #1049 showcase-preview | 不是，只是改同一個檔案 | 不用等 |
| #3061 station-drawer-card | 不是，只是改同一個檔案 | 不用等 |
| #3071 spec-criteria-table | 不是，只是改同一個檔案 | 不用等 |
| #3076 task-split-order | 不是，只是改同一個檔案 | 不用等 |
| #3079 drawer-run-position | 不是，只是改同一個檔案 | 不用等 |
