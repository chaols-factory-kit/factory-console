# 設計文件 — left-column-by-kind

## 1. Overview

任務頁（電腦版）與手機版的左欄，都靠 `taskSteps` 列步驟。它早就會依種類列，但兩邊呼叫時都固定傳 `"unknown"`，所以全部照舊列。這一筆做四件事：

1. 兩邊改成傳真的種類。
2. 子任務不列分辨與規格，不看 line 資料有沒有把分辨算成走過。
3. 主任務沒有實作、審查、驗證，「子任務」那一格接上子任務整體的狀態。
4. 點「子任務」那一格，電腦版與手機版中間都要列出子任務清單。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 左欄依種類列步驟，兩邊一起 | 改 line 資料的算法（分辨為什麼被算成走過） |
| 「子任務」那一格五種狀態 | 子任務清單每一列的內容與排序 |
| 子任務永遠不列分辨與規格 | 簡單任務與分辨不出種類的任務的左欄 |
| 兩邊點「子任務」都看得到清單 | 新增網址規則 |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 步驟判斷 | `steps.ts` 與 `taskKind.ts`：子任務不列分辨與規格、主任務不列實作審查驗證、「子任務」那一格狀態 |
| 2 | 電腦版接上 | `TaskPage.tsx` 傳真的種類，點「子任務」中間放清單，跟隨與預設選中對得上 |
| 3 | 手機版接上 | `MobileTask.tsx`、`MobileStepper.tsx` 傳真的種類，點「子任務」放清單 |

Boundary 2、3 都用 Boundary 1 的函式與種類，所以排在它後面。2 與 3 不互等。

## 4. Architecture

```mermaid
flowchart LR
  A[taskKind] --> B[taskSteps]
  C[子任務整體狀態] --> B
  B --> D[電腦版 StepRail]
  B --> E[手機版 MobileStepper]
  F[SubtaskList] --> D
  F --> E
```

| 圖上的 | 說明 |
|---|---|
| taskKind | 已有。只改呼叫端怎麼傳「關係讀到了沒」 |
| 子任務整體狀態 | 新增，純函式，放在 `steps.ts` |
| SubtaskList | 已有，不改。手機版新掛上 |

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/web/task/steps.ts` | `leftOut` 子任務的分辨與規格一律不列；主任務的實作審查驗證一律不列；`subtasksStep` 依子任務算五種狀態 | 1 |
| `src/web/task/steps.test.ts` | 補上面各條的測試 | 1 |
| `src/web/task/TaskPage.tsx` | 傳 `taskKind(...)` 的結果；選中「子任務」時中間放 `SubtaskList` 與決定區；現在的站落在實作、審查、驗證時對到「子任務」 | 2 |
| `src/web/task/stepHref.ts` | 步驟對站的對照：「子任務」對到哪一站 | 2 |
| `src/web/mobile/MobileTask.tsx` | 傳 `taskKind(...)` 的結果；`initialStep` 的預設選中 | 3 |
| `src/web/mobile/MobileStepper.tsx` | `initialStep` 對得到「子任務」；`StepContent` 選中「子任務」放 `SubtaskList` | 3 |

## 6. Components & Interfaces

### 6.1 步驟判斷（Boundary 1）— Full Block

**種類。** `taskKind(task, parent, kids, relationLoaded)` 不改。呼叫端 `relationLoaded` 傳「這一筆的關係讀到了」（`relation !== undefined && relation.status === "ok"`）。讀不到時，不是主任務的回 `"unknown"`，左欄維持現有列法（對到 R1.5）。主任務靠標籤 `fac-needs-spec` 或走過規格判，不靠關係，所以關係還沒讀到它也已經是主任務。

**`leftOut(kind, key, s, visited)`：**

| 種類 | 不列 | 例外 |
|---|---|---|
| `child` | 分辨、規格 | 沒有。不看 `visited`。現在在、等你決定的也不會是這兩站，所以不需要例外 |
| `parent` | 實作、審查、驗證 | 沒有。不看 `visited`、不看現在在。主任務的這三站由「子任務」那一格代表 |
| `simple`、`unknown` | 無 | 無 |

主任務原本「走過的一律列」，現在不列。這樣規格站開子任務之前主任務若被算成走過實作，也不會冒出來。

**主任務的現在的站落在實作、審查、驗證時**，左欄沒有那一格。「現在的站」對到哪一步，另寫一個純函式 `stepOfStation(kind, key)`：`parent` 且 `key` 是實作、審查、驗證 → `"subtasks"`；其他 → `key` 自己。電腦版的跟隨、預設選中，手機版的 `initialStep` 都用它。

**`subtasksStep(kids, now)` 的狀態**，每一筆未關的子任務先判三種旗標，再照 R3 的順序取第一個成立的：

| 順位 | 條件 | `status` | `note` 開頭 |
|---|---|---|---|
| 0 | `kids` 是空的（還讀不到，或真的沒有） | `ahead`，`selectable: true` | 空字串 |
| 1 | 有一筆待決定 | `waiting` | 待決定 |
| 2 | 沒有待決定，有一筆工人失敗 | `failed` | 工人失敗 |
| 3 | 以上沒有，有一筆在跑 | `running` | 進行中 |
| 4 | 全部都關了 | `walked` | 完成 |
| 5 | 其他 | `queued` | 待派工 |

`note` 的完整寫法：`<開頭>，<已完成>／<共幾筆>`，例如「待決定，1／3」。順位 0 的 `note` 是空字串，不顯示完成（R3.8）。同時有待決定與工人失敗只取順位 1（R3.6）。

**每一筆子任務的旗標從哪來**（對到 4.4 的規矩，這一塊沒有新欄位）：

| 旗標 | 從哪來 |
|---|---|
| 待決定 | `stationStates(kid, null, [])` 裡有一站 `status === "waiting"`，跟 `TaskPage` 的 `statusWaiting` 同一條規則 |
| 工人失敗 | 已有的 `workerFailed(kid, current)`，`current` 是 `stationStates` 的 `current`，而且 `kid.place?.state !== "running"` |
| 在跑 | `kid.state !== "closed" && kid.place?.state === "running"`，跟 `childrenProgress` 同一條規則 |
| 已關 | `kid.state === "closed"` |

`kids` 裡每一筆都是整份 `Task`（有 `line`、`place`），不需要新欄位、不需要新請求。

邊界條件：

| 情況 | 怎麼辦 |
|---|---|
| 子任務被 blocked-by 擋著、還沒派 | 不是待決定、不是失敗、不在跑，落在順位 5：待派工 |
| 子任務已關但 `kids` 裡有 `line` 缺的 | 已關的只算完成，不判旗標 |
| `kids` 比 `relation.children` 少（有的子任務不在清單裡） | 只算讀到的。分母用讀到的筆數，跟現有的 `子任務 1／3` 一樣 |

### 6.2 電腦版接上（Boundary 2）— Full Block

| 位置 | 改成 |
|---|---|
| `TaskPage` 的 `taskSteps(...)` 呼叫 | 第 6 個參數傳 `taskKind(task, parent, kids, relation !== undefined && relation.status === "ok")`，取代 `"unknown"`，並刪掉那一行「要等第 5 塊」的註解 |
| `current`（跟隨用的站） | 不改。跟隨與 `useFollow` 仍用 `StationKey` |
| `picked` 對到哪一步 | 跟隨中而現在的站是主任務的實作、審查、驗證：選中的是 `"subtasks"`。用 `stepOfStation` |
| `requestedOk` | 網址 `/subtasks` 要走得到：`steps` 裡有 `subtasks` 且 `selectable`。舊網址 `/implement`、`/review`、`/verify` 指到主任務時，`steps` 裡沒有那一格，照現有規則開現在的站（「指到不能選的步驟就開現在的站」，不新增規則） |
| 中間 | `selected === "subtasks"` 時放 `SubtaskList`；現在在等你決定而掛在實作、審查、驗證時，下面接決定區（跟現在 `byChildren` 那一段一樣） |

`stationOfStep("subtasks")` 現在回 `null`，會被當成內文。要改成讓它仍回 `null`，但 `TaskPage` 在決定中間放什麼之前，先判 `selected === "subtasks"`，不能走到 `selectedStation === null` 的內文分支。

**畫面上的欄位**（對到 4.4）：「子任務」那一格的狀態文字與已完成幾筆，從 `taskSteps` 回傳的 `Step.note` 與 `Step.status` 拿，兩個欄位都已有。圖示靠 `StepRail.tsx` 已有的 `running`、`queued`、`waiting`、`failed`、`walked` 五種，不新增。

### 6.3 手機版接上（Boundary 3）— Full Block

| 位置 | 改成 |
|---|---|
| `MobileTask` 的 `taskSteps(...)` | 傳 `taskKind(...)`，同 6.2 |
| `initialStep` | 現在的站經 `stepOfStation` 對到步驟，再看是不是可以選；不行回 `"body"`。已關的任務維持 `"ship"` |
| `StepContent` | `selected === "subtasks"` 時放 `SubtaskList`，並在現在等你決定的站是實作、審查、驗證時接決定連結。這一塊要多收 `now` 與 `relations`（`MobileTask` 已有） |

`StepContent` 目前對 `"subtasks"` 回 `null`（沒有站）。這是手機版點「子任務」會是空白的原因，這一塊補上。

### 6.4 其他 — Summary Only

`StepRail.tsx` 的圖示與名稱不改。`subtaskRows.ts`、`SubtaskList.tsx` 不改。

## 7. Data Models

不新增資料欄位、不新增請求。用的都是 `Task`（`state`、`place`、`line`）與 `RelationView.children`，已經在任務頁手上。

## 8. System Flows

```mermaid
flowchart TD
  A[輪詢帶來任務與子任務] --> B[算種類]
  B --> C[列步驟]
  C --> D{主任務?}
  D -->|是| E[算子任務整體狀態]
  D -->|否| F[照種類列]
  E --> G[畫左欄]
  F --> G
```

| | |
|---|---|
| 多久算一次 | 跟著任務頁重畫，不另開計時器。依賴 `[task, parent, kids, now]` 的 `useMemo`，`now` 每個輪詢週期才換 |
| 一次做多少事 | 每筆子任務跑一次 `stationStates`，再看一次 `trace.rounds`。子任務筆數是個位數到十幾筆，沒有讀檔、沒有請求 |

沒有新增輪詢、計時器或路由。時鐘（`now`）只用在「跑了幾分鐘」，「子任務」那一格的狀態不依賴它。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `steps.test.ts` | 主任務不列實作審查驗證，即使 line 把它們算成走過；子任務不列分辨規格，即使分辨走過（R2.2）；五種狀態各一個案例；待決定與工人失敗並存只顯示待決定；空的 `kids` 不寫狀態不顯示完成；`note` 帶已完成幾筆 |
| `steps.test.ts` | 簡單任務與 `unknown` 的列法與現在一模一樣（R1.3、R1.5） |
| `TaskPage` 測試 | 打開主任務，左欄依序是內文、分辨、規格四份、子任務、上線；點「子任務」中間有清單；舊網址 `/implement` 指到主任務時開現在的站 |
| 手機版測試 | 同樣的兩張步驟表；點「子任務」有清單，不是空白 |
| 請求預算 | 在 `TaskPage` 渲染時數網路請求，確認這一筆沒有增加請求。上限是改動前的筆數 |

請求預算那一條跑在 `checks.json` 的 `commands.test` 裡。

## 10. Integration & Migration Notes

沒有資料遷移。Boundary 1 先合併，這時 `taskSteps` 的預設參數仍是 `taskKind(...)`，但兩邊呼叫端還傳 `"unknown"`，畫面不變，CI 綠。Boundary 2、3 各自接上，合併時畫面才改。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 關係還沒讀到的那一瞬間 | 子任務會先用「分辨不出種類」的列法，讀到之後換成五格。R1.5 要求這一段維持現有列法，所以有一次換版。不特別遮 |
| 主任務在子任務全部關掉後、上線之前 | 實作審查驗證不列，「子任務」那一格顯示完成。上線那一格照舊 |
| `visited` 不再救主任務 | 規格站之前的舊主任務若 line 把實作算成走過，現在不列。這是廠主要的 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 | 6.1 `leftOut`、6.2 傳種類 |
| R1.2 | 6.1 `leftOut`、6.2 傳種類 |
| R1.3 | 6.1 `leftOut`（simple、unknown 不動） |
| R1.4 | 6.3 手機版接上 |
| R1.5 | 6.1 種類（關係沒讀到回 unknown） |
| R2.1、R2.2 | 6.1 `leftOut` 不看 `visited` |
| R2.3 | 6.1 `leftOut`（主任務的分辨與規格不在 `CHILD_SKIPS`） |
| R3.1～3.6 | 6.1 `subtasksStep` 狀態表 |
| R3.7 | 6.1 `note` 的寫法 |
| R3.8 | 6.1 順位 0 |
| R3.9 | 6.2 中間放 `SubtaskList`、6.3 `StepContent` |
