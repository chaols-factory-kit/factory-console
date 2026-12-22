# 技術設計 — task-stepper-review

## 1. Overview

任務頁審查站的中欄（`src/web/task/stations/Review.tsx`）現在只放每個 PR 一行加最新一份風險說明，以前的審查收在 `ResultFold` 裡。這一筆把它改成一條直的 stepper：照這一筆在審查站走過的歷史排輪與步驟，預設只展開最後一步。

骨架用 #2486 已經合併的 `Stepper`（`src/web/task/stepper/Stepper.tsx`），不重做。這一筆只做審查站自己的步驟推導與內容。畫面照廠主的設計稿 `docs/design/task-stepper/`（必須遵循），不重畫。右欄、其他站的中欄不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 審查站的輪與步驟推導：待派工、執行紀錄、風險說明、決定 | `Stepper` 骨架、輪分隔、展開收合規則（#2486 做完了） |
| 風險說明步驟：PR 編號、審查的版本、看 diff、全文 | 右欄的執行紀錄與標籤經過 |
| 決定步驟：看過了、退回；決定過的收合 | 其他站的中欄 |
| 手機版審查站吃同一份內容 | 新增 API、新增 GitHub 讀取、新的寫入動作 |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 審查站歷史 | 純函式 `reviewSteps`：吃任務與審查站的輪列，回「輪 → 步驟」與每一步的狀態、時間範圍、審查的版本 | 只加純函式與測試，沒有接上畫面，CI 照綠 |
| B. 審查站接上 | 重寫 `Review.tsx` 用 `Stepper` 與 A；三種步驟加「決定」的內容；初始資料補兩輪的案例；手機版沿用同一個元件 | 用到 A，所以排在 A 之後 |

## 4. Architecture

```mermaid
flowchart LR
  T[Task] --> A[reviewSteps]
  R[審查站輪列 runRows] --> A
  A --> B[Review 中欄]
  B --> S[Stepper 骨架]
  B --> X[各步驟內容]
  X --> OLD[既有的 StationRunningLog PrLine AnnotatableText Reviewed DockStepBack]
```

| 元素 | 說明 |
|---|---|
| `reviewSteps` | 純函式，不碰網路。輸入 `task.pulls` 的每一輪（`roundsOf`）、`task.line.stations` 裡審查站的 `label_events`、`task.place`，與審查站的輪列。輸出每一輪的步驟 |
| `Stepper` | 照 #2486 已有的介面：`rounds: { n, steps: { key, title, state, icon, children }[] }[]` |
| 各步驟內容 | 把現有的 `PrLine`、`AnnotatableText`、`Text`、`StationRunningLog`、`Reviewed`、`DockStepBack` 放進對應的步驟，不重寫 |

不新增 Docker 呼叫、不新增資料來源。輪列來自任務頁已讀的輪清單（`share.list`），執行紀錄來自既有的 `share.live` 與 `useRunRecord`。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/stations/reviewSteps.ts` | 新增。輪與步驟的推導 | A |
| `src/web/task/stations/reviewSteps.test.ts` | 新增 | A |
| `src/web/task/stations/Review.tsx` | 重寫 | B |
| `src/web/task/stations/ReviewDecide.tsx` | 新增。「決定」步驟的內容：看過了、退回 | B |
| `src/web/task/ActionDock.tsx` | 改：審查關卡的看過了與退回元件抽出共用，行為不變 | B |
| `src/web/task/TaskPage.tsx` | 改：停在審查關卡時，審查站不再另外放底部列（決定在 stepper 裡） | B |
| `src/web/task/stations/Review.major.test.tsx` | 跟著改 | B |
| `src/web/task/stations.test.tsx` | 跟著改 | B |
| `src/web/task/stations/stationEmpty.ts` | 跟著改：「還沒有東西可看」的判斷不變，註解的對應處一起核對 | B |
| `src/web/mobile/MobileStepper.tsx` | 檢查：它直接用 `Review`，把 `share` 也傳進去；不動版面 | B |
| `seed/issues.json` | 補：審查站有兩輪（兩個 head、兩份風險說明）的任務；一筆停在看風險說明那一關 | B |
| `scripts/seed-verify.mjs` | 改：檢查涵蓋這兩種情況 | B |

另一份規格也改到 `Review.tsx` 或 `ActionDock.tsx` 時，照 `push-spec.sh` 印的處理；見最後一節。

## 6. Components & Interfaces

### 6.1 A. 審查站歷史（Full Block）

`reviewSteps(task, rows)` 回 `{ rounds }`。每一步的 `title` 是 `待派工`、`執行紀錄`、`風險說明`、`決定` 之一，加上 `key`、`state`（`done` 或 `current`）、`from`、`to`（這一輪的時間範圍，毫秒）。`執行紀錄` 另帶 `runN`，`風險說明` 另帶這一輪的 `pull` 與 `round`（`PullRound`）。

**怎麼切輪。** 審查站的一輪就是審查了一個 head。依據是風險說明的輪（`roundsOf(pull)` 每個 PR 一串，新到舊），不靠標籤：

| 規則 | 說明 |
|---|---|
| 一輪的結尾 | 一份風險說明的時間（`risk_note.at`） |
| 一輪的開頭 | 前一輪的結尾；第 1 輪沒有前一輪，開頭是負無限大 |
| 多個 PR | 所有 PR 的輪合在一起，照 `risk_note.at` 由舊到新排，各自一輪。一個 PR 的輪各自帶自己的 PR 編號與版本 |
| 還沒有風險說明的新一輪 | 任務現在在審查站（`task.place.box` 是 `審查`、或審查標籤已撕掉等再審），而開著的 PR 的 `head_sha` 跟最新一輪的 `commit` 不一樣，或審查站有輪列晚於最新的風險說明：排一輪沒有風險說明的 |
| 輪列 | 審查站的 `RunRow`，用 `started_at` 落在哪一輪的時間範圍裡決定屬於哪一輪 |
| 沒有任何輪也沒有輪列 | 回空的輪。畫面照舊寫「還沒有東西可看」 |

**一輪裡的步驟。** 由舊到新，只畫發生過的：

| 步驟 | 什麼時候有 | 狀態 |
|---|---|---|
| 待派工 | 現在在審查站、沒在跑、而且是最後一輪還沒有風險說明；或這一輪的第一個輪列起得比輪開頭晚 | 現在在這一步是 `current`；否則 `done` |
| 執行紀錄 | 這一輪有輪列，或現在正在跑 | 正在跑或失敗是 `current`；否則 `done` |
| 風險說明 | 這一輪有風險說明 | `done`；最後一輪而且沒有「決定」時它就是最後一步，預設展開 |
| 決定 | 只有最後一輪，而且任務停在看風險說明那一關（`box === "審查關卡"`），或停在那一關後已經決定過（`decisionsFor(task, "review")` 有紀錄） | 還沒決定是 `current`；決定過是 `done`（收合）。關卡是自動過的（審查那一格是 `auto`）沒有這一步 |

關卡是不是自動過的，沿用 `needsReviewed`（`src/web/decide/Reviewed.tsx`）用的 `effective(...).cells[REVIEW_GATE]`。兩個條件都不成立、而且 `decisionsFor` 沒有紀錄，就不排「決定」。

「第 1 輪」與「第 2 輪」的版本：#2470 的第 1 輪是 4ff73a2、第 2 輪是 23feac9，由各自的 `PullRound.commit` 取前七碼。

### 6.2 B. 審查站接上（Full Block）

`Review` 的外面是 `<div className="station-panel-body review-scene" data-station-panel="review">`，裡面一個 `Stepper`。步驟內容：

| 步驟 | 展開的內容 | 欄位從哪來 |
|---|---|---|
| 待派工 | 一行 `待派工` 標籤；原因照 `waitReason(task)` | `waitReason` 來自 `task.waiting_note.code`，沿用分辨站已匯出的函式 |
| 執行紀錄 | 正在跑：既有的 `StationRunningLog`（`share.live`，與右欄同一份）。做完的：展開才讀那一輪的紀錄（`useRunRecord(task.number, runN)`），一輪一份，快取。沒有輪號寫「這一輪沒有存執行紀錄」 | `RunShare`、`useRunRecord`、`RunCalls`；失敗那一個標紅，沿用 `RunCall.status` |
| 風險說明 | 一行：PR 編號、審查的版本、看 diff（`PrLine` 傳 `pull`、`version`、`repo`、`showDiff`，不傳 `at`）；接著全文。最後一輪的全文可標註（`AnnotatableText`），以前的輪只讀（`Text`）。這一輪沒有風險說明寫「沒有紀錄」 | `PullRound.commit`、`PullRound.risk_note.body`、`PullRequest.number`、`repo`（`Review` 已有的屬性） |
| 決定 | 還沒決定：`看過了`（`Reviewed`）與 `退回`（`DockStepBack`）兩顆按鈕。決定過：收合，展開寫誰決定了什麼 | 按鈕沿用既有元件，送出的路徑不變。決定紀錄 `decisionsFor(task, "review")` 的 `who`、`result`，字樣沿用 `WHO` 與 `ACTION` |
| 圖示 | 待派工 `StateDispatchWait`、執行紀錄 `StateRunning`、風險說明與決定用 `BoxIcon.審查` | 既有的 `icons/index.ts` |

要新增的欄位：沒有。**不新增任何 API 欄位。**

其他保留：「難撤銷 × 大範圍」那一塊（`data-block="read-diff"`）照舊放在 stepper 上面，不屬於任何一輪。

底部列：停在審查關卡時，`TaskPage` 現在把 `ActionDock` 放在站內容之後。審查站改成按鈕在「決定」步驟裡，所以審查站不再放那一個底部列，免得同樣的兩顆鈕出現兩次。其他站（規格、驗證、上線）照舊。

手機版：`MobileStepper` 直接用 `Review`，所以手機版跟著變。手機版目前不傳 `share`；沒有 `share` 時輪列是空的，執行紀錄那一步只在「正在跑」時畫，並寫「讀取中」。這一點列進第 11 節。

## 7. Data Models

沒有新的資料。新增的只有控制台程式裡的 `ReviewStep`、`ReviewRound` 型別。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 輪詢 as 任務頁輪詢
  participant 歷史 as reviewSteps
  participant 骨架 as Stepper
  participant 廠主
  輪詢->>歷史: 新的 task 與輪列
  歷史->>骨架: 輪與步驟
  骨架->>骨架: 最後一步改了就展開新的
  廠主->>骨架: 點標題
  骨架->>骨架: 只切換那一步
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `reviewSteps` | 每次 `task` 或輪列變就算一次，任務頁輪詢每次最多一次 | 掃每個 PR 的輪（個位數）與審查站的輪列；不打網路 |
| 正在跑的動作清單 | 沿用任務頁既有的輪詢，每一次最多一次 | 讀 `share.live`，與右欄同一份，不另外請求 |
| 做完的執行紀錄 | 只有廠主展開那一步時 | 讀一份既有的紀錄路由，一輪一份，快取 |

只有「執行紀錄」是 `current`（正在跑）時才讀紀錄。收合的、做完的步驟不打請求。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元（A） | `reviewSteps`：兩輪的 PR 排出第 1 輪與第 2 輪、各自「待派工、執行紀錄、風險說明」、版本取各自的 commit；只有一輪；最後一輪還沒有風險說明（新 head 再審）；正在跑；停在審查關卡多「決定」；關卡自動過沒有「決定」；已決定過的「決定」是 `done`；兩個 PR 的輪合在一起照時間排；沒有任何輪回空的 |
| 元件（B） | #2470 形狀的任務：兩輪都標輪數、只有第 2 輪的風險說明展開；風險說明展開先是一行 PR、版本、看 diff，接著全文；停在審查關卡展開「決定」，有看過了與退回兩顆；決定過的收合，展開寫誰決定了什麼；正在跑展開執行紀錄；右欄與其他站的中欄元件沒有被改；手機版與電腦版同一份內容 |
| 請求預算 | 在測試裡數：沒有 `current` 的執行紀錄步驟時，中欄一段時間內打紀錄路由的次數為 0；正在跑時每次輪詢最多 1 次，超過寫死的上限就紅。跑在 `checks.json` 的 `commands.test` |
| 寫入不變 | 看過了送 `/api/tasks/<編號>/reviewed`、退回送 `/api/tasks/<編號>/step-back`，路徑與 body 跟現在一樣 |

## 10. Integration & Migration Notes

順序：A 先，B 等 A。B 合併之前畫面不變。#2486 已經合併，`Stepper` 可以直接用。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 輪是由風險說明切的，不是由標籤事件 | 工人審查失敗、沒有寫風險說明時，那一輪沒有結尾，只在「現在」才看得到。最後一輪沒有風險說明、有輪列，照舊排成「待派工、執行紀錄」 |
| 風險說明輪裡 `rounds` 欄位可能缺 | 已關任務的精簡版不帶 `rounds`，由 `roundsOf` 當成一輪。這時歷史只有最後一輪，不壞 |
| 手機版沒有 `share` | 手機版目前不傳 `share`，做完的輪沒有輪號，執行紀錄那一步在手機版只在正在跑時有。B 把 `share` 傳進 `Review`；若手機版那邊拿不到，只排風險說明與決定，並在任務留言寫明 |
| 兩個 PR 同時審 | 輪合在一起照時間排，兩個 PR 交錯時第 N 輪的 PR 不一定相同，每一輪的那一行自己寫 PR 編號 |
| 做完的待派工沒有存當時的原因 | 內容照現在的 `waiting_note`，做完之後內容照舊 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.3、R1.4、R1.5、R1.6、R1.7 | 6.1、6.2 |
| R2.1、R2.2、R2.3 | 6.2 風險說明 |
| R3.1、R3.2、R3.3 | 6.1 決定、6.2 決定 |
| R4.1、R4.2 | 6.2（只改審查站中欄，不動別處） |
| R5.1 | 6.2 手機版 |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1.1–R1.7、R3.1–R3.3 |
| 6.2 | R1.1–R1.7、R2.1–R2.3、R3.1–R3.3、R4.1、R4.2、R5.1 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| `middle-stepper`（#2486，已合併） | 不是。這一份用它的 `Stepper`，不加同名的東西 | 不用等 |
| `task-middle-column`（已 `done`） | 不是。這一份取代它審查中欄的排法，不改它的檔案 | 不用等 |
| #2489 到 #2493 其他站 | 各自加自己的步驟推導與元件，不碰 `Review.tsx` | 不用等 |
