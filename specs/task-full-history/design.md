# 技術設計 — task-full-history

## 1. Overview

任務頁右欄的「標籤經過」換成一顆「完整歷史」按鈕。點了，中欄換成歷史頁：五種來源的事件照時間排、可以篩、可以看原始資料。

目前 `Task` 身上沒有歷史要的全部資料：它只有狀態標籤事件（`label_events`）、分站的留言與 `decisions`。關掉、重開、連到 PR、PR 每一輪的風險說明、合併佇列、列輪資料都不在上面。所以新增一條 server 路由 `GET /api/tasks/:number/history`，把五種來源合成一份清單。右欄與歷史頁讀同一份。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 一條只讀的歷史路由，每個來源各自成敗 | 寫入：不貼標籤、不留言 |
| 右欄一顆按鈕、筆數、最近一筆 | 改標題、改內文、blocked-by、push、`spec.json` 的歷史（下一版） |
| 中欄歷史頁：篩選、原始資料開關、依日期分組 | 展開動作紀錄、每一輪的結束時間與 token |
| 網址 `#/task/<編號>/history` | 右欄其他區的改動（#2377 到 #2380） |

## 3. Boundary Commitments

| # | 塊 | 範圍 | 等誰 |
|---|---|---|---|
| 1 | 歷史資料 | 型別、server 合成與路由、前端讀取的 hook、初始資料 | 無 |
| 2 | 歷史頁 | 路由解析、中欄歷史頁、篩選、原始資料、回到連結 | 1 |
| 3 | 右欄入口 | 右欄換成按鈕、筆數、最近一筆、寬度與換行 | 1、2 |

塊 1 沒有畫面，驗證看測試。塊 1 帶初始資料，排在要錄畫面的塊之前（需求要「來源最多」「文字最長」的情況）。塊 3 等塊 2：不然按鈕指到還認不得的網址。

## 4. Architecture

```mermaid
flowchart LR
  A[GitHub 時間線] --> S[歷史合成]
  B[PR 與每一輪] --> S
  C[決定] --> S
  D[列輪資料] --> S
  E[派工停手與等待] --> S
  S --> R["GET /api/tasks/:number/history"]
  R --> H[useTaskHistory]
  H --> Rail[右欄按鈕]
  H --> Page[中欄歷史頁]
```

| 部分 | 說明 |
|---|---|
| 歷史合成 | server 端一個函式。前四種來源的輸入就是 `GET /api/tasks/:number` 與 `GET /api/tasks/:number/runs` 已經在讀的東西，不新增 GitHub 讀取種類；合併佇列用既有的 `getQueueTrail` |
| 路由 | 只有 GET，不送任何 GitHub 事件。沒有 reader 回 404 找不到；編號不合法回 400。沿用任務路由的寫法 |
| 成敗 | 一個來源讀不到，只那個來源進 `failed`，其他照常 |
| 前端 | `useTaskHistory(number)` 在 `TaskPageBody` 呼叫一次，右欄與中欄共用同一份結果，不各讀一次 |
| 篩選與原始資料 | 頁內 state，不進網址 |
| 回到 | `TaskPageBody` 用 ref 記最後一個不是歷史頁的站。重整後 ref 沒了，回到跟隨的現在那一站 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/shared/history.ts` | 新增：型別與來源名稱 | 1 |
| `src/server/history/build.ts` | 新增：五種來源合成、標籤事件合成一句 | 1 |
| `src/server/routes/history.ts` | 新增：路由 | 1 |
| `src/server/app.ts` | 改：註冊路由 | 1 |
| `src/web/api.ts` | 改：`fetchHistory` | 1 |
| `src/web/task/history/useTaskHistory.ts` | 新增：讀取與重讀 | 1 |
| `seed/timeline/2381.json` | 新增：五種來源齊全、一天事件很多、文字很長的任務時間線 | 1 |
| `seed/issues.json` | 改：加上面那一筆任務 | 1 |
| `scripts/seed-verify.mjs` | 改：檢查涵蓋這幾種情況 | 1 |
| `docs/tech-spec.md` | 改：資料模型表加 `HistoryResponse` | 1 |
| `src/web/route.ts` | 改：認 `history` 段 | 2 |
| `src/web/task/stepHref.ts` | 改：`historyHref`、`historyOfSegments` | 2 |
| `src/web/task/useFollow.ts` | 改：歷史頁開著不算跟隨中 | 2 |
| `src/web/task/TaskPage.tsx` | 改：中欄換成歷史頁 | 2 |
| `src/web/task/TaskRoute.tsx` | 改：傳 `history` | 2 |
| `src/web/App.tsx` | 改：把路由的 `history` 傳下去 | 2 |
| `src/web/task/history/HistoryPage.tsx` | 新增：標題、篩選、原始資料開關、列表 | 2 |
| `src/web/task/history/HistoryRow.tsx` | 新增：一列 | 2 |
| `src/web/task/history/history.module.css` | 新增：樣式 | 2 |
| `src/web/task/InfoRail.tsx` | 改：「標籤經過」換成按鈕 | 3 |
| `src/web/task/history/HistoryLink.tsx` | 新增：按鈕、筆數、最近一筆 | 3 |
| `src/web/task/history/historyLink.module.css` | 新增：樣式 | 3 |

另一份規格也改到 `InfoRail.tsx` 時，照 `push-spec.sh` 印的處理；見最後一節。

## 6. Components & Interfaces

### 6.1 歷史資料（Full Block）

`HistoryEntry`：

| 欄位 | 型別與意思 |
|---|---|
| `at` | ISO 字串，排序用 |
| `source` | `status`、`run`、`pr`、`decision`、`dispatch` 其中之一 |
| `text` | 一句白話，不含換行 |
| `raw` | `{ event: string; label?: string; actor?: string }`，原始資料開關要顯示的 |
| `run` | 選填，第幾輪。只有 `run` 來源有，歷史頁用它連到那一輪的執行紀錄 |

`HistoryResponse`：`entries`（新到舊）與 `failed`（`{ source, reason }` 清單）。

| 來源 | 輸入（既有） | 產出的列 | 讀不到時 |
|---|---|---|---|
| `status` | `getTimeline` | 標籤、留言（一行摘要）、連到 PR、關掉、重開。同一個 `at`（到秒）的貼與撕合成一列「換到 <站或狀態>」，其餘標籤寫「貼上／撕掉 <標籤>」 | `status`、`pr`、`decision`、`dispatch` 一起進 `failed`：它們都從同一次 `toTask` 來 |
| `pr` | `toTask` 的 `pulls`：開 PR、`rounds` 每一輪的風險說明與證據、`getQueueTrail`、合併 | 每個事件一列 | 佇列讀不到只讓 `pr` 進 `failed`，其他 PR 列照放 |
| `decision` | `Task.decisions` | 與右欄同一份，一則一列，文字用 `decisionLine` | 同 `status` |
| `run` | `listRuns` | 每一輪一列：寫站、第幾輪、開始，並寫結果（成功、失敗、其他、沒有結果）。一輪只有一列，因為結束時間不讀 | `run` 進 `failed` |
| `dispatch` | `Task.waiting_note`、`Task.dispatch_stopped` | 等待的理由一列、停手的留言一列 | 同 `status` |

欄位從哪來（4.4）：

| 畫面欄位 | 從哪拿 |
|---|---|
| 筆數 | `HistoryResponse.entries.length`（新增） |
| 最近一筆的時間與一句 | `entries[0].at`、`entries[0].text`（新增） |
| 標題下的時間範圍 | `entries` 最舊與最新的 `at`（新增） |
| 每列的時間、來源、一句白話 | `HistoryEntry.at`、`source`、`text`（新增） |
| 原始資料那一行 | `HistoryEntry.raw`（新增） |
| 進那一輪的連結 | `HistoryEntry.run` 加既有的 `runHref(number, n)` |
| 任務編號 | 路由的 `number`（既有） |

邊界條件：

| 情況 | 行為 |
|---|---|
| 留言是派工的停手留言 | 只放進 `dispatch`，不在 `status` 重複 |
| 一輪的 `started_at` 是 null | 排不進時間。不列，並讓 `run` 的 `failed` 寫「N 輪沒有開始時間」，不要吞掉 |
| `dispatch_stopped.at` | 停手的列用它。等待的理由沒有時間：用現在這一個狀態標籤最後一次貼上的時間；找不到就不列這一列 |
| 沒有任何事件 | `entries` 空陣列，`failed` 空陣列 |
| 同一個 `at` | 穩定排序，保持來源順序，不讓列跳來跳去 |

### 6.2 歷史頁（Full Block）

| 項目 | 規則 |
|---|---|
| 網址 | `#/task/<編號>/history`。`parseRoute` 多回傳 `history: true`，沒有這一段的舊網址解析結果不變，也沒有這個欄位 |
| 中欄 | `history` 在時，`TaskPageBody` 畫 `HistoryPage`，優先順序跟 `run` 同一層。左欄、右欄不動 |
| 跟隨 | 歷史頁開著不算跟隨中，跟 `run` 一樣：`following` 要求沒有 `history` |
| 回到 | 連結文字「回到 <站名>」。有 ref 就連到那一站，沒有就連到任務頁網址（跟隨的現在那一站） |
| 標題 | 「完整歷史」。下面一行：`#<編號>`、筆數、時間範圍 |
| 篩選 | 六個 chip：全部、狀態、執行、PR、決定、派工。單選，預設全部。色點加字 |
| 原始資料 | 一個勾選，預設不勾。勾了每列下面多一行等寬字：`raw.event`、`raw.label`、`raw.actor`，有哪個寫哪個 |
| 分組 | 依本機日期（沿用 `src/web/time.ts` 的格式化）分組，新日期在前，同一天新時間在前 |
| 空狀態 | 沒有事件：「還沒有紀錄」。篩完沒有：「這個來源沒有紀錄」 |
| 失敗 | 該來源在列表上方寫「<來源>讀不到：<原因>」，其他來源照常。全部都讀不到時整頁寫讀不到並給重試 |
| 找不到 | `TaskPage` 既有的找不到分支先擋掉，歷史頁不重寫 |

寬度與換行（對 R5）：

| 規則 | 做法 |
|---|---|
| chip 不斷開 | `white-space: nowrap` |
| 時間、編號、commit 不換行 | `white-space: nowrap`，`font-variant-numeric: tabular-nums` |
| 一句白話單行 | 刪節號，完整內容放 `title` |
| 會變長的內文 | `-webkit-line-clamp: 2`，`overflow-wrap: anywhere` |
| 文字三層 | 淡色（時間、空狀態、說明）、一般（一句白話）；歷史頁不用粗體 |
| 標題 | 不帶問號、不放問號說明 |

### 6.3 右欄入口（Summary Only）

`HistoryLink` 畫一顆連到 `historyHref(number)` 的按鈕，右邊寫筆數，下面一行淡色字寫最近一筆的時間與一句白話（單行刪節號，`title` 放全文）。讀取中只畫按鈕，筆數與那一行先空著。沒有事件寫 0 與「還沒有紀錄」。讀不到在按鈕下面寫讀不到，按鈕仍可點。右欄不設最大高度、不加捲軸。窄視窗的抽屜（320 px）用同一個元件，樣式不分兩份。

## 7. Data Models

只多 6.1 的兩個型別，放 `src/shared/history.ts`，server 與前端共用。不存任何資料。

## 8. System Flows

```mermaid
sequenceDiagram
  participant P as 任務頁
  participant H as useTaskHistory
  participant S as /history
  P->>H: 掛載
  H->>S: GET，一次
  S-->>H: entries 與 failed
  H-->>P: 右欄與中欄共用
  Note over H: 這一筆的標籤、PR、留言數變了才重讀
```

| 項目 | 數字 |
|---|---|
| 多久被叫一次 | 開任務頁一次。之後只在這一筆的狀態標籤數、PR 數、留言數任一個變了才再讀一次；不輪詢，不計時 |
| 一次做多少事 | 一次 `toTask`（讀取走既有快取）、一次列輪（最多 50 輪，讀目錄不讀 log）、每個 PR 一次合併佇列 |
| 乘起來 | 畫面開著不動的一分鐘：0 次請求，第一次之後沒有 |

「畫面上的現在」不進這一條。時間只用資料裡的 `at`，不因為時鐘走一秒就重讀。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| server 合成 | 五種來源各自的列；同一個 `at` 的貼與撕合成一列；停手留言不重複；一個來源讀不到只讓它進 `failed`；沒有事件；`started_at` 為 null 的輪 |
| 路由 | 編號不合法 400；找不到 404；只有 GET，不呼叫任何寫入 |
| `parseRoute` | `#/task/12/history` 解析；舊網址不多出 `history` 欄位；`#/task/12/history/3` 認不得 |
| 歷史頁 | 日期分組與排序；六個篩選；篩完沒有；原始資料預設收起、勾了才有；回到連結兩種；來源讀不到 |
| 右欄 | 沒有「標籤經過」；按鈕連到 `history`；筆數與最近一筆；0 筆；讀不到時按鈕仍可點；沒有 `max-height` 與 `overflow` |
| 樣式 | 讀 CSS 檔斷言 `nowrap`、`line-clamp`、`overflow-wrap: anywhere` 在對的 class 上 |
| 請求預算 | 任務頁開著，假時鐘走 60 秒，`/history` 請求不超過 1 次；換任務才再 1 次。跑在 `commands.test` 裡 |
| 初始資料 | `scripts/seed-verify.mjs` 檢查有一筆任務五種來源都有、有一天事件超過 20 列、有一句超過 200 字。比對從 `seed/` 讀，不寫死筆數 |

## 10. Integration & Migration Notes

三塊依序合併：1、2、3。塊 1 合併後什麼都看不到變化（只多一條路由）。塊 2 合併後可以直接打網址進歷史頁。塊 3 合併後右欄才換。每一塊合併後 CI 都綠：塊 3 之前右欄照舊有「標籤經過」。

## 11. Open Questions / Risks

| 項目 | 處理 |
|---|---|
| 等待的理由沒有時間 | 用現在狀態標籤最後一次貼上的時間；找不到就不列。這是推的，不是派工寫的時間 |
| 標籤換成「站或狀態」的名稱怎麼取 | 沿用 `line` 推導用的派工表與站名，不另寫一份對照。表外的標籤寫「貼上／撕掉 <標籤>」 |
| 一筆任務的留言很多 | `status` 只放一行摘要，全文不進歷史；摘要超過 80 字截斷，原始資料不放全文 |
| 合併佇列讀得慢 | 它只讓 `pr` 這個來源慢；其他來源不等它也算得出來時，路由仍一次回，不分段 |

## 跟別的規格重疊

`InfoRail.tsx`、`TaskPage.tsx`、`route.ts` 可能與其他還沒做完的規格重疊。`push-spec.sh` 印出的編號會逐一補在這裡；沒有印就沒有重疊。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1 第 1、2、3、4 條 | 6.3 右欄入口 |
| R1 第 5、6 條 | 6.3 右欄入口；6.1 邊界條件（沒有事件） |
| R2 第 1、2 條 | 6.2 歷史頁（網址、中欄） |
| R2 第 3、4 條 | 6.2 歷史頁（回到） |
| R2 第 5 條 | 6.2 歷史頁（標題） |
| R2 第 6 條 | 6.2 歷史頁（找不到） |
| R3 第 1 條 | 6.1 歷史資料（五種來源） |
| R3 第 2、3 條 | 6.2 歷史頁（分組） |
| R3 第 4 條 | 6.1 歷史資料（`status` 的合成） |
| R3 第 5、6、7、8、9 條 | 6.1 歷史資料（來源表各一列） |
| R3 第 10 條 | 6.1 歷史資料（`failed`）；6.2 歷史頁（失敗） |
| R3 第 11 條 | 6.2 歷史頁（空狀態） |
| R4 第 1、2、3 條 | 6.2 歷史頁（篩選、空狀態） |
| R4 第 4、5 條 | 6.2 歷史頁（原始資料） |
| R4 第 6 條 | 4 Architecture（篩選與原始資料開關） |
| R5 第 1 至 6 條 | 6.2 寬度與換行 |
| R5 第 7、8 條 | 6.3 右欄入口 |
| R6 第 1、2 條 | 驗證站證據，見 `tasks.md` |
