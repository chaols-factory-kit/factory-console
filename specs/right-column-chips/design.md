# 技術設計 — right-column-chips

## 1. Overview

把任務頁右欄「這筆任務」那一區從純文字改成 chip 加問號說明。改的是 `src/web/task/InfoRail.tsx` 裡 `task` 那一個 `Block`，加兩個新元件與一份說明文字。不新增資料來源、不發新請求：等級、類型、誰處理、PR、CI、commit、擋住的任務，現在 `InfoRail` 都拿得到。

畫面照 `docs/design/task-right-column/task-right-column.html`（必須遵循），不重畫。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 五個值畫成 chip，每列右邊一個問號 | 區塊標題、捲軸、文字分層（#2377） |
| 問號說明：一句說明加每個可能的值，現在的值標出來 | 拿掉子任務與執行紀錄（#2379） |
| PR、CI、commit 各一列；沒有 PR 時只有 PR 一列 | 決定一區（#2380） |
| 卡住與被擋住的提示，欄位下面 | 完整歷史、標籤經過（#2381） |
| 300 px 右欄、320 px 抽屜都不爛 | 新請求、新資料欄位 |

## 3. Boundary Commitments

| Boundary | 內容 | 完成之後 |
|---|---|---|
| A. 說明資料與問號 | `railHelp.ts`（五組說明文字）與 `HelpPop.tsx`（問號按鈕與說明框） | 元件單獨可測，還沒接進 `InfoRail` |
| B. 這筆任務的列與 chip | `InfoRail` 的 `task` 區改成等級、類型、誰處理、PR、CI、commit 各一列；CSS | 畫面上五個 chip 與問號；舊的卡住按鈕行為保留 |
| C. 卡住與被擋住的提示 | 欄位下面的紅色提示（含合併佇列展開）與橘色被擋住清單 | 兩種提示照畫面稿呈現 |

順序 A → B → C。B 用到 A 新增的檔案，C 改的是 B 改過的 `task` 區，所以 C 等 B。

## 4. Architecture

純前端改動。`InfoRail` 本來就算出 `level`、`handling`、`pull`、`blockedBy`，新元件只吃這些值，不自己讀資料。問號開哪一個是 `InfoRail` 裡一個 `useState<RailHelpKey | null>`：一次只開一個，再點同一個就收起來。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/railHelp.ts` | 新增 | A |
| `src/web/task/railHelp.test.ts` | 新增 | A |
| `src/web/task/HelpPop.tsx` | 新增 | A |
| `src/web/task/HelpPop.test.tsx` | 新增 | A |
| `src/web/task/InfoRail.tsx` | 改：`task` 區、`PullRow`；`prStuck` 不動 | B、C |
| `src/web/task/InfoRail.test.tsx` | 改：舊的純文字斷言換成 chip 與列 | B、C |
| `src/web/styles.css` | 改：`.info-facts`、chip 與提示的樣式，加在右欄既有規則附近 | B、C |

## 6. Components & Interfaces

### A. 說明資料與問號（Full Block）

`railHelp.ts`：

- `type RailHelpKey = "sev" | "kind" | "who" | "pr" | "ci"`
- `RAIL_HELP: Record<RailHelpKey, { p: string; v: { name: string; means: string }[] }>`
- 內容逐字抄畫面稿 `HELP`（驗收 2.7）。`v` 的值名要與 `SEVERITY[level].name`、`kindName`、`HANDLING_NAME`、PR 狀態名、CI 名一致，現在的值才比對得到。

`HelpPop.tsx`：

| 元件 | props | 行為 |
|---|---|---|
| `HelpButton` | `helpKey`、`open`、`onToggle` | 問號按鈕，`aria-label="說明"`、`aria-expanded` |
| `HelpPop` | `helpKey`、`current: string[]` | 一個 `<p>` 加一個清單。名字與 `current` 相符的那一項加 `data-now="true"`（底色加深、字加粗）。不畫任何小標 |

邊界條件：`current` 空（沒分級、沒分類）時，沒有任何一項標成現在。說明框寬度跟列同寬，`width: 100%`，不用 `position: absolute`。

### B. 這筆任務的列與 chip（Full Block）

每一欄位在畫面那一側從哪來：

| 畫面上的欄位 | 來源 |
|---|---|
| 等級 chip 文字 | `task.severity.level` 對 `SEVERITY[level].name`；`null` 時看 `task.severity.conflict`，寫「標籤互相矛盾」或「還沒分級」（現有邏輯） |
| 等級 chip 顏色 | 現有等級色，依 `level`；沒有等級用灰 |
| 類型 chip | `kindName(task.kind_labels)`，沒有寫「還沒分類」 |
| 誰處理 chip | `taskHandling(task, ctx)` 對 `HANDLING_NAME[handling]` |
| PR 編號 | `pull.number`，連結用現有 PR 連結的寫法（`PrLine.tsx` 已有的連結函式；沒有就沿用 `Ship.tsx` 的） |
| PR 狀態 chip | `pull.state`：`open`→開著、`merged`→已合併、`closed`→已關掉 |
| CI chip | `pull.ci`：`success`→通過、`failure`→失敗、`pending`→跑著、`none`→沒有 |
| commit | `pull.head_sha.slice(0, 7)` |
| 現在的值（說明框用） | 上列各 chip 的文字 |

以上全是現有欄位，不新增介面。

版面規則：

- `dl` 改成每列一個固定寬度的欄位名（不換行）加值那一側；值那一側 `flex-wrap`，chip `white-space: nowrap`。
- PR 一列（編號加狀態 chip）、CI 一列、commit 一列，各自一列，chip 不掉到第二行。
- 編號與 commit 用等寬數字、`nowrap`；commit 那一列沒有 `HelpButton`。
- `pull === undefined`：PR 那一列值寫淡色「還沒有」，不畫 CI 與 commit 兩列。
- 說明框開在被點那一列的正下方。

站名與狀態 chip 沿用現有 `Chip`（`src/web/task/Chip.tsx`，它要一個 icon）；等級、類型這類沒有合適圖示的，用同一組 `.chip` 樣式的純文字版，不另外發明顏色。

### C. 卡住與被擋住的提示（Summary Only）

兩個提示畫在列的下面。卡住：`prStuck(task, pull)` 為真時，紅色左框淡紅底，粗體寫原因（CI 失敗、或派工停手），下面一個「看合併佇列的經過」，點了展開 `TrailBody`，沿用現在的 `useQueueTrail` 與 `queueCache`，展開才掛載。被擋住：用 `blockedBy`，粗體「被 N 筆擋住」，一筆一列，編號加標題，標題 `nowrap` 加 `text-overflow: ellipsis`，完整標題放 `title`。標題從 `tasks` 找 `number` 對得上的那一筆；找不到就只寫編號。這一塊不改 `Blocked.tsx`（別處還在用）。

## 7. Data Models

沒有新的資料模型。`RAIL_HELP` 是寫死在程式裡的常數。

## 8. System Flows

點問號：`onToggle(key)` → `open === key ? null : key` → 重畫。沒有請求。

合併佇列：點「看合併佇列的經過」→ `TrailBody` 掛載 → `useQueueTrail` 發一次請求。這是現有行為，沒有新增。

被呼叫的頻率：右欄跟著任務頁重畫，點問號才多一次 `setState`；每次重畫多算 5 個 chip 與最多 5 個說明框的字串，都是記憶體內的常數表，不讀檔、不打請求。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元 | `railHelp.ts`：五個 key 都在，值名與 `SEVERITY`、`HANDLING_NAME` 一致；沒有「簡短說明」「可能的值」字樣 |
| 元件 | `HelpPop`：現在的值有 `data-now`；`current` 空時沒有。`InfoRail`：每列有 chip；點問號開、再點收；一次只開一個；沒有 PR 時沒有 CI 與 commit 列；commit 列沒有問號；卡住提示與被擋住提示；長標題有 `title` |
| 請求預算 | 沿用現有 `pullDetailBudget.test.tsx` 的做法，在 `InfoRail.test.tsx` 加一條：渲染並點開五個問號，`fetch` 次數為 0；展開合併佇列才 1 次 |
| 樣式 | 沿用 `stepperStyles.test.ts` 的做法，斷言 `styles.css` 裡值那一側有 `flex-wrap`、chip 有 `nowrap`、說明框沒有 `position: absolute` |
| 證據（驗證站） | 300 px 右欄與 320 px 抽屜的截圖，值最長的情況（重大、親自決定、卡住加被擋住加長標題）也要截 |

## 10. Integration & Migration Notes

三塊依序合併。`InfoRail.tsx` 同時被 #2377、#2379、#2380、#2381 改，改的位置不同：這一筆只動 `task` 那個 `Block` 與 `PullRow`，合併前看對方改了什麼。沒有資料遷移，沒有上線順序問題。

## 11. Open Questions / Risks

- `PullRow` 現在用 `Button` 做卡住的按鈕，改成提示裡的連結樣式。現有 `data-info-toggle="queue"` 要保留，不然 `Ship.tsx` 與舊測試找不到它。實作時先 grep 它的用處。
- #2377 若同時改 `.info-facts` 的樣式，會衝突。實作站合併前看一眼。

## 跟別的規格重疊

`push-spec.sh` 會比對檔案清單；`InfoRail.tsx`、`styles.css` 與 #2377、#2379、#2380、#2381 重疊。加的都不是同一個東西（各自動不同的區塊與不同的 class），**不用等，不掛 blocked-by**。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 到 1.5 | B |
| 1.6、1.7、1.8、1.9 | B |
| 2.1、2.2、2.3、2.6、2.7 | A |
| 2.4、2.5 | A（元件）、B（接上） |
| 2.8 | B |
| 3.1、3.2、3.3 | B |
| 3.4 | 驗證站證據 |
| 4.1、4.5 | C |
| 4.2、4.4 | C |
| 4.3 | B、C |
