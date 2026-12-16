# 技術設計 — task-line-tabs

來源任務：#1434。需求見 `requirements.md`，畫面照 `docs/design/task-line-tabs/task-line.html`（名分「照做」，見 `ui/ref/README.md`）。承接 `specs/task-page-tabs/`（#1392）與 #1435、#1436 合併後的程式碼。

## 1. Overview

任務頁現在是上方 `Header`、三個分頁（決定、經過、任務）。改成：上方固定區、一排七站分頁、下面一站一頁。待決定併進它停下來的那一站。網址帶站名。`#/decide` 整條拿掉。先後圖與關係小圖一起清掉。

做法：

- 新增一個純函式，從 `Task` 算出七站各自的狀態（走過幾次、要不要重走、在等你、不用走、還沒走到）與每一站的「輪」。畫面只讀它的結果。
- server 端補兩份資料：一個 PR 的每一輪風險說明與證據文字（現在只給最新一份）、每一次決定「誰決定的」。
- 頭像由 server 代抓，CSP 不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 站狀態一處算，畫面與網址都讀它 | 改 `place`、`taskHandling` 的判法 |
| 每一站一個面板，沒開的不掛載 | 新增任何會改 GitHub 狀態的按鈕 |
| PR 每一輪各讀得到當時的文字 | 還原被覆蓋的證據檔（腳手架 #263） |
| 「誰決定的」看留言內容，不認得就寫「不知道」 | 用帳號分廠主與派工 |
| 頭像 server 代抓 | 放寬 `img-src 'self'` |
| 拿掉 `#/decide` 與先後圖 | 手機版、`@xyflow/react`、名詞「任務串」 |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 碰到的驗收條件 |
|---|---|---|---|
| 1 | 每輪與誰決定的資料 | server 與 `model.ts`：`PullRequest.rounds`、`Task.decisions`；頭像代抓路由 | R4.5、R6 全部 |
| 2 | 站狀態 | 純函式 `stationStates(task)`；站名與網址片段對照 | R1.1–R1.5、R7.2 的站名、R5.6 |
| 3 | 外框與網址 | 新 `TaskPage`：上方固定區、分頁列、網址、往下一站的提示；拿掉 `#/decide`；導覽與所有連結；`contract.json`；每一站先放最小的面板（沿用現有元件） | R1.6、R1.7、R2 全部、R7 全部、R8 全部、R10.1、R10.3–R10.5 |
| 4 | 不等決定的站 | 入口、分辨、實作、上線四個面板；一輪一段；動作紀錄與標籤紀錄、容器 | R3.1、R3.2、R3.4、R3.7–R3.11、R4.1 |
| 5 | 關卡站與底部動作列 | 規格、審查、驗證三個面板；問你什麼；固定在底部的動作列；其他動作；決定過那一輪唯讀；誰決定的 | R3.3、R3.5、R3.6、R4.2–R4.4、R5 全部、R6 的畫面、R10.2 |
| 6 | 清掉舊的 | 先後圖、關係小圖、舊三個分頁的檔案與測試、`CONTEXT.md` | R9 全部 |

順序與依賴：

```mermaid
flowchart LR
  B1[1 資料] --> B5[5 關卡站]
  B2[2 站狀態] --> B3[3 外框與網址]
  B3 --> B4[4 不等決定的站]
  B3 --> B5
  B3 --> B6[6 清掉舊的]
  B4 --> B6
  B5 --> B6
```

| 塊 | 等誰 | 為什麼 |
|---|---|---|
| 1、2 | 不等 | 只加資料與純函式，沒有畫面，合併之後 CI 照綠 |
| 3 | 2 | 分頁列讀站狀態 |
| 4 | 3 | 面板掛在 3 的外框上 |
| 5 | 1、3 | 讀 1 的 `rounds` 與 `decisions`，掛在 3 的外框上 |
| 6 | 3、4、5 | 3 之後 `DecideTab`、`TraceTab`、`TaskTab` 才沒人用；4、5 把它們的內容搬走之後才能刪 |

4 與 5 互不等，但都改 `src/web/styles.css`，只是各加各的段，不用等（第 11 節）。

## 4. Architecture

```mermaid
flowchart TD
  S[server 讀 GitHub] --> T[Task 含 rounds 與 decisions]
  T --> P[/api/poll 與 /api/tasks/:number/]
  P --> ST[stationStates]
  ST --> TB[分頁列]
  ST --> RO[每一站的輪]
  R[網址 hash] --> TP[TaskPage]
  TB --> TP
  TP --> HD[上方固定區]
  TP --> PN[選中那一站的面板]
  PN --> DK[底部動作列]
  A[/api/avatar/:login/] --> RO
```

| 部分 | 說明 |
|---|---|
| `stationStates` | 新。輸入 `Task`，輸出七站狀態與每站的輪。沒有副作用 |
| `TaskPage` | 重寫。選中的站由網址決定，不是元件 state |
| 面板 | 一站一個。只畫選中的那一站，沒開的不掛載、不發請求 |
| 底部動作列 | 新。等廠主的那一站才有，內容是現有的 `Now` 裡那幾個動作元件 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/model.ts` | 加 `PullRequest.rounds`、`Task.decisions`、`DecisionWho` | 1 |
| `src/server/line/pull.ts` | `toPullRequest` 多回 `rounds` | 1 |
| `src/server/line/decider.ts` | 新增。看留言內容判誰決定的 | 1 |
| `src/server/line/derive.ts` | 呼叫 `decider` 填 `Task.decisions` | 1 |
| `src/server/routes/avatar.ts` | 新增。`GET /api/avatar/:login` 代抓 | 1 |
| `src/server/app.ts` | 掛上 `avatar` 路由 | 1 |
| `src/server/poll/slim.ts` | 已關任務的精簡版保留 `decisions`，`rounds` 只在完整版 | 1 |
| `src/shared/task-stations.ts` | 新增。`stationStates`、站名與網址片段對照 | 2 |
| `src/web/route.ts` | 拿掉 `decide`；`task` 多一個 `station` | 3 |
| `src/web/App.tsx` | 拿掉 `fromDecide`、`replaceTo`；網址補站名；`closedToRead` 只剩 `task` | 3 |
| `src/web/task/TaskPage.tsx` | 重寫 | 3 |
| `src/web/task/LineTabs.tsx` | 新增。分頁列 | 3 |
| `src/web/task/TaskHead.tsx` | 新增。上方固定區 | 3 |
| `src/web/task/Moved.tsx` | 新增。「已經到…了，去看」 | 3 |
| `src/web/task/stationHref.ts` | 新增。`taskStationHref(number, station?)` | 3 |
| `src/web/nav/NavBar.tsx`、`src/web/nav/navModel.ts` | 「待決定」連到 `#/task/<編號>`；亮起的判斷 | 3 |
| `src/web/map/taskHref.ts` | 一律 `#/task/<編號>` | 3 |
| `src/web/decide/Pager.tsx` | 連結改 `#/task/<編號>` | 3 |
| `src/web/standing/WaitingList.tsx`、`src/web/standing/cells.ts` | 連結改 `#/task/<編號>` | 3 |
| `src/web/load/pageNeeds.ts` | 拿掉 `decide` 那一格 | 3 |
| `.factory/contract.json` | 情境「規格在打開決定頁之後才推進」的 `how` 改 `#/task/327` | 3 |
| `src/web/task/stations/Intake.tsx`、`Triage.tsx`、`Implement.tsx`、`Ship.tsx` | 新增 | 4 |
| `src/web/task/Rounds.tsx` | 新增。一輪一段，新的在上，舊的收合 | 4 |
| `src/web/task/StationFoot.tsx` | 新增。收合的動作紀錄、標籤紀錄、容器 | 4 |
| `src/web/task/stations/Spec.tsx`、`Review.tsx`、`Verify.tsx` | 新增 | 5 |
| `src/web/task/Ask.tsx` | 新增。「問你什麼」 | 5 |
| `src/web/task/ActionDock.tsx` | 新增。底部固定列與「其他動作」 | 5 |
| `src/web/task/Who.tsx` | 新增。自動、廠主頭像、不知道 | 5 |
| `src/web/styles.css` | 分頁列、固定區、底部列、輪的樣式 | 3、4、5 |
| `src/web/task/TaskTabs.tsx`、`TaskTab.tsx`、`TraceTab.tsx`、`DecideTab.tsx`、`defaultTab.ts` | 刪除 | 6 |
| `src/web/relations/BlockedGraph.tsx`（與測試）、`src/web/relations/graph.ts` 的 `graph` | 刪除。`openBlockers` 留著，`Blocked.tsx` 還在用 | 6 |
| `src/web/standing/relationLine.ts` | 不動。它是首頁卡片的「擋住 #A」，不是關係小圖 | — |
| `CONTEXT.md` | 刪「任務串（依賴圖）」那一條 | 6 |
| 各自的測試檔 | 跟著改、新增、刪 | 1–6 |

`src/server/` 其他檔、`src/shared/handling.ts`、`guard.ts` 不動。

## 6. Components & Interfaces

### 6.1 `stationStates`（Full Block，判法要逐條對）

```
type StationKey = "intake" | "triage" | "spec" | "implement" | "review" | "verify" | "ship"

stationStates(task: Task, parent: Task | null): {
  stations: StationState[]   // 依序七個；子任務前面沒走過的不在陣列裡
  current: StationKey         // 現在所在的站；已關掉是最後走到的那一站
}

StationState = {
  key: StationKey
  status: "walked" | "current" | "waiting" | "skipped" | "ahead"
  count: number               // 走過幾次
  redo: boolean               // 退回之後還要再走
  reason: string | null       // skipped 與 ahead 的原因
  rounds: Round[]             // 新的在前
}
```

畫面欄位從哪來：

| 欄位 | 從哪來 |
|---|---|
| 走過、現在所在 | `Task.line.stations[].visited`、`.current`，既有 |
| 走過幾次 | `Task.line.edges[]` 進入該站的 `count` 加總，既有。精簡版沒有 `stations` 與 `edges` 時，已關任務用 `line.summary`，仍沒有就不寫次數 |
| 等你決定 | `Task.place.state === "waiting"` 與 `Task.place.box`，既有 |
| 要重走 | 現在所在的站在目前這一站之前（被退回）：`Task.line.previous_state` 與 `Task.line.edges[].required === false` 的回頭邊，既有 |
| 簡單任務的規格跳過 | `Task.line.stations.find(規格).visited === false` 且 `place` 已過規格 |
| 主任務的實作到驗證不用走 | `Task.place.awaiting_children === true` 或 `relation.children.length > 0`，既有 |
| 子任務 | `relation.parent !== null`，既有 |

等你決定掛在哪一站，由上往下第一條成立：

| 條件 | 站 |
|---|---|
| `place.box` 是 `規格關卡` | spec |
| `place.box` 是 `審查關卡`，或帶 `fac-review-flagged` 且在待決定 | review |
| `place.box` 是 `驗證關卡` | verify |
| `place.box` 是 `待補充` 或 `待裁決`，且 `stopped_from` 是站名 | 那一站 |
| `place.box` 是 `待裁決`，且 `stopped_from` 是「來源不明」 | 最後走過的那一站（需求「照建議走」） |
| `place.box` 是 `異常` | 最後走過的那一站 |
| 其他 | 不在等你 |

`stopped_from` 是 `Station`（八站）時，監控沒有分頁：落在「監控」就掛最後走過的那一站。

空的時候：`line` 缺（展示版任務檔）時回「只有入口、其餘 ahead」，不丟錯；沒有任何一站走過時 `current` 是 `intake`。

### 6.2 站名與網址

| 網址片段 | 站 | 畫面名 |
|---|---|---|
| `intake` | 入口 | 入口 |
| `triage` | 分辨 | 分辨 |
| `spec` | 規格 | 規格 |
| `implement` | 實作 | 實作 |
| `review` | 審查 | 審查 |
| `verify` | 驗證 | 驗證 |
| `ship` | 上線 | 上線 |

`route.ts` 的 `task` 路由：`{ page: "task"; number: number | null; raw: string; station: StationKey | "unknown" | null }`。`null` 是沒帶站名，`"unknown"` 是帶了但認不得。兩者都開現在的站（R7.1、R7.4）。

### 6.3 `TaskPage`（Full Block，碰網址與請求）

| 項目 | 規則 |
|---|---|
| 選中的站 | 由路由的 `station` 與 `stationStates` 決定，不是 `useState`。重新整理停在同一站（R7.6） |
| 沒帶站名 | 開 `current`，用 `location.replace` 補成 `#/task/<編號>/<站>`，不新增歷史（R7.1、R7.5）。已關掉的任務 `current` 是最後走到的那一站 |
| 切站 | 點分頁用 `location.replace`，不新增歷史，上一頁回到產線頁（R7.5） |
| 指到 `ahead` 或 `skipped` 的站 | 開 `current`，上方那一行寫「還沒走到…」（R7.3）。網址補成 `current` 的 |
| 往下一站走 | 輪詢帶來新的 `current`，而廠主正在看舊的：不跳，`Moved` 寫「已經到<站>了，去看」附連結（R8.1、R8.2）。草稿放在現有的 `DraftProvider`（以編號當 key），切站與輪詢都不清（R5.8、R8.3） |
| 換任務 | 以編號當 key 整頁重掛，草稿清空（沿用現狀） |
| 讀完整版 | 沿用現有 `useFullTask`；精簡版時讀取中不畫分頁（沿用現狀） |
| 請求 | 沒開的站不掛載，所以不發請求。全頁只用 App 的 `usePoll`（R10.1、R10.3） |

主導覽（R7.8、R7.9）：「待決定」連到 `oldestWaiting` 那一筆，連結 `#/task/<編號>`，不帶站名；沒有任務在等連 `#/`。亮起：`navModel` 的 `task` 路由且該筆在待決定清單裡，就把 `current` 設成 `decide`。

所有連到 `#/decide` 的地方（`taskHref`、`Pager`、`WaitingList`、`cells.ts`、`NavBar`、`App.tsx` 的 `replaceTo`）改連 `#/task/<編號>`，不帶站名（R7.7）。`route.ts` 不留 `decide` 的解析：`#/decide…` 落到 `home`，也就是不留轉址。

### 6.4 上方固定區 `TaskHead`（Summary Only）

沿用現有 `Header` 的欄位來源，加兩個：主任務連結（`relation.parent`）、「你當初要什麼」一行（`Task.body` 開頭「廠主原話」或「要什麼」那一段的第一行；子任務讀主任務的 `body`，並標「主任務的」）。點開顯示完整原話，文字照抄，不摘要（R2.5）。主任務的內文從已載入的 `tasks` 找，找不到寫「主任務還沒讀到」。

### 6.5 面板（沒開的不掛載）

| 站 | 面板內容（欄位從哪來） | 深度 |
|---|---|---|
| 入口 | `Task.body`（既有 `TaskBody`）、相關任務（既有 `Relations`，`useRelations` 的 `RelationView`） | Summary Only |
| 分辨 | 類型 `Task.kind_labels`、等級 `Task.severity`、簡單或複雜（`status_labels` 是否曾帶 `fac-ready` 或 `fac-needs-spec`，從 `label_events`）、理由（分辨站留言 `Task.line.stations[分辨].comments`） | Summary Only |
| 規格 | 規格文件（既有 `useSpec` 的 `SpecFeature.files`）、畫面方案（`files` 裡 `ui/` 底下的 `.html`，沿用現有開啟方式）、子任務與進度（`RelationView.children` 與 `relations/progress.ts`） | Full Block |
| 實作 | PR（`Task.pulls`、`PullCard`）、CI（`PullRequest.ci`）、這一輪改了什麼（PR 的 head commit 碼 `PullRequest.head_sha`，加 GitHub 上的 PR 連結，不自己摘要，因為沒有變更清單這種資料）、上一輪為什麼被退回（`rounds[]` 前一輪的 `risk_note`，沒有就寫「沒有紀錄」） | Summary Only |
| 審查 | 風險說明（`PullRequest.rounds[].risk_note`） | Full Block |
| 驗證 | 證據文字（`rounds[].evidence`）、檔案（`EvidenceFiles`，#1436，每個 PR 一次請求） | Full Block |
| 上線 | 合併佇列（`useQueueTrail`，只在這一站掛載時讀，結果存進 `TaskPage` 的 ref，切回不重讀，R10.2）、部署結果（`Task.line.stations[上線]`） | Summary Only |

每一站最下面：`StationFoot`，收合。動作紀錄 `StationView.trace`，標籤紀錄 `StationView.label_events`。這一站 `current` 且在跑才多畫容器（既有 `ContainerSlot`，它自己的請求，沒開的站不掛載）。

不顯示：exit code、變更清單、作者與時間（R3.10），那三行從現有 `DecideTab` 的 `Decision` 與 `Material` 不搬。

### 6.6 資料：每輪與誰決定的（Full Block，碰資料）

**一輪的定義：** 一個 PR 上一則設定帳號寫的風險說明或證據，加上它的 commit。同一個 commit 後來的取代前面的。`rounds` 照時間新到舊。

```
PullRequest.rounds: {
  commit: string
  risk_note: PullNote | null
  evidence: PullNote | null
  evidence_valid: boolean
}[]
```

- `risk_note` 與 `evidence` 欄位保留不動，是 `rounds[0]` 的同一份，現有畫面與測試照用（R4.5 加的是 `rounds`，不是換掉）。
- 一輪「找不到當時那一版」的材料：`rounds[].risk_note` 為 `null`，畫面寫「沒有紀錄」，不拿別一輪的頂替（R4.3）。
- 證據檔：只有最新一輪的檔案在磁碟上（腳手架 #263 之前），舊輪的 `EvidenceFiles` 不請求，直接寫「檔案沒有留下來」（R4.4）。

```
Task.decisions: {
  station: StationKey
  at: string
  what: string            // 當時問什麼，取自該筆留言或標籤事件
  result: string          // 結果，取自留言
  who: "auto" | "owner" | "unknown"
}[]
```

`who` 的判法看留言內容，不看帳號（R6.4）：

| 留言內容 | `who` |
|---|---|
| `approve-spec.sh` 寫的核准留言（第一行「代設核准」，帶「廠主原話」引文） | owner |
| 派工合併或自動通過的留言（內容見下一節 Open Questions） | auto |
| 其他 | unknown |

判不出來一律 `unknown`，不猜（R6.3）。

**頭像：** `GET /api/avatar/:login`。`login` 先過 `^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$`，不合就 404。只抓 `resolveAccount` 的那一個帳號，也就是廠主；其他 login 一律 404，不讓它變成開放的代理。server 抓 `https://github.com/<login>.png?size=64`，逾時 3 秒，回圖並帶 `Content-Type`、`Cache-Control: max-age=3600`。抓不到回 404，畫面落回只寫名稱。`<img src="/api/avatar/<login>">` 屬於 `'self'`，`guard.ts` 不動（R6.5）。前端不持有憑證，server 抓公開頭像不帶 token。

### 6.7 底部動作列與「其他動作」（Full Block，碰動作）

| 項目 | 規則 |
|---|---|
| 出現的條件 | 選中的站就是等你決定的那一站，且該站是最新一輪。看舊輪或別的站沒有（R5.2「只作用在這一站」） |
| 內容 | 現有的 `Now` 裡那幾個動作元件原樣搬：`ApprovalBar`（規格）、`ReviewPanel`（審查）、`Merge`（驗證）、`Triage`（待補充、待裁決）、`WontDoActions` |
| 其他動作 | 收進摺疊：改判、`StepBack`（退回上一個標籤）。`StepBack` 本來就每一框都有 |
| 新增動作 | 沒有（R5.5）。實作站停下來問的「送出」是 #1435 的 `Triage`，這一筆只搬位置 |
| 固定在畫面底部 | CSS `position: sticky; bottom: 0`，內容一欄 |
| 驗證站沒有證據 | 不畫 `Merge`（R5.7），寫「沒有證據，不能合併」 |
| 一次只作用一個 PR | 沿用現有 `一次只作用在 PR #N` 那一行，不新增跨 PR 的按鈕（R10.5） |

「問你什麼」（`Ask`）在材料之前，字從 `Task.place.box` 與 `waiting_items[].text` 來，既有。規格站等你時，問你什麼底下直接展開那一道文件的全文：資料是 `useSpec` 的 `SpecFeature.files[<requirements｜design｜tasks>.md]`，內容用現有的文件渲染元件，連結拿掉（R5.4，已核准的建議）。決定過的舊輪不受這條約束。

驗證站決定過的舊輪，證據收合；現在要決定的那一輪證據展開（R3.6 與不變量 7，已核准的建議）。

## 7. Data Models

| 型別 | 變動 |
|---|---|
| `PullRequest` | 加 `rounds`（6.6）。舊的快取沒有這欄位時，讀的一側當成只有一輪：由 `risk_note`、`evidence` 組出來 |
| `Task` | 加 `decisions`。舊資料沒有時當 `[]`，那一輪寫「沒有紀錄」 |
| `Route` | 拿掉 `{ page: "decide" }`；`task` 多 `station`（6.2） |
| `StationState`、`StationKey` | 新，前端與 shared 內部用，不進 API |

## 8. System Flows

一次開任務頁：網址 → `parseRoute` → `TaskRoute` 找 `Task` → `stationStates` → 選中的站 → 該站面板掛載，才發它自己的請求。

| 部分 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `stationStates` | 每次渲染一次，輪詢每次重畫 | 掃七個站與 `edges`、`label_events`，記憶體內，不發請求。用 `useMemo`，輸入是 `task` |
| 分頁列、上方固定區 | 同上 | 純渲染 |
| 選中那一站的面板 | 切站時掛載一次 | 規格：讀規格一次（`useSpec` 既有，不輪詢）。驗證：每個 PR 讀證據列表一次。上線：讀合併佇列一次，切回來用 ref 不重讀。其他站 0 次 |
| `/api/poll` | 全頁一個，既有，間隔不變 | 既有。`rounds` 與 `decisions` 隨 `Task` 一起，已關任務的精簡版不帶 `rounds`（`slim.ts`） |
| `/api/avatar/:login` | 每個決定過的輪一次，瀏覽器快取 1 小時 | 一次對 GitHub 抓一張小圖，server 逾時 3 秒；同一個 login 一小時內只抓一次（記憶體快取） |

寫不出來的數字：`decisions` 對一個很長的任務會有多大。列進第 11 節。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `stationStates` 單元 | 6.1 兩張表每一列一個案例：走過、現在、等你決定掛哪一站、來源不明、異常、簡單任務跳過規格、主任務不用走實作到驗證、退回要重走、次數、子任務前面不畫、後面不能點、展示版缺 `line`、沒有任何一站走過 |
| 網址單元 | `parseRoute`：七個站名、不帶站名、站名認不得、`#/decide…` 落到首頁、壞的編號；補網址不新增歷史（`replace`）；指到沒走到的站開現在的站並有那一行；已關任務開最後走到的站 |
| `TaskPage` 元件 | 分頁列 `role="tablist"`、選中 `aria-selected` 且不只靠顏色（R1.6）、左右鍵只在能點的站之間（R1.7）、不能點的站 `aria-disabled` 並寫原因；切站不重設草稿；輪詢帶來新的站只出提示不跳；換任務重掛 |
| 面板 | 每一站該有什麼、不該有什麼（R3.1–R3.11）；exit code、變更清單、作者與時間三行不在；每一輪各自的文字；找不到當時那一版寫「沒有紀錄」；舊輪證據寫「檔案沒有留下來」 |
| 底部動作列 | 只在等你決定的最新一輪；其他動作收合；按鈕集合與現在的完全相同，沒有新增（比對現有按鈕清單）；驗證站沒證據沒有合併；規格站等你時全文在問你什麼底下、沒有「看全文」連結 |
| server | `rounds`：同 commit 取後者、舊 PR 缺欄位；`decider` 三種結果與冒充帳號不影響判斷；`avatar`：login 格式、非允許的 login 404、逾時 404、不帶任何憑證 |
| 清理 | 掃 `src` 與 `CONTEXT.md`：沒有 `BlockedGraph`、`關係小圖`、`任務串（依賴圖）`、`#/decide`；`package.json` 仍有 `@xyflow/react` 且別的頁的測試仍綠 |
| 導覽 | 「待決定」連到等最久那一筆、沒有任務在等連 `#/`；在看的任務在等時亮起 |
| 請求預算 | 在測試裡數 `fetch` 次數：打開任務頁、切七個站、跑 3 輪輪詢。沒開的站請求數是 0；合併佇列只在上線打開時讀一次，切走再切回仍是一次；全頁 `/api/poll` 只有一個。超過寫死上限就紅，跑在 `commands.test` 裡 |
| 憑證 | 前端程式碼不含 token，`localStorage` 沒有寫入；CSP `img-src 'self'` 的現有測試不改仍綠 |

## 10. Integration & Migration Notes

上線順序：1、2 → 3 → 4、5 → 6。每一塊合併之後 CI 都綠：

| 塊 | 合併後仍綠的原因 |
|---|---|
| 1 | 只加欄位與路由，舊畫面照讀 `risk_note`、`evidence` |
| 2 | 只加純函式與測試，沒人呼叫 |
| 3 | 新 `TaskPage` 每一站先放沿用現有元件的最小面板，舊三分頁的檔案還在但不被引用，舊測試跟著 3 改 |
| 4、5 | 各自替換自己那幾站的最小面板 |
| 6 | 刪沒人引用的檔案 |

沒有資料搬移。`#/decide/…` 的舊書籤開到首頁，是需求要的（不留轉址）。`.factory/contract.json` 的情境改字在 3，因為 3 才拿掉那條路由，改了驗證站才操作得到。

## 11. Open Questions / Risks

| 項目 | 處理 |
|---|---|
| 「派工自動過的」那種留言長什麼樣，這一份讀不到共用零件 `dispatch.py` 的字 | 6.6 的 `auto` 判法只寫「派工合併或自動通過的留言」，沒有逐字。實作 1 的工人要讀得到才能寫死；讀不到就只留 `owner` 與 `unknown` 兩種，`auto` 不判，寫進「工廠回饋」。不猜，符合需求「認不出就寫不知道」 |
| 「你當初要什麼」那一行怎麼從任務內文抓 | 本任務與其他任務的內文格式不一致。照 6.4：找不到「廠主原話」那一段就用 `Task.body` 第一行。猜錯只影響那一行字，完整原話點開仍是整份內文 |
| `Task.decisions` 的大小 | 一個很長的任務會有很多筆。只保留每站最近 20 筆，舊的寫在那一輪「沒有紀錄」。實作時量一次，超過再調 |
| 簡單或複雜怎麼讀 | 分辨站留言不是結構化欄位，面板直接顯示留言文字（照抄），不另判。要結構化是腳手架的事，不在這一筆 |
| 跟已核准的建議對應 | R5.4（規格全文展開）、R3.6 驗證舊輪收合，是廠主 2026-12-16 回「照建議」核准的 |
| 驗證站「看舊輪」與腳手架 #263 | #263 上之前舊輪只有文字。上了之後仍不還原舊檔，這一筆不依賴它 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`：它改 `preview.up_command` 與一條 `scenarios`；這一份只改「規格在打開決定頁之後才推進」那一條情境的 `how`（`#/decide/327` 換成 `#/task/327`） | 不用等 |
| #1430 update-log | 不是，只是改同一個檔案 `src/web/route.ts`、`src/web/App.tsx`、`src/web/nav/NavBar.tsx`、`src/web/nav/navModel.ts`：它加 `update-log` 路由與換導覽標籤；這一份拿掉 `decide` 路由、`task` 路由多 `station`、換「待決定」的連結。各改各的行 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.5 | 6.1 `stationStates`、6.3 分頁列 |
| R1.6、R1.7 | 6.3 `LineTabs` |
| R2.1–R2.5 | 6.4 `TaskHead` |
| R3.1–R3.11 | 6.5 面板與 `StationFoot` |
| R4.1 | 6.5 `Rounds`（塊 4） |
| R4.2–R4.4 | 6.6 `rounds`、6.7 唯讀 |
| R4.5 | 6.6 `PullRequest.rounds` |
| R5.1、R5.4 | 6.7 `Ask` |
| R5.2、R5.3、R5.5、R5.7 | 6.7 `ActionDock` |
| R5.6 | 6.1 等你決定掛哪一站 |
| R5.8 | 6.3 草稿放 `DraftProvider` |
| R6.1–R6.4 | 6.6 `decisions`、`decider` |
| R6.5 | 6.6 頭像代抓 |
| R7.1–R7.6 | 6.2、6.3 |
| R7.7–R7.9 | 6.3 導覽與所有連結 |
| R7.10 | 第 5 節 `contract.json` |
| R8.1–R8.3 | 6.3 往下一站走、`Moved` |
| R9.1–R9.4 | 第 5 節塊 6 |
| R10.1、R10.3 | 6.3 請求、第 8 節 |
| R10.2 | 6.5 上線、第 8 節 |
| R10.4、R10.5 | 6.6 頭像、6.7 不新增動作 |
