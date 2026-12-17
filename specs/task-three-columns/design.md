# 設計文件 — task-three-columns

來源任務：#1746。需求見 `requirements.md`（已核准）。畫面照廠主原稿，不重畫：`docs/design/task-three-columns/`。

## 1. Overview

把任務頁（`src/web/task/TaskPage.tsx`）從「頁頭加七個橫排分頁」改成「header 加三欄」。

- 上面一條 header，只放編號、標題、一個狀態、GitHub 連結。
- 左欄是垂直步驟，取代現在的 `LineTabs`。選中的步驟換中間。
- 中間沿用現有各站元件，只換它的外框。
- 右欄放這筆任務的其他資訊，換步驟時不變。

資料不新增來源。全頁仍然只有一個 `/api/poll`。選中哪一站由網址決定，這一點不變。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| header、左欄、右欄、固定與窄視窗 | 中間的字級、行寬、目錄（#1747） |
| 內文與規格四份各有網址 | 執行紀錄畫面（#1748）。動作紀錄留在中間底部 |
| 左欄七種狀態、正在跑的標示 | 決定的按鈕換位置（#1749） |
| 拿掉「你當初要什麼」 | 手機版（`src/web/mobile/` 一個字不動） |
| 合併佇列的經過放右欄 | 規格、審查、驗證三站的動作紀錄資料（#1745） |

## 3. Boundary Commitments

四塊，各自可以獨立合併，合併後頁面都能用。

| 塊 | 內容 | 有畫面 |
|---|---|---|
| 1. 步驟與網址 | 步驟的型別、網址對照、每一步狀態的純函式。沒有接上畫面 | 否 |
| 2. 外框、header、左欄 | 三欄外框、新 header、左欄。中間照舊。右欄先放一個佔位區，裡面是現有的「相關」（`Relations`），不讓現有資訊消失 | 是 |
| 3. 右欄 | 取代佔位區：這筆任務、子任務、決定、標籤經過、其他動作、合併佇列 | 是 |
| 4. 窄視窗 | 視窗窄時右欄收成「資訊」按鈕 | 是 |

順序：1 → 2 → 3 → 4。

## 4. Architecture

```mermaid
flowchart TB
  P[TaskPage] --> B[TaskPageBody]
  B --> H[ThreeColHead]
  B --> L[StepRail 左欄]
  B --> M[中間 Panel]
  B --> R[InfoRail 右欄]
  S[taskSteps 純函式] --> L
  S --> H
  S --> M
  T[task、relation、pulls、label_events、decisions] --> R
```

| 區 | 說明 |
|---|---|
| `TaskPageBody` | 保留現有的選站、通知、草稿、`queueCache`、`detailCache` 邏輯，只換外框 |
| `taskSteps` | 在現有 `stationStates` 之上，加內文、規格四份、七種狀態與「正在跑」 |
| 中間 | 現有 `Panel` 原樣放進去。`DraftProvider` 仍包整頁，換步驟草稿不丟 |
| 右欄 | 只讀 `TaskPageBody` 已有的 props 與已進 `/api/poll` 的欄位 |

版面用 CSS grid：上 header，下三欄。左右欄 `position: sticky` 或各自獨立捲動，只有中間欄捲。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/task/steps.ts` | 新增。步驟型別、狀態判定 |
| `src/web/task/stepHref.ts` | 新增。步驟與網址互轉。`stationHref.ts` 保留給舊網址 |
| `src/web/route.ts` | 改。認得 `body` 與 `spec/<份>` |
| `src/web/task/StepRail.tsx` | 新增。左欄 |
| `src/web/task/ThreeColHead.tsx` | 新增。新 header |
| `src/web/task/InfoRail.tsx` | 新增。右欄 |
| `src/web/task/InfoToggle.tsx` | 新增。窄視窗的「資訊」按鈕 |
| `src/web/task/TaskPage.tsx` | 改。換外框 |
| `src/web/task/TaskHead.tsx` | 改。拿掉「你當初要什麼」，`wantLine` 若無他用就刪 |
| `src/web/task/LineTabs.tsx` | 刪，或只留 `clickable` 搬進 `steps.ts` |
| `src/web/task/stations/Spec.tsx` | 改。可以由網址指定開哪一份 |
| `src/web/styles/` 下任務頁的樣式檔 | 改。三欄樣式 |

## 6. Components & Interfaces

### 6.1 taskSteps（Full Block）

碰網址與狀態，兩處共用，所以寫清楚。

```
type StepKey = "body" | StationKey | "spec-requirements" | "spec-ui" | "spec-design" | "spec-tasks"
type StepStatus = "walked" | "running" | "queued" | "waiting" | "failed" | "skipped" | "ahead"
interface Step { key: StepKey; status: StepStatus; note: string; selectable: boolean; round: number | null; redo: boolean }
function taskSteps(task, parent, kids, specState, now): Step[]
```

| 欄位 | 從哪來 |
|---|---|
| 站的走過、現在、等你決定、不用走、還沒走到 | 現有 `stationStates`（`src/shared/task-stations.ts`）的 `status`、`reason`、`redo`、`count` |
| 排隊中與正在跑的分別 | 現有 `task.place.state`（`queued` 排隊、其他在跑），`Task.place` |
| 工人失敗 | 現有 `task.line.stations` 的失敗紀錄。若沒有現成欄位，在這一塊的測試先查清楚，查不到就列進第 11 節 |
| 走過的完成時間、正在跑的時長 | `task.line.stations` 的時間，`now` 由 `TaskPage` 傳入 |
| 第 N 輪 | `StationState.count` |
| 子任務 K／N，M 個在跑 | `kids`（`TaskPageBody` 已有）的 `state` 與 `place` |
| 規格有沒有 `ui/` | 現有 `screenFiles(feature)`（`src/web/docs/SpecDocs.tsx`）。規格還沒讀到時，畫面那一格先當能點 |
| 內文 | 永遠 `walked`，選得中 |

邊界：

- 規格四份只有 `spec` 站可以點時才展開。
- `selectable` 為真的：走過、正在跑、排隊中、等你決定、工人失敗，以及規格站即使 `skipped` 也能點（沿用現有 `clickable` 例外）。
- 同一時間最多一步是 `running`，左欄不論選中誰都標出它。

### 6.2 網址（Full Block）

| 步驟 | 網址 |
|---|---|
| 內文 | `#/task/<編號>/body` |
| 規格四份 | `#/task/<編號>/spec/requirements`、`/spec/ui`、`/spec/design`、`/spec/tasks` |
| 規格（舊） | `#/task/<編號>/spec`，開現在該開的那一份 |
| 其他站 | `#/task/<編號>/<站>`，不變 |
| 不帶 | `#/task/<編號>`，開現在的站 |

`parseRoute` 的 `station` 欄位擴成 `StepKey | "unknown" | null`。`intake` 別名照舊對到 `triage`。認不得的段落仍是 `"unknown"`。換步驟一律 `window.location.replace`，不新增歷史（現有做法）。

### 6.3 StepRail 左欄（Summary Only）

垂直列表，`role="tablist"`、`aria-orientation="vertical"`，選中靠 `aria-selected` 加粗體與左側線，不只靠顏色。上下鍵只在 `selectable` 的步驟之間移動。不能選的步驟 `aria-disabled`，原因寫在格子裡。狀態文字從 `Step.note` 來。圖示用現有 `StationName` 與 `src/web/icons/`。

### 6.4 ThreeColHead header（Full Block）

每個欄位從哪來：

| 欄位 | 來源 |
|---|---|
| 編號、標題 | `Task.number`、`Task.title`，沿用 `TitleLine` |
| 一個狀態 | `taskSteps` 的現在那一步加 `note`，由一個函式產出一個說法。點它呼叫 `select` 跳到現在的站 |
| GitHub 連結 | `repo`（`TaskPage` 已有）加編號 |
| 主任務連結 | `parentNumber`（`TaskPageBody` 已有）。不是子任務就不畫 |
| 提示 | 現有 `notice` |

「一個狀態」的說法取代現在 `Header` 的 `sub`、`StateIcon` 與 `AgeBadge`，不重複。標籤、等級、誰處理搬去右欄。`Header.tsx`（`src/web/decide/`）手機版與別處仍在用，不改它，任務頁改用新的 `ThreeColHead`。

### 6.5 InfoRail 右欄（Full Block）

每一區的資料來源：

| 區 | 欄位 | 來源 |
|---|---|---|
| 這筆任務 | 等級 | `Task.severity` |
| | 類型（中文） | `Task.kind_labels` 經一張代號對中文的表。新增 `kindName()`，放 `src/shared/` 現有的標籤名稱檔旁邊 |
| | 誰處理 | `taskHandling(task, …)`（`src/shared/handling.ts`），`HANDLING_NAME` |
| | PR、CI、commit | `Task.pulls[].number`、`.ci`、`.head_sha` |
| | 擋住它的 | `relation.blocked_by`（`RelationView`），沿用 `Blocked` |
| 合併佇列 | 經過 | 現有 `useQueueTrail(number, cache)`。只在 PR 卡住、廠主展開時才掛載與請求 |
| 子任務 | 清單、狀態 | `relation.children` 對 `tasks`，沿用 `Children`。沒有寫「沒有子任務」。讀取失敗寫出失敗 |
| 決定 | 誰在哪一站決定了什麼 | `Task.decisions`（已進 `/api/poll`） |
| 標籤經過 | 標籤事件 | `Task.label_events`（已進 `/api/poll`） |
| 其他動作 | 現有動作紀錄的入口 | 現有 `StationTabs` 所用的資料，不新增請求 |

邊界：

- 右欄不依賴選中的步驟。
- 每一區各自處理失敗，不連坐。
- 右欄沒有任何按鈕會改 GitHub 狀態。

### 6.6 InfoToggle 窄視窗（Summary Only）

用 CSS 容器寬度判斷。窄時右欄不佔欄，header 旁出現「資訊」按鈕，點了以抽屜顯示同一個 `InfoRail`。按鈕只影響畫面（Requirement 8 第 3 條）。

### 6.7 中間（Summary Only）

現有 `Panel` 原樣搬進。`Spec` 多收一個 `doc` 參數，由網址指定開哪一份。選到「內文」時顯示 `Task.body`（沿用現在「你當初要什麼」展開後那個 `<pre>`）。決定的按鈕（`Now`、`ActionDock`）位置與行為不變。

## 7. Data Models

不新增資料模型。新增的型別只在前端：`StepKey`、`StepStatus`、`Step`。`Task`、`SpecFeature`、`RelationView` 不改。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant R as 網址
  participant B as TaskPageBody
  participant L as 左欄
  U->>L: 點步驟
  L->>R: location.replace
  R->>B: station 變了
  B->>B: 選中的步驟重算
  B->>L: 標出新的選中
  B->>B: 只掛載新的中間
```

### 請求與成本（Requirement 7 第 5 條）

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `/api/poll` | 現有輪詢頻率，不變，全頁一個 | 現有 |
| `taskSteps` | 每次 `tasks`、`now` 變時重算（`now` 每秒一次） | 純記憶體，七加四筆。`now` 只用來算「跑了多久」文字 |
| 左欄「跑了多久」 | 每秒一次 | 一個字串格式化，不發請求 |
| 右欄各區 | 跟著 `/api/poll` 更新 | 讀已在記憶體的 `Task` 欄位，不發請求 |
| 合併佇列的經過 | 廠主展開時一次，切走再回來不重讀（沿用 `queueCache`） | 一次 `useQueueTrail` 請求 |
| 規格文件 | 選到規格四份時一次，沿用現有 `spec` 載入 | 現有 |

「現在」每秒變，「資料到達」只在輪詢回來時變。左欄只有文字跟著秒走，不重讀任何東西。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元 | `taskSteps` 七種狀態各一個案例、退回重走、子任務在跑、沒有 `ui/` 的規格、規格尚未讀到 |
| 單元 | `parseRoute` 與 `stepHref`：內文、規格四份、舊網址、`intake`、認不得 |
| 元件 | 左欄上下鍵略過不能選的、選中不只靠顏色、`aria-disabled` 與原因 |
| 元件 | 換步驟左右欄不變；換回來草稿還在（`DraftStore`）；輪詢帶來新的站時不跳走只提示 |
| 元件 | header 只有指定的欄位；子任務才有主任務連結；沒有「你當初要什麼」 |
| 元件 | 右欄：沒有子任務、某一區讀取失敗、類型中文、卡住才展開佇列 |
| 請求預算 | 一個測試：掛載任務頁、換七次步驟，數 `fetch` 次數，超過寫死的上限就紅。沒開的站不得發請求。另一個：`taskSteps` 在 60 次 `now` 變動中不得觸發任何 `fetch`（跑在 `commands.test`，CI 擋得到） |
| 手機版 | `src/web/mobile/` 的既有測試照樣綠，不改 |

「可以點」的畫面行為（七種狀態的長相、窄視窗收合）要真瀏覽器才看得到，由驗證站錄證據，不當實作站的完成狀態。

## 10. Integration & Migration Notes

- 先 1，後 2、3、4。每一塊合併後頁面能用：2 合併時右欄佔位區裡還有現有的相關任務；3 取代它。
- 沒有資料遷移。舊網址 `#/task/<編號>`、`#/task/<編號>/<站>` 照樣能開。
- #1742、#1743、#1744 已關（見派工查的表）。它們新增的東西（規格文件隨時看得到、狀態修正、實作站 PR 說明）已在預設分支上，這一筆搬的就是它們合併後的樣子。
- 合約：這一筆不新增預覽的造情境方法，不改 `.factory/contract.json`。
- 跟別的規格重疊：見下。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1772 loading-skeleton-all | 不是，只是改同一個檔案（`TaskPage.tsx`、`task/stations/Spec.tsx`）。它在載入分支畫占位塊，這一筆換外框與左欄，加的不是同一個型別、欄位或函式 | 不用等。這一筆不碰載入分支的占位塊，`TaskPage` 裡 `loading` 與 `full` 的早退分支原樣保留；`Spec.tsx` 只加指定開哪一份文件的參數，不動載入那幾句 |

預期也會與 #1747（中間的閱讀排版）碰到 `TaskPage.tsx` 與任務頁樣式檔：加的不是同一個東西，不用等。

## 11. Open Questions / Risks

| 項目 | 說明 | 怎麼辦 |
|---|---|---|
| 「工人失敗」的資料 | 還沒確認 `task.line.stations` 有沒有現成的失敗欄位 | 第 1 塊先查。沒有就在那一塊的完成狀態寫明這一種暫時歸成哪一種，並在子任務留言回報，不自己造資料 |
| 規格、審查、驗證的動作紀錄與標籤紀錄沒有 | 資料來源的事，#1745 做 | 這三站照現在不畫 |
| 版面高度 | 左右固定只有中間捲，容器高度算錯會出現雙捲軸 | 驗證站在窄與寬兩種視窗錄一次 |
| 鍵盤上下鍵與頁面捲動衝突 | 上下鍵預設會捲頁 | 只在左欄有焦點時攔截 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| R1.1、R1.2、R1.4、R1.5 | 6.4 ThreeColHead |
| R1.3 | 6.4（跳到現在的站）、6.1 |
| R2.1、R2.3 | 6.1 taskSteps、6.3 StepRail |
| R2.2 | 6.3、6.7 中間 |
| R2.4、R2.5、R2.6 | 6.3 StepRail |
| R3.1 到 R3.9 | 6.1 taskSteps、6.3 StepRail |
| R3.10 | 6.1（至多一步 `running`）、6.3 |
| R4.1 到 R4.6 | 6.2 網址 |
| R5.1 到 R5.6 | 6.5 InfoRail |
| R6.1 | 第 4 節版面 |
| R6.2、R6.3 | 6.6 InfoToggle |
| R6.4 | 第 5 節（不動 `src/web/mobile/`）、第 9 節 |
| R7.1 | 6.7、第 4 節（沿用 `TaskPageBody` 的 `moved`） |
| R7.2 | 第 4 節（`DraftProvider`） |
| R7.3、R7.4、R7.5 | 第 8 節、第 9 節請求預算 |
| R7.6、R7.7 | 6.7 |
| R8.1 到 R8.3 | 6.5、6.6、第 7 節 |

每一塊都對得到驗收條件。
