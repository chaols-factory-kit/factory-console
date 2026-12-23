# 技術設計 — task-verify-stepper

## 1. Overview

任務頁驗證站的中欄（`src/web/task/stations/Verify.tsx`）現在只放每個 PR 一行加最新一份證據，以前的驗證收在 `ResultFold` 裡，合併與退回在中欄外面的底部列。這一筆把它改成一條直的 stepper：照這一筆在驗證站走過的歷史排輪與步驟，預設只展開最後一步。

骨架用 #2486 已經合併的 `Stepper`（`src/web/task/stepper/Stepper.tsx`），不重做。做法跟審查站（`task-stepper-review`）同一套：這一筆只做驗證站自己的步驟推導與內容。畫面照廠主的設計稿 `docs/design/task-stepper/`（必須遵循），不重畫。右欄、其他站的中欄不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 驗證站的輪與步驟推導：待派工、執行紀錄、證據、決定 | `Stepper` 骨架、輪分隔、展開收合規則（#2486 做完了） |
| 證據步驟：PR 編號、驗證的版本、看 diff，縮圖列，證據全文 | 右欄的執行紀錄與標籤經過 |
| 決定步驟：已決定的那一則；停在關卡時的退回原因框、合併、退回 | 其他站的中欄 |
| 舊的輪次縮圖列位置寫「檔案沒有留下來」（廠主 2026-12-23 核准的 A 選項） | 讓舊輪的證據檔留在磁碟上。見下面的「另開」 |
| 手機版驗證站吃同一份內容 | 新增 API、新增 GitHub 讀取、新的寫入動作 |

**另開：** 舊輪證據檔的保存方式（選項 B）不在這一筆。廠主說「拿掉的那筆也開」，開成一筆新任務，編號寫在任務留言，並照 `fac-triage` 進分辨站。

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 驗證站歷史 | 純函式 `verifySteps`：吃任務與驗證站的輪列，回「輪 → 步驟」與每一步的狀態、時間範圍、驗證的版本、這一輪的決定 | 只加純函式與測試，沒有接上畫面，CI 照綠 |
| B. 驗證站接上 | 重寫 `Verify.tsx` 用 `Stepper` 與 A；四種步驟的內容；停在驗證關卡時合併與退回搬進「決定」；初始資料補案例；手機版沿用同一個元件 | 用到 A，所以排在 A 之後 |

## 4. Architecture

```mermaid
flowchart LR
  T[Task] --> A[verifySteps]
  R[驗證站輪列 runRows] --> A
  A --> B[Verify 中欄]
  B --> S[Stepper 骨架]
  B --> X[各步驟內容]
  X --> OLD[既有的 StationRunningLog PrLine VerifyThumbs AnnotatableText Merge DockStepBack]
```

| 元素 | 說明 |
|---|---|
| `verifySteps` | 純函式，不碰網路。輸入 `task.pulls` 每個 PR 的輪（`roundsOf`，每輪有 `evidence.at`）、驗證站的輪列、`task.place`、`decisionsFor(task, "verify")`。輸出每一輪的步驟 |
| `Stepper` | 照 #2486 已有的介面 `rounds: { n, steps: { key, title, state, icon, children }[] }[]` |
| 各步驟內容 | 把現有的 `PrLine`、`VerifyThumbs`、`AnnotatableText`、`Text`、`StationRunningLog`、`Merge`、`DockStepBack` 放進對應的步驟，不重寫 |

不新增 Docker 呼叫、不新增資料來源。輪列來自任務頁已讀的輪清單（`share.list`），執行紀錄來自既有的 `share.live` 與 `useRunRecord`。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/stations/verifySteps.ts` | 新增。輪與步驟的推導 | A |
| `src/web/task/stations/verifySteps.test.ts` | 新增 | A |
| `src/web/task/stations/Verify.tsx` | 重寫 | B |
| `src/web/task/stations/VerifyDecide.tsx` | 新增。「決定」步驟的內容 | B |
| `src/web/task/TaskPage.tsx` | 改：驗證站不再另外放底部列（決定在 stepper 裡） | B |
| `src/web/task/ActionDock.tsx` | 改：驗證關卡那一段（合併、沒有證據的字、退回）抽出共用，行為不變 | B |
| `src/shared/effective.ts` | 加 `VERIFY_GATE = "verify"` | B |
| `src/web/task/stations/DoneRun.tsx` | 新增。從 `Review.tsx` 抽出的做完的執行紀錄，審查站也改引用它 | B |
| `src/web/task/stations/Review.tsx` | 改：`DoneRun` 改引用共用的，行為不變 | B |
| `src/web/task/stations/stationEmpty.ts` | 檢查：「還沒有東西可看」的判斷不變 | B |
| `src/web/task/stations.test.tsx` | 跟著改 | B |
| `src/web/task/stations/stationSwitch.test.tsx` | 跟著改 | B |
| `src/web/mobile/MobileStepper.tsx` | 檢查：它直接用 `Verify`；不動版面 | B |
| `seed/issues.json` | 補：驗證站有兩輪（兩份證據）的任務；一筆停在看證據後合併的任務 | B |
| `scripts/seed-verify.mjs` | 改：檢查涵蓋這兩種情況 | B |

另一份規格也改到上面這些檔案時，照最後一節。

## 6. Components & Interfaces

### 6.1 A. 驗證站歷史（Full Block）

`verifySteps(task, rows, settings?, parent?)` 回 `{ rounds }`。每一步的 `title` 是 `待派工`、`執行紀錄`、`證據`、`決定` 之一，加上 `key`（輪號加步驟名，資料更新之間要穩定）、`state`（`done` 或 `current`）、`from`、`to`（這一輪的時間範圍，毫秒）。`執行紀錄` 另帶 `runN`，`證據` 另帶這一輪的 `pull` 與 `round`（`PullRound`）。

**怎麼切輪。** 驗證站的一輪就是驗證了一個 head。依據是證據的輪（`roundsOf(pull)` 每個 PR 一串，每輪帶 `evidence.at`），不靠標籤：

| 規則 | 說明 |
|---|---|
| 一輪的結尾 | 一份證據的時間（`evidence.at`） |
| 一輪的開頭 | 前一輪的結尾；第 1 輪是負無限大 |
| 多個 PR | 所有 PR 的輪合在一起，照 `evidence.at` 由舊到新排，各自一輪，各自帶自己的 PR 編號與版本 |
| 還沒有證據的新一輪 | 任務現在在驗證站（`task.place.box` 是 `驗證`），而開著的 PR 的 `head_sha` 跟最新一輪的 `commit` 不一樣，或有輪列晚於最新的證據，或正在跑：排一輪沒有證據的 |
| 輪列 | 驗證站的 `RunRow`，用 `started_at` 落在哪一輪的時間範圍決定屬於哪一輪 |
| 沒有任何輪也沒有輪列 | 回空的輪。畫面照舊寫「還沒有東西可看」 |

**一輪裡的步驟。** 由舊到新，只畫發生過的：

| 步驟 | 什麼時候有 | 狀態 |
|---|---|---|
| 待派工 | 現在在驗證站、沒在跑、最後一輪還沒有證據；或這一輪的第一個輪列起得比輪開頭晚（第 1 輪讀不到開頭，有輪列就排） | 現在在這一步是 `current`；否則 `done` |
| 執行紀錄 | 這一輪有輪列，或現在正在跑 | 正在跑或失敗是 `current`；否則 `done` |
| 證據 | 這一輪有證據 | `done`；是最後一步時預設展開 |
| 決定 | 這一輪有一則驗證的決定紀錄（`decisionsFor(task, "verify")` 之中 `at` 落在這一輪結尾與下一輪開頭之間的，取最晚的一則）；或最後一輪、任務停在驗證關卡（`box === "驗證關卡"`）且那一格不是自動 | 停在關卡還沒決定是 `current`；有紀錄是 `done`（收合） |

「關卡是自動過的、沒有決定」（R1.5）的判法：這一輪沒有決定紀錄，而且不是停在關卡，就不排「決定」。有紀錄就照排，所以 #2470 第 2 輪 autopilot 排進合併佇列那一則會畫出來（R2.3）。是不是停在要廠主決定的那一關，沿用審查站的 `effective(...).cells[...]` 判法，驗證那一格的 id 是 `verify`（`.factory/gates.json`）。`src/shared/effective.ts` 只有 `REVIEW_GATE`，B 照它加一個 `VERIFY_GATE = "verify"`，只加常數，並把 `src/shared/effective.ts` 列進 B 的檔案。

驗證站排到「決定」為止（設計稿共同規則第 5 條）。退回之後實作多出來的輪排在實作站，不在這裡。

### 6.2 B. 驗證站接上（Full Block）

`Verify` 外面是 `<div className="station-panel-body verify-scene" data-station-panel="verify">`，裡面一個 `Stepper`。步驟內容：

| 步驟 | 展開的內容 | 欄位從哪來 |
|---|---|---|
| 待派工 | 一行 `待派工` 標籤；原因照 `waitReason(task)` | `waitReason` 來自 `task.waiting_note.code`，已匯出 |
| 執行紀錄 | 正在跑：既有的 `StationRunningLog`（`share.live`，與右欄同一份）。做完的：展開才讀那一輪的紀錄（`useRunRecord(task.number, runN)`），一輪一份，快取。沒有輪號寫「這一輪沒有存執行紀錄」 | `RunShare`、`useRunRecord`、`RunCalls`。審查站的 `DoneRun` 同一段，抽成共用函式放在 `src/web/task/stations/DoneRun.tsx`，兩邊都用 |
| 證據 | 一行：PR 編號、驗證的版本、看 diff（`PrLine` 傳 `pull`、`version`、`repo`、`showDiff`）；下面縮圖列；再下面證據全文。縮圖列：最後一輪用 `VerifyThumbs`，以前的輪寫「檔案沒有留下來」（R2.2、廠主核准）。全文：最後一輪可標註（`AnnotatableText`），以前的輪只讀（`Text`）。沒有證據寫「沒有紀錄」 | `PullRound.commit`、`PullRound.evidence.body`、`PullRequest.number`、`repo`（`Verify` 已有的屬性）；縮圖來自既有的 `/api/pulls/<編號>/evidence-index` |
| 決定 | 已決定：那一則紀錄的誰決定了什麼（`WHO`、`ACTION` 字樣，沿用審查站的 `decided-block` 形狀）。停在關卡：退回原因框、合併、退回 | `Decision.who`、`Decision.result`、`Decision.at`；按鈕沿用 `Merge` 與 `DockStepBack`，送出的路徑不變 |
| 圖示 | 待派工 `StateDispatchWait`、執行紀錄 `StateRunning`、證據與決定用 `BoxIcon.驗證` | 既有的 `icons/index.ts` |

要新增的欄位：沒有。**不新增任何 API 欄位。**

「縮圖列只有最後一輪有」的判斷：以 `Stepper` 裡這一份證據是不是最後一輪（跟 `lastNote` 同一個做法）為準，不另外請求舊輪的證據檔。

停在驗證關卡的「決定」：照現在 `ActionDock` 驗證關卡那一段原樣搬進 `VerifyDecide`：每個開著的 PR 有證據就畫 `Merge`，沒有證據寫「PR #N：沒有證據，不能合併」，再加 `DockStepBack`；沒有開著的 PR 寫「沒有開著的 PR」。**送出的路徑與 body 與改動前相同。**

底部列：停在驗證關卡時，`TaskPage` 現在把 `ActionDock` 放在站內容之後。驗證站改成按鈕在「決定」步驟裡，所以驗證站不再放那一個底部列，免得同樣的按鈕出現兩次（跟審查站同一個做法）。其他站照舊。

手機版：`MobileStepper` 直接用 `Verify`，所以手機版跟著變。手機版沒有傳 `share`（跟審查站同一個限制），做完的輪沒有輪號，執行紀錄只在正在跑時畫。列進第 11 節。

## 7. Data Models

沒有新的資料。新增的只有控制台程式裡的 `VerifyStep`、`VerifyRound` 型別。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 輪詢 as 任務頁輪詢
  participant 歷史 as verifySteps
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
| `verifySteps` | 每次 `task` 或輪列變就算一次，任務頁輪詢每次最多一次 | 掃每個 PR 的輪（個位數）、驗證站的輪列與決定紀錄（最多 20 筆）；不打網路 |
| 正在跑的動作清單 | 沿用任務頁既有的輪詢，每一次最多一次 | 讀 `share.live`，與右欄同一份 |
| 做完的執行紀錄 | 只有廠主展開那一步時 | 讀一份既有的紀錄路由，一輪一份，快取 |
| 縮圖列的證據清單 | 展開最後一輪證據時，一個 PR 一次，不跟輪詢 | 一次 `evidence-index` 請求；以前的輪不請求 |

只有「執行紀錄」是 `current`（正在跑）時才讀紀錄。收合的、做完的步驟不打請求。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元（A） | `verifySteps`：#2470 形狀（兩份證據）排出第 1 輪與第 2 輪、各自「待派工、執行紀錄、證據、決定」，版本取各自的 commit；只有一輪；最後一輪還沒有證據（新 head 再驗）；正在跑；停在驗證關卡多 `current` 的「決定」；自動過而沒有決定紀錄的那一輪沒有「決定」；有決定紀錄的那一輪（派工退回、autopilot 排進合併佇列）有 `done` 的「決定」；兩個 PR 的輪合在一起照時間排；沒有任何輪回空的 |
| 元件（B） | #2470 形狀：兩輪都標輪數、只有第 2 輪的決定展開；第 1 輪決定是派工退回那一則，第 2 輪是 autopilot 那一則；證據展開先是一行 PR、版本、看 diff，接著縮圖列，接著全文；舊輪縮圖列位置寫「檔案沒有留下來」、不請求證據清單；停在看證據後合併：展開「決定」有退回原因框、合併、退回，沒有證據的 PR 寫不能合併；右欄與其他站的中欄元件沒有被改；手機版與電腦版同一份內容 |
| 請求預算 | 在測試裡數：沒有 `current` 的執行紀錄步驟時，中欄一段時間內打紀錄路由的次數為 0；證據清單一個 PR 最多 1 次；超過寫死的上限就紅。跑在 `checks.json` 的 `commands.test` |
| 寫入不變 | 合併送的路徑、退回送 `/api/tasks/<編號>/step-back`，路徑與 body 跟現在一樣 |

## 10. Integration & Migration Notes

順序：A 先，B 等 A。B 合併之前畫面不變。#2486 已經合併，`Stepper` 可以直接用。

`DoneRun` 抽成共用時，審查站改成引用它、行為不變，這一段在 B 做。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 輪是由證據切的，不是由標籤事件 | 工人驗證失敗、沒有寫證據時，那一輪沒有結尾，只在「現在」才看得到。最後一輪沒有證據、有輪列，照舊排成「待派工、執行紀錄」 |
| 決定紀錄只留最近 20 筆 | `task.decisions` 每站最多 20 筆。擠掉的那一輪不畫「決定」，不為這個新增資料 |
| 決定紀錄對到輪靠時間 | 決定的 `at` 落在這一輪結尾與下一輪開頭之間才算這一輪。時鐘對不上時可能少畫，不壞 |
| 舊輪證據檔不在磁碟 | 已決定：寫「檔案沒有留下來」。要留住是另開的那一筆 |
| 手機版沒有 `share` | 同審查站：做完的輪沒有輪號，執行紀錄只在正在跑時有；證據與決定與電腦版相同 |
| 兩個 PR 同時驗 | 輪合在一起照時間排，每一輪的那一行自己寫 PR 編號 |
| `VERIFY_GATE` 還沒有 | `effective.ts` 只有審查那一格的常數，B 加 `VERIFY_GATE`，只加常數 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.3、R1.4、R1.5 | 6.1、6.2 |
| R2.1、R2.2 | 6.2 證據 |
| R2.3 | 6.1 決定、6.2 決定 |
| R2.4 | 6.2 決定（停在關卡）、底部列 |
| R3.1、R3.2 | 6.2（只改驗證站中欄，不動別處） |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1.1–R1.5、R2.3 |
| 6.2 | R1.1–R1.5、R2.1–R2.4、R3.1、R3.2 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| `middle-stepper`（#2486，已合併） | 不是。這一份用它的 `Stepper`，不加同名的東西 | 不用等 |
| `task-stepper-review`（#2491） | 不是同一個東西。這一份把審查站的 `DoneRun` 抽成共用並讓審查站引用它，改的是 `Review.tsx` 一小段；另外它們都改 `TaskPage.tsx`、`ActionDock.tsx`，但各動自己那一站的段落 | 不用等。#2491 的 `DoneRun` 已在 `Review.tsx` 裡，抽出時只搬不改行為 |
| `task-middle-column`（已 `done`） | 不是。這一份取代它驗證中欄的排法，不改它的檔案 | 不用等 |
| #2489、#2490、#2493 其他站 | 各自加自己的步驟推導與元件，不碰 `Verify.tsx` | 不用等 |
