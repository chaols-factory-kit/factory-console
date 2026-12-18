# 實作任務 — task-detail-speed

- [ ] 1. A. 規格檔同時讀
- [ ] 1.1 規格檔內容改成同時發
  - 在 `src/server/source/github.ts`，`listSpecFiles`、`listSpecFilesLight`、`overlaySpecBranches` 讀內容的那一段改成同時發，每個請求走 `limited`
  - 輸出順序與列表順序相同；同一個 sha 同一輪只讀一次；任何一個失敗整個 reject；`listSpecFiles` 的 `onProgress` 先 `(0, 總數)` 再單調增加到 `(總數, 總數)`
  - 在 `src/server/source/github.test.ts` 補固定延遲、順序、重複 sha、失敗的測試（設計的 T4、T5、T6）
  - 可觀察完成狀態：用每個請求固定延遲的假 octokit，列出 100 個檔時 `listSpecFiles` 與 `listSpecFilesLight` 的內容請求同時在飛的最大值大於 1 且不超過 50；總時間與列出 10 個檔時相差不超過兩個延遲；輸出與一個一個讀逐項相等；第 k 個失敗時 reject；沒有要讀的檔時不發內容請求
  - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - _Boundary: A. 規格檔同時讀_

- [x] 2. B. 單筆任務讀法
- [x] 2.1 `/api/tasks/:number` 改用 `getTask`
  - 在 `src/server/routes/read.ts`，這一條路由同時發 `getTask(number)`、`listPulls()`、`listSpecFiles()`，不再叫 `listTasks`
  - `deleted` 與 `moved` 回 404「找不到」；例外回 502；找到之後的步驟照舊
  - 在 `src/server/routes/read.test.ts` 把這一條路由既有的請求計數斷言換成新的（`listTasks` 為 0、`getTask` 為 1）
  - 可觀察完成狀態：打 `/api/tasks/:number` 時假來源的 `listTasks` 被叫 0 次、`getTask` 被叫 1 次；`getTask` 回 `deleted` 或 `moved` 時回 404；丟例外時回 502；其他路由（`/api/tasks`、`/queue`、`/pull-detail`）的測試不變且仍綠
  - _Requirements: 1.1, 1.2, 1.3_
  - _Boundary: B. 單筆任務讀法_
  - _偏離原計畫：另外三支測試（`routes.tasks.test.ts`、`routes/queue.test.ts`、`routes/read.queue.test.ts`）的假來源只給 `listTasks`，打這條路由會變 404，所以各補一個回 found 的 `getTask`。`read.test.ts` 原本沒有這條路由的計數斷言，改成新增。_

- [ ] 3. C. 速度與請求預算測試
- [ ] 3.1 路由請求預算與一致性測試
  - 新增 `src/server/routes/task-detail-budget.test.ts`：計數的假來源，寫死上限 `listTasks` 0、`getTask`、`listSpecFiles`、`listPulls`、`getTimeline`、`getMergeQueue` 各不超過 1（T1）
  - 同檔：`deleted`、`moved` 回 404，例外回 502（T2）；同一筆任務用清單版與單筆版組出的 `Task` 逐欄相等（T3）
  - 在 `src/server/routes/read.test.ts` 補：已合併 PR 的 `updated_at` 沒變時第二次讀不重讀它的細節；開著的 PR 與開著任務的時間軸每次都讀；兩個開著的 PR 的細節同時讀、總時間小於兩個延遲（T7、T8）
  - 可觀察完成狀態：`npm test` 跑得到這些測試；把 B 還原成 `listTasks`、或把上限改小一個，T1 變紅；T3 在兩種讀法欄位不同時變紅
  - _Requirements: 1.4, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2_
  - _Boundary: C. 速度與請求預算測試_
- 驗證站證據：沒有可操作的畫面，證據指向測試。5 秒以內的目標（Requirement 4 第 3 條）預覽量不到，由廠主在自己的機器上量

## 跟別的規格重疊

`push-spec.sh` 若印出重疊的規格，在這裡一個編號一列。
