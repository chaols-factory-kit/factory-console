# 技術設計 — task-run-log-2

## 1. Overview

上一版（`specs/task-run-log/`，已上線）的動作清單換成第二版：順序是總覽、動作、工人最後說；動作預設縮成一條；一列最左是開始時間，沒有編號，右邊是花多久與費用；慢的與貴的標橘黃字；展開後超過 12 個才有篩選。server 的 `RunCall` 多帶開始時間與花多久，這是唯一動到 server 的地方。

畫面原稿是 `docs/design/task-run-log-2/`（必須遵循）。字以它的 `README.md` 為準，樣式以 `mock.html` 為準。做不到或覺得不該照做的，停下來問廠主（Requirement 9）。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `RunCall` 多兩個欄位：開始時間、花多久。取自同一份 `.jsonl` 每一筆的 `t` | 多讀檔、多請求、改輪詢間隔 |
| 一個共用的動作清單，六站、單看一輪的頁、手機都用它 | 照做法分組 |
| 分辨站與上線站失敗時的舊清單換掉，不留 | 右欄輪清單與 stepper 外框 |
| 慢的、貴的標色，疊在失敗紅底上對比 4.5 以上 | 改紅底的顏色 |

## 3. Boundary Commitments

| Boundary | 一句話 | 可獨立完成 |
|---|---|---|
| B1 server 時間 | `RunCall` 多 `started_at_ms`、`duration_ms`，型別、server 合成、fixture | 是 |
| B2 動作文字 | 開始時間、花多久、費用、token 行、慢與貴的判斷、「工廠回饋」去除，純函式 | 是 |
| B3 預覽情境 | 預覽的輪帶 `t`，造出新版要錄的幾種輪，登記進合約 | 等 B1 |
| B4 動作清單 | `RunCalls` 重寫：縮起、展開、篩選、列、點開、跑著與失敗的留一列、手機、樣式、顏色對比 | 等 B1、B2 |
| B5 工人最後說 | 放在動作下面、排版、沒有左線、去掉「工廠回饋」 | 等 B2、B4 |
| B6 接線與舊清單 | 分辨與上線失敗時換用 `RunCalls`，刪舊的 `Calls` 與樣式，改各站測試 | 等 B4、B5 |

## 4. Architecture

```mermaid
flowchart LR
  J[jsonl 每筆的 t] --> S[B1 server 合成]
  S --> R[RunRecord]
  R --> T[B2 動作文字]
  T --> L[B4 動作清單]
  R --> L
  L --> M[B5 工人最後說]
  L --> W[B6 各站接線]
  M --> W
  D[B3 預覽情境] -.供驗證站錄.-> W
```

| 節點 | 說明 |
|---|---|
| jsonl | `.factory/runs/*.jsonl`，`tool_use` 與 `tool_result` 各有 `t`（秒，浮點）。本機都有 |
| B1 | 在 `build()` 讀同一批事件，不多開檔 |
| B4 | 本地狀態：展開了沒、篩選選了什麼、翻過哪幾列 |
| B6 | 每一站原本怎麼拿 `record` 就怎麼拿，只換畫的元件 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/shared/run-record.ts` | 改 | B1 |
| `src/server/runs/run-record.ts` | 改 | B1 |
| `src/server/runs/run-record.test.ts` | 改 | B1 |
| `src/web/task/run/RunView.test.tsx` | 改，fixture 補欄位 | B1 |
| `src/web/task/run/RunCalls.test.tsx` | 改，fixture 補欄位，之後 B4 重寫 | B1、B4 |
| `src/web/task/run/callText.test.ts` | 改，fixture 補欄位 | B1、B2 |
| `src/web/task/run/RunRail.running.test.tsx` | 改，fixture 補欄位 | B1 |
| `src/web/task/run/callText.ts` | 改 | B2 |
| `src/web/task/run/callCost.ts` | 新增 | B2 |
| `src/web/task/run/callCost.test.ts` | 新增 | B2 |
| `src/server/seed-traces.ts` | 改 | B3 |
| `src/server/seed-traces.test.ts` | 改 | B3 |
| `.factory/contract.json` | 改，只動 `preview.scenarios` | B3 |
| `src/web/task/run/RunCalls.tsx` | 改 | B4 |
| `src/web/task/run/CallRow.tsx` | 新增 | B4 |
| `src/web/task/run/CallFilter.tsx` | 新增 | B4 |
| `src/web/styles.css` | 改 | B4、B5、B6 |
| `src/web/task/run/RunLastSaid.tsx` | 新增 | B5 |
| `src/web/task/run/RunLastSaid.test.tsx` | 新增 | B5 |
| `src/web/task/stations/Triage.tsx` | 改 | B6 |
| `src/web/task/stations/runningLog.ts` | 改 | B6 |
| `src/web/task/stations/stations.test.tsx` | 改 | B6 |
| `src/web/task/run/RunView.tsx` | 改 | B6 |
| `src/web/task/stations/StationRunningLog.budget.test.tsx` | 改 | B6 |

`seed-traces.ts` 與「預覽的輪帶 `t`」實際在哪支檔，B3 動手時先 grep 確認（上一版 design 同一句）。`RunCall` 的 fixture 可能還在別的測試檔，B1 以型別檢查找出全部。

## 6. Components & Interfaces

### B1 server 時間（Full Block）

`RunCall` 多兩個欄位，兩個都是必填，讀不到寫 `null`：

| 欄位 | 型別 | 怎麼算 |
|---|---|---|
| `started_at_ms` | `number \| null` | `tool_use` 事件的 `t` 乘 1000 四捨五入。`t` 不是有限數字就是 `null` |
| `duration_ms` | `number \| null` | 同一個 id 的 `tool_result` 的 `t` 減 `tool_use` 的 `t`，乘 1000 四捨五入，下限 0。沒有 `tool_result`（進行中）、或任一個 `t` 讀不到，是 `null` |

邊界條件：

| 情況 | 結果 |
|---|---|
| 負數（兩個時鐘亂掉） | 0 |
| 同一個 `tool_result` 出現兩次 | 取第一次，不覆寫 |
| 只讀了尾端、`tool_use` 被切掉 | 那個 `tool_result` 找不到對象，照現狀略過 |

`build()` 在既有的 `for (const ev of events)` 迴圈裡做，不多讀檔。`RunRecord` 的路由與 `useRunRecord` 不改，欄位跟著物件過去。

畫面欄位從哪來（B1 只管 server 這一側）：開始時間、花多久，新增 `RunCall.started_at_ms`、`RunCall.duration_ms`。

### B2 動作文字（Full Block）

`callText.ts` 保留 `describeCall`、`summaryLine`、`formatTokensShort`。新增 `callCost.ts`，匯出：

| 名字 | 簽名 | 規則 |
|---|---|---|
| `formatClock` | `(ms: number \| null) => string` | 本機時區 `HH:MM:SS`，補零；`null` 回空字串 |
| `formatDuration` | `(ms: number \| null, pending: boolean) => string` | `pending` 為真回「進行中」；`null` 回空字串；小於 1000 回 `<1s`；其餘取整秒（四捨五入），滿 60 寫 `1m8s`，秒不補零，整分寫 `2m0s` |
| `formatCostShort` | `(usd: number \| null) => string` | `null` 或不是有限數字回空字串；四捨五入到分後是 0 寫 `<$0.01`；其餘 `~$0.04` |
| `isSlow` | `(ms: number \| null) => boolean` | `ms >= 60_000` |
| `isCostly` | `(usd: number \| null) => boolean` | 四捨五入到分後 `>= 0.06` |
| `rowCosts` | `(steps: RunStep[]) => (number \| null)[]` | 攤平後每個動作的費用：一個 step 的費用只放在那個 step 的第一個動作，其餘 `null`；step 沒有 `cost_usd` 全部 `null` |
| `tokenLine` | `(step: RunStep, callsInStep: number) => string \| null` | `step.tokens` 是 `null` 回 `null`；否則 `token +<讀+寫>（讀 <input+cache_creation>、寫 <output>） · <formatCostShort>`，`callsInStep > 1` 再接 ` · N 個動作合計`；費用讀不到時那一段省略。數字用 `formatTokens`，不算 `cache_read` |
| `splitFeedback` | `(summary: string) => string` | 去掉標題是「工廠回饋」的那一節（從該標題行到下一個同級或更高的標題、或文末）。沒有那一節原樣回傳 |

規則：

| 項目 | 規則 |
|---|---|
| 進行中的費用 | 一輪還在跑（`alive === "running"`）時 B4 不呼叫 `rowCosts`，所以不寫（Requirement 3 第 2 條） |
| 讀不到的格 | 一律回空字串，呼叫端不畫那一格，不猜（Requirement 2 第 6 條） |
| 寫檔被截短 | `describeCall` 現狀已經用 `str(obj,"file_path") ?? raw`，被截短時 `raw` 是半截 JSON。改成：解析失敗時，用規則式（`"file_path":"…"` 的第一個字串）撈檔名，撈不到才用 `raw`。`Read`、`Edit`、`Write` 都一樣（Requirement 2 第 5 條） |
| 4.5 單位 | `formatCostShort` 與既有 `formatCost`（「約 $0.04」）並存：總覽沿用後者，列用前者 |

### B3 預覽情境（Summary Only）

預覽的輪補上 `t`，讓列有開始時間與花多久；加幾筆輪給驗證站錄。見第 10 節。

### B4 動作清單（Full Block）

`RunCalls` 的 props 不變：`steps`、`record`（選用）。內部拆成 `CallRow`、`CallFilter`。

畫面每個欄位從哪來：

| 欄位 | 從哪裡來 |
|---|---|
| 開始時間 | `RunCall.started_at_ms`，經 `formatClock`（新增，B1） |
| 動詞、目標 | `describeCall`（已有；B2 改寫檔被截短） |
| 失敗或被擋 | `RunCall.status`（已有） |
| 花多久 | `RunCall.duration_ms` 與 `status === "pending"`，經 `formatDuration`（B1 新增欄位） |
| 費用 | `RunStep.cost_usd` 經 `rowCosts`（已有） |
| 點開的 token 行 | `RunStep.tokens`、`RunStep.cost_usd`，經 `tokenLine`（已有） |
| 展開的完整內容 | `RunCall.input`、`RunCall.error`（已有） |
| 總覽 | `summaryLine`（已有） |
| 跑著 | `record.alive`（已有） |
| 失敗那一輪 | `record.outcome === "failure"`（已有） |

行為：

| 項目 | 規則 |
|---|---|
| 預設縮著 | 一條「展開動作」按鈕（`<button aria-expanded="false">`），一列都不畫。不用 `<details>` |
| 展開 | 全部動作由舊到新。列表上下各一條「收起動作」。沒有「看前面 N 個動作」，`RUN_CALLS_LIMIT` 刪掉 |
| 跑著、縮著 | 那一條下面畫最後一個 `pending` 的動作，沒有費用，花多久寫「進行中」 |
| 工人失敗、縮著 | 那一條下面畫最後一個動作，不管狀態；它的費用照常寫 |
| 跑著而最後一個動作不是 `pending` | 縮著時下面畫最後一個動作（它就是「現在停在這」）。花多久照常寫 |
| 縮著時留的那一列 | 跟展開後的列同一個元件、一樣可以點開看內容；它不算在展開裡，展開時不重複畫 |
| 篩選出現 | 展開後動作數大於 12，畫 `CallFilter`；12 以內不畫 |
| 篩選項 | 全部、失敗、各種動詞，各帶數量；動詞依數量由多到少，同數量依第一次出現的先後。沒有失敗不畫「失敗」。一次選一個 |
| 篩選與列 | 篩選只決定畫哪幾列，列仍由舊到新；頭尾的「收起動作」不受篩選影響 |
| 點「N 個失敗」 | 展開；動作數大於 12 時同時選「失敗」。動作數 12 以內只展開 |
| 一列 | 開始時間、動詞、目標、失敗或被擋、花多久、費用，由左到右。沒有編號 |
| 失敗列 | 紅底、「失敗」兩字，展開後預設攤開錯誤訊息（沿用現狀的翻轉集合，鍵改用動作在攤平後的位置） |
| 被擋列 | 「被擋」兩字與 `Blocked` 圖示，不用紅底 |
| 標色 | 花多久 `isSlow`、費用 `isCostly` 時，那一格 `data-warn="true"`，樣式用 `var(--warn)` 與 `font-weight: 700`，不改底色 |
| 點開一列 | 原本的完整內容上面多一行 `tokenLine`；`tokenLine` 回 `null` 就不畫那一行 |
| 手機 | 寬度 `max-width: 640px`（沿用既有手機斷點，B4 動手時 grep `@media` 確認）：列只畫開始時間、動詞、目標、花多久；費用只在點開的 token 行看得到。目標 `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap` |
| 純文字 | 內容一律當純文字，不用 `dangerouslySetInnerHTML` |

顏色對比（Requirement 3 第 7 條）：

| 項目 | 規則 |
|---|---|
| 現況 | 淺色的 `--warn` 是 `#b35900`，疊在失敗紅底上量到 4.37，不夠 |
| 做法 | 新增一個變數 `--warn-on-danger`，只用在 `.run-call[data-status="failed"] [data-warn]`。淺色取比 `--warn` 更深的橘，深色沿用 `--warn`。數值由 B4 動手時用對比公式量到 4.5 以上，再寫進 `styles.css` |
| 測試 | 一支測試讀 `styles.css` 的兩個變數與失敗紅底，算對比，深淺各一，低於 4.5 就紅 |

### B5 工人最後說（Summary Only）

`RunLastSaid` 接 `record`，畫在動作那一塊下面。`record.outcome` 是 `null`（跑著）、`summary` 是空的、或去掉「工廠回饋」之後是空的，都不畫。排版用 `src/web/Text.tsx` 的 `Text`（B5 動手時確認它吃 Markdown 字串）；拿掉 `.run-last-said` 左邊的線。`RunCalls` 不再畫工人最後說。

### B6 接線與舊清單（Summary Only）

| 地方 | 改什麼 |
|---|---|
| `Triage.tsx` 的 `Failed` | 工人失敗時，讀那一輪紀錄後畫 `RunCalls`（傳 `record`），刪 `Calls`、`CallList`、`CALL_KIND`、標題「失敗前最後的動作」與副標「工具呼叫」 |
| `Triage.tsx` 其他 | `Running`、`DoneRun` 已經用 `RunCalls`，只確認不重複畫 |
| `runningLog.ts` | 刪 `RECENT_CALLS`（沒人引用才刪） |
| `styles.css` | 刪 `.triage-calls-list` 與它的子規則 |
| `RunView.tsx` | 確認 run 段頁用 `RunCalls` 的結果，沒有第二份工人最後說 |
| 測試 | `stations.test.tsx` 的 `.triage-calls-list` 斷言改成斷言它不存在；請求預算測試換成新版的 |

## 7. Data Models

只多 `RunCall` 的兩個欄位（B1）。`RunStep`、`RunRecord`、`RunTotal` 不變。

```mermaid
classDiagram
  class RunCall {
    name
    input
    status
    error
    started_at_ms
    duration_ms
  }
  RunStep "1" --> "*" RunCall
  RunRecord "1" --> "*" RunStep
```

| 欄位 | 值 |
|---|---|
| `started_at_ms` | epoch 毫秒或 `null` |
| `duration_ms` | 毫秒或 `null`；`null` 且 `status === "pending"` 是進行中 |

## 8. System Flows

```mermaid
sequenceDiagram
  participant Rail as 右欄 RunRail
  participant Srv as server 合成
  participant Mid as 中欄 那一步
  participant Log as RunCalls
  Rail->>Srv: 讀那一輪（照舊，一次）
  Srv-->>Rail: RunRecord（每個動作多兩個欄位）
  Rail-->>Mid: share.live
  Mid->>Log: record
  Log->>Log: 縮著只畫總覽與最多一列
```

被反覆叫的東西：

| | 多久一次 | 一次做多少事 |
|---|---|---|
| server 合成 | 跑著時照舊（右欄每次輪詢一次） | 讀同一份 `.jsonl` 與 `.log` 各一次，每個事件多算兩個減法 |
| `RunCalls` 重畫 | 右欄每次拿到新紀錄一次，沒有計時器 | 攤平全部動作 O(n)；縮著畫最多一列，展開才畫全部。n 在 300 以內是毫秒級 |
| 「進行中」 | 不跳秒，是靜態字 | 零 |
| 新增請求 | 零 | 零 |

展開後一次畫全部動作：這是廠主要的（「55 個動作由舊到新全部列出」），不再有 12 個上限。n 很大時畫的列數等於 n，所以第 11 節列風險，第 9 節排一條上限測試。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `run-record.test.ts` | `t` 算出 `started_at_ms` 與 `duration_ms`；沒有 `tool_result` 是 `null`；缺 `t` 是 `null`；負數是 0；重複的 `tool_result` 取第一次；沒有多讀檔（讀檔次數與換版前相同） |
| `callCost.test.ts` | `formatClock`、`formatDuration`（`<1s`、`33s`、`1m8s`、`2m0s`、進行中、`null`）、`formatCostShort`（`~$0.04`、`<$0.01`、`null`）、`isSlow` 在 59999 與 60000、`isCostly` 在 `$0.055`（四捨五入成 0.06，算貴）與 `$0.054`、`rowCosts` 只放第一列、`tokenLine`（讀＝input＋cache_creation、不含 cache_read、單一動作不寫合計、tokens 為 `null` 回 `null`）、`splitFeedback` |
| `callText.test.ts` | 寫檔被截短時顯示檔名；`Read`、`Edit` 同 |
| `RunCalls.test.tsx` | 預設縮成一條、沒有 `<details>`；點開由舊到新、上下各一條收起；再點縮回；沒有「看前面」；12 個沒有篩選、13 個有；篩選數量與排序；沒有失敗不畫「失敗」；點「N 個失敗」展開並在大於 12 個時只看失敗；一列左到右的順序且沒有編號；標色的 `data-warn`；點開一列有 token 行；跑著縮著時下面留進行中那一列且沒有費用；失敗輪縮著時留最後一列 |
| `RunLastSaid.test.tsx` | 在動作下面；跑著不畫；沒有「工廠回饋」；沒有左線的樣式 |
| 對比測試 | 見 B4 |
| 請求預算 | `StationRunningLog.budget.test.tsx`：數 `fetch`，換版前後相同；300 個動作時縮著畫的列數不超過 1 加 1，展開畫的列數等於 300，且重畫次數不超過寫死的上限 |
| 各站接線 | `stations.test.tsx`、`RunView.test.tsx`：六站與 run 段頁的順序是總覽、動作、工人最後說；沒有「失敗前最後的動作」與「工具呼叫」 |
| 預覽 | B3 的 seed 測試：每一種情境的輪存在、形狀對、有 `t` |
| 驗證站證據 | 驗證站產：六站各一張、縮起、展開、只看失敗、還在跑、分辨與上線失敗、手機、深淺色，並與 mock 並排。見 `tasks.md` |

這些測試都在 `checks.json` 的 `commands.test` 裡。

## 10. Integration & Migration Notes

上線順序：B1 與 B2 先（沒有畫面）→ B3 → B4 → B5 → B6。

| 中間狀態 | 說明 |
|---|---|
| B1 合併後 | 欄位多了，畫面不變。每個 `RunCall` 的 fixture 同一筆補上，CI 綠 |
| B4 合併後、B5 之前 | `RunCalls` 不再畫工人最後說，各站暫時看不到；這個中間狀態不可接受，所以 B4 先保留舊的工人最後說一段，B5 搬走時一起刪。順序：B4 保留、B5 換成新的、B5 刪舊的 |
| B5 合併後、B6 之前 | 分辨與上線失敗時還是舊清單。可以接受，B6 合併才完整 |

**預覽情境（4.5）。** 查過 `preview.scenarios`：上一版已有 #9701（做完、26 個動作、1 失敗、1 被擋）、#9702（工人剛起來）、#9703（讀不到與沒有存）、#9704（跑著、最後一個動作進行中）。要新增的有：

| 情境 | 造法 | 驗證用在 |
|---|---|---|
| 動作有開始時間與花多久，含慢的（滿 1 分鐘）與貴的（`~$0.06` 以上） | 改 #9701 的 seed `.jsonl`，每個 `tool_use`、`tool_result` 補 `t`；其中一個動作間隔 1 分 42 秒、一個 step 的費用 `~$0.06`；失敗那一列也是慢的（疊色） | 標色、疊在失敗紅底上 |
| 做完、55 個動作、超過 12 個才有篩選 | seed 加一個任務，一輪 55 個動作，4 個失敗，多種動詞 | 篩選、點「4 個失敗」 |
| 做完、只有 11 個動作 | seed 加一個任務，一輪 11 個動作 | 沒有篩選 |
| 分辨站失敗、上線站失敗 | seed 各加一個任務，最後一輪結果是失敗，有動作 | 舊清單換掉 |
| 工人失敗的那一輪（實作站） | seed 加一個任務，最後一輪 `outcome: "failure"`，最後一個動作是失敗 | 縮著時留最後一列 |
| 寫檔被截短 | 在 55 個動作那一輪放一筆 `Write`，`input` 是被截斷的半截 JSON | 顯示檔名 |

這些都只要改初始資料，沒有預覽專用程式要改。B3 把它們登記進 `contract.json` 的 `preview.scenarios`（`name`、`how`、`from`），任務內文寫明「改 `contract.json` 的 `preview.scenarios`」。上一版 #9701 到 #9704 若已有同名情境，B3 改寫那幾條的 `how` 而不是另加一條。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。它改 `up_command` 與自己的情境，這一筆加自己的情境 | 不用等 |
| #2670 article-lightbox | 不是，只是改同一個檔案 `.factory/contract.json` 與 `src/web/styles.css`。它加文章圖的情境與燈箱按鈕樣式，這一筆加執行紀錄的情境與樣式 | 不用等 |
| #2742 triage-tags | 不是，只是改同一個檔案 `.factory/contract.json`、`src/web/styles.css`、`src/web/task/stations/Triage.tsx`。它改「路線說明」那一步與標籤樣式，這一筆改 `Failed` 與刪舊的 `Calls`，不同的函式 | 不用等 |

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 展開後不再有上限 | 廠主要全部列出。一輪動作很多（例如 1,000 個）時畫的列數等於動作數。上限測試先守 300 個。若真實紀錄超過，是下一筆任務（虛擬捲動），不在這一筆 |
| 舊紀錄沒有 `t` | 本機 5,856 輪都有，但被切掉的尾端可能缺。缺就留空，不猜 |
| `~$0.06` 的門檻 | 取自最近 1,500 輪各標約 3%（原稿 README）。紀錄多起來分布可能變，門檻寫成兩個具名常數，要調只改一處 |
| 「進行中」不跳秒 | 靜態字，不是計時器。若廠主之後要看進行了多久，是新任務 |
| 手機斷點 | 手機的寬度判斷沿用既有斷點，B4 動手時確認是哪一個；找不到就停下來問，不自己訂 |
| 與 mock 不一致 | mock 的細部尺寸（字級、間距）以 `mock.html` 為準。B4 在同樣寬度並排對照，列進 PR |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| Requirement 1 第 1 條 | B4（動作）、B5（工人最後說）、B6（各站排序） |
| Requirement 1 第 2、3、4、5 條 | B4 |
| Requirement 2 第 1、2、3 條 | B2（時間字）、B4（列） |
| Requirement 2 第 4 條 | B2 |
| Requirement 2 第 5 條 | B2 |
| Requirement 2 第 6 條 | B2、B4 |
| Requirement 2 第 7 條 | B4 |
| Requirement 3 第 1 條 | B2 |
| Requirement 3 第 2 條 | B4 |
| Requirement 3 第 3 條 | B2（`rowCosts`）、B4 |
| Requirement 3 第 4、5、6、7 條 | B2（`isSlow`、`isCostly`）、B4（樣式與對比） |
| Requirement 4 第 1、2、3、4、5 條 | B4 |
| Requirement 5 第 1、2、3 條 | B2（`tokenLine`）、B4 |
| Requirement 6 第 1、2 條 | B4 |
| Requirement 7 第 1、2、3、4 條 | B2（`splitFeedback`）、B5 |
| Requirement 8 第 1、2 條 | B4、B6 |
| Requirement 8 第 3 條 | B6 |
| Requirement 8 第 4 條 | B1 |
| Requirement 8 第 5 條 | B1（讀檔次數測試）、B6（請求預算） |
| Requirement 8 第 6 條 | B4 |
| Requirement 9 第 1 條 | B4（動手前讀 README 與 mock，偏離就停）、B6 |
| （情境供驗證站錄） | B3 |

B3 不對到驗收條件：它讓驗證站錄得到標色、篩選、失敗與跑著的情境，是 4.5 規定要排的前置。
