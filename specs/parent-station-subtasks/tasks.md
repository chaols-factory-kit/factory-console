# 實作任務 — parent-station-subtasks

- [ ] 1. 清單資料
- [ ] 1.1 標題拆塊號
  - 改 `src/shared/subtask.ts`：新增 `splitBlockTitle`，用現有的 `PREFIX` 那一條規則；`subtaskView` 改用它，輸出不變
  - 可觀察完成狀態：單元測試涵蓋全形冒號、半形冒號、沒有「第 K 塊」前綴（`block` 是 `null`、`name` 是原標題）、去掉前綴之後是空的（`name` 是原標題）；`subtaskView` 既有測試照樣綠。沒有畫面，驗證：沒有可操作的畫面
  - _Requirements: 2.7, 2.8_
  - _Boundary: 清單資料_
- [ ] 1.2 子任務算成一列一列
  - 新增 `src/web/task/subtaskRows.ts`：`subtaskRows(children, tasks, relations, now)`，輸出 `loading`、`failed`、`empty`、`rows` 四種，規則照 `design.md` 6.2
  - 可觀察完成狀態：單元測試涵蓋塊號由小到大、沒有塊號排在後面、`missing` 排在最後、關係在讀時是 `loading`、讀取失敗與 `no-credential` 是 `failed` 並帶原因、`children` 零筆是 `empty`、擋住的那一筆開著時是 `waiting-prev`、擋住的那一筆已關時不是、這個子任務的關係沒讀到時不寫 `waiting-prev`、已關的是 `shipped` 且 `since` 是 `closed_at`、`shipped` 與 `total` 的計數、`since` 是 `null` 時畫面文字寫「時間不明」。沒有畫面，驗證：沒有可操作的畫面
  - _Requirements: 2.1, 2.2, 2.4, 2.5, 2.6, 2.9, 3.1, 3.2, 3.3, 3.4, 4.1_
  - _Boundary: 清單資料_

- [ ] 2. 清單畫面與三站可點
- [ ] 2.1 左欄三站可點
  - 改 `src/shared/task-stations.ts`：`StationState` 加 `byChildren`，只在主任務的實作、審查、驗證為真；`reason` 不動
  - 改 `src/web/task/steps.ts`：`clickable` 認 `byChildren`
  - 可觀察完成狀態：單元測試看到主任務三站的 `selectable` 為真、說明文字仍是「子任務 N／M，K 個在跑」、全部上線時仍是走過；非主任務的三站狀態與可不可以點跟改之前一模一樣；規格、分辨、上線三站對主任務不變
  - _Requirements: 1.1, 1.3, 1.4, 1.5_
  - _Boundary: 清單畫面與三站可點_
- [ ] 2.2 清單元件與接線
  - 新增 `src/web/task/SubtaskList.tsx`；改 `src/web/task/TaskPage.tsx` 的 `Panel`：主任務的三站畫 `SubtaskList`，取代 `Implement`、`Review`、`Verify`，等你決定的按鈕照舊
  - 改任務頁的樣式檔：清單的列。「等前一塊」「已上線」用文字寫，不只靠顏色
  - 可觀察完成狀態：元件測試看到三站畫出同一份內容與順序、一列有標題、編號、第幾塊、站或已上線、時間、每一列是指到 `#/task/<編號>` 的連結、標題旁有「已上線 N／M」、四種讀取狀態各寫一句、`missing` 的那一列寫編號與「讀不到」、非主任務不畫清單；請求預算測試：主任務換實作、審查、驗證三站，`fetch` 次數是 0，`/api/poll` 仍只有一個；`src/web/mobile/` 沒有出現在變更裡。驗證站證據：主任務點實作、審查、驗證三站看到同一份清單，含已上線、在跑、等前一塊各一列；沒有子任務與還在讀的樣子
  - _Requirements: 1.2, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.9, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3_
  - _Boundary: 清單畫面與三站可點_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1747 | 不是，只是改同一個檔案（`TaskPage.tsx`） | 不用等 |
| #1748 | 不是，只是改同一個檔案 | 不用等 |
| #1749 | 不是，只是改同一個檔案，同一個 `Panel`。後合併的一邊可能要解衝突 | 不用等 |
