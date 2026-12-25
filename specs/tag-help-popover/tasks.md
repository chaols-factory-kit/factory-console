# 實作任務 — tag-help-popover

- [ ] 1. A. 說明內容與視窗元件
- [ ] 1.1 新增五組說明文字
  - 新增 `src/web/task/tagHelp.ts` 與 `tagHelp.test.ts`：`TagHelpKey`、`TAG_HELP`
  - 文字逐字抄 `docs/design/triage-tags/README.md` 的「內容」，沒有小標；等級的 `side` 是標籤右邊的淡色字
  - 可觀察完成狀態：測試把原稿五組文字寫成預期值，逐字相同；值名與 `SEVERITY`、`HANDLING_NAME`、`kindName` 一致；每一句不超過 15 個全形字
  - _Requirements: 4.3, 4.4_
  - _Boundary: A. 說明內容與視窗元件_
- [ ] 1.2 新增標籤按鈕與視窗元件
  - 新增 `src/web/task/TagHelp.tsx` 與 `TagHelp.test.tsx`：`tag-trigger` 按鈕（含 `Expanded` 箭頭、`aria-*`）、`tag-help-pop` 視窗、`data-now`、往上開、Esc、點外面、卸載拆監聽
  - 在 `src/web/styles.css` 加 `.tag-trigger`、`.tag-help-pop` 的規則，值照設計第 6 節的樣式表；不寫 `transition`、`animation`
  - 新增 `src/web/task/tagHelpStyle.test.ts`
  - 不動舊檔：`HelpPop.tsx`、`railHelp.ts`、`.rail-q`、`.rail-pop` 照舊在
  - 可觀察完成狀態：測試看得到：點標籤開、再點關、Esc 關且焦點回按鈕、點外面關、Enter 與空白鍵能開；`current` 對上的項目有 `data-now`，空的一項都沒有；下方放不下時視窗有 `data-flip="up"`；關掉後 `document` 監聽拆乾淨；全程沒有 `fetch`；樣式表上的陰影、底色、外框、圓角、`top` 4px、內距、字大小、行高、`position: absolute`、`left: 0`、`right: 0`、`white-space: nowrap` 與設計一致，沒有動畫
  - 量到的實際數字、三種寬度不超出，是驗證站證據項目，見子任務 2
  - _Requirements: 1.2, 1.3, 2.1, 2.2, 2.3, 2.5, 2.6, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_
  - _Boundary: A. 說明內容與視窗元件_

- [ ] 2. B. 右欄接上並拿掉問號
- [ ] 2.1 五列改用 TagHelp，刪掉問號
  - 改 `src/web/task/InfoRail.tsx`：`FactRow` 去掉 `helpKey` 與問號；等級、類型、誰處理第一個標籤、PR 狀態、CI 用 `TagHelp` 包；PR 編號連結與停下原因放在外面；沒有 PR 只畫「還沒有」；狀態改用 `TagHelpKey`
  - 刪 `HelpPop.tsx`、`HelpPop.test.tsx`、`railHelp.ts`、`railHelp.test.ts`，刪 `.rail-q`、`.rail-pop` 的樣式，改 `railChipsStyle.test.ts` 與 `InfoRail.test.tsx`
  - 可觀察完成狀態：`InfoRail` 測試看得到：沒有問號；五個標籤各有按鈕；點另一個標籤時前一個關掉，一次只開一個；PR 編號是連結且不在按鈕裡；沒有 PR 時那一列沒有按鈕；沒分級、沒分類的標籤也有按鈕且 `current` 為空；誰處理的停下原因不在按鈕裡；中欄的標籤沒有按鈕
  - 驗證站證據：用情境「任務頁右欄：點標籤開說明視窗」（見 2.2）。1280 亮色與深色、390 與 320 抽屜寬度，五個視窗都打開拍，跟 `docs/design/triage-tags/shots/` 並排，並附量到的陰影、底色、外框、圓角、距離、字大小，以及不超出右欄、沒有橫向捲軸、說明不折行
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 3.1, 4.6, 4.7_
  - _Boundary: B. 右欄接上並拿掉問號_
- [ ] 2.2 登記預覽情境
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加一條：`name` 寫「任務頁右欄：點標籤開說明視窗」，`how` 寫開 #9730 到 #9734 其中哪一筆與一筆有 PR 的任務、點哪幾個標籤、1280 與抽屜寬度怎麼量，`from` 寫 `specs/tag-help-popover/`
  - 可觀察完成狀態：`contract.json` 的 `preview.scenarios` 有那一條，三個欄位都有值，名字與 2.1 的證據項目一致
  - _Requirements: 4.7_
  - _Boundary: B. 右欄接上並拿掉問號_

## 跟別的規格重疊

與 #1049、#2670、#2737、#2774 只是改同一個檔案（`.factory/contract.json`、`src/web/styles.css`），加的不是同一個東西，不用等。
