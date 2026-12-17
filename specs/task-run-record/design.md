# 設計文件 — task-run-record

來源任務：#1748。需求見 `requirements.md`（已核准）。畫面照廠主原稿，不重畫：`docs/design/task-three-columns/`，見 `ui/ref.md`。

## 1. Overview

把任務頁現有的「動作紀錄」（`StationFoot` 裡的 `TraceCard`，以及規格、審查、驗證三站用的 `StationTabs`）與「container」（`ContainerSlot`）換成一個：

- 右欄（#1746 的 `InfoRail`）多一區「執行紀錄」：這筆任務每一輪一列。
- 點一列，網址變成 `#/task/<編號>/run/<第幾輪>`，中間換成那一輪的執行紀錄。
- 資料全部來自 #1745 已經上線的兩條讀取路由：`GET /api/tasks/:number/runs`（輪的清單）與 `GET /api/tasks/:number/runs/:n/record`（一輪的合成紀錄）。**不新增 server 路由，不自己讀 `.log` 或 `.jsonl`。**

#1745、#1746 都已關，它們的東西在預設分支上，這份設計接在它們合併後的樣子上。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 右欄一輪一列，中間顯示一輪 | 資料怎麼合（#1745，已上線） |
| 正在跑的那一輪接新動作 | 外框、左欄、右欄其他區（#1746，已上線） |
| 失敗標紅、只看失敗、被擋與失敗分開 | 閱讀排版與目錄（#1747） |
| 工人失敗那一站的入口、關卡警示的連結 | 決定的按鈕（#1749） |
| 拿掉舊的兩塊與 `CONTEXT.md` 說明改寫 | 跨輪比較的圖、手機版 |
| 預覽初始資料與情境登記 | 改 `/runs` 與 `/record` 兩條路由的回應 |

## 3. Boundary Commitments

五塊，順序固定 1 → 2 → 3 → 4 → 5。每一塊合併後頁面都能用：塊 1 到塊 4 都只是加東西，舊的兩塊到塊 5 才拿掉。

| # | Boundary | 一句話 | 有畫面 |
|---|---|---|---|
| 1 | 資料、網址與初始資料 | 輪的清單與合成紀錄的前端讀取、一列的合併函式、`run/<n>` 網址、預覽的初始資料與情境登記 | 否 |
| 2 | 中間：一輪的執行紀錄 | 打 `#/task/<編號>/run/<n>` 看得到一輪：總覽、總結、動作清單、只看失敗、被擋 | 是（只從網址進） |
| 3 | 右欄：每一輪一列 | `InfoRail` 多「執行紀錄」區，點一列換中間，標亮、標記、各種缺資料的字 | 是 |
| 4 | 正在跑 | 正在跑的那一輪：動作接在下面、狀態與已跑多久、右欄那一列顯示最後一個動作、讀不到 Docker | 是 |
| 5 | 取代舊的兩塊 | 工人失敗那一站的入口、關卡警示連到那一輪、拿掉動作紀錄與 container 兩塊、`CONTEXT.md` | 是 |

## 4. Architecture

```mermaid
flowchart TB
  P[TaskPageBody] --> R[InfoRail 右欄]
  P --> M[中間 RunView]
  R --> RR[RunRail 執行紀錄區]
  RR --> UL[useRunList]
  RR --> W[useRunningRecord 正在跑的那一輪]
  M --> UR[useRunRecord 一輪]
  UL --> A1[GET runs]
  UR --> A2[GET runs n record]
  W --> A2
  T[task.line.stations trace] --> J[runRows 合併]
  A1 --> J
  J --> RR
```

| 元件 | 說明 |
|---|---|
| `useRunList` | 讀一次輪的清單，不輪詢。清單要重讀的時機見第 8 節 |
| `runRows` | 純函式。清單加 `task.line.stations[].trace`（已經在 `/api/poll` 裡，不發請求）合成右欄的一列 |
| `useRunRecord` | 讀一輪的合成紀錄。只有中間開著那一輪時才掛載 |
| `useRunningRecord` | 只在有正在跑的輪、而且右欄在畫面上時，每 5 秒讀那一輪一次。中間若開的就是它，兩邊共用同一份結果，不重複請求 |
| 選哪一輪 | 由網址決定，不是元件 state。跟 #1746 選步驟同一個做法 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/run-rows.ts` | 新增。`RunRow` 型別與 `runRows` | 1 |
| `src/shared/run-rows.test.ts` | 新增 | 1 |
| `src/shared/run-text.ts` | 新增。token 總和、費用、跑多久的格式化純函式 | 1 |
| `src/shared/run-text.test.ts` | 新增 | 1 |
| `src/web/api.ts` | 改：加 `fetchRunRecord` | 1 |
| `src/web/task/stepHref.ts` | 改：加 `runHref`、`runOfSegments` | 1 |
| `src/web/route.ts` | 改：`task` 路由多一個 `run` 欄位 | 1 |
| `src/web/task/run/useRunList.ts` | 新增 | 1 |
| `src/web/task/run/useRunRecord.ts` | 新增 | 1 |
| `seed/run-logs/index.json` 與 `seed/run-records/` | 改：補極端的量與讀不到、沒存、被擋的輪，與一筆「讀不到 Docker」正在跑的任務。`seed/` 裡跟這些輪有關的任務（`seed/tasks` 一類）一併補，子任務先查實際檔名 | 1 |
| `scripts/seed-verify.mjs` | 改：檢查新增的幾種都有 | 1 |
| `.factory/contract.json` | 改：`preview.scenarios` 加一列、`allowance` 加輪的時間欄 | 1 |
| `src/web/task/run/RunView.tsx` | 新增。中間一輪的總覽、總結 | 2 |
| `src/web/task/run/RunCalls.tsx` | 新增。動作清單、分組、只看失敗 | 2 |
| `src/web/task/run/RunView.test.tsx` | 新增 | 2 |
| `src/web/task/TaskPage.tsx` | 改：網址有 `run` 時中間換成 `RunView` | 2 |
| `src/web/task/run/RunRail.tsx` | 新增。右欄「執行紀錄」區 | 3 |
| `src/web/task/run/RunRail.test.tsx` | 新增 | 3 |
| `src/web/task/InfoRail.tsx` | 改：加「執行紀錄」區 | 3 |
| `src/web/task/run/useRunningRecord.ts` | 新增 | 4 |
| `src/web/task/run/running.test.tsx` | 新增 | 4 |
| `src/web/task/run/runRecord.budget.test.tsx` | 新增。請求預算 | 4 |
| `src/web/task/StationFoot.tsx` | 改：拿掉動作紀錄與 `ContainerSlot`，保留標籤紀錄 | 5 |
| `src/web/task/TaskPage.tsx` | 改：工人失敗那一站放入口；`StationTabs` 換掉 | 5 |
| `src/web/gate/GateContainerAlert.tsx` | 改：連結換成 `runHref` 的最新一輪 | 5 |
| `src/web/detail/ContainerSlot.tsx`、`src/web/detail/SavedRuns.tsx`、`src/web/detail/useRunLogs.ts` | 刪（若別處無人用；有人用就只刪這個任務頁的那條接線，並在子任務留言） | 5 |
| `CONTEXT.md` | 改：「container」「關卡的 container 警示」兩條 | 5 |

## 6. Components & Interfaces

### 6.1 一列的合併 `runRows`（Full Block）

清單 `RunEntry`（`src/shared/run-log.ts`）只有 `n`、`station`、`started_at`、`result`、`log`，沒有跑多久、token、標記。這些在 `task.line.stations[].trace.rounds`（`TraceRound`）裡，已經在 `/api/poll` 的資料裡，所以合併在前端做，不發請求。

```
interface RunRow {
  n: number; station: Station; started_at: string | null;
  result: "success" | "failure" | "other" | null;
  log: "saved" | "none" | "unreadable";
  duration_ms: number | null; tokens: number | null;
  tokens_high: boolean; duration_high: boolean; repeated_failure: boolean;
}
function runRows(runs: RunEntry[], stations: StationView[]): RunRow[]   // 新的在上
```

| 欄位 | 從哪來 |
|---|---|
| `n`、`station`、`started_at`、`result`、`log` | `RunEntry` 同名欄位 |
| `duration_ms`、`tokens` | 配到的 `TraceRound.duration_ms`、`.tokens`；配不到是 `null` |
| `tokens_high`、`duration_high` | 配到的 `TraceRound` 同名欄位；配不到是 `false` |
| `repeated_failure` | 那一站的 `StationTrace.repeated_failure`，只標在 `result` 是 `failure` 的列 |

**怎麼配：** 同一站內，把 `RunEntry` 與 `TraceRound` 各依開始時間排好，一對一配：兩者開始時間差在 120 秒內、取最近、一個 `TraceRound` 只配一次。差別來自 `RunEntry.started_at` 是檔名（秒），`TraceRound.started_at` 是 span 的開始時間。配不到的列寫「沒有」，不寫 0（需求 2.5）。

排序：`n` 大的在上。正在跑的那一輪（`result` 是 `null`、而且是這筆任務最新的一輪）固定排最上面。

### 6.2 格式化 `run-text.ts`（Full Block，因為費用與 token 的口徑要全頁一致）

| 函式 | 規則 |
|---|---|
| `tokenTotal(t: StepTokens)` | `input + output + cache_read + cache_creation`。跟 `TraceRound.tokens`（`llm.token_count.total`）同口徑，右欄與中間的數字才對得上 |
| `formatCost(usd: number \| null)` | `null` 回「沒有」；否則回「約 $x.xx」，不到 0.01 寫「約 $0.00」。**永遠帶「約」**（需求 2.4） |
| `formatTokens(n: number \| null)` | `null` 回「沒有」；否則千分位 |
| `formatSpan(ms: number \| null)` | `null` 回「沒有」；否則「N 分 N 秒」 |

這四個回傳字串，畫面在數字外面包 `font-variant-numeric: tabular-nums`（需求 2.6，照 `docs/design-system.md` 資料呈現）。時間用 `formatTime`（`src/web/time.ts`）的絕對時間。

### 6.3 網址（Full Block）

| 網址 | 意思 |
|---|---|
| `#/task/<編號>/run/<k>` | 中間顯示第 k 輪（`k` 是 `RunEntry.n`） |
| `#/task/<編號>/run` | 最新的一輪。清單讀到之後網址換成 `run/<k>`（`window.location.replace`，不新增歷史） |
| 其他 | 不變 |

`parseRoute` 的 `task` 多一個欄位 `run: number | "latest" | null`。`run/` 後面不是正整數的，當成認不得，跟現在認不得的站同一條路（`station: "unknown"`）。`run/<k>` 裡的 `k` 清單裡沒有時，中間寫「沒有第 k 輪」，不退回別的畫面。

瀏覽器只送任務編號與 `k`（需求 8.4）：`fetchRunRecord(number, n)` 只收兩個整數。

### 6.4 讀取（Full Block，碰資料來源）

| hook | 讀什麼 | 規則 |
|---|---|---|
| `useRunList(number)` | `GET /api/tasks/:number/runs` | 掛載時一次。不輪詢。世代守衛：換任務或卸載，晚到的回應丟掉（沿用 `useRunLogs` 的寫法）。回 `loading`、`failed(reason)`、`loaded(RunsResult)` |
| `useRunRecord(number, n)` | `GET .../runs/:n/record` | 只在中間開著那一輪時掛載，換 `n` 重讀。回 `loading`、`failed(reason)`、`loaded(RunRecordResult)`。`RunRecordResult` 的 `no-record` 與 `unreadable` 各自一種畫面，不併成一種（需求 6.5） |
| `useRunningRecord(number, n)` | 同上 | 見 6.7 |

`fetchRunRecord` 在 `src/web/api.ts`，跟 `fetchRuns`、`fetchRunLog` 同形狀：回應不合形狀就丟錯，不當成空的。404 回「沒有這一輪」當 `failed`。

### 6.5 中間 `RunView`（Full Block，碰錯誤訊息的顯示）

每個畫的欄位從哪來（`RunRecord`，`src/shared/run-record.ts`）：

| 畫的東西 | 從哪來 |
|---|---|
| 成敗 | `record.outcome`：`success` 成功、`failure` 失敗、`other` 其他、`null` 且 `alive` 是 `running` 為「正在跑」。文字加圖示，不只靠顏色 |
| 時間 | `record.started_at`（絕對時間）與 `record.total.duration_ms`；`total` 是 `null` 寫「沒有」 |
| token | `record.total.tokens` 經 `tokenTotal`；`null` 寫「沒有」 |
| 費用 | `record.total.cost_usd` 經 `formatCost` |
| 模型 | `record.model`；`null` 寫「沒有」 |
| 工人的總結 | `record.summary`，當純文字；`null` 寫「這一輪沒有總結」（需求 2.2） |
| 一組 | `record.steps[i]`：右邊 `tokens` 經 `tokenTotal`、`cost_usd` 經 `formatCost` |
| 一行 | `RunCall.name`、`.input`、`.status`、`.error` |
| 失敗標紅 | `status === "failed"`：紅、圖示、文字「失敗」 |
| 被擋 | `status === "blocked"`：另一種圖示與文字「被擋」，不用紅，與失敗分開（需求 3.5） |
| 錯誤訊息 | `error.kind === "text"` 顯示 `text`；`not-saved` 寫「沒有存錯誤訊息」（需求 3.4） |
| 只看失敗 | 一個切換，只列 `status === "failed"` 的動作，其他收起。純畫面狀態，不改網址 |

邊界：

- `summary`、`input`、`error.text` 一律當純文字（React 文字節點），不用 `dangerouslySetInnerHTML`，不做 markdown（需求 8.3）。
- 超過 100 個動作要能用：動作清單自己捲動，不撐開整頁。
- 一輪沒有任何動作（`steps` 空）：寫「這一輪沒有存動作」（需求 5.3）。
- `no-record`：寫「這一輪沒有存執行紀錄」加 `reason`。`unreadable`：寫「讀不到」加 `reason`。兩者不混成同一句。
- `source === "docker"`（兩個檔案都空、讀 Docker log 退路）：動作清單位置顯示 `docker_lines`，上面標「來自 Docker，不是存下來的檔案」。
- 沒有任何按鈕會啟動、停止、重起或刪除東西（需求 8.1）。

### 6.6 右欄 `RunRail`（Full Block）

| 畫的東西 | 從哪來 |
|---|---|
| 一列：站名與圖示 | `RunRow.station`，用現有 `StationName` |
| 成敗 | `RunRow.result`；`null` 的是正在跑或沒有結果 |
| 跑多久 | `RunRow.duration_ms` 經 `formatSpan` |
| 開始時間 | `RunRow.started_at` 經 `formatTime` |
| token | `RunRow.tokens` 經 `formatTokens` |
| 「偏高」 | `tokens_high` 或 `duration_high` 為真，寫「偏高」並寫是 token 還是時間（沿用 `trace-rules.ts` 的說法，不提費用） |
| 「失敗多次」 | `repeated_failure` 為真 |
| 標亮 | 這一列的 `station` 等於現在看的那一站（`stationOfStep(selected)`，或網址是 `run/<k>` 時第 k 輪的站） |
| 選中的那一輪 | `aria-current`，加粗與左側線，不只靠顏色 |
| 正在跑的最後一個動作 | 第 6.7 |

空的：清單是空的寫「還沒有執行紀錄」（需求 1.7）。清單請求失敗：只有這一區寫「讀取失敗」加原因與重試，其他區照常（需求 6.4）。`log` 是 `none` 的列照樣列，標「這一輪沒有存執行紀錄」（需求 6.1）；`unreadable` 的列標「讀不到」（需求 6.2）。

點一列：`window.location.replace(runHref(number, n))`，跟 #1746 換步驟同一種，不新增歷史。

### 6.7 正在跑（Full Block，會反覆被叫）

「正在跑的那一輪」：清單裡最新那一輪、`result` 是 `null`。

| 情況 | 做什麼 |
|---|---|
| 沒有這樣的輪 | 不發任何 record 請求 |
| 有，右欄在畫面上、分頁看得到（`document.visibilityState === "visible"`） | `useRunningRecord` 每 5 秒讀一次那一輪的 record。右欄那一列用 `steps` 最後一個 call 的名稱與輸入當「最後一個動作」；中間開的就是它時，同一份結果給 `RunView`，不另外請求 |
| 右欄不在畫面上（窄視窗收成「資訊」按鈕、沒打開）或分頁隱藏 | 計時器停，不發請求（需求 4.4） |
| `record.alive === "running"` | 狀態「正在跑」加已跑多久。已跑多久用 `now` 減開始時間，**純前端算，不發請求** |
| `record.alive === "unknown"` | 狀態「不知道還在不在跑」，照樣顯示動作（需求 6.3） |
| `record.alive === "gone"` 或 `outcome` 不是 `null` | 停止輪詢；清單重讀一次，讓那一列換成成功或失敗，並補上總結與費用（需求 4.3） |

動作「一行一行接在下面」：每次讀回來的 `steps` 比上次多出來的 call，接在清單尾端；已經在畫面上的不重畫。`useRunningRecord` 的回應世代守衛同 6.4。

### 6.8 取代舊的兩塊（Summary Only）

- `StationFoot`：拿掉 `動作紀錄` 的 `<details>` 與 `ContainerSlot`，留標籤紀錄（需求 7.3）。
- 規格、審查、驗證三站的 `StationTabs`（現有動作紀錄的另一個入口）換掉：不再畫。
- `InfoRail` 的「其他動作」區是舊動作紀錄的入口，一併拿掉，換成新的「執行紀錄」區。
- 工人失敗的那一站：中間最上面放一個連結「看這一輪的執行紀錄」，連到那一站最新一輪失敗的 `runHref`。清單還沒讀到時寫「讀取中」，不畫連結。
- `GateContainerAlert` 的 `完整 log 與動作紀錄` 連結改指向 `runHref(number)`（最新一輪）。其餘關卡警示邏輯不動。
- `ContainerSlot`、`SavedRuns`、`useRunLogs` 沒有別的使用者就刪；`/api/tasks/:number/containers` 與 `/runs/:n/log` 兩條路由**不動**。
- `CONTEXT.md`「container」與「關卡的 container 警示」兩條，改成指向任務頁右欄的執行紀錄，不新增名詞。

## 7. Data Models

不新增 server 資料模型，不存任何狀態。前端新增型別：`RunRow`、三個 hook 的狀態型別。`RunEntry`、`RunRecord`、`TraceRound` 都不改。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant R as 右欄 RunRail
  participant M as 中間 RunView
  participant S as server
  U->>R: 開任務頁
  R->>S: GET runs（一次）
  S-->>R: 輪的清單
  U->>R: 點一列
  R->>M: 網址變 run/k
  M->>S: GET runs/k/record
  S-->>M: 合成紀錄
```

| 項目 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `GET runs` | 任務頁掛載時一次；有正在跑的輪結束時再一次 | 列一次目錄（`listDirCached`），不讀檔案內容 |
| `GET runs/k/record`（中間） | 開那一輪時一次；那一輪不是正在跑就不再讀 | 兩個檔案各最多 1 MiB；跑完的輪沒有 Docker 退路時多一組 `ps`+`inspect` |
| `GET runs/k/record`（正在跑） | 右欄在畫面上而且有正在跑的輪時每 5 秒一次，且**只有那一輪** | 同上，再加一組 `ps`+`inspect` |
| `runRows` | 清單、`task` 或 `now` 變時重算 | 純記憶體，輪數最多 50（`RUNS_LIST_MAX`） |
| 跑了多久的字 | 每秒一次（`now`） | 一個字串格式化，不發請求 |

「畫面上的現在」每秒變，「上一次拿到資料的時間」只在請求回來時變。已跑多久用前者算，不因為它每秒變就讀一次。

**請求預算（需求 8.6）：** 任務頁開著、沒選任何一輪、沒有正在跑的輪時，只有一次 `GET runs`。有正在跑的輪時，再加每 5 秒一次那一輪的 record，不為任何一輪各發一次。需求 8.6 說的是「列出輪」不得每一輪各發一次；正在跑那一輪的 record 是需求 1.3 要的「最後一個動作」，兩條並存的做法寫在第 11 節第 1 條，請審查站與廠主知道。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元 | `runRows`：配得上、配不上、同一站多輪一對一、時間差超過 120 秒不配、正在跑的排最上面、`repeated_failure` 只標失敗的列 |
| 單元 | `run-text`：`null` 是「沒有」不是 0、費用永遠帶「約」、token 總和四個欄位都加 |
| 單元 | `parseRoute`、`runHref`：`run`、`run/3`、`run/0`、`run/abc`、舊網址不變 |
| 元件 | `RunView`：成功、失敗（有訊息、沒有訊息）、被擋與失敗分開、沒有總結、沒有任何動作、`no-record`、`unreadable`、docker 退路；只看失敗；超過 100 個動作；很長的錯誤訊息；內容含 `<script>` 與 HTML 時當純文字 |
| 元件 | `RunRail`：沒有任何一輪、一輪、很多輪（50）、標亮、「偏高」「失敗多次」、清單失敗不影響其他區、點一列網址變、沒有存與讀不到的列 |
| 元件 | 正在跑：新動作接在尾端、`alive` 三種各一個字、結束後狀態改變並補上總結、右欄不在畫面上時不發請求（假計時器） |
| 元件 | 工人失敗那一站有入口；清單沒讀到時寫讀取中；舊的兩塊不在 DOM 裡；標籤紀錄還在 |
| **請求預算** | 一個測試：掛載任務頁，換七次步驟、開三輪，數 `fetch`：`GET runs` 恰一次，record 只對開過的輪各一次；有正在跑的輪時，假時鐘走 60 秒，record 不超過 13 次（12 次輪詢加開頁一次），而且只對那一輪。超過就紅。跑在 `commands.test`，CI 擋得到 |
| 唯讀 | 測試掃新增的前端檔案：沒有 `POST`、`PUT`、`DELETE`、沒有 `dangerouslySetInnerHTML` |
| 既有 | #1746 的任務頁請求預算測試照樣綠；手機版 `src/web/mobile/` 的測試照樣綠 |

要真瀏覽器才看得到的（右欄標亮、動作清單捲動、正在跑的接行、窄視窗）由驗證站錄證據，不當實作站的完成狀態。

## 10. Integration & Migration Notes

- 1 → 2 → 3 → 4 → 5。到塊 4 為止都只是加：舊的兩塊還在，頁面照常能用。塊 5 才拿掉它們。
- 沒有資料遷移。舊網址照樣能開。
- **預覽造情境（需求 9.6）：** 不改 server。`seed/run-records/docker.json` 本來就能為每一輪事先寫好 `alive`，所以多放一筆任務，它正在跑的那一輪寫 `alive: "unknown"`。登記一個方法進 `.factory/contract.json` 的 `preview.scenarios`：seed 模式，開 seed 裡那一筆任務的任務頁（編號寫在登記的 `how`）。`/record` 路由「query 字串一律忽略」的保證不動。
- **容許清單（需求 9.7）：** `allowance` 加三個 selector：輪的開始時間欄、右欄「跑多久」欄、正在跑的動作列。`allowance_why` 的「十一項」改成十四項。
- 初始資料補的輪：極端量（一輪超過 100 個動作、很長的錯誤訊息、很多輪）、讀不到的輪、沒有存的輪、被擋的動作。已有的成功、失敗、正在跑、沒有總結沿用 `seed/run-records/`。測試不寫死筆數，從目錄列出來比。

### 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它加的是 `4871` 展示版那一條情境與 `up_command`；這份加的是另一條情境與容許清單的 selector，名字與值都不同 | 不用等。這份只在 `scenarios` 與 `allowance` 後面各加，不動 `up_command` 與 `address` |
| #1749（決定的按鈕）、#1747（閱讀排版與目錄） | 不是。同樣碰 `TaskPage.tsx`、`InfoRail.tsx`，加的不是同一個型別、函式或欄位 | 不用等。這份只在 `InfoRail` 加一區、在 `TaskPage` 加 `run` 路由的分支 |

## 11. Open Questions / Risks

| # | 項目 | 說明 | 怎麼辦 |
|---|---|---|---|
| 1 | 需求 1.3 與 8.6、4.4 的緊張 | 1.3 要右欄正在跑的那一列顯示最後一個動作，要讀 record；8.6 寫「不為每一輪各發一次」；4.4 寫「不在畫面上不重讀」 | 照字面兩邊都守：只讀正在跑的那一輪、每 5 秒、右欄在畫面上而且分頁看得到才讀。猜錯了（廠主要的是完全不輪詢）改 6.7 一節 |
| 2 | 清單與 `TraceRound` 配不上 | 時間差 120 秒是建議值。配錯了右欄的跑多久與 token 會錯位 | 改 `runRows` 的一個常數；配不到寫「沒有」不會寫錯數字 |
| 3 | token 口徑 | 右欄的 token 取自 `TraceRound.tokens`，中間的取自 `RunRecord` 四欄總和，兩者假設口徑相同 | 單元測試用 seed 的一輪兩邊比，不一致就紅 |
| 4 | `.log` 是空的舊輪 | 錯誤訊息一律「沒有存錯誤訊息」，是 #1745 的行為 | 不處理，畫面照寫 |
| 5 | 費用是約數 | 每一步的費用是整輪總額照比例攤的 | 畫面一律標「約」，整輪的總額不標 |
| 6 | 刪 `SavedRuns` 等 | 可能有別處引用 | 子任務先 `grep`，有人用就只拆這個任務頁的接線 |

沒有需要廠主先答的題目。兩題照建議走已寫在 `requirements.md`。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.3 | 6.1 `runRows`、6.6 `RunRail`、6.7 |
| R1.4 | 6.6 標亮 |
| R1.5 | 6.3 網址、6.6 點一列 |
| R1.6 | 6.1 標記欄位、6.6 |
| R1.7 | 6.6 空的 |
| R2.1、R2.2 | 6.5 |
| R2.3、R2.4 | 6.5 一組、6.2 `formatCost` |
| R2.5 | 6.2 `null` 回「沒有」 |
| R2.6 | 6.2 等寬數字與絕對時間 |
| R3.1、R3.2、R3.4、R3.5 | 6.5 失敗標紅、被擋、錯誤訊息 |
| R3.3 | 6.5 只看失敗 |
| R4.1、R4.2、R4.3 | 6.7 |
| R4.4 | 6.7 右欄不在畫面上 |
| R5.1、R5.2 | 6.8 工人失敗入口 |
| R5.3 | 6.5 沒有任何動作 |
| R6.1、R6.2、R6.5 | 6.5 `no-record`、`unreadable`；6.6 |
| R6.3 | 6.7 `alive` 是 `unknown` |
| R6.4 | 6.6 清單請求失敗 |
| R7.1、R7.2、R7.3 | 6.8 |
| R7.4 | 6.8 `CONTEXT.md` |
| R7.5 | 6.8 `GateContainerAlert` |
| R8.1、R8.3 | 6.5 邊界；9 唯讀測試 |
| R8.2 | 第 7 節（不存、不送事件） |
| R8.4 | 6.3 |
| R8.5 | 第 1 節（只讀 #1745 合好的那一份） |
| R8.6 | 第 8 節請求預算；9 請求預算測試 |
| R8.7、R8.8、R8.9 | 第 9 節既有測試；不改 CSP 與不變量 |
| R9.1 到 R9.5 | 第 10 節初始資料 |
| R9.6 | 第 10 節造情境 |
| R9.7 | 第 10 節容許清單 |

塊對不到驗收條件：無。
