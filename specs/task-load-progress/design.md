# 技術設計 — task-load-progress

## 1. Overview

已關任務在清單裡是精簡版。任務頁進來後，`useFullTask` 向 `/api/tasks/:number` 讀一次完整版，正式環境要 57 到 75 秒，這段時間畫面只有灰色占位。

這一筆做三件事：

1. server 新增 `GET /api/tasks/:number/load`：一行一個事件，格式與 `/api/load` 同一種，最後一行帶完整的任務。
2. `useFullTask` 改讀這條串流，把進度記成與首頁同形狀的 `LoadState`。
3. 桌面與手機任務頁在讀的時候畫 `LoadingScreen`（首頁那一套），不再畫灰色占位。

舊的 `/api/tasks/:number` 一個字不動。#1873 改它的讀法，兩筆互不卡（見第 10 節）。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 新的串流路由，一項一項回報 | 讓讀取變快（#1873） |
| 讀取畫面列這一筆會讀的四項 | 新增項目、改共用的名稱表與說明文字 |
| 失敗、斷線、找不到、重試 | 其他慢頁（#1874） |
| 預覽造得出讀得慢、讀失敗 | 改舊的 `/api/tasks/:number` 與它的呼叫端（`CacheNote`） |
| 登記進 `contract.json` | 改任務頁前一段（關係、規格、動作紀錄）的讀取畫面 |

## 3. Boundary Commitments

| Boundary | 內容 | 依賴 |
|---|---|---|
| A. 共用型別與讀取器 | 事件型別、四項的 key 清單、把 `runLoad` 的讀串流那一段抽成通用的讀取器 | 無 |
| B. 串流路由與預覽情境 | server 的 `/api/tasks/:number/load`、seed 情境、`contract.json` 登記、路由測試 | A |
| C. 任務頁換上讀取畫面 | `useFullTask` 改讀串流；桌面與手機任務頁畫 `LoadingScreen`；失敗、找不到、重試 | A、B |

三塊檔案互不重疊（第 5 節）。C 排在最後，因為預覽情境（B）要先有，C 的畫面才錄得到。A、B 沒有可操作的畫面。

## 4. Architecture

```mermaid
flowchart LR
  P["任務頁／手機任務頁"] --> H["useFullTask"]
  H --> R["readEvents 讀串流"]
  R --> S["/api/tasks/:number/load"]
  S --> RS["ReadSource 四項讀取"]
  H --> LS["LoadState"]
  LS --> L["LoadingScreen only=四項"]
```

| 元素 | 說明 |
|---|---|
| `/api/tasks/:number/load` | 新。一行一個 JSON。四項：`tasks`、`pulls`、`specs`、`timeline`。最後一行是 `task` 或 `not-found` |
| `readEvents` | 新，抽自 `runLoad`。換行切開、解析、斷線轉成 `broken`。`runLoad` 改用它，行為不變 |
| `LoadState` | 沿用首頁的型別與 `reduceLoad`。`useFullTask` 只把四種進度事件交給它 |
| `LoadingScreen` | 沿用，不改。給 `only` 就只列、只算那四項 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/model.ts` | 改：加 `TaskLoadEvent` | A |
| `src/web/load/pageNeeds.ts` | 改：加 `TASK_LOAD_KEYS` | A |
| `src/web/load/useLoad.ts` | 改：抽出 `readEvents`，`runLoad` 改用它 | A |
| `src/web/load/useLoad.test.ts` | 改：`readEvents` 的測試 | A |
| `src/server/routes/task-load.ts` | 新增：串流路由 | B |
| `src/server/routes/task-load.test.ts` | 新增：事件順序、失敗、找不到、與舊路由逐欄相等、請求預算 | B |
| `src/server/routes/read.ts` | 改：只把 `toTask`、`seedCacheNumber`、`queueReader` 加 `export` | B |
| `src/server/app.ts` | 改：註冊新路由 | B |
| `.factory/contract.json` | 改：`preview.scenarios` 加兩條 | B |
| `src/web/detail/useFullTask.ts` | 改：讀串流、回 `load` | C |
| `src/web/detail/useFullTask.test.ts` | 改或新增 | C |
| `src/web/task/TaskPage.tsx` | 改：讀取中畫 `LoadingScreen`、加找不到 | C |
| `src/web/App.tsx` | 改：把 `load` 傳給 `TaskPage` | C |
| `src/web/mobile/MobileTask.tsx` | 改：讀取中畫 `LoadingScreen`、加找不到 | C |

## 6. Components & Interfaces

### 6.1 A. 共用型別與讀取器（Summary Only）

`TaskLoadEvent` 是 `LoadEvent` 裡 `run`、`count`、`done`、`fail` 四種，加 `{ type: "task"; task: Task }` 與 `{ type: "not-found" }`。`TASK_LOAD_KEYS = ["tasks", "pulls", "specs", "timeline"]`，放在 `UPDATE_LOG_LOAD_KEYS` 旁邊，#1874 沿用同一個寫法。`readEvents(doFetch, url, emit, signal)` 回報 `http-fail`、`broken` 與解析出的事件，三種失敗的原因文字與 `runLoad` 現在的一字不差。

### 6.2 B. 串流路由與預覽情境（Full Block）

**介面：** `GET /api/tasks/:number/load`，回 `application/x-ndjson`，`Cache-Control: no-store`。

| 情況 | 規定 |
|---|---|
| 編號不是純數字 | 400「任務編號不合法」，與舊路由一樣 |
| 沒有 reader 或 line | 404「找不到」 |
| 事件順序 | `tasks`、`pulls`、`specs` 三項同時開始（各送 `run`），各自讀完送 `done`；三項都完成後 `timeline` 才開始。結尾送 `task` |
| `tasks` 項 | `listTasks()` 後找這一筆。`done.total` 是清單筆數 |
| `pulls`、`specs` 項 | 讀的時候帶 `onProgress`，每次送 `count`（已完成、總數）。完成送 `done` 與筆數 |
| `timeline` 項 | 先 `count(0, 1)`，讀這一筆的時間軸與合併佇列（`readQueueInput`），完成送 `count(1, 1)` 與 `done(total 1)`。合併佇列算在這一項裡，不新增項目 |
| 找不到 | `tasks` 項讀完、清單裡沒有這一筆：送 `not-found`，不送 `fail`，其餘項目不再開始，關串流 |
| 某一項失敗 | 送 `fail`（那一項的 key、原因原文），設停止旗標，還沒開始的不開始，關串流。已經在飛的讀取不取消，回來的結果丟掉，不再送事件 |
| 全部完成 | 送 `task`，值與舊路由同一個 `toTask` 的結果；預覽的 `seed-cache` 同樣疊上 `cached_at` |
| 對方取消 | 設停止旗標，不再 enqueue |
| 組任務丟例外 | 送 `fail`，key 是 `timeline`，原因原文 |

組裝用 `read.ts` 已有的 `toTask`、`seedCacheNumber`、`queueReader`，不複製一份。

**預覽情境**（只在 `source === "seed"` 讀，GitHub 模式連看都不看）：

| 參數 | 值 | 效果 |
|---|---|---|
| `seed-task-slow` | 毫秒數，整數，夾在 0 到 5000 | 每一項各自在讀取之前等這麼久；`pulls`、`specs` 另在中間送一次 `count`，讓進度條分好幾段 |
| `seed-task-fail` | `tasks`、`pulls`、`specs`、`timeline` 其中一個 | 那一項丟「預覽模擬的讀取失敗」（訊息寫死） |

參數名刻意不叫 `seed-fail`：`seed-fail-whitelist.test.ts` 用 `seed-fail=` 掃 `contract.json`，新值不該進那一組。

`contract.json` 登記兩條：`name`「任務頁讀取慢」、`name`「任務頁讀取失敗」，`how` 寫網址怎麼加（開一筆已關任務的頁，網址加 `?seed-task-slow=1500`），`from` 是 `specs/task-load-progress/`。

欄位來源（4.4）：沒有畫面。

### 6.3 C. 任務頁換上讀取畫面（Full Block）

**`useFullTask` 回傳：**

| 欄位 | 型別 | 說明 |
|---|---|---|
| `task` | `Task \| undefined` | 與現在相同 |
| `state` | `"ready" \| "loading" \| "failed" \| "not-found"` | 新增 `not-found` |
| `reason` | `string \| null` | `failed` 時是原因原文 |
| `load` | `LoadState \| null` | `loading` 時有值，其餘 `null` |
| `retry` | `() => void` | 清掉失敗與進度，從頭再讀 |

**行為：**

| 項目 | 規定 |
|---|---|
| 何時讀 | 條件與現在相同：精簡版、沒讀過。讀到 `task` 事件才寫進快取 |
| 進度 | `run`、`count`、`done` 交給 `reduceLoad`；`fail` 不交，直接記成 `failed` 與原因（`specs` 項的 `fail` 在首頁不算擋住，這裡要算：路由已停止讀） |
| 斷線 | `readEvents` 的 `http-fail`、`broken` 當成讀取失敗，原因原文 |
| 找不到 | `not-found` 事件 → `state: "not-found"` |
| 重試 | 回到 `loading`，新的 `LoadState`（秒數從 0 起算） |
| 預覽參數 | 目前網址的 `seed-task-slow`、`seed-task-fail` 照 `loadUrl` 的寫法放行白名單內的值，其餘丟掉 |
| 離開 | 中止進行中的請求，與現在相同 |

**畫面欄位來源（4.4）：**

| 欄位 | 從哪來 |
|---|---|
| 進度條、百分比、秒數、七項細節、關鍵詞說明 | `LoadingScreen`，輸入是 `useFullTask().load` 與 `TASK_LOAD_KEYS`，不新增欄位 |
| 失敗原因與重試 | `useFullTask().reason`、`retry`，沿用現在的顯示 |
| 找不到 | `useFullTask().state === "not-found"` |

**桌面：** `TaskPage` 的 `full` 加 `load`。`loading` 時整個 `<article data-decide="loading">` 內畫 `LoadingScreen`；`load` 沒給（既有測試）時照舊畫 `TaskPageSkel`。`not-found` 畫 `data-decide="not-found"` 的「找不到 #n」。

**手機：** `TaskBody` 在 `loading` 時，`Back` 之下整塊換成一個 `LoadingScreen`，不是每一節各一個；`failed` 與 `not-found` 在原處顯示。窄螢幕不橫向捲動，沿用 `MobileLoading` 已驗過的版面。

## 7. Data Models

只加 `TaskLoadEvent`（6.1）。`Task`、`LoadState`、`LoadLine` 都不變。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 任務頁
  participant H as useFullTask
  participant S as load 路由
  U->>H: 精簡版任務
  H->>S: GET load
  S-->>H: run、count、done（四項）
  H-->>U: LoadState 進度
  S-->>H: task
  H-->>U: 完整任務
```

### 8.1 多久被叫一次 × 一次多貴

| | 多久一次 | 一次做多少事 |
|---|---|---|
| 路由 | 開一筆已關任務的頁、而這一次打開期間沒讀過：一次。重試才再一次。不輪詢 | 與舊路由讀同樣的東西：任務清單、PR、規格檔、這一筆的時間軸與佇列。沒有多讀 |
| 事件 | 每次進度回報一行，`pulls`、`specs` 各至多每個檔案一行 | 一行幾十個位元組。前端 React 18 自動合併同一輪的 `setState` |
| 畫面的時鐘 | `LoadingScreen` 內每 100 毫秒重畫一次秒數 | 只重畫那一塊，不讀資料 |

時鐘（秒數）與資料時間分開：秒數只是畫面上的現在，不觸發讀取。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `readEvents` | 一行一個事件、切在中間的資料、非 200、沒有內容、解析失敗、串流提早結束 |
| 路由事件 | 順序（三項同時開始、`timeline` 在後）、`count` 單調、結尾 `task`；某一項失敗後不再有事件；找不到送 `not-found` 不送 `fail`；取消後不再送 |
| 與舊路由相等 | 同一筆任務，`task` 事件的值與 `/api/tasks/:number` 的回應逐欄相等（含 `seed-cache`） |
| **請求預算** | 用計數的假 `ReadSource` 打新路由一次：`listTasks`、`listPulls`、`listSpecFiles`、`getTimeline` 各至多一次，總請求數不超過舊路由；超過就紅。跑在 `commands.test` 裡 |
| 預覽情境 | 兩個參數只在 seed 模式生效；GitHub 模式帶了也不延遲不失敗；毫秒數夾在範圍內 |
| `useFullTask` | 進度推進到 100%、`task` 之後換成完整版、失敗、斷線、`not-found`、重試回到進度中、離開中止 |
| 畫面 | 桌面與手機都畫出進度條、細節、關鍵詞說明；讀完換成內容；失敗有原文與重試；手機窄螢幕無橫向捲動 |
| 驗證站證據 | 開已關任務頁、網址加 `?seed-task-slow=1500`，錄到進度條分段走完 |

## 10. Integration & Migration Notes

1. 順序：A、B、C。B 合併後預覽就有情境，C 才錄得到畫面。
2. 與 #1873（`task-detail-speed`）：它改 `read.ts` 裡舊路由的讀法（`getTask` 取代 `listTasks`），這一筆只在同一個檔案加 `export`，不碰那一段。兩條路由各自組裝，#1873 先合併或後合併都行。**#1873 合併之後**，新路由的 `tasks` 項改成用 `getTask`，是另一筆小任務，不在這一筆。
3. 與 #1874（其他慢頁）：沿用 `TaskLoadEvent` 的寫法與 `readEvents`，不用等這一筆以外的東西。
4. 上線沒有資料遷移，舊路由與舊的呼叫端照舊。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 進度不準 | `tasks` 項沒有逐步計數，讀 `listTasks` 的那段時間進度條停在 0%。要更細要改讀取來源，是 #1873 的事 |
| 佇列算在 `timeline` | 讀合併佇列的時間顯示成「動作紀錄」那一項。只有四項可列，新增項目要改共用名稱表（不在範圍內） |
| 已經在飛的讀取 | 失敗之後不取消，只丟結果。多讀的量與舊路由失敗時相同 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Req 1.1、1.2、1.3、1.5 | 6.3（桌面 `LoadingScreen`） |
| Req 1.4 | 6.3（`task` 事件後換成完整版） |
| Req 2.1、2.2、2.3 | 6.2（事件順序、`count`） |
| Req 2.4、2.7 | 6.2（`toTask` 同一份、舊路由不動） |
| Req 2.5 | 6.2（找不到） |
| Req 2.6 | 6.2（某一項失敗） |
| Req 3.1、3.2、3.3 | 6.3（手機） |
| Req 4.1、4.2 | 6.3（失敗、重試） |
| Req 4.3 | 6.1、6.3（`readEvents`、斷線） |
| Req 4.4 | 6.2、6.3（`not-found`） |
| Req 5.1、5.2、5.3 | 6.2（預覽情境） |

塊對驗收條件：A 對 Req 4.3，B 對 Req 2、5，C 對 Req 1、3、4，沒有塊沒人要。

## 跟別的規格重疊

| 編號 | 怎麼辦 |
|---|---|
| #1873（`task-detail-speed`） | 都碰 `src/server/routes/read.ts`。它改舊路由的讀法，這一筆只加 `export`，加的不是同一個東西。不用等，不掛 |
| #1049（`showcase-preview`） | 不是，只是改同一個檔案（`.factory/contract.json`）。各加各的 `preview.scenarios` 一列，名稱不同。不用等 |
| #1748（`task-run-record`） | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/task/TaskPage.tsx`）。它在 `TaskPage` 加執行紀錄與工人失敗入口，這一筆改讀取中那一段。不用等 |
| #1856（`relations-auto-reread`） | 不是，只是改同一個檔案（`src/web/App.tsx`）。它接輪詢 hook 與關係提示，這一筆只把 `load` 多傳給 `TaskPage`。不用等 |
