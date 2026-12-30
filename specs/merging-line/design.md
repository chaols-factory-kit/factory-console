# 設計文件 — merging-line

## 1. Overview

任務的 PR 排在合併佇列裡時，「合併 PR」與「退回」換成一行字：「合併中，第 N 位，已經 M 分鐘，平常 A 到 B 分鐘」。畫面是舊的時候按下去，server 不送任何 GitHub 事件。排進佇列的時間與「平常」的範圍由 server 讀 GitHub 算出來，放在任務資料裡一起送到畫面。控制台不存任何狀態。

改 `specs/merge-queue-visible/` 的 Requirement 4 第 3 條：「已送進合併佇列」那一行換成「合併中」那一行。

## 2. Goals / Non-Goals

**做：**
- 佇列資料多兩個值：排進去的時間、平常的分鐘範圍
- 「合併 PR」與「退回」送出前，server 查一次佇列，在佇列裡就擋下
- 電腦任務頁、手機任務頁、手機審查頁與驗證頁換成那一行
- 移出佇列後按鈕回來，包含自己送進去的那一個分頁

**不做：**
- 從控制台移出佇列、讓合併變快
- 首頁卡片與產線圖加時間
- 改「看過了」
- 超過平常時變色或通知
- 擋 GitHub 或指令做的合併與退回

## 3. Boundary Commitments

| 順序 | Boundary | 擁有什麼 | 等誰 | 深度 |
|---|---|---|---|---|
| 1 | 佇列資料 | 排進去的時間、平常的範圍，從 GitHub 與初始資料讀到任務資料裡 | 不等 | Full Block |
| 2 | 送出前擋下 | 合併與退回兩條路在佇列裡時不送 | 不等 | Full Block |
| 3 | 合併中畫面 | 那一行、按鈕換掉與回來、被擋下後重讀、手機任務頁自己更新 | 1、2 | Summary Only |

## 4. Architecture

```mermaid
flowchart LR
  G[GitHub] --> S[source]
  S --> L[line/queue]
  L --> T[任務資料]
  T --> W[畫面]
  W --> A[actions 路由]
  A --> S
```

| 圖上的字 | 是什麼 |
|---|---|
| source | `src/server/source/`。GitHub 或初始資料 |
| line/queue | `src/server/line/queue.ts`。組佇列輸入 |
| 任務資料 | `PullRequest.queue` |
| 畫面 | 那一行與按鈕 |
| actions 路由 | 合併與退回。送出前重查佇列 |

規則：

- 前端不新增任何請求，不持有憑證。那一行的資料跟著既有的任務資料走。
- 「已經幾分鐘」在前端算：畫面上的現在減排進去的時間。用對齊 server 的時鐘，不用瀏覽器的時間。
- 「平常」在 server 算，前端只拿到兩個整數。

## 5. File Structure Plan

### 佇列資料

| 檔案 | 改什麼 |
|---|---|
| `src/shared/queue.ts` | `QueueEntry` 加排進去的時間，`QueueState` 加平常範圍，加算範圍的純函式 |
| `src/shared/model.ts` | `PullRequest.queue` 加兩個欄位 |
| `src/server/source/types.ts` | 加讀檢查用時的方法 |
| `src/server/source/github.ts` | 佇列查詢加 `enqueuedAt`，實作讀檢查用時 |
| `src/server/source/cached.ts` | 檢查用時快取 10 分鐘 |
| `src/server/source/seed.ts` | 讀排進去的時間與檢查用時 |
| `src/server/line/queue.ts` | 有 PR 在佇列裡才讀檢查用時 |
| `src/server/line/pull.ts` | `queueOf` 帶出兩個新欄位 |
| `seed/merge-queue.json` | 三筆各加排進去的時間 |
| `seed/merge-checks.json` | 新增。合併佇列檢查的用時 |

### 送出前擋下

| 檔案 | 改什麼 |
|---|---|
| `src/shared/model.ts` | `EventResult` 失敗那一支加 `in_queue` |
| `src/server/events/writer.ts` | `mergePull` 先查佇列 |
| `src/server/routes/actions.ts` | 退回先看佇列；預覽造動作結果多一個值 `queued` |
| `src/web/api.ts` | 放行 `seed-action=queued` |
| `.factory/scenarios/3366-queue-blocked.json` | 新增。情境 |

### 合併中畫面

| 檔案 | 改什麼 |
|---|---|
| `src/web/merging/MergingLine.tsx` | 新增。那一行 |
| `src/web/merging/MergingLine.module.css` | 新增。樣式 |
| `src/web/merging/mergingText.ts` | 新增。組字的純函式 |
| `src/web/merging/blocked.ts` | 新增。記哪一筆剛被擋下 |
| `src/web/nav/LiveAgeContext.tsx` | 加「畫面上的現在」 |
| `src/web/App.tsx` | 提供現在、手機任務頁自己更新、放掉本機記號 |
| `src/web/actions/Merge.tsx` | 在佇列裡畫那一行 |
| `src/web/actions/StepBack.tsx` | 在佇列裡沒有退回 |
| `src/web/actions/common.tsx` | 被擋下就重讀這一筆 |
| `src/web/actions/queuedLocal.ts` | 記號會到期、會放掉 |
| `src/web/actions/sentDecision.ts` | 放掉這一筆的按鈕鎖 |
| `src/web/feedback/RefreshTask.tsx` | 重讀可以要求立刻蓋上 |
| `src/web/task/ActionDock.tsx` | 兩個關卡的按鈕列 |
| `src/web/task/stations/Verify.tsx` | 自動決定的任務也畫那一行 |
| `src/web/mobile/MobileVerify.tsx` | 合併鈕換成那一行 |
| `src/web/mobile/MobileReview.tsx` | 退回換成那一行 |
| `src/web/mobile/MobileStepBack.tsx` | 在佇列裡不畫 |
| `src/web/api.ts` | 放行 `seed-action=enqueued` |
| `src/web/detail/useFullTask.ts` | 單筆讀取帶 `seed-action=queued` |
| `src/server/routes/actions.ts` | 預覽造動作結果多一個值 `enqueued` |
| `src/server/routes/task-load.ts` | 預覽：造「重讀時已經在佇列」 |
| `.factory/scenarios/3366-merging-line.json` | 新增。情境 |

各 Boundary 的測試放在被改檔案旁邊的 `*.test.ts(x)`。

## 6. Components & Interfaces

### 佇列資料（Full Block）

型別：

| 型別 | 加什麼 |
|---|---|
| `QueueEntry` | `enqueued_at?: string \| null` |
| `QueueState` 的 `ok` | `typical?: { min: number; max: number } \| null` |
| `PullRequest.queue` | `enqueued_at?: string`、`typical?: { min: number; max: number }` |

沒有值就不放那個欄位。`position` 與 `state` 照舊。

讀法：

- **排進去的時間**：`QUEUE_LIST_QUERY` 的 `entries` 多要 `enqueuedAt`。同一個查詢，不多打請求。
- **檢查用時**：`ReadSource` 加 `getMergeCheckDurations?(): Promise<number[]>`，毫秒，新的在前。github 來源讀 `GET /repos/{owner}/{repo}/actions/runs`，參數跟 `readMergeGroupRuns` 一樣（`event=merge_group`、`per_page=100`），走同一支帶條件請求的 `get`。
- **一次檢查是什麼**：`head_branch` 相同的 run 算一次。全部 `conclusion` 是 `success` 才算通過。用時是最早的 `run_started_at` 到最晚的 `updated_at`。

算法（`src/shared/queue.ts` 的純函式，吃新的在前的毫秒清單）：

1. 丟掉小於 60000 的。
2. 取前 20 個。
3. 少於 5 個回 `null`。
4. 由小到大排。`min` 取第 `ceil(0.1 × n)` 個，`max` 取第 `ceil(0.9 × n)` 個（從 1 數）。
5. 各自四捨五入到分鐘。

何時讀：`readQueueInput` 裡，佇列是 `ok` 而且手上的 PR 有開著又在 `entries` 的，才呼叫。丟例外就當 `null`，不影響佇列本身。

初始資料：

- `seed/merge-queue.json` 每一筆加 `enqueued_at`。`seed/now.txt` 是 `2026-12-04T12:00:00Z`，PR 202 用 `2026-12-04T11:55:00Z`。
- `seed/merge-checks.json` 形狀 `{ "durations_ms": [...] }`。數值要讓算出來是 6 到 9，而且含至少一個不到 1 分鐘的。
- 檔案不在就回空清單。

### 送出前擋下（Full Block）

回應：`{ ok: false, error: "這個 PR 已經在合併佇列裡", in_queue: true }`。

**合併（`mergePull`）：**

1. `getPull` 之後立刻 `getMergeQueue()`。
2. 佇列讀得到而且 `entries` 有這個 PR：回上面的失敗。不送任何事件。
3. 其他照舊的順序。後面要用佇列時沿用這一次讀到的，不再讀。
4. 讀不到：第 2 步跳過，走到原本的地方照舊回「讀不到合併佇列，不送：…」。

**退回（`/api/tasks/:number/step-back`）：**

1. `freshTask` 之後，`isQueued(task)` 為真就回上面的失敗。
2. 這一步排在 commit 標示圖、留言、換標籤之前。
3. 讀不到佇列時任務上沒有 `queue`，自然照舊送出。

手上的任務已經帶佇列資料，不多讀一次。

**預覽**：`seedActionGate` 多認 `seed-action=queued`，回上面的失敗。`src/web/api.ts` 放行這個值。

### 合併中畫面（Summary Only）

一個元件 `MergingLine`，一個開著又在佇列裡的 PR 畫一行。樣式照 `ui/merging-line.html`：藍色左框與圓點，`role="status"`，數字等寬，每一段不拆開，段與段之間用「，」，390 寬換行。任務有兩個以上開著的 PR 時，行首寫 `PR #N`。

**欄位從哪裡來：**

| 畫面上的字 | 來源 |
|---|---|
| 「合併中」 | `PullRequest.state === "open"` 而且 `PullRequest.queue` 有值 |
| 「第 N 位」 | `PullRequest.queue.position`。0 或沒有就不寫 |
| 「已經 M 分鐘」 | `PullRequest.queue.enqueued_at`（佇列資料新增）與 `LiveAgeValue.serverNow`（本 Boundary 新增）。不滿 1 分鐘或是負的寫「已經不到 1 分鐘」。沒有時間就不寫 |
| 「平常 A 到 B 分鐘」 | `PullRequest.queue.typical`（佇列資料新增）。兩個一樣寫「平常 A 分鐘」。沒有就不寫 |
| 「PR #N」 | `PullRequest.number` |
| 「沒有送出：這個 PR 已經在合併佇列裡」 | `blocked.ts` 記的任務編號。`EventResult.in_queue` 進來時記，任務不在佇列時清掉。`role="alert"` |

`serverNow`：`App.tsx` 給 `clockNow`；還是空的就用打開頁面時 server 給的現在。

**那一行放哪裡：**

| 地方 | 做法 |
|---|---|
| 合併按鈕（電腦與手機任務頁的驗證站、產線頁） | `Merge` 在 PR 在佇列裡時回那一行。沒有證據而在佇列裡的 PR 也是 |
| 驗證站，驗證關卡是自動決定 | `Verify` 最新一輪證據那一步的底部畫那一行 |
| 審查關卡按鈕列 | `ReviewGateActions` 在原本退回的位置畫那一行。「看過了」照舊 |
| 手機驗證頁 | 每一個在佇列裡的 PR，合併鈕的位置畫那一行。下一筆那一條照舊 |
| 手機審查頁 | 原本退回的位置畫那一行 |

任務頁的退回只在審查與驗證兩個關卡的按鈕列上，上面兩列已經蓋到。產線頁的 `StepBack` 在佇列裡時不畫。不在這兩個關卡的任務本來就沒有按鈕，不寫那一行。

`returnTargetOf` 與 `stepBackOf` 在 `isQueued(task)` 時回 `null`。`MobileStepBack` 在佇列裡回空，不寫「不能退回」的原因。全部開著的 PR 都在佇列裡時，「一次只作用在 PR #N」不畫。

佇列讀不到或還沒讀到時任務上沒有 `queue`，以上全部不觸發。

**本機記號與按鈕鎖：**

- 自己送進佇列成功：照舊 `markQueuedLocal`，接著重讀這一筆。畫面立刻是那一行。
- 手機驗證頁送進佇列的結果不再記在 `done` 裡。
- 記號有兩種放掉的時機：server 讀到這個 PR 在佇列裡，或記下超過 30 秒。
- 放掉記號時，一起放掉這一筆已經成功的按鈕鎖。被移出佇列後按鈕才按得下去。

**被擋下之後**：`useSend` 收到 `in_queue` 就重讀這一筆，並要求立刻蓋上（手機決定頁平常會先扣住不蓋）。

**手機任務頁**：`m-task` 那一筆在佇列裡時開始重讀。開始之後，停在這一頁就一直讀。

**「已送進合併佇列」那一行拿掉。** 既有測試跟著改。

**預覽**：

- `seed-action=queued`：單筆讀取把這一筆的開著 PR 放進佇列（第 1 位，排進去的時間是現在減 5 分鐘）。`useFullTask.ts` 帶上這個值。下一次輪詢照初始資料，按鈕回來。
- `seed-action=enqueued`：合併回 `{ ok: true, queued: true, position: 1 }`。
- 情境用 `#9132`（驗證關卡）與 `#9985`（審查關卡），網址帶 `?seed-tasks=9132,9985`。要從首頁或待決定頁點進任務：直接開任務網址的話，第一次讀取就已經在佇列裡，按不到按鈕。

## 7. Data Models

沒有資料庫，沒有新的儲存。

| 資料 | 放哪 | 活多久 |
|---|---|---|
| 排進去的時間 | 每次從 GitHub 佇列查詢讀 | 一次回應 |
| 檢查用時 | server 記憶體快取 | 10 分鐘 |
| 本機記號 | 瀏覽器記憶體 | 最多 30 秒 |
| 剛被擋下的任務 | 瀏覽器記憶體 | 到那一筆離開佇列 |

## 8. System Flows

畫面是舊的時候按「合併 PR」：

```mermaid
sequenceDiagram
  participant W as 畫面
  participant A as actions
  participant G as GitHub
  W->>A: 合併
  A->>G: 讀 PR 與佇列
  G-->>A: 已經在佇列裡
  A-->>W: 失敗，in_queue
  W->>A: 重讀這一筆
  A-->>W: 任務資料帶 queue
```

「W」換成那一行。退回走同一條路，檢查用的是重讀任務時讀到的佇列。

**多久一次 × 一次多貴：**

| 東西 | 多久一次 | 一次多貴 |
|---|---|---|
| 佇列查詢 | 照舊 | 多一個欄位，不多請求 |
| 檢查用時 | 有 PR 在佇列裡時，整個 server 最多 10 分鐘一次 | 一次 REST 請求，100 筆。沒變時回 304 |
| 分鐘數往前 | 畫面開著每秒一次 | 只重畫，不打請求 |
| 手機任務頁重讀 | 只在那一筆在佇列裡時開始，間隔照其他手機頁 | 跟手機驗證頁一樣 |

讀失敗也快取 10 分鐘，不會每一輪重試。

## 9. Testing Strategy

| Boundary | 驗什麼 |
|---|---|
| 佇列資料 | 算範圍的純函式（0、4、5、20、超過 20 個；不到 1 分鐘的不算）；分組與通過判斷；查詢含 `enqueuedAt`；沒有 PR 在佇列時不讀用時；讀失敗時佇列照常 |
| 佇列資料 | **請求預算**：10 分鐘內重讀 60 次，檢查用時最多打 1 次 |
| 送出前擋下 | 在佇列裡合併與退回都不呼叫任何寫入；讀不到時退回照送、合併照舊不送 |
| 合併中畫面 | 組字純函式；五個地方各一個在佇列與一個不在佇列；兩個開著的 PR 只換排隊那一個；時間往前；移出後按鈕回來且按得下去；手機任務頁有在佇列的任務才開始重讀 |

390 寬換行、不橫向捲動由驗證站看。

## 10. Integration & Migration Notes

上線順序：佇列資料、送出前擋下，然後合併中畫面。前兩個誰先都可以。

- 只有佇列資料上線：畫面沒有變化。
- 只有送出前擋下上線：按下去會看到原因，按鈕還在。
- 沒有資料要搬。

## 11. Open Questions / Risks

| 風險 | 怎麼處理 |
|---|---|
| GraphQL 欄位名寫錯，整個佇列會讀不到，控制台就不能合併 | 實作時對 GitHub GraphQL 文件的 `MergeQueueEntry.enqueuedAt` 確認。查詢有測試 |
| 合併佇列有多個工作流程時，用時的算法 | 照 `head_branch` 合成一次 |
| 最近 100 筆 run 湊不滿 20 次 | 有幾次算幾次，少於 5 次不寫 |
| 有人在 GitHub 排進佇列，畫面還沒讀到 | 按下去被 server 擋 |

沒有待廠主答的題目。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3081 | 不是。它加 `Box` 的值、`Task.outer`、外迴圈的事件與路由，只是改同一批檔案 | 不用等 |
| #3082 | 不是。它加 `listUpgradeRequests` 與升級的事件、路由 | 不用等 |
| #3289 | 不是。它加關卡設定的欄位與型別；`seed/merge-queue.json` 它加自己那一筆 PR | 不用等 |
| #3310 | 不是。它加 `Decision` 的欄位、移出紀錄的初始資料、歷史路由的預覽開關 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 | 合併中畫面 |
| 1.2 | 合併中畫面 |
| 1.3 | 合併中畫面 |
| 1.4 | 合併中畫面 |
| 1.5 | 合併中畫面 |
| 1.6 | 合併中畫面 |
| 1.7 | 合併中畫面 |
| 1.8 | 合併中畫面 |
| 2.1 | 送出前擋下 |
| 2.2 | 送出前擋下 |
| 2.3 | 合併中畫面 |
| 2.4 | 送出前擋下 |
| 2.5 | 送出前擋下 |
| 3.1 | 佇列資料、合併中畫面 |
| 3.2 | 合併中畫面 |
| 3.3 | 合併中畫面 |
| 3.4 | 佇列資料、合併中畫面 |
| 4.1 | 佇列資料、合併中畫面 |
| 4.2 | 合併中畫面 |
| 4.3 | 佇列資料 |
| 4.4 | 佇列資料、合併中畫面 |
| 5.1 | 合併中畫面 |
| 5.2 | 合併中畫面 |
| 5.3 | 合併中畫面 |
