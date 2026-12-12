# 實作任務 — poll-open-only

- [x] 1. 伺服器只讀開著的
- [x] 1.1 來源層加開著的清單與單筆讀取
  - `src/server/source/types.ts` 的 `ReadSource` 加 `listOpenTasks`、`getTask`、`listOpenPullsLight`
  - `src/server/source/github.ts`：`state=open` 的任務清單（排掉 PR）、`GET /issues/{n}` 單筆（404 → deleted、轉址 → moved、編號是 PR → deleted）、`state=open` 的 PR 清單
  - `src/server/source/seed.ts`、`cached.ts`、`poll/overlay.ts` 實作或轉接同樣三個方法；`cached.ts` 的 `listOpenTasks` 同 `listTasks` 維護 `states` 並清掉開著任務的舊快取
  - 可觀察完成狀態：對 GitHub 的測試替身，`listOpenTasks` 只發 `state=open` 的請求；`getTask` 對 404、轉址、PR 編號、其他錯誤各得到 deleted、moved、deleted、例外；seed 與 overlay 的測試在「變了」「讀不到」下，新方法與舊方法一致
  - _偏離原計畫：design 11 第 2 點（開著的任務的 PR 已合併，開著的 PR 清單看不到它，站位會變）。照 design 建議，`lightRead` 對開著的任務時間線裡 cross-referenced、不在開著清單的 PR 補 `getPull`，以新的 `memo.pullByNumber` 暫存 5 分鐘；沒有 `listOpenPullsLight` 的來源（seed）讀全部 PR。_
  - _Requirements: 1.1, 1.3, 1.5_
  - _Boundary: 伺服器只讀開著的_
- [x] 1.2 `lightRead` 與 `/api/poll` 走新路，回 `gone`
  - `src/shared/model.ts`：`PollResponse` 加 `gone`，`gaps` 的 key 加 `"gone"`
  - `src/server/poll/light-read.ts` 多收 `open: number[]`，照 design 6.1 的流程：兩份清單失敗整輪失敗；消失的由小到大取前 20 筆各讀一次；失敗的進 `gaps` 不進 `gone`
  - `src/server/routes/poll.ts`：有 `open` 參數（可為空字串）才走新路，驗證成正整數、去重、最多 500 個；沒有參數仍讀全部（過渡）。通知路由直接呼叫 `lightRead`，不給 `open`，只讀開著的
  - 可觀察完成狀態：測試中，帶 `open` 時回應的 `tasks` 只含開著的；一筆關掉、一筆刪掉、一筆轉走各在 `gone` 得到 closed（帶瘦的任務）、deleted、moved；讀那一筆失敗時 `gone` 沒有它、`gaps` 有 `{ key: "gone" }`；開著的清單丟例外時回應是 502；`open` 有 30 個消失時這一輪只讀 20 個；沒帶 `open` 的請求回應與改動前相同；空的消失時 `gone` 是 `[]` 且沒有額外請求
  - 可觀察完成狀態：開著的任務每一筆的欄位與改動前的同一筆相同
  - 驗證：沒有可操作的畫面
  - _偏離原計畫：design 11 第 3 點。通知的「完成了」那一類來自已關的任務（`notify/derive.ts`），只讀開著的會少掉它，所以通知路由改呼叫過渡用的 `lightReadAll`（讀全部，行為與改動前相同），不呼叫新的 `lightRead`。`PollResponse.gone` 型別上選填（舊的回應沒有它），以免這一塊動到用戶端的測試。_
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.3, 2.5, 2.7_
  - _Boundary: 伺服器只讀開著的_

- [x] 2. 用戶端合併
- [x] 2.1 合併函式
  - 新增 `src/web/poll/mergePoll.ts`，規則照 design 6.2 的表
  - 可觀察完成狀態：`mergePoll.test.ts` 涵蓋：已關的留著；開著的蓋掉舊的；重新打開蓋掉已關；手上算開著而這一輪沒出現也不在 `gone` 的留著；`gone` 的 closed 換回舊版的 `line`、`body`、`label_events` 且狀態是已關；deleted 與 moved 從手上拿掉；手上完全沒有的編號出現在 `gone` 的 closed 時照瘦的加入
  - _Requirements: 1.2, 1.5, 2.1, 2.3, 2.4, 2.5_
  - _Boundary: 用戶端合併_
- [x] 2.2 `usePoll` 帶 `open` 並改用合併；拿掉過渡路徑
  - `src/web/poll/usePoll.ts`：請求帶 `open=` 手上算開著的編號（seed 模式的 `step`、`seed-script` 接在後面）；`parseBody` 白名單加 `"gone"`，沒有 `gone` 當空的；用 `mergePoll`
  - `src/web/notify/useGateWatch.ts` 跟著新的回應形狀
  - `src/server/routes/poll.ts`：沒有 `open` 參數等於空的，拿掉「讀全部」的過渡路徑
  - 可觀察完成狀態：`usePoll` 測試中，請求網址帶 `open=` 與開著的編號；同時只有一個請求（沿用既有測試）；一筆關掉後「已完成」的筆數加一且那一筆在已完成頁的清單裡；排隊任務的擋住者關掉後 `waitingOn` 結果與改動前相同；主任務已關時「是 #N 的子任務」仍有標題；路由測試中沒有 `open` 參數的請求不再讀全部清單
  - 驗證站證據：產線頁在預覽裡一筆任務關掉的那一輪，地圖底部「已完成」數字加一，其他任務沒有消失
  - _偏離原計畫：design 11 第 3 點。通知暫存（`NotifyCache`）原本由 `/api/poll` 餵，現在這一輪只有開著的，通知的「完成了」要已關的任務，所以 `/api/poll` 不再餵暫存，通知路由過期時自己讀全部（本來就有這條路）。_
  - _Requirements: 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 3.7_
  - _Boundary: 用戶端合併_

- [x] 3. 上限測試
- [x] 3.1 預算函式與夾具
  - `src/server/poll/budget.ts` 加開著的版本的預算函式：兩份清單，加每筆消失任務的讀取（單筆、時間線、它的 PR）；規格與開著的 PR 細節沿用既有函式
  - 測試夾具：496 筆任務（10 開著）、543 個 PR（2 開著），以及已關增到 2000 筆的版本
  - 可觀察完成狀態：預算函式有單元測試；夾具產生器對兩種大小各產出指定的開著與已關筆數
  - _Requirements: 3.1, 3.4_
  - _Boundary: 上限測試_
- [x] 3.2 三個上限與不隨歷史長
  - `src/server/poll/poll-budget.test.ts`、`poll-size.test.ts` 改成新的上限：請求數、回應 200 KB、暖的處理時間 2 秒；加 2000 筆的案例
  - 可觀察完成狀態：測試在夾具上通過；把 `lightRead` 暫時改回讀全部時，請求數與位元組的測試紅，且訊息印出實際數字與上限（處理時間只擋日後變慢，讀全部時不紅）；2000 筆案例的請求數與位元組與 496 筆相同；這些測試在 `npm test` 裡
  - _偏離原計畫：原寫「三個上限都紅」。已關任務的整理結果有暫存（`closedWrap`），暖的處理時間不隨歷史長，讀全部時也低於 2 秒，夾具上無法變紅。廠主 2026-12-12 選保留 2 秒上限、不要求它變紅（「1075照你推薦」）_
  - 驗證：沒有可操作的畫面
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_
  - _Boundary: 上限測試_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1050 load-slim-closed | 不是，只是改同一個檔案（`src/shared/model.ts`、`src/web/poll/mergeSlim.ts`）：它加 `Line.summary`，我加 `PollResponse.gone`；`mergeSlim.ts` 我不改，只呼叫 | 不用等 |
| #1052 relations-speed | 不是，只是改同一個檔案（`src/server/source/github.ts`）：它改 `getRelations`、`listTasks`、限流器，我加 `listOpenTasks`、`getTask`、`listOpenPullsLight` | 不用等 |
