# 實作任務 — mobile-badge-refresh

- [x] 1. A. 泡泡跟著背景讀取
- [x] 1.1 `useGateWatch` 露出任務，手機泡泡依頁面選資料來源
  - _偏離原計畫：廠主 2026-12-17 改需求（「我希望數字代表的是親自決定的數字」）。泡泡只算 `decisionQueue` 裡的「親自決定」（`countByHandling(...).owner`），待開工與自動決定不算；原本寫的是 `decisionQueue(...).length`。完成狀態（二）（三）（六）裡的「泡泡等於清單筆數／與 `decisionQueue` 筆數相同」都改成等於「親自決定」的筆數。_
  - _偏離原計畫：完成狀態（五）寫「`markQueuedLocal` 之後泡泡立刻反映」。實際上 `decisionQueue` 不看 PR 的 queue，送進佇列不改變筆數，待決定頁也一樣。改成：資料照樣過 `useQueuedLocal`，送進佇列後泡泡與待決定頁一致、不多打請求。_
  - `src/web/notify/useGateWatch.ts`：`GateWatch` 加 `tasks: Task[] | null`，值是已有的 `own ?? homeTasks`。不動請求、計時與通知邏輯
  - `src/web/App.tsx`：手機分支的 `pending`，`onMobileLive` 的頁面維持 `decisionQueue(pageTasks, reviewGate).length`；其他手機頁改用經過 `useQueuedLocal` 的 `watch.tasks`（沒有就退回 `pageTasks`）算同一個 `decisionQueue`。`ready === null` 或 tasks 那一類讀取失敗仍是 `null`。`useQueuedLocal` 與其他 hook 放在一起，不放在條件裡
  - 先用測試確認 `/api/notify-watch` 回的任務帶有 `place`、`status_labels`、`gate_labels`；沒有就停下來回報，不自己加欄位
  - 加測試：`useGateWatch` 回傳的 `tasks`、App 手機換頁與泡泡、讀取失敗、合併佇列、審查那一格、請求預算
  - 可觀察完成狀態：測試看得到（一）`useGateWatch` 讀成功後 `tasks` 換成新的，讀失敗後仍是上一次的；（二）手機停在 `m-done`、`m-more`、`m-specs`、`m-new-task`、`m-dispatch`、`m-task`，背景讀到多一筆待決定，下一輪之後泡泡加一，頁面內容沒有重讀也沒有重掛；（三）停在 `m-home`，泡泡數字等於清單筆數；（四）tasks 那一類讀取失敗時泡泡不畫，不是 0；背景某一次失敗時泡泡維持上一次，下一輪成功再更新；（五）不重讀頁呼叫 `markQueuedLocal` 之後，泡泡立刻反映，不等下一次讀取；（六）需要主任務才判得出審查那一格的任務，泡泡與 `decisionQueue` 的筆數相同，查不到主任務時照 `decisionQueue` 現有規則；（七）請求預算：手機停在 `m-done` 走 60 秒，`/api/notify-watch` 不超過 7 次、`/api/poll` 為 0 次、沒有新增別的請求，超過測試就紅
  - 驗證站證據：視窗設成手機寬度，停在「已完成」頁，等一輪背景讀取，錄到底部泡泡數字變了、頁面沒有閃或重讀。沒有它就是缺口，不是實作站要補的東西
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 3.1, 3.2_
  - _Boundary: A. 泡泡跟著背景讀取_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1617 | 只是改同一個檔案 `src/web/App.tsx`，加的不是同一個東西。不用等，也不掛 blocked-by。見 `design.md` 同名那一節 |
