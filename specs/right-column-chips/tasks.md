# 實作任務 — right-column-chips

- [x] 1. A. 說明資料與問號
- [x] 1.1 說明文字與問號元件
  - 新增 `src/web/task/railHelp.ts`：`RailHelpKey` 與 `RAIL_HELP`，五組文字逐字抄畫面稿 `HELP`
  - 新增 `src/web/task/HelpPop.tsx`：`HelpButton`、`HelpPop`；現在的值加 `data-now="true"`；不畫小標；說明框不用 `position: absolute`
  - 新增 `railHelp.test.ts`、`HelpPop.test.tsx`
  - 可觀察完成狀態：測試看得到五個 key 都有說明；值名與 `SEVERITY`、`HANDLING_NAME` 的名字一致；任何說明都不含「簡短說明」「可能的值」；`current` 為空時沒有任何一項有 `data-now`；`HelpButton` 的 `aria-expanded` 跟著 `open`。`npm test` 與 CI 全綠，`InfoRail` 還沒接上
  - _Requirements: 2.1, 2.2, 2.3, 2.6, 2.7_
  - _Boundary: A. 說明資料與問號_

- [x] 2. B. 這筆任務的列與 chip
- [x] 2.1 `task` 區改成 chip 列
  - 等級、類型、誰處理各一列；PR、CI、commit 各一列；值畫成 chip，欄位名固定寬度不換行
  - 五列（commit 除外）接上問號，一次只開一個，再點收起；說明框開在該列正下方
  - 沒有 PR 時，PR 那一列寫淡色「還沒有」，不畫 CI 與 commit
  - 保留 `data-info-toggle="queue"`，卡住的按鈕與合併佇列展開照現狀（C 再改樣式）
  - 更新 `InfoRail.test.tsx` 裡舊的純文字斷言；加請求預算的一條與 `styles.css` 的樣式斷言（`flex-wrap`、`nowrap`、沒有 `position: absolute`）
  - 可觀察完成狀態：測試看得到——每一列有 chip；等級寫一般、留意、重要、重大、「還沒分級」或「標籤互相矛盾」；類型沒有時寫「還沒分類」；PR 一列有編號連結與開著、已合併、已關掉其中一個 chip；CI 一列是通過、失敗、跑著、沒有其中一個；commit 七碼、沒有問號；沒有 PR 時沒有 CI 與 commit 列、沒有 PR 的那一列寫「還沒有」；點問號開、再點收、點另一個會收起前一個；渲染並點開五個問號時 `fetch` 為 0 次
  - 驗證站證據：右欄 300 px 與窄視窗抽屜 320 px 的截圖，各含值最長的情況（重大、親自決定、PR 開著、CI 失敗）
  - _偏離原計畫：設計寫 chip 用 `Chip.tsx`（要 icon），實際用不帶圖示的 `.chip` 純文字版，並在 `.info-facts` 範圍內覆寫成 inline-flex。`InfoRail` 新增選用的 `repo` 屬性（`TaskPage` 傳入），PR 編號才連得到 GitHub；沒傳時編號是純文字 chip。_
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.4, 2.5, 2.8, 3.1, 3.2, 3.3_
  - _Boundary: B. 這筆任務的列與 chip_

- [x] 3. C. 卡住與被擋住的提示
- [x] 3.1 欄位下面的兩種提示
  - PR 卡住：紅色左框、淡紅底，粗體寫原因，下面「看合併佇列的經過」，點了展開 `TrailBody`，沿用 `useQueueTrail` 與 `queueCache`
  - 被擋住：橘色左框、淡灰底，粗體「被 N 筆擋住」，一筆一列：編號加標題，標題一行加刪節號，完整標題在 `title`；找不到標題的只寫編號
  - 右欄只有這兩個提示用粗體，其他 chip、欄位名、說明都不粗（說明框裡現在的值那一項除外，那是 2.3 的要求）
  - 可觀察完成狀態：測試看得到——`prStuck` 為真時有提示、原因為粗體、展開前不發請求、展開後發一次；為假時沒有提示；`blockedBy` 有開著的任務時顯示「被 N 筆擋住」與每一筆的編號和標題；標題很長時元素有 `title` 且樣式是 `nowrap` 加 `ellipsis`；`blockedBy` 空時沒有提示
  - 驗證站證據：卡住加被擋住加長標題同時出現的 300 px 與 320 px 截圖
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_
  - _Boundary: C. 卡住與被擋住的提示_

## 跟別的規格重疊

| 編號 | 重疊的檔案 | 怎麼辦 |
|---|---|---|
| #2377 | `src/web/task/InfoRail.tsx`、`src/web/styles.css` | 加的不是同一個東西，不用等，不掛 blocked-by |
| #2379 | `src/web/task/InfoRail.tsx` | 同上 |
| #2380 | `src/web/task/InfoRail.tsx` | 同上 |
| #2381 | `src/web/task/InfoRail.tsx` | 同上 |
