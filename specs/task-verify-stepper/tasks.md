# 實作任務 — task-verify-stepper

- [x] 1. A. 驗證站歷史
- [x] 1.1 驗證站的輪與步驟推導
  - 新增 `src/web/task/stations/verifySteps.ts`：`verifySteps(task, rows, settings?, parent?)` 回 `{ rounds }`，型別 `VerifyStep`、`VerifyRound` 放在同一支。
  - 切輪、步驟何時有、狀態，照 design 6.1 的兩張表。
  - 「決定」的判法沿用審查站的 `effective(...).cells[...]`；驗證那一格的 id 用 `VERIFY_GATE`（B 才加常數，這一塊先在 `verifySteps.ts` 內用字串 `"verify"`，B 換成常數）。
  - 新增 `src/web/task/stations/verifySteps.test.ts`，涵蓋 design 第 9 節單元那一列的每一種情況。
  - 不接上畫面，不改任何既有檔案。
  - 可觀察完成狀態：`verifySteps.test.ts` 通過，且測試裡有這幾種輸入各一個案例：#2470 形狀（兩份證據，排出第 1 輪與第 2 輪，各自帶自己的 commit）、只有一輪、最後一輪還沒有證據、正在跑、停在驗證關卡（最後一步是 `current` 的「決定」）、自動過而沒有決定紀錄（沒有「決定」）、有決定紀錄（有 `done` 的「決定」）、兩個 PR 的輪合在一起照 `evidence.at` 排、沒有任何輪也沒有輪列（`rounds` 是空陣列）；`npm test` 的 CI 檢查全綠，畫面行為與合併前相同。
  - _Requirements: 1.1, 1.3, 1.5, 2.3_
  - _Boundary: A. 驗證站歷史_

- [x] 2. B. 驗證站接上
- [x] 2.1 重寫驗證站中欄與決定步驟
  - `src/shared/effective.ts` 加 `VERIFY_GATE = "verify"`，只加常數；`verifySteps.ts` 改用它。
  - 新增 `src/web/task/stations/DoneRun.tsx`，從 `Review.tsx` 抽出做完的執行紀錄；`Review.tsx` 改引用它，行為不變。
  - 重寫 `src/web/task/stations/Verify.tsx`：外層 `station-panel-body verify-scene` 與 `data-station-panel="verify"`，裡面用 `Stepper` 與 `verifySteps`；四種步驟內容與圖示照 design 6.2 的表；不新增 API 欄位。
  - 證據步驟：一行 `PrLine`（PR 編號、驗證的版本、看 diff），下面縮圖列，再下面全文；最後一輪用 `VerifyThumbs` 與 `AnnotatableText`，以前的輪縮圖列位置寫「檔案沒有留下來」且不請求證據清單，全文用 `Text`。
  - 新增 `src/web/task/stations/VerifyDecide.tsx`：已決定寫誰決定了什麼；停在關卡時照 `ActionDock` 驗證關卡那一段搬進來（退回原因框、`Merge`、`DockStepBack`、沒有證據的 PR 寫「PR #N：沒有證據，不能合併」、沒有開著的 PR 寫「沒有開著的 PR」），送出的路徑與 body 不變。
  - `src/web/task/ActionDock.tsx` 把驗證關卡那一段抽出共用，行為不變；`src/web/task/TaskPage.tsx` 驗證站不再放底部列，其他站照舊。
  - 檢查 `stationEmpty.ts`、`MobileStepper.tsx`，不改版面；跟著改 `src/web/task/stations.test.tsx`、`stationSwitch.test.tsx`。
  - 元件測試與請求預算測試照 design 第 9 節：沒有 `current` 的執行紀錄步驟時，一段時間內打紀錄路由 0 次；證據清單一個 PR 最多 1 次；超過寫死的上限就紅。
  - 可觀察完成狀態：元件測試通過，且看得到這幾件事：#2470 形狀兩輪都標輪數，只有最後一輪的「決定」展開；證據展開依序是一行 PR 編號、版本、看 diff，接著縮圖列，接著全文；舊輪縮圖列位置寫「檔案沒有留下來」且測試裡對證據清單路由的請求數為 0；停在看證據後合併時展開「決定」有退回原因框、合併、退回，沒有證據的 PR 寫不能合併；合併送的路徑與退回送 `/api/tasks/<編號>/step-back` 的路徑與 body 跟改動前的測試斷言相同；審查站與其他站的中欄測試不用改斷言；`npm test` 與 `checks.json` 裡 `red_blocks_merge: true` 的檢查全綠。
  - 驗證站證據：用 2.2 補的案例，電腦版與手機版各錄一次。兩輪案例展開證據與決定（舊輪縮圖列位置寫「檔案沒有留下來」），停在看證據後合併的案例展開「決定」看到退回原因框與兩顆按鈕。
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2_
  - _Boundary: B. 驗證站接上_
- [x] 2.2 初始資料補驗證站案例
  - _偏離原計畫：「派工退回的決定」在 `decider.ts` 只認第一行以「派工：autopilot 」開頭的留言，所以第 1 輪的退回也寫成那個開頭（「派工：autopilot 退回實作：…」）。另外新增的停在關卡任務會讓「等廠主」的清單多一筆，所以 `routes.tasks.test.ts`、`seed-verify.test.mjs`、`seed/poll/clear.json` 各加了這一筆。_
  - `seed/issues.json` 補：驗證站有兩輪（兩份證據）的任務，其中第 1 輪有派工退回的決定、第 2 輪有 autopilot 排進合併佇列的決定；一筆停在看證據後合併的任務，其中一個開著的 PR 有證據、一個沒有證據。
  - `scripts/seed-verify.mjs` 的檢查涵蓋這兩種情況。
  - 這兩筆案例用 2.1 的畫面才錄得到，所以 2.1 與 2.2 在同一塊：實作站先補初始資料、再改畫面。
  - 可觀察完成狀態：`scripts/seed-verify.mjs` 通過，輸出列出這兩種任務各一筆；`seed/issues.json` 裡兩輪的那筆有兩份證據與兩則驗證的決定紀錄，停在關卡的那筆 `place.box` 是 `驗證關卡`，且有一個 PR 沒有證據。
  - _Requirements: 1.1, 1.3, 2.3, 2.4_
  - _Boundary: B. 驗證站接上_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| `task-stepper-review`（#2491） | 不是。這一份從 `Review.tsx` 抽出 `DoneRun`，另外 `TaskPage.tsx`、`ActionDock.tsx` 各動驗證站的段落 | 不用等 |
| `middle-stepper`（#2486，已合併） | 不是。用它的 `Stepper`，不加同名的東西 | 不用等 |
| #2489、#2490、#2493 | 各自加自己的步驟推導與元件，不碰 `Verify.tsx` | 不用等 |
