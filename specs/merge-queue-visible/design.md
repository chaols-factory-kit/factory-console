# 技術設計 — merge-queue-visible

## 1. Overview

控制台要讀得到合併佇列，並把它放在三個地方：卡片的「合併中」標記、任務詳細頁的兩塊（「現在誰在動」與「合併佇列的經過」）、合併按鈕改走佇列。

做法是新增一份讀取：對預設分支問一次佇列，拿到「哪些 PR 在裡面、第幾位」。每一個 PR 的經過（送進、被移出、原因）只在開詳細頁時才讀。判斷「現在誰在動」與「被踢出沒人接手」寫成 `src/shared/` 的純函式，前後端同一份。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 卡片帶「合併中」，排在佇列裡不算待決定 | 派工接手人送進佇列的 PR（腳手架 #248） |
| 詳細頁寫現在誰在動、佇列的經過 | 控制台自己重排或移出佇列 |
| 合併按鈕佇列開著就送進佇列，沒開維持原本 | 推論佇列為什麼踢人，只寫 GitHub 給的原因 |
| 讀不到就寫讀不到，不猜 | 動產線圖框的筆數與標題 |

## 3. Boundary Commitments

| # | Boundary | 一句話 | 能獨立完成的理由 |
|---|---|---|---|
| 1 | 佇列讀取與型別 | 讀佇列、型別、判斷函式 | 純新增，沒有人用它之前不改任何畫面 |
| 2 | 卡片與待決定 | 「合併中」標記、不算待決定、被踢沒人接手算親自決定 | 只依賴 1 |
| 3 | 詳細頁兩塊 | 現在誰在動、合併佇列的經過 | 只依賴 1 |
| 4 | 合併按鈕走佇列 | `mergePull` 送進佇列、回原因 | 只依賴 1 |
| 5 | 名詞表與預覽資料 | `CONTEXT.md`、seed 資料與情境 | 文字與資料，不改行為 |

順序：1 先做。2、3、4 都等 1。5 的 seed 資料要在第一個要錄畫面的塊之前（5.3 第三關），所以 5 排在 2、3、4 之前、1 之後；`CONTEXT.md` 那一部分隨同一塊。

## 4. Architecture

```mermaid
flowchart LR
  GH[GitHub] --> R[source 讀取]
  R --> Q[佇列狀態]
  Q --> D[server 組 Task]
  D --> API[/api/tasks/]
  API --> H[handling 判斷]
  H --> C[卡片與待決定]
  R --> T[/api/tasks/N/queue/]
  T --> V[詳細頁兩塊]
  B[合併按鈕] --> W[writer.mergePull]
  W --> GH
```

| 元件 | 說明 |
|---|---|
| source 讀取 | 新增 `getMergeQueue()`：一次 GraphQL 讀預設分支的佇列（`mergeQueue.entries` 的 PR 編號、位置、狀態），以及佇列有沒有開 |
| 佇列狀態 | 三態：`ok`（有清單）、`off`（沒開佇列）、`unreadable`（讀不到） |
| 經過 | 只有詳細頁讀：新增 `getQueueTrail(pull)`，讀這個 PR 時間線上的「加入佇列」「移出佇列」事件與原因、merge group 上的 CI |
| 判斷函式 | `src/shared/queue.ts`，純函式，前後端同一份 |

派工怎麼判佇列，照 `.factory/dispatch.py` 的 `merge_queue_on`、`in_merge_queue`、`queue_kick`：用 ruleset 判佇列有沒有開，用 `isInMergeQueue` 判在不在，被移出後看 merge group 上的 CI 停了沒。控制台這一側用同樣的來源（ruleset、GraphQL、merge_group 的 run），判法不另寫一套。

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/shared/queue.ts` | 新增：型別與純函式 | 1 |
| `src/shared/model.ts` | 改：`PullRequest` 加 `queue`、新增 `QueueState`、`QueueTrail` | 1 |
| `src/server/source/types.ts` | 改：`ReadSource` 加 `getMergeQueue`、`getQueueTrail` | 1 |
| `src/server/source/github.ts` | 改：實作兩個讀取 | 1 |
| `src/server/source/seed.ts` | 改：從 seed 讀佇列與經過，支援情境參數 | 5 |
| `src/server/source/cached.ts` | 改：佇列狀態不進快取，直接透傳 | 1 |
| `src/server/line/pull.ts` | 改：`toPullRequest` 帶 `queue` | 2 |
| `src/server/routes/read.ts` | 改：組 Task 時帶佇列狀態；新增 `/api/tasks/:n/queue` | 2、3 |
| `src/shared/handling.ts` | 改：排在佇列裡不算待決定；被踢沒人接手算 owner | 2 |
| `src/web/map/MapCard.tsx` | 改：多一個標記 | 2 |
| `src/web/map/cardState.ts` | 改：給卡片「合併中」的判斷 | 2 |
| `src/web/detail/MovingNow.tsx` | 新增：「現在誰在動」 | 3 |
| `src/web/detail/QueueTrail.tsx` | 新增：「合併佇列的經過」 | 3 |
| `src/web/detail/DetailPage.tsx` | 改：放兩塊 | 3 |
| `src/web/detail/useQueueTrail.ts` | 新增：讀 `/api/tasks/:n/queue` | 3 |
| `src/server/events/writer.ts` | 改：`mergePull` | 4 |
| `src/server/routes/actions.ts` | 改：回傳位置與原因 | 4 |
| `src/web/actions/Merge.tsx` | 改：顯示結果 | 4 |
| `CONTEXT.md` | 改：新名詞與區塊說明 | 5 |
| `.factory/contract.json` | 改：`preview.scenarios` 加三個情境 | 5 |
| `seed/issues.json`、`seed/pulls.json`、`seed/merge-queue.json`（新增） | 改／新增 | 5 |

## 6. Components & Interfaces

### 6.1 佇列讀取與型別（Full Block）

```
QueueState =
  | { status: "ok"; entries: { pull: number; position: number; state: string }[] }
  | { status: "off" }
  | { status: "unreadable"; reason: string }
```

| 欄位 | 從哪裡來 |
|---|---|
| `PullRequest.queue`（`{ position, state }` 或 `null`） | 新增。`toPullRequest` 用 `QueueState` 對這個 PR 編號算；`unreadable` 時整份 Task 不帶 `queue`，另帶頂層 `queue_status` |
| 佇列有沒有開 | 新增。讀預設分支的 ruleset，同 `merge_queue_on`。讀不到記 `unreadable`，不記成 `off` |

```
QueueTrail =
  | { status: "ok"; events: { at: string; kind: "enqueued" | "removed"; reason: string | null; ci_url: string | null }[]; enqueued: number; removed: number }
  | { status: "unreadable"; reason: string }
```

`reason` 照抄 GitHub 事件給的原因（如 `failed_checks`）。`failed_checks` 的那一列帶 `ci_url`：merge group 的 run，用 `gh run list --event merge_group` 同樣的條件找 `headBranch` 含 `/pr-<N>-` 且時間在那一次之後的最近一筆。找不到 `ci_url` 是 `null`，只寫原因不連。

純函式（`src/shared/queue.ts`）：

| 函式 | 做什麼 |
|---|---|
| `isQueued(task)` | PR 開著而且 `queue` 不是 `null` |
| `whoIsMoving(input)` | 回「誰、做什麼、起點時間」或「等廠主＋理由」或「讀不到＋原文」。依 Requirement 2 的順序：讀不到 → 在佇列（排隊／重跑）→ 被移出且 CI 還沒停 → 被取消重新送進 → 落後 main → 等別筆 → 檢查在跑 → 下一輪 → 等廠主 |
| `kickedWithoutOwner(input, now)` | 最近一次事件是「被移出」、PR 開著、而且 `now - 移出時間` 超過一輪（見 6.2） |

「一輪」多久：派工靠 cron 叫醒，間隔在 `factory.json` 的 `dispatch.poll` 宣告；控制台已經讀得到 `factory.json`。取 `dispatch.poll` 有給間隔就用它的兩倍，沒有就用 30 分鐘，寫成 `queue.ts` 的一個常數。猜錯的代價見第 11 節。

### 6.2 卡片與待決定（Full Block）

| 欄位 | 從哪裡來 |
|---|---|
| 「合併中」標記 | `isQueued(task)`（6.1）。標記是藍色 `running`，文字固定「合併中」，不帶位置 |
| 待決定的判斷 | `taskHandling` 之前加一條：`isQueued` 為真，這一筆不進等廠主的清單。待決定卡、待決定頁、分頁標題、通知都吃同一份 `waiting` 判斷，所以改在組 `Line.waiting_items` 的地方（`computeWaitingItems` 的呼叫端 `read.ts`）而不是各處補，Requirement 1 第 5 條靠它成立 |
| 被踢沒人接手 | `kickedWithoutOwner` 為真，`waiting_items` 加一條 `{ kind: "other", text: "合併佇列把它移出來了，沒有人接手", cell: "verify" }`，`handlingOf` 照原本規則（`cell: "verify"` 看設定）。這一筆**必須算親自決定**：`taskHandling` 對這一條回 `owner`，所以用 `hold: true` |
| 被移出之後派工還在處理那一小段 | 不加規則：`kickedWithoutOwner` 為假，照原本的分類 |
| 讀不到佇列 | 不帶標記，也不當作「不在佇列」：這一筆照原本的判斷，沒有新增 `waiting_items` |

### 6.3 詳細頁兩塊（Full Block）

「現在誰在動」只在帶 `fac-evidence`、有開著的 PR 時出現。一次一列：

| 欄位 | 從哪裡來 |
|---|---|
| 誰、做什麼 | `whoIsMoving` 的輸出 |
| 起點時間（絕對時間）、已多久 | 佇列事件的 `at`、PR 的檢查開始時間、派工的狀態；已多久用畫面上的 `now` 減起點，不另外讀 |
| 「等 #N 先合併」的 N | 既有的 `Relations` 的 `blocked_by`，只取還開著的（`waitingOn` 已經做這件事，重用它） |
| 派工下一輪／落後 main／被移出等 CI | 派工狀態（`seed/dispatch-state.json` 的同形資料，既有的 `local/dispatch-*` 讀取）、PR 的 `mergeable_state` |
| CI 狀態 | `PullRequest.ci`（既有） |
| 等廠主的理由 | 還沒按合併、CI 紅、`Task.dispatch_stopped.reason`（既有）、被移出後沒人接手（`kickedWithoutOwner`） |

PR 的 `mergeable_state` 目前 `PullInfo` 沒有：新增 `behind: boolean`，由 `github.ts` 讀 PR 的 `mergeable_state === "behind"` 填，改的檔案列在第 5 節的 `types.ts`、`github.ts`。

「合併佇列的經過」：標題旁寫「送進 a 次、被踢 b 次」；每一列時間、送進或被移出、原因、那一次的 CI（有 `ci_url` 才連）。預設列最近 6 筆，超過就顯示總數與「展開全部」。從沒進過寫「還沒進過合併佇列」。讀不到寫「讀取失敗」與原因，不畫成空狀態。

這一塊用單獨的路由 `GET /api/tasks/:n/queue`，只在開詳細頁時打一次，不放進輪詢（見第 8 節）。

### 6.4 合併按鈕走佇列（Full Block）

`mergePull` 保留前面所有檢查（head sha、證據、審查、CI），然後：

| 佇列狀態 | 做什麼 |
|---|---|
| `ok` | 送進佇列（GraphQL `enqueuePullRequest`，與派工的 `ENQUEUE_MUTATION` 同一個），回 `{ ok: true, position }`；讀不到位置回 `{ ok: true }`（沒有 `position`） |
| `off` | 維持 `PUT /pulls/{n}/merge`，行為與回傳不變 |
| `unreadable` | 不呼叫任何合併，回 `{ ok: false, error: "讀不到合併佇列的狀態，不送" }`。不猜佇列有沒有開，猜錯會走錯那一條路 |

送不進佇列：回 `{ ok: false, error: <GitHub 的原文> }`，不截成「失敗」。`PUT /pulls/{n}/merge` 現在到底會不會被拒，不依賴答案（requirements「沒有人答，照建議走」第 1 條）。

一次只送一個 PR：函式只收一個 `pull`，前端按下去之後按鈕停用到回應回來。

成功之後卡片「馬上」帶「合併中」：前端收到 `{ ok: true }` 就把那一筆的 `pulls[].queue` 在本機補上 `{ position }`，下一次輪詢用伺服器的值蓋掉。

### 6.5 名詞表與預覽資料（Summary Only）

`CONTEXT.md` 依 Requirement 5 補。seed 加三種情境：「在佇列裡」、「被踢過」（經過多筆，含很長的原因）、「讀不到」（網址加 `?seed-fail=queue`，沿用 `seed-fail` 的寫法）。登記進 `contract.json` 的 `preview.scenarios`（4.5）。

## 7. Data Models

見 6.1 的 `QueueState`、`QueueTrail`；`PullRequest` 加 `queue: { position: number; state: string } | null`；`PullInfo` 加 `behind: boolean`。不存任何狀態到磁碟。佇列狀態不進磁碟快取：`DiskSnapshot` 不變，它存的是慢的東西，佇列變得快。

## 8. System Flows

```mermaid
sequenceDiagram
  participant W as 畫面
  participant S as server
  participant G as GitHub
  W->>S: 輪詢 /api/poll
  S->>G: 一次 GraphQL：佇列清單
  S-->>W: Task 帶 queue
  W->>S: 開詳細頁 /api/tasks/N/queue
  S->>G: 時間線事件、merge group 的 run
  S-->>W: 經過
```

| 路由 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 輪詢裡的佇列清單 | 跟著既有輪詢的間隔，一輪一次 | 一次 GraphQL（有沒有開用 ruleset，同一輪最多一次，結果在同一輪內記著） |
| `/api/tasks/:n/queue` | 開詳細頁時一次，之後只在手動重整或按合併之後再讀一次，**不輪詢** | 一個 PR 的時間線 GraphQL 一次、`merge_group` 的 run 清單一次 |

兩個乘起來：畫面開著不開詳細頁，每輪多一次請求；開著詳細頁，開的那一次多兩次請求。輪詢的間隔值照既有設定，實作時查清楚寫進測試的上限（見第 9 節）。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 純函式 | `queue.ts` 的 `whoIsMoving`：Requirement 2 第 3 到 12 條各一個案例，加上順序衝突（同時被移出又落後） |
| `kickedWithoutOwner` | 剛好一輪邊界的前後各一個；PR 已關掉；重新送進去 |
| 待決定判斷 | 排在佇列裡不進待決定卡、待決定頁、分頁標題、通知；四處用同一個判斷（測一次，四處斷言） |
| `mergePull` | 佇列 `ok` 不呼叫 `PUT /merge`（斷言沒被呼叫）；`off` 呼叫它；`unreadable` 兩者都不呼叫；GitHub 拒絕時原文照抄；讀不到位置的成功；保留四個擋法 |
| 空與極端量 | 經過 0 筆、1 筆、22 筆；原因很長；`ci_url` 為 null |
| 請求預算 | 數一段時間內對 GitHub 的請求數：輪詢 N 輪佇列清單請求恰好 N 次；開詳細頁一次恰好兩次；上限寫死，超過就紅，跑在 `checks.json` 的 `commands.test` 裡（4.6） |
| 畫面 | 卡片標記有無；詳細頁每一種列；讀不到時的樣子 |

## 10. Integration & Migration Notes

沒有資料遷移。上線順序依第 3 節：1 → 5 → 2、3、4（三塊互相獨立）。塊 1 合併之後沒有人用它，CI 仍綠。

`mergePull` 在塊 4 上線前仍走 `PUT`。塊 4 之後，佇列開著的預設分支才送進佇列；在那之前按下去可能被 GitHub 拒絕，這是現狀。

## 11. Open Questions / Risks

| 項目 | 風險 | 怎麼辦 |
|---|---|---|
| 「一輪」取 `dispatch.poll` 兩倍或 30 分鐘 | 取短了，派工還沒來得及接手就被算成親自決定；取長了，被踢出來要等更久才亮 | 常數集中在 `queue.ts`，猜錯只改一個值。這是 Requirement 1 第 3 條 |
| GitHub 的 `mergeQueue.entries` 欄位在這個 repo 的 token 下是否讀得到 | 工人的 container 驗證不了 | 讀不到走 `unreadable`，畫面寫讀不到，不壞。實作站在 PR 內文「給其他任務」寫它實測的樣子 |
| 時間線事件的原因欄位名稱（`failed_checks` 等）以 GitHub 實際回的為準 | 名稱對不上，連 CI 的那一條不出現 | 原因照抄原文，只有判 `failed_checks` 才連 CI，其他不連 |
| `behind` 用 `mergeable_state` | 這個欄位 GitHub 是惰性計算，可能暫時是 `unknown` | `unknown` 當作不落後，那一列落到下一順位 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。這一筆加三個 `preview.scenarios` 項目，它改 `up_command` 與它自己的情境 | 不用等 |
| #1215 card-open-decide | 不是，只是改同一個檔案 `src/web/map/MapCard.tsx`。它改 `href`，這一筆加標記 | 不用等 |
| #1286 dispatch-stopped-owner | 不是，只是改同一個檔案。它在 `Task` 加 `dispatch_stopped`、在 `taskHandling` 認它；這一筆在 `PullRequest` 加 `queue`、在 `waiting_items` 加一條。兩邊都讓一筆算親自決定，但判的條件與欄位不同，各自成立 | 不用等 |
| #1292 parent-waiting-children | 不是，只是改同一個檔案。它改 `Place`，這一筆改 `PullRequest`；它改卡片的等待列，這一筆加標記 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 塊 |
|---|---|
| Requirement 1 第 1、2 條 | 6.2 卡片與待決定 |
| Requirement 1 第 3 條 | 6.1 `kickedWithoutOwner`、6.2 |
| Requirement 1 第 4、5 條 | 6.2 待決定的判斷 |
| Requirement 2 第 1 到 12 條 | 6.3 現在誰在動、6.1 `whoIsMoving` |
| Requirement 3 第 1 到 6 條 | 6.3 合併佇列的經過、6.1 `QueueTrail` |
| Requirement 4 第 1、2 條 | 6.4 |
| Requirement 4 第 3 條 | 6.4 本機補 `queue` |
| Requirement 4 第 4、5 條 | 6.4 |
| Requirement 4 第 6、7 條 | 6.4 |
| Requirement 5 第 1 到 3 條 | 6.5 |
