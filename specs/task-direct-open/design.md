# 技術設計 — task-direct-open

## 1. Overview

直接開任務網址時，`AppBody` 的 `useLoad()` 讀整座工廠（`/api/load`），`ready` 要等 `console`、`tasks`、`pulls`、`timeline` 四類都完成，任務頁再等 `specs`、`traces`、`relations`。正式環境 45–79 秒。

現有的單筆讀取 `/api/tasks/:number/load`（#1884）只給已關任務的完整版用，而且它的 `tasks`、`pulls` 兩項照樣讀全部任務與全部 PR，所以單筆讀取自己也要幾十秒。

這一筆做三件事：

1. 單筆讀取真的只讀這一筆：任務用 `getTask`、PR 用單筆讀法、補上「誰在等這一筆」與這一筆的關係。仍是同一條路由，不新增第二條。
2. 前端新增 `useDirectTask`：直接開任務網址（開著或已關）時，先讀單筆，讀完就畫任務頁，不等 `ready`。
3. 整座工廠的讀取（`useLoad`）排在單筆讀取完成之後才開始。

從首頁點進來不受影響：那時 `ready` 已經有了，任務頁照舊用清單裡的任務。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 單筆讀取不再讀全部任務與全部 PR | 讓 `/api/load` 本身變快 |
| 開著的任務也走單筆讀取 | 改關掉的任務讀完整資料的速度（#1873） |
| 別筆卡片先只顯示標題與狀態 | 別筆卡片各讀一次 |
| 背景讀取排在單筆之後 | 其他頁直接開網址的等待 |
| 預覽造得出「整座工廠讀得慢」 | 改讀取畫面的樣子與關鍵詞 |

## 3. Boundary Commitments

| Boundary | 內容 | 依賴 |
|---|---|---|
| A. 單筆讀取來源 | `ReadSource` 加單筆讀 PR 與讀「誰在等」的方法；github 與 seed 各實作；快取層照樣轉接 | 無 |
| B. 單筆讀取路由 | `/api/tasks/:number/load` 改用 A 的方法，加 `relations` 項與別筆卡片的標題與狀態，與整座工廠逐欄相等的測試與請求預算 | A |
| C. 預覽情境 | `seed-load-slow` 讓 `/api/load` 延遲；登記進 `contract.json` | 無 |
| D. 前端直接開網址 | `useDirectTask`；`AppBody` 在 `ready` 之前畫任務頁；`useLoad` 排在單筆之後；別筆卡片補上 | B、C |

四塊檔案互不重疊（第 5 節）。D 排最後：B 合併後單筆讀取才快，C 先有預覽才錄得到「慢」。A、B、C 沒有可操作的畫面。

## 4. Architecture

```mermaid
flowchart LR
  URL["直接開任務網址"] --> D["useDirectTask"]
  D --> R["/api/tasks/:number/load"]
  R --> S["ReadSource 單筆讀法"]
  D --> P["任務頁（不等 ready）"]
  D -->|"完成後才開始"| L["useLoad → /api/load"]
  L --> P2["別筆卡片補全"]
```

| 元素 | 說明 |
|---|---|
| `/api/tasks/:number/load` | 沿用。項目仍是 `tasks`、`pulls`、`specs`、`timeline`，再加 `relations`。最後一行的 `task` 事件多帶 `neighbors` |
| `neighbors` | 父任務、子任務、等的、被等的那幾筆的 `{number, title, state}`，從這一筆的關係與 `getTask` 取得，見 6.2 |
| `useDirectTask` | 新。只在路由是任務頁、且進頁時 `ready === null` 才發請求 |
| `useLoad` | 加一個 `start` 參數：`false` 時不發請求；直接開網址時等單筆完成（成功、失敗、找不到都算）才變 `true` |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/server/source/types.ts` | 改：`ReadSource` 加 `listPullsForTask`、`getBlocking` | A |
| `src/server/source/github.ts` | 改：實作兩個方法 | A |
| `src/server/source/seed.ts` | 改：實作兩個方法 | A |
| `src/server/source/cached.ts` | 改：轉接兩個方法，不進快取 | A |
| `src/server/source/singleRead.test.ts` | 新增：兩個方法的測試 | A |
| `src/server/routes/task-load.ts` | 改：改用單筆讀法，加 `relations` 項與 `neighbors` | B |
| `src/server/routes/task-load.test.ts` | 改：與整座工廠逐欄相等、請求預算、`relations` 失敗 | B |
| `src/shared/model.ts` | 改：`TaskLoadEvent` 的 `task` 事件加 `neighbors`、`LoadKey` 若缺 `relations` 不用加（已有） | B |
| `src/server/routes/load.ts` | 改：讀 `seed-load-slow`，只在 seed 模式延遲 | C |
| `src/server/routes/load.test.ts` | 改：延遲只在 seed 模式生效 | C |
| `.factory/contract.json` | 改：`preview.scenarios` 加一條 | C |
| `src/web/load/useLoad.ts` | 改：`useLoad(start)` | D |
| `src/web/load/pageNeeds.ts` | 改：`TASK_LOAD_KEYS` 加 `relations` | D |
| `src/web/detail/useDirectTask.ts` | 新增 | D |
| `src/web/detail/useDirectTask.test.tsx` | 新增 | D |
| `src/web/App.tsx` | 改：`ready === null` 且是任務頁時走 `useDirectTask`；整座工廠讀完後換手 | D |
| `src/web/mobile/MobileTask.tsx` | 改：卡片只有標題與狀態時照畫 | D |
| `src/web/task/TaskPage.tsx` | 改：同上 | D |

## 6. Components & Interfaces

### 6.1 A. 單筆讀取來源（Summary Only）

兩個新方法，github 與 seed 一樣的形狀。`listPullsForTask(number)`：先讀 `pulls?head=<org>:task/<n>`，再從 `getTimeline` 的交叉引用找內文寫了關掉這一筆的 PR，回 `PullInfo[]`；結果須與 `matchPulls(number, 全部 PR)` 相同（分支符合就只回分支符合的，否則回內文寫了關掉的）。`getBlocking(number)`：讀 `issues/{n}/dependencies/blocking`，回編號清單。快取層只轉接，不暫存。

### 6.2 B. 單筆讀取路由（Full Block）

**介面：** 路徑、標頭、400／404 不變。

| 項目 | 規定 |
|---|---|
| `tasks` | `getTask(number)`。`kind` 不是 `found` 送 `not-found`（不送 `fail`）。`done.total` 是 1 |
| `pulls` | `listPullsForTask(number)`，`done.total` 是筆數 |
| `specs` | 只讀這一筆的那一份規格，不再讀全部規格檔案。**這一項要先確認來源有單份讀法**，沒有就維持 `listSpecFiles`，見第 11 節 |
| `timeline` | 不變：時間軸與合併佇列 |
| `relations`（新） | `getRelations(number)` 加 `getBlocking(number)`，與 `tasks`、`pulls`、`specs` 同時開始。失敗不擋：送這一項的 `fail`，其餘照常，`task` 事件的關係標成失敗（Requirement 2.6） |
| `task` 事件 | 值與整座工廠讀出來的這一筆逐欄相等；多帶 `relations`（這一筆的原始關係）與 `neighbors` |
| `neighbors` | 從關係取編號。父任務用 `getTask` 讀；子任務、等的、被等的**不各讀一次**，只帶編號與已知的標題、狀態（子任務與關係的編號來自 `getRelations`，它只給編號）。讀不到標題的那幾筆，卡片先顯示 `#編號`，整座工廠讀完再補 |

「不各讀一次」是照建議走的第二題；若廠主要各讀一次，這一節改成並行 `getTask`，第 8 節請求數重算。

預覽參數 `seed-task-slow`、`seed-task-fail` 沿用，`seed-task-fail` 的值加 `relations`。

**欄位來源（4.4）：** 見 6.4。

### 6.3 C. 預覽情境（Summary Only）

`/api/load` 讀 `seed-load-slow=<毫秒>`（整數，夾在 0 到 5000，與 `seedSlowMs` 同一個函式）：每一類在讀取前各等這麼久。只在 `source === "seed"` 讀，GitHub 模式連看都不看。單筆讀取不受影響。`contract.json` 的 `preview.scenarios` 加 `name`「整座工廠讀得慢」、`how`（網址加 `?seed-load-slow=3000`，直接開一筆任務的網址）、`from`（`specs/task-direct-open/`）。任務內文要寫明改 `contract.json` 的 `preview.scenarios`。參數名不叫 `seed-fail`，不進 `seed-fail-whitelist.test.ts` 掃的那一組。

### 6.4 D. 前端直接開網址（Full Block）

`useDirectTask(route)` 回傳：

| 欄位 | 型別 | 說明 |
|---|---|---|
| `phase` | `"idle" \| "loading" \| "ready" \| "failed" \| "not-found"` | `idle`：不是直接開任務網址，或 `ready` 已有 |
| `task` | `Task \| undefined` | 單筆讀到的這一筆 |
| `neighbors` | `{number, title, state}[]` | 別筆卡片的最小資料 |
| `relations` | `RelationsState` | 由單筆讀到的關係組成，跟 `/api/load` 的 `relations` 同一個形狀 |
| `load` | `LoadState \| null` | 讀取畫面用，`only=TASK_LOAD_KEYS` |
| `reason` | `string \| null` | 失敗原文 |
| `retry` | `() => void` | 清掉失敗、從頭再讀 |
| `settled` | `boolean` | 單筆讀取結束（成功、失敗、找不到）：`useLoad` 的 `start` 用它 |

| 行為 | 規定 |
|---|---|
| 何時讀 | 進頁時 `ready === null` 且路由是 `task` 或 `m-task` 且有編號：一次。同一筆一次進入只讀一次（Requirement 4.2）。進頁時 `ready` 已有：`phase = "idle"`，不發請求（Requirement 4.1） |
| 畫面 | `phase = "loading"`：內容區畫 `LoadingScreen only=TASK_LOAD_KEYS`，導覽列照畫。`ready`：任務頁用 `tasks=[task]`、`relations`，別筆卡片用 `neighbors` |
| `ready` 到手 | 換成整座工廠的 `tasks` 與 `relations`，卡片補全。不重掛頁面，不重畫成讀取畫面（Requirement 3.2、3.3） |
| 失敗 | 原因原文與重試按鈕，沿用 #1885 的呈現。重試只重讀單筆 |
| 找不到 | 顯示找不到，沿用 #1885 |
| 整座工廠也失敗 | 單筆已畫出的頁面不變，整座工廠的失敗照現有的方式顯示在需要它的地方 |
| 手機 | 手機外殼 `ready === null` 時現在每一頁都畫 `LoadingScreen state={load}`（`App.tsx` 第 382 行）；`m-task` 改成先看 `useDirectTask` |

**畫面欄位來源（4.4）：** 任務本身是 `useDirectTask().task`（型別 `Task`，與清單同一個）；關係是 `useDirectTask().relations`；父任務、子任務、等的、被等的卡片的標題與狀態是 `neighbors`，其餘欄位（階段、格、PR 數）在 `ready` 之前顯示為空，沿用卡片現有的「沒有資料」寫法，不新增欄位。「是不是在等廠主決定」只看這一筆的狀態標籤（照建議走的第四題），已在 `Task.status_labels` 裡。

## 7. Data Models

`TaskLoadEvent` 的 `task` 事件加 `relations`（原始關係 `RawRelations` 加 `blocking: number[]`）與 `neighbors`。`Task`、`LoadState` 不變。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 任務頁
  participant H as useDirectTask
  participant S as 單筆讀取
  participant L as useLoad
  U->>H: 直接開網址
  H->>S: GET load
  S-->>H: 進度事件
  H-->>U: 讀取畫面
  S-->>H: task
  H-->>U: 畫出這一筆
  H->>L: 單筆結束，start
  L-->>U: ready，卡片補全
```

### 8.1 多久被叫一次 × 一次多貴

| | 多久一次 | 一次做多少事 |
|---|---|---|
| 單筆讀取 | 直接開網址一次；重試才再一次。不輪詢 | `getTask`、`listPullsForTask`（1 到 2 個請求）、`getBlocking`、`getRelations`、`getTimeline`、規格 1 份、佇列。約 8 個請求，與全部任務數與 PR 數無關 |
| `/api/load` | 單筆結束後一次 | 與現在相同，只是晚開始 |
| 事件 | 每次進度一行 | 一行幾十個位元組 |

資料時間與畫面的現在分開：讀取畫面的秒數每 100 毫秒重畫，不觸發讀取。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 來源 | `listPullsForTask` 與 `matchPulls(全部)` 對同一份資料結果相同（分支符合、內文關掉、兩者都有、都沒有）；`getBlocking` 空與多筆 |
| 路由事件 | 五項順序、`not-found`、某一項失敗、`relations` 失敗不擋 `task` |
| 與整座工廠相等 | 同一筆，`task` 事件的值與 `assembleTasks` 結果逐欄相等（含已關、開著的） |
| **請求預算** | 用計數的假 `ReadSource` 打單筆路由一次：`listTasks`、`listPulls`、`listSpecFiles` 都是 0 次，總請求數不超過 8；超過就紅。跑在 `commands.test` |
| 預覽情境 | `seed-load-slow` 只在 seed 模式生效、夾範圍、單筆不受影響 |
| `useDirectTask` | `ready` 已有就不發請求；讀完換成任務；失敗、找不到、重試；一次進入只讀一次；離開中止 |
| 排序 | 單筆完成前不發 `/api/load`；單筆失敗也照樣開始 |
| 畫面 | 桌面與手機：讀取畫面、單筆畫出、`ready` 後卡片補全不閃爍 |
| 驗證站證據 | 預覽網址加 `?seed-load-slow=3000` 直接開任務頁，錄到任務頁比整座工廠先出現，之後卡片補全 |

## 10. Integration & Migration Notes

1. 順序：A、B、C 之後 D。A、C 可並行。
2. 舊的 `/api/tasks/:number`（`CacheNote` 在用）不動。
3. 與 #1873（`task-detail-speed`）：它也改 `read.ts` 的舊路由，這一筆不碰那個檔案的那一段。
4. 單筆讀取對已關任務也變快，是這一筆的副作用，不另外驗收。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 規格只讀一份 | 現有來源只有 `listSpecFiles`（全部）。若沒有單份讀法，`specs` 項要新增 `getSpecFilesFor(feature)` 或維持全讀。實作站查 `github.ts` 後決定，維持全讀的話請求預算的上限要改寫並在 PR 說明 |
| `dependencies/blocking` | 任務內文寫「試過能用」。seed 來源要自己造 |
| `pulls?head=` 對跨 fork | 這座工廠分支都在同一個 repo，不涉及 |
| 單筆與整座工廠的一致 | 兩條路各自組任務，靠逐欄相等的測試守住 |
| 手機外殼 | `ready === null` 時整個外殼目前停在讀取畫面，改動面最大，D 要單獨審 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Req 1.1、1.2 | 6.2（單筆讀法）、6.4（不等 `ready`） |
| Req 1.3、1.5 | 6.4（讀取畫面、失敗與重試） |
| Req 1.4 | 6.2（`tasks` 項 `not-found`）、6.4 |
| Req 1.6 | 6.2（逐欄相等） |
| Req 2.1、2.2 | 6.2（`neighbors`）、6.4（`ready` 後補全） |
| Req 2.3、2.4 | 6.1、6.2（`getBlocking`、`listPullsForTask`） |
| Req 2.5 | 6.2（`specs`、`timeline` 只讀這一筆） |
| Req 2.6 | 6.2（`relations` 失敗） |
| Req 3.1、3.2、3.3 | 6.4（`start`、換手） |
| Req 4.1、4.2 | 6.4（何時讀） |
| Req 5.1、5.2 | 6.3 |

塊對驗收條件：A 對 Req 2.3、2.4，B 對 Req 1.4、1.6、2.x，C 對 Req 5，D 對 Req 1、3、4。沒有塊沒人要。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它加 `4871` 那一條情境，這一筆加 `seed-load-slow` 那一條，名稱與值都不同 | 不用等 |
| #1856 relations-auto-reread | 不是，只是改同一個檔案（`src/web/App.tsx`）。它接關係重讀與提示列，這一筆加 `ready` 之前的任務頁與 `useLoad` 的起跑時機，加的不是同一個東西 | 不用等 |

另外已知相鄰：#1873（`task-detail-speed`）只動舊路由，#1884、#1885（`task-load-progress`）已合併，這一筆沿用它們。
