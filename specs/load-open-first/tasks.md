# 實作任務 — load-open-first

- [x] 1. 增量任務清單
- [x] 1.1 讀取來源加 `listTasksSince`
  - `types.ts` 的 `ReadSource` 加選用的 `listTasksSince(since)`；`github.ts` 實作：讀 `issues?state=closed&since=<since>`，濾掉 PR，轉成 `IssueRef`
  - 可觀察完成狀態：`github.test.ts` 顯示請求帶 `state=closed` 與 `since`，回應裡的 PR 被濾掉；沒有任何一筆時回空清單
  - _Requirements: 1.1_
  - _Boundary: 增量任務清單_
- [x] 1.2 快取層手上的任務清單
  - `cached.ts` 加 `taskList`、`fullAt`、`sinceMark`；`listTasks()` 照 design 6.1 的流程表：沒有清單、超過 30 分鐘或來源沒有 `listTasksSince` 讀完整的，否則同時發開著的與 `since=` 的，合併後依 `created_at` 由新到舊、同時間依編號由大到小輸出
  - 補讀失敗丟原文，`taskList` 與 `sinceMark` 不動；`getTask` 得到 `deleted` 或 `moved` 時同時從 `taskList` 拿掉
  - 可觀察完成狀態：`cached.test.ts` 顯示 (a) 同一份資料增量讀法與完整讀法得到同樣的任務與順序 (b) 開著變已關、已關變開著都顯示現在的狀態 (c) 時鐘撥過 30 分鐘後讀完整清單，完整清單裡沒有的被拿掉 (d) `getTask` 回 `deleted` 後該筆不在清單 (e) 其中一份丟例外時原文向上、清單不變 (f) 來源沒有 `listTasksSince` 時照舊讀完整的
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_
  - _Boundary: 增量任務清單_
- [x] 1.3 任務清單請求預算測試
  - 測試夾具：1000 筆以上已關任務、`Link` 只有 `rel="next"`；第一次讀完整清單，第二次（沒有變動）數任務清單的請求，上限寫死 3，超過就紅並印出實際次數與上限
  - 可觀察完成狀態：`npm test` 跑得到這個測試；把增量讀法暫時改回完整讀，測試變紅且訊息印出實際次數與上限；測試涵蓋手上有清單、沒有變動的情況
  - _Requirements: 4.1, 4.3, 4.4, 4.5_
  - _Boundary: 增量任務清單_

- [x] 2. 開著的先讀走過的路
- [x] 2.1 `load.ts` 先讀開著的
  - `run()` 先呼叫 `reader.listOpenTasks()` 並立刻對結果 `readTimelines`；同時照舊 `listTasks()`，完成後只讀還沒讀的已關任務，依完整清單順序合併；`timeline` 兩批共用一個計數，total 是完整清單的數
  - `ready` 等兩批都讀完，步驟與文字不變；任一批失敗送 `timeline` 的 fail，原文
  - 可觀察完成狀態：`load.test.ts` 顯示 (a) 假的 `listTasks` 刻意慢時，開著那幾筆的走過的路在它完成之前就開始讀 (b) 兩批都讀完才送 `ready` (c) 事件的步驟與文字跟修前一樣 (d) 開著那批失敗時送 `timeline` 的 fail，原文 (e) `noMajor` 的篩選仍套在開著那批
  - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - _Boundary: 開著的先讀走過的路_

- [x] 3. PR 清單
- [x] 3.1 讀取來源：其餘頁同時發與 `listPullsUpdated`
  - `github.ts` 的 `listPullsLight` 從頭讀時，第一頁有 `rel="last"` 就把其餘頁同時發，沒有就一頁一頁；`types.ts` 加選用的 `listPullsUpdated(memo, stopBefore?)`，實作：`sort=updated&direction=desc`，每一頁讀完看最後一筆的 `updated_at`，嚴格比 `stopBefore` 舊就停
  - 可觀察完成狀態：`github.test.ts` 顯示 (a) `Link` 有 `rel="last"` 時其餘頁在第一頁回來之後同時發出（延遲的假回應，最大同時數大於 1） (b) 沒有 `rel="last"` 時一頁一頁讀 (c) `listPullsUpdated` 給 `stopBefore` 時讀到比它舊的那一頁就停，相同更新時間的照讀 (d) 回傳內容跟修前一樣
  - _Requirements: 3.1, 3.2, 3.3, 4.6_
  - _Boundary: PR 清單_
- [x] 3.2 快取層手上的 PR 清單與請求預算測試
  - `cached.ts` 加 `pullList`、`pullMark`；`listPulls()` 照 design 6.3：沒有清單從頭讀；有清單同時發 `listOpenPullsLight` 與 `listPullsUpdated(memo, pullMark)`，合併後依編號由大到小輸出；失敗丟原文、清單不變；來源沒有 `listPullsUpdated` 時照舊
  - 測試：手上有清單、沒有變動時，讀 PR 清單的請求不超過 2 次，超過就紅並印出實際次數與上限
  - 可觀察完成狀態：`cached.test.ts` 顯示 (a) 增量與完整得到同樣的 PR 與順序 (b) 更新時間變了的 PR 重讀 CI，沒變的不讀 (c) 開著變已關時蓋過 (d) 讀失敗時原文向上、清單不變；`npm test` 跑得到請求預算測試，把往回讀暫時改成讀完整，測試變紅且訊息印出實際次數與上限
  - _Requirements: 3.3, 3.4, 3.5, 3.6, 3.7, 4.2, 4.3_
  - _Boundary: PR 清單_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2400 load-queue-parallel | 不是，只是改同一批檔案。這一筆加 `listTasksSince`、`listPullsUpdated`，#2400 加 `MergeGroupRun`、`getMergeGroupRuns`、`getQueueTrail` 的第二個參數，名字與值都不同。`load.ts` 兩邊都改 `run()`，但不是同一行 | 不用等。`load.test.ts` 兩邊各加自己的案例 |

驗證站證據：這一筆沒有可操作的畫面，三塊都寫「驗證：沒有可操作的畫面」，證據指向測試。
