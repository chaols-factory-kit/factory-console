# 技術設計 — mobile-badge-refresh

## 1. Overview

手機底部「待決定」泡泡的數字，現在由 `App.tsx` 用 `pageTasks` 算。`pageTasks` 只在六個會重讀的手機頁才每 10 秒換新，其他頁停在上一次。

`useGateWatch` 在每一頁、含手機，本來就每 10 秒讀一次 `/api/notify-watch`（只有開著的任務），結果存在它內部的 `own`。這次把那份任務露出來，讓不重讀的手機頁用它算泡泡。頁面內容不動，不新增請求。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 不重讀的手機頁，泡泡跟著 `useGateWatch` 的讀取更新 | 讓那幾頁的內容重讀 |
| 重讀的手機頁，泡泡與清單同一份資料、同一個規則 | 新增任何請求或計時器 |
| 讀不到時不顯示、失敗時保留上一次 | 改泡泡的外觀與電腦版 |

## 3. Boundary Commitments

只有一塊：**A. 泡泡跟著背景讀取**。改動小、互相咬在一起，拆開沒有各自合併的意義。

## 4. Architecture

```mermaid
flowchart LR
  W[useGateWatch 每 10 秒讀 notify-watch] --> T[watch.tasks]
  P[usePoll 只在六個手機頁] --> PT[pageTasks]
  T --> S{停在重讀頁?}
  PT --> S
  S --> Q[useQueuedLocal]
  Q --> D[decisionQueue]
  D --> B[MobileShell 泡泡]
```

| 項目 | 說明 |
|---|---|
| 資料來源 | 重讀頁用 `pageTasks`，跟待決定清單同一份。其他手機頁用 `watch.tasks` |
| 計算 | 一樣用 `decisionQueue(tasks, reviewGate)`，跟清單同一個函式 |
| 合併佇列 | 不重讀頁的任務也過 `useQueuedLocal`，送進佇列立刻反映 |

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/notify/useGateWatch.ts` | `GateWatch` 加 `tasks: Task[] \| null`，值是已有的 `tasks`（`own ?? homeTasks`） |
| `src/web/App.tsx` | 手機的 `pending` 依頁面選資料來源 |
| `src/web/mobile/MobileShell.test.tsx` | 加測試 |
| `src/web/App.mobile-badge.test.tsx` | 新增：換頁、讀取、失敗、請求預算 |

## 6. Components & Interfaces

### A. 泡泡跟著背景讀取（Full Block）

`useGateWatch` 的回傳新增 `tasks`。不改它的請求、計時與通知邏輯。

`App.tsx` 手機分支的 `pending`：

| 情況 | pending |
|---|---|
| `ready === null` 或 tasks 那一類讀取失敗 | `null`（不當 0） |
| `onMobileLive`（六個重讀頁） | `decisionQueue(pageTasks, reviewGate).length`，維持現狀 |
| 其他手機頁 | `decisionQueue(applyQueuedLocal-後的 watch.tasks ?? pageTasks, reviewGate).length` |

| 欄位 | 從哪來 |
|---|---|
| 泡泡數字 | `MobileShell` 既有的 `pending` 屬性，型別 `number \| null` |
| 不重讀頁的任務 | 新增 `GateWatch.tasks`（上面） |
| 審查那一格的主任務 | 既有的 `useReviewGate(relations)`，`parentOf` 查不到就回 `null`，依 `decisionQueue` 現有規則處理 |

邊界條件：

- 背景某次讀取失敗：`own` 只在成功時更新，所以數字維持上一次，下一輪再試。
- 還沒讀過：`watch.tasks` 退回 `ready.tasks`（打開時那一次的讀取），不是 0。
- `watch.tasks` 的元素與 `ready.tasks` 同型別 `Task`，`decisionQueue` 用到的 `place`、`status_labels`、`gate_labels` 要在 notify-watch 的回應裡有（第 11 節）。
- 不重掛頁面：只有 `MobileShell` 的 `pending` 屬性變，`children` 不變。
- `useQueuedLocal` 是 hook，要在 `render` 外面、其他 hook 旁邊呼叫，不能放在條件裡。

## 7. Data Models

沒有新的資料。`GateWatch` 多一個衍生欄位 `tasks`。

## 8. System Flows

| 項目 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `/api/notify-watch` | 每 10 秒一次，沒有改 | 讀伺服器的開著任務暫存，不變 |
| 算泡泡 | 每次 `watch.tasks` 或 `reviewGate` 換時一次 | 對開著的任務跑一次 `decisionQueue`，在記憶體裡，不打請求 |

這一塊沒有新增輪詢、計時器或路由。

## 9. Testing Strategy

| 測試 | 看什麼 |
|---|---|
| `useGateWatch` | 回傳的 `tasks` 在讀成功後是新的；失敗後仍是上一次的 |
| App 手機，假計時器 | 停在 `m-done`、`m-more`、`m-specs`、`m-new-task`、`m-dispatch`、`m-task`，背景讀到新的待決定，泡泡跟著變；`m-home` 的泡泡等於清單筆數 |
| 讀取失敗 | tasks 那一類失敗泡泡不畫；背景某次失敗泡泡維持 |
| 合併佇列 | 不重讀頁 `markQueuedLocal` 之後泡泡立刻減少 |
| 審查那一格 | 需要主任務的任務，泡泡與清單算法一致 |
| **請求預算** | 手機停在 `m-done` 走 60 秒：`/api/notify-watch` 不超過 7 次、`/api/poll` 為 0 次、其他請求沒有新增，超過就紅。跑在 `commands.test` |

## 10. Integration & Migration Notes

只改前端，沒有資料遷移，沒有新依賴。一次合併。

## 11. Open Questions / Risks

- 要確認 `/api/notify-watch` 的 `tasks` 帶有 `place`、`status_labels`、`gate_labels`。它型別沿用 `Task`、而伺服器也從同一份暫存來，預期有；實作時第一步先用測試鎖住，沒有就停下來回報，不自己加欄位。
- 不重讀頁的 `relations` 不會更新，新出現的主任務關係查不到時，審查那一格可能與重讀頁差一輪。需求已寫明這樣處理（requirements 沒有人答，照建議走）。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1617 | 不是，只是改同一個檔案 `src/web/App.tsx`。#1617 加兩個手機畫面的 case 與 `onMobileLive` 兩條路由，並讓 `pending` 用 `decisionQueue`（目前 code 已經是）；這裡只在 `pending` 那一行多選一個資料來源，加的是 `GateWatch.tasks`，沒有同名的東西 | 不用等。合併時 `pending` 那幾行若衝突，以 `decisionQueue` 為準、保留本規格的資料來源選擇 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 每頁都顯示 | A（`MobileShell` 既有的泡泡，不重讀頁也傳 `pending`） |
| 1.2 讀取成功就更新 | A（`useGateWatch.tasks`） |
| 1.3 不重讀頁也跟著更新 | A（其他手機頁用 `watch.tasks`） |
| 1.4 不重讀、不重掛 | A（只換 `pending` 屬性） |
| 1.5 不多打請求 | A（沒有新請求，請求預算測試） |
| 2.1 與清單筆數一致 | A（重讀頁同一份 `pageTasks`、同一個 `decisionQueue`） |
| 2.2 審查那一格同一個規則 | A（同一個 `decisionQueue` 與 `reviewGate`） |
| 2.3 送進合併佇列立刻反映 | A（`useQueuedLocal`） |
| 3.1 讀不完或失敗不顯示 | A（`pending = null`） |
| 3.2 某次失敗維持上一次 | A（`own` 只在成功時更新） |
