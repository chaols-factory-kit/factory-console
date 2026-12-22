# 實作任務 — task-right-decisions

順序：A 先，B 在 A 之後。每一塊合併之後 CI 都是綠的：A 只多一塊中欄，右欄照舊；B 在 A 的定位上接右欄。

初始資料：`scripts/seed-verify.mjs` 已經有帶 `decisions` 的任務，預覽起得出有決定的畫面，不用另外排初始資料那一塊。

- [x] 1. 中欄「決定過的」
- [x] 1.1 共用函式與表
  - 新增 `src/web/task/decisionKey.ts`：`decisionKey(task, d)` 回傳 `d` 在 `task.decisions` 的位置組成的字串（`d-<n>`）
  - `src/web/task/decisionLine.ts` 匯出 `STATION`、`ACTION`、`WHO` 三張表；`decisionLine` 的輸出不變
  - 可觀察完成狀態：`decisionKey` 的測試證明同一時間的兩筆決定得到不同的 key；`decisionLine` 既有測試不改就過；`task.decisions` 是 `undefined` 時不丟錯
  - _Requirements: 3.5_
  - _Boundary: 1. 中欄「決定過的」_
- [x] 1.2 `DecidedBlock` 並掛進各站
  - 新增 `src/web/task/stations/DecidedBlock.tsx`，用 `decisionsFor(task, station)`；沒有決定回 `null`
  - 每一筆寫誰決定（判不出來不寫「你」「自動」）、時間、`result` 全文，外層帶 `data-decision-key`
  - `src/web/task/TaskPage.tsx` 的 `Panel`：各站的內容之後、`ActionDock` 之前放它；子任務站與分辨、實作、上線站同樣
  - `src/web/styles.css` 加 `.decided-*` 樣式與 `data-flash` 的淡出 animation
  - 可觀察完成狀態：有一筆規格站決定的任務，開規格站，中欄出現標題「決定過的」與那一筆全文；沒有決定的站 DOM 裡找不到「決定過的」；在任一站，`DecidedBlock` 的節點排在 `ActionDock` 的節點之前、站內容之後；各站既有測試不改就過
  - 驗證站證據：預覽裡開有決定的任務，錄到中欄「決定過的」在站內容之後、按鈕之前
  - _偏離原計畫：「子任務站」只掛在 `Panel` 的按子任務分組那一支；`selected === "subtasks"` 那一支不是站的面板，沒有掛。「在任一站 DecidedBlock 排在 ActionDock 之前」的 DOM 順序沒有單獨寫整合測試，由各站的 JSX 順序保證。_
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_
  - _Boundary: 1. 中欄「決定過的」_

- [ ] 2. 右欄決定列與跳轉
- [ ] 2.1 `DecisionRow` 與右欄決定區
  - 新增 `src/web/task/DecisionRow.tsx`：整列一個 `<a href>`；第一行站名 chip（`Chip` 加 `BoxIcon`）、誰決定與動作、時間靠右；第二行 `result`，兩行刪節號，`title` 放全文
  - `src/web/task/InfoRail.tsx` 的決定區改用它；沒有決定寫淡色「沒有決定」；不設高度上限與捲軸；標題不帶問號；不用粗體
  - `src/web/styles.css` 加 `.decision-row*`：站名 chip 與時間 `white-space: nowrap`、時間等寬數字、第二行 `line-clamp: 2` 與 `overflow-wrap: anywhere`
  - 可觀察完成狀態：測試渲染自動、親自、判不出三種決定，各一列、各兩行；判不出的第一行沒有「你」「自動」；每一列的 `href` 對到那一站；`title` 等於 `result` 全文；樣式檔字串含上述 `nowrap`、`line-clamp`、`overflow-wrap: anywhere`，決定區沒有 `max-height`、`overflow-y`
  - 驗證站證據：右欄 300 px 與窄視窗抽屜 320 px 的截圖，各含最長的情況（很長的中文、英文、網址；站名加時間都最長），沒有撐出右欄、中文沒有擠成一字一行
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.3, 2.4, 4.1, 4.2, 4.3_
  - _Boundary: 2. 右欄決定列與跳轉_
- [ ] 2.2 點了換站並捲到那一筆
  - `src/web/task/TaskPage.tsx` 的 `TaskPageBody` 加 `jump` 狀態與 effect，把 `onJump` 經 `InfoRail` 傳給 `DecisionRow`
  - 找到 `[data-decision-key]` 就 `scrollIntoView` 並加 `data-flash`；找不到而且已經在那一站就清掉 `jump`；站不存在時不丟錯
  - 可觀察完成狀態：整合測試點右欄一筆審查站的決定，網址變成 `#/task/<編號>/review`、中欄出現那一筆且帶 `data-flash`、`scrollIntoView` 被呼叫一次；點一筆指到不存在的站，畫面留在原站、沒有錯誤；請求預算測試證明點擊前後 fetch 次數相同
  - 驗證站證據：預覽裡點右欄一筆決定，錄到換站並捲到那一筆、短暫標示
  - _Requirements: 2.1, 2.2, 2.5_
  - _Boundary: 2. 右欄決定列與跳轉_

## 跟別的規格重疊

| 編號 | 怎麼辦 |
|---|---|
| #2377、#2378、#2379、#2381 | 都改 `InfoRail.tsx` 或 `styles.css`，各自改右欄別的區，加的不是同一個東西。不用等，不掛 blocked-by |
