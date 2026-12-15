# 設計文件 — task-page-tabs

來源任務：#1392。需求見 `requirements.md`（已核准）。

## 1. Overview

現在有兩個頁面元件：`DecidePage`（`#/decide/<編號>`）與 `DetailPage`（`#/task/<編號>`）。這一筆新增 `TaskPage`，一頁三個分頁。`DecidePage` 的材料搬進「決定」，`DetailPage` 的內容分進「經過」與「任務」。

路由不改：`parseRoute` 照舊分 `task` 與 `decide` 兩種，兩種都渲染 `TaskPage`，只差預設分頁。所以舊網址、通知、導覽列、首頁卡片的連結一個字都不用改（Requirement 5）。這是這一筆最省事也最不容易壞的做法。

只動電腦版。`src/web/mobile/` 不碰。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 一頁三分頁，頂端不動 | 關卡列、回頭看過去的決定（廠主另開一筆） |
| 預設分頁規則、切換不跳回 | 讓 `/api/tasks/:n` 與 `/queue` 變快 |
| 沒開的分頁不掛載、不發請求 | 改「決定」的內容（只搬） |
| 打到一半的字切換後還在 | 手機版 |
| 不新增請求、不新增會改 GitHub 的按鈕 | 把分頁寫進網址（Requirement 2 第 4 條） |

## 3. Boundary Commitments

| # | Boundary | 做什麼 |
|---|---|---|
| 1 | 外框 | `TaskPage`：頂端、分頁列、預設規則、草稿存放、找不到／讀取中／不在清單的外殼、App 路由合併。三個分頁先接上現有內容原樣搬入，不刪舊頁面的內容 |
| 2 | 經過分頁 | `TraceTab`：把經過相關的塊整理成 Requirement 3 第 2、5 條 |
| 3 | 任務分頁 | `TaskTab`：內文、相關任務、PR 清單，PR 不含風險說明與證據 |
| 4 | 讀取預算 | 請求預算測試，驗 Requirement 6 |

順序：1 → 2、3（互不依賴，檔案不同）→ 4。

## 4. Architecture

```mermaid
flowchart TD
  R[路由 task 或 decide] --> TR[TaskRoute]
  TR --> TP[TaskPage]
  TP --> H[頂端 Header]
  TP --> TL[分頁列]
  TP --> D[決定 DecideTab]
  TP --> P[經過 TraceTab]
  TP --> K[任務 TaskTab]
  TP --> S[草稿存放 DraftStore]
  D --> S
```

| 方塊 | 說明 |
|---|---|
| TaskRoute | 合併現在的 `TaskRoute` 與 `DecideRoute`（`App.tsx`）。`decide` 路由帶「預設分頁＝決定」，`#/decide` 不帶編號時照舊找等最久那一筆並換網址 |
| TaskPage | 只讀 `tasks`、`relations`、`spec`、`full`，**不自己 fetch**。選中的分頁是元件內 state，不進網址 |
| DraftStore | 一個 context，存「打到一半的字」，key 是欄位名，存在 `TaskPage` 上。分頁卸載、字還在 |

全頁只有 `usePoll` 那一個 `/api/poll`，`TaskPage` 不新增輪詢（Requirement 6 第 5 條）。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/TaskPage.tsx` | 新增 | 1 |
| `src/web/task/TaskTabs.tsx` | 新增：分頁列，鍵盤與 `aria-selected`，樣式沿用 `HandlingTabs` | 1 |
| `src/web/task/defaultTab.ts` | 新增：預設分頁的純函式 | 1 |
| `src/web/task/DraftStore.tsx` | 新增：`DraftProvider`、`useDraft` | 1 |
| `src/web/task/DecideTab.tsx` | 新增：從 `DecidePage.tsx` 搬 `Material`、`Related`、`Decision` | 1 |
| `src/web/task/TraceTab.tsx` | 新增 | 2 |
| `src/web/task/TaskTab.tsx` | 新增 | 3 |
| `src/web/decide/DecidePage.tsx` | 刪除（內容搬走） | 1 |
| `src/web/detail/DetailPage.tsx` | 刪除 `DetailPage`，留 `Top` 若仍被用；否則整檔刪 | 1、2、3 |
| `src/web/decide/Header.tsx` | 改：拿掉 `Walked`、「任務詳情」連結，成為頂端 | 1 |
| `src/web/App.tsx` | 改：`DecideRoute` 與 `TaskRoute` 合一 | 1 |
| `src/web/actions/Review.tsx` | 改：`text` 改用 `useDraft` | 1 |
| `src/web/actions/Triage.tsx` | 改：`text` 改用 `useDraft` | 1 |
| `src/web/actions/WontDo.tsx` | 改：`reason` 改用 `useDraft` | 1 |
| `src/web/decide/Pager.tsx` | 不動 | — |
| `src/web/task/taskPage.budget.test.tsx` | 新增 | 4 |

## 6. Components & Interfaces

### 6.1 TaskPage（Full Block）

```
TaskPage({ number, raw, tasks, now, repo, relation, relations, spec, onSpecDone, glossary, loading, full, fromDecide })
```

| 欄位 | 在畫面這一側從哪拿到 |
|---|---|
| 標題、編號 | `Task.number`、`Task.title`（`TitleLine`） |
| 狀態 | `Task.place.box`、`Task.place.state`；`place` 是 `null` 就寫「已關掉」 |
| 等級 | `Task.severity`（`SeverityBadge`） |
| 已等多久 | `Task.place.since` 與 `now`（`AgeBadge`）；`place` 不是 `waiting` 時不畫 |
| 標籤 | `Task.status_labels`、`Task.kind_labels` |
| 處理方式 | `taskHandling(task, …)`（`shared/handling.ts`） |

這一塊畫的每個欄位都已經存在，沒有新增型別或介面。

選中的分頁：

| 輸入 | 結果 |
|---|---|
| `fromDecide`（路由是 `decide`） | 決定 |
| 不是 `decide`，任務在待決定清單（`decisionQueue`）裡 | 決定 |
| 其他（含已關、沒在等） | 經過 |

預設規則只在**第一次掛載與換任務時**算一次，存進 state。之後 `tasks` 重讀、任務從在等變成沒在等，都不改廠主選的（Requirement 2 第 5 條）。換任務（`number` 變了）重算。上一筆、下一筆是連結，換的是 `number`，路由是 `decide`，所以落在「決定」（Requirement 4 第 2 條）。

邊界：

| 情況 | 畫什麼 |
|---|---|
| 編號找不到，重讀中 | 「讀取中」 |
| 編號找不到 | 「找不到 #<編號>」 |
| `#/decide` 沒編號、沒人在等 | 「沒有任務待決定」與回產線的連結 |
| 完整版讀取中／失敗 | 沿用現在的「讀取中」與「重試」 |
| 展示版沒有 `line` | 頂端照畫，「經過」寫「展示版不提供」（沿用 `Removed`），其餘分頁照畫 |

### 6.2 DraftStore（Full Block）

```
useDraft(key: string, initial = ""): [string, (v: string) => void]
```

沒有 `DraftProvider` 時退回 `useState`，所以單獨渲染 `Review`、`Triage`、`WontDo` 的既有測試不用改。有的話，值存在 provider 的 `useRef<Map>` 加一個 `useState` 計數觸發重畫。

| 規則 | 說明 |
|---|---|
| key 帶任務編號 | `TaskPage` 以 `number` 當 `key` 重掛 provider，換任務清空 |
| 送出成功 | 呼叫端用 `setX("")` 清掉，行為與現在一樣 |
| 不寫進 `localStorage` | 前端不存任何東西，只活在這一頁的記憶體裡 |

### 6.3 DecideTab（Summary Only）

把 `DecidePage.tsx` 的 `Decision`、`Material`、`Related` 與 `DecisionLayout` 原樣搬進來，加上 `Pager`。內容與行為不變（Requirement 3 第 1 條）。`Now` 的按鈕、`GateContainerAlert`、規格關卡的連結（含 #1345 的標註入口）跟著 `Now` 一起走，不動它們。

`Pager` 只在 `decisionQueue` 裡找得到這一筆時畫，找不到就不畫（Requirement 4 第 3 條）。這一筆沒在等而廠主選了「決定」，畫「現在沒有要你決定的事」（Requirement 2 第 6 條）。

### 6.4 TraceTab（Full Block）

放：`BlockedNow`、`MovingNow`、`QueueTrail`（吃同一次 `useQueueTrail`）、`Walked`、`Timeline`、`StationTabs`、`ContainerSlot`。

| 塊 | 資料從哪來 | 備註 |
|---|---|---|
| 走過的站 | `Task.line`（`Walked`） | 搬自 `Header` 與 `DetailPage` 兩處，只留這一處 |
| 標籤紀錄 | `Task.line`（`Timeline`） | 不變 |
| 各站動作紀錄 | `Task.line.stations[].trace`（`StationTabs`，`actions={false}`） | 只留動作紀錄；`StationPanel` 現有的風險說明、證據要拿掉，見下 |
| 現在誰在動 | `useQueueTrail(number)` 加 `waitingOn` | 在這個分頁掛載時才讀 |
| 合併佇列的經過 | `useQueueTrail(number)` | 同一次讀取，兩塊共用 |
| 容器 | `useContainers(number)` | 在這個分頁掛載時才輪詢 |

「各站只留動作紀錄」（Requirement 3 第 5 條）：`StationPanel` 現在對審查站、驗證站會畫風險說明與證據。給它一個 `traceOnly` 旗標，開著時只畫 `Notes` 與動作紀錄。`StationPanel.tsx` 因此列進第 5 節的 TraceTab 那一塊（見下表補充）。

補充檔案：

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/line/StationPanel.tsx` | 改：加 `traceOnly` | 2 |
| `src/web/detail/StationTabs.tsx` | 改：傳 `traceOnly` | 2 |

### 6.5 TaskTab（Summary Only）

放：`TaskSummary`、`TaskBody`、`Relations`（相關）、`PullCard`（只列 PR 本身）、`GateCard`、`FactoryPanel`。`Relations` 目前是 `DetailPage.tsx` 內部的函式，搬到 `TaskTab.tsx`。

`PullCard` 的資料是 `Task.pulls`，它畫的是 PR 編號、標題、狀態、CI，不含 `risk_note` 與證據，不用改。

舊 `DetailPage` 側欄的「退回上一個標籤」不搬：`Now` 裡已經有一顆，按鈕只在「決定」（Requirement 3 第 4 條）。

## 7. Data Models

沒有新的型別，沒有新的 API 欄位。`TaskPage` 的 state：

| state | 型別 | 存在哪 |
|---|---|---|
| 選中的分頁 | `"decide" \| "trace" \| "task"` | `TaskPage` 元件內 |
| 草稿 | `Map<string, string>` | `DraftProvider`（`TaskPage` 內，隨 `number` 重掛） |

## 8. System Flows

| 流程 | 說明 |
|---|---|
| 打開在等的任務 | 路由 → `TaskRoute` 算出 `task`、`spec`、`full` → `TaskPage` 選中「決定」→ 只掛載 `DecideTab` |
| 切到「經過」 | 卸載 `DecideTab`，掛載 `TraceTab`：`useQueueTrail` 讀一次 `/api/tasks/:n/queue`，`useContainers` 開始輪詢 `/containers` |
| 切回「決定」再切回「經過」 | `TraceTab` 重掛會重讀 queue。要不重讀（Requirement 6 第 3 條）：queue 的讀取結果存在 `TaskPage` 的 `useRef`，key 是編號，`TraceTab` 掛載時先拿 ref 裡的，沒有才讀 |
| 重讀（`/api/poll` 回來） | `tasks` 換新陣列，`TaskPage` 不重掛，選中的分頁不變 |

### 8.1 多久被叫一次 × 一次多貴

| 東西 | 多久一次 | 一次做多少 |
|---|---|---|
| `/api/poll` | 現有的間隔，全頁一支，不新增 | 現有的 |
| `/api/tasks/:n/queue` | 「經過」第一次打開時一次，切回不重讀，換任務才重讀 | 讀這一筆的合併佇列（慢，現有，不是這一筆造成的） |
| `/api/tasks/:n/containers` | 「經過」開著時，有進行中 3 秒、否則 10 秒，分頁看不見就停 | 列這一筆的容器 |
| `/api/tasks/:n`（完整版） | 已關的任務打開時一次 | 現有 |

「決定」開著時，上面除了 `/api/poll` 與已關任務的完整版，一支都不打。比現在的決定頁一樣少，比現在的任務頁少（現在任務頁一打開就讀 queue 與 containers）。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 預設分頁四種情況、`#/decide/<編號>` 一律決定 | `defaultTab.ts` 純函式測試 |
| 切換、鍵盤、`aria-selected` | `TaskTabs` 元件測試 |
| 重讀後不跳回預設 | `TaskPage` 測試：先切到「經過」，換一份 `tasks`，仍是「經過」 |
| 打到一半的字 | `TaskPage` 測試：在「決定」的評論框打字、切到「經過」再切回，字還在 |
| 風險說明、證據、按鈕只在「決定」 | `TaskPage` 測試：切到「經過」「任務」，查不到 `[data-block="risk-note"]` 與按鈕 |
| 舊網址、通知、導覽列 | `App` 路由測試：`#/decide/<編號>`、`#/decide`（有人在等、沒人在等）、編號找不到 |
| **請求預算** | `src/web/task/taskPage.budget.test.tsx`：照 `home-request-budget.test.tsx` 的做法，在 30 秒內數每支 API 的次數。「決定」開著：`/queue`、`/containers` 為 0，`/api/poll` 不超過預算；切到「經過」：`/queue` 恰好 1 次，切回再切去仍是 1 次；其他請求為 0（Requirement 6 第 6、7 條）。它跑在 `checks.json` 的 `commands.test` 裡，CI 擋得到 |
| 手機版不變 | 既有的手機版測試照舊過；`src/web/mobile/` 沒有在 diff 裡 |

## 10. Integration & Migration Notes

| 項目 | 說明 |
|---|---|
| 上線順序 | 1 → 2、3 → 4。第 1 塊合併之後，舊內容整批在三個分頁裡，CI 綠；第 2、3 塊再各自把內容整理到位 |
| 第 1 塊之後的過渡 | 「經過」先放現有 `DetailPage` 的主欄原樣，「任務」先放側欄原樣。第 2、3 塊各自去掉不該在的東西 |
| 資料遷移 | 沒有 |
| 舊連結 | 全部不改，見第 1 節 |

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| `fromDecide` 的任務其實不在待決定清單 | 現在的決定頁會寫「現在沒有要你決定的事」並連到任務詳情。新做法是照開「決定」分頁並寫同一句話（Requirement 2 第 3、6 條），不需要連結了 |
| 「現在誰在動」放「經過」 | 照分辨站的建議，廠主沒答。猜錯了改位置，見 requirements |
| `Top` 的「決定 →」連結 | 現在任務頁頂端有一顆連到決定頁。併頁之後多餘，第 1 塊拿掉 |
| queue 結果存 ref | 換任務時要清。測試要覆蓋「換任務重讀」 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1402 banner-severity | 不是，只是改同一個檔案 `src/web/App.tsx`。對方改首頁的 `Shell` 與 `Home` 的屬性，這一筆合併 `TaskRoute` 與 `DecideRoute` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–1.4 | 6.1 TaskPage、`TaskTabs` |
| R1.5 | 第 5 節：刪 `DecidePage.tsx`；路由合一 |
| R2.1–2.3 | 6.1 預設規則、`defaultTab.ts` |
| R2.4 | 6.1：分頁是元件 state，不進網址 |
| R2.5 | 6.1：預設只在掛載與換任務時算一次 |
| R2.6 | 6.3 DecideTab |
| R3.1、3.6 | 6.3 DecideTab |
| R3.2、3.5 | 6.4 TraceTab |
| R3.3 | 6.5 TaskTab |
| R3.4 | 6.3、6.4、6.5：按鈕只在 `DecideTab` |
| R4.1–4.3 | 6.3 DecideTab 的 `Pager` |
| R5.1–5.5 | 第 1 節路由不改；6.1 邊界表 |
| R6.1–6.3 | 第 8 節；6.4（ref 存 queue） |
| R6.4 | 6.2 DraftStore |
| R6.5–6.7 | 第 8.1 節；第 9 節預算測試 |
| R7.1–7.3 | 沒有新增按鈕；`mobile/` 不在檔案清單 |
