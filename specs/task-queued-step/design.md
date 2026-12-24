# 技術設計 — task-queued-step

## 1. Overview

任務頁中欄 stepper 的「待派工」改成兩件事。做完的那一步不再畫，等了多久併進「執行紀錄」那一步的時間格（超過 10 分鐘才有）。還在等的那一步：因為別的任務擋住而等，改叫「等待中」，寫「在等 #編號」；等子任務照舊叫「待派工」，寫出還開著的子任務；沒有編號的原因照現在的短句。

只改前端。「在等誰」不新增資料來源，直接用 `src/shared/waiting-on.ts` 的 `waitingOn`（首頁與產線圖卡片用的同一個判斷，不另算一套）。畫面方案是 `ui/queued-step.html`。

#2636 做的分辨站中欄也在這一份裡：它那一步「待派工」的畫面稿還留著做完的那一步，做完後以這一筆為準。#2636 的規格一個字不改。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 六站（分辨、規格、實作、審查、驗證、上線）做完的「待派工」不畫 | 首頁、產線圖、左欄的「待派工」 |
| 等超過 10 分鐘，寫進「執行紀錄」那一步的時間格 | 補記以前每一次等待的原因（以前沒有存） |
| 「等待中」與「待派工」兩種目前這一步，各寫它在等誰 | 改 server、`Task` 型別、輪詢間隔 |
| 手機版任務頁一樣 | 新增請求 |

## 3. Boundary Commitments

| Boundary | 一句話 | 可獨立完成 |
|---|---|---|
| B1 等待內容 | 純函式：從任務、`BlockView`、派工原因推出那一步叫什麼、寫什麼 | 是 |
| B2 等了多久 | 六站的步驟資料：不排做完的「待派工」，把等了多久放進「執行紀錄」的時間 | 是 |
| B3 畫面 | stepper 時間格多畫「等了 N」；共用的等待內容元件（編號可點、另 N 筆） | 等 B1、B2 |
| B4 接線 | 任務頁與手機版把 `BlockView` 交給各站，各站換用 B3 | 等 B1、B2、B3 |
| B5 預覽情境 | 初始資料造出要錄的幾種情境，登記進合約 | 是 |

## 4. Architecture

```mermaid
flowchart LR
  W[waitingOn 既有] --> A[B1 等待內容]
  A --> D[B3 等待內容元件]
  R[輪列與標籤事件] --> S[B2 步驟資料]
  S --> T[B3 時間格]
  D --> P[B4 各站接線]
  T --> P
  P --> M[中欄 stepper 與手機任務頁]
```

| 節點 | 說明 |
|---|---|
| waitingOn | 既有。吃任務、關係、全部任務，回 `BlockView`。判法與派工一致 |
| B1 | 無狀態，不讀任何東西 |
| B2 | 既有的 `*Steps.ts` 純函式，少排一步，多帶一個數字 |
| B4 | 一個 context 把 `BlockView` 從任務頁交給各站，不逐層傳 props |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/web/task/stations/waitLine.ts` | 新增 | B1 |
| `src/web/task/stations/waitLine.test.ts` | 新增 | B1 |
| `src/web/task/stepper/stepTime.ts` | 改 | B2 |
| `src/web/task/stepper/stepTime.test.ts` | 改 | B2 |
| `src/web/task/stations/stepClock.ts` | 改 | B2 |
| `src/web/task/stations/triageSteps.ts` | 改 | B2 |
| `src/web/task/stations/triageSteps.test.ts` | 改 | B2 |
| `src/web/task/stations/implementSteps.ts` | 改 | B2 |
| `src/web/task/stations/implementSteps.test.ts` | 改 | B2 |
| `src/web/task/stations/specSteps.ts` | 改 | B2 |
| `src/web/task/stations/specSteps.test.ts` | 改 | B2 |
| `src/web/task/stations/reviewSteps.ts` | 改 | B2 |
| `src/web/task/stations/reviewSteps.test.ts` | 改 | B2 |
| `src/web/task/stations/verifySteps.ts` | 改 | B2 |
| `src/web/task/stations/verifySteps.test.ts` | 改 | B2 |
| `src/web/task/stations/shipSteps.ts` | 改 | B2 |
| `src/web/task/stations/shipSteps.test.ts` | 改 | B2 |
| `src/web/task/stepper/Stepper.tsx` | 改 | B3 |
| `src/web/task/stepper/Stepper.test.tsx` | 改 | B3 |
| `src/web/task/stations/WaitBody.tsx` | 新增 | B3 |
| `src/web/task/stations/WaitBody.test.tsx` | 新增 | B3 |
| `src/web/styles.css` | 改 | B3 |
| `src/web/task/stations/WaitViewContext.ts` | 新增 | B4 |
| `src/web/task/TaskPage.tsx` | 改 | B4 |
| `src/web/mobile/MobileStepper.tsx` | 改 | B4 |
| `src/web/task/stations/Triage.tsx` | 改 | B4 |
| `src/web/task/stations/TriageScene.tsx` | 改 | B4 |
| `src/web/task/stations/Implement.tsx` | 改 | B4 |
| `src/web/task/stations/Review.tsx` | 改 | B4 |
| `src/web/task/stations/Verify.tsx` | 改 | B4 |
| `src/web/task/stations/Ship.tsx` | 改 | B4 |
| `src/web/task/stations/Spec.tsx` | 改 | B4 |
| `src/web/task/stations/SpecSteps.tsx` | 改 | B4 |
| `src/web/task/stations.test.tsx` | 改 | B4 |
| `src/web/task/triage.budget.test.tsx` | 改 | B4 |
| `src/server/source/seed.ts` | 改 | B5 |
| `seed/dispatch-waiting.json` | 改 | B5 |
| `.factory/contract.json` | 改，只動 `preview.scenarios` | B2、B5 |

`seed.ts` 的實際造法（哪個檔、哪個函式）B5 動手時先 grep 確認；表裡寫的是現在放任務關係與輪列的那一支。

## 6. Components & Interfaces

### B1 等待內容（Full Block）

`waitLine.ts` 匯出：

| 名字 | 簽名 | 說明 |
|---|---|---|
| `waitLine` | `(task: Task, view: BlockView \| null) => WaitLine` | 這一步叫什麼、寫什麼 |

`WaitLine`：

| 欄位 | 型別 | 來源 |
|---|---|---|
| `title` | `"等待中" \| "待派工"` | `view.kind === "waiting"` 才是「等待中」，其他一律「待派工」。`view` 是 null（還沒讀到關係、沒有 context）也是「待派工」 |
| `numbers` | `number[]` | `waiting` 取 `view.blockers` 的 `number`（已由小到大）；`children` 取 `view.open` 的 `number`；其他是空的 |
| `more` | `number` | `children` 取 `view.more`；`waiting` 取 `max(0, blockers.length - BLOCKERS_SHOWN)`，`numbers` 只留前 `BLOCKERS_SHOWN` 筆。其他是 0 |
| `text` | `string \| null` | 沒有編號時的短句：`waitReason(task)`（`triageScene.ts`，既有）。有編號時是 null |

邊界條件：

| 情況 | 結果 |
|---|---|
| `waiting`，擋住者 1 筆 | `等待中`，`numbers=[2602]`，`more=0` |
| `waiting`，擋住者 5 筆 | 前 3 筆，`more=2` |
| `children` | `待派工`，`numbers` 是還開著的子任務，`more` 照 `view` |
| `spawning`、`merging`、`unknown`、`pending`、`free`、null | `待派工`，沒有編號，`text=waitReason(task)` |
| `waitReason` 讀不到或代號不認得 | `text=null`：畫面只寫步驟名稱，不猜 |

「在等子任務」這句只在 `waitReason` 的代號是 `children` 時出現，而這一句現在只用在目前這一步。做完的那一步不畫，所以 #2636 離開分辨站之後不會再看到它（驗收 Requirement 1 第 2 條）。

### B2 等了多久（Full Block）

`stepTime.ts`：

| 名字 | 說明 |
|---|---|
| `StepTime` 多一格 `waited?: number` | 毫秒。只有 `waited >= WAIT_NOTE_MIN_MS` 才會有這一格，不到就不帶 |
| `WAIT_NOTE_MIN_MS = 10 * 60 * 1000` | 10 分鐘。寫在這一個地方，六站與測試共用 |

`stepClock.ts` 多一個 `waitedTime(start, firstRunAt, base)`：`start` 或 `firstRunAt` 讀不到（`null`、不是有限數字）、或差小於門檻，回 `base` 原樣；否則回 `{ ...base, waited: firstRunAt - start }`。

六站的 `*Steps.ts` 各做同一件事：

| 站 | 原本 | 改成 |
|---|---|---|
| 分辨、實作、上線 | `gap` 時排一步做完的「待派工」 | 不排；「執行紀錄」那一步的 `time` 用 `waitedTime` 包過 |
| 審查、驗證 | `gap` 時排一步做完的「待派工」 | 同上 |
| 規格 | `gap` 時排一步做完的「待派工」，時間是 `ms` | 同上；「執行紀錄」的 `runTime()` 多帶 `waited` |

目前這一步的「待派工」（`waitingNow`，含跑過又在等的那一種）照舊排，步驟名稱照舊叫「待派工」。「等待中」是畫面的字，由 B4 依 `WaitLine.title` 換掉，步驟資料不分兩種。

`gap` 的算法不變：第一次起工人的時間晚於這一輪開始。開始時間讀不到（第 1 輪是 `-Infinity`）時 `known()` 回 `null`，`waitedTime` 不寫。

### B3 畫面（Summary Only）

`Stepper.tsx` 的時間格：`time.waited` 有值，在 `data-stepper-note` 之後多一個 `data-stepper-wait`，內容「等了 」加 `formatElapsed(waited)`，例如「等了 2 小時 35 分」。橘色，寬度不夠時換到標題下面，沿用 `docs/design/task-stepper-2/README.md` 的時間規則。

`WaitBody.tsx`（取代 `SpecSteps.tsx` 現有的 `WaitBody`）：吃 `WaitLine`，畫「在等 #2602」或「在等子任務 #2646、#2647」；編號用既有的任務連結元件，點了開那一筆；`more > 0` 寫「另 N 筆」；沒有編號寫 `text`；`text` 也是 null 就什麼都不畫（步驟標題已經寫了名稱）。

### B4 接線（Summary Only）

| 項目 | 做法 |
|---|---|
| `WaitViewContext` | 值是 `BlockView \| null`，預設 null |
| 任務頁、手機版 | 在 `TaskPage`、`MobileStepper` 各算一次：任務 `place.state === "queued"` 且 `state === "open"` 時，`useMemo` 呼叫 `waitingOn(task, relations ?? { phase: "loading" }, tasks)`，放進 context。其他情況放 null |
| 各站 `stepSpec` | 「待派工」那一步：讀 context，呼叫 `waitLine`，標題用 `title`，內容用 `WaitBody`。圖示照舊 |
| 手機分辨站 | `TriageScene.tsx` 的 `waiting` 情境一樣改用 `WaitBody` |
| 預設（沒有 context） | 等於現在的畫面：「待派工」加 `waitReason`，所以沒包 context 的舊測試與呼叫端不用動 |

### 畫面上的每一個欄位從哪裡來（4.4）

| 欄位 | 畫面那一側從哪拿到 |
|---|---|
| 步驟名稱「等待中」「待派工」 | `waitLine(task, view).title` |
| 「在等 #編號」的編號 | `BlockView.kind === "waiting"` 的 `blockers[].number`（`src/shared/waiting-on.ts`，既有） |
| 「另 N 筆」 | 同上，`blockers.length - BLOCKERS_SHOWN`（`BLOCKERS_SHOWN` 既有） |
| 子任務編號與「另 N 筆」 | `BlockView.kind === "children"` 的 `open[].number` 與 `more`（既有） |
| 沒有編號的短句 | `waitReason(task)`（`triageScene.ts`，既有），讀 `task.waiting_note?.code` |
| 「等了 N」 | 新增：`StepTime.waited`（`stepTime.ts`），B2 由 `firstRun.t - start` 算 |
| 編號的連結 | 既有的任務連結元件（`Text` 的 `taskLinks` 用的那一支）；B3 動手時 grep 確認名字 |

新增的只有 `StepTime.waited`，它要改的檔案都在第 5 節 B2 底下。

## 7. Data Models

不新增持久資料，不改 `Task`、`RunRow`、`RunRecord`。只有前端型別多一格：`StepTime.waited?: number`。

## 8. System Flows

```mermaid
flowchart TD
  P[輪詢拿到任務與關係] --> Q{queued 且 open}
  Q -- 是 --> V[waitingOn 算 BlockView]
  Q -- 否 --> N[null]
  V --> C[WaitViewContext]
  N --> C
  C --> L[各站待派工那一步 waitLine]
  L --> B[WaitBody 畫在等誰]
  R[輪列] --> S[*Steps.ts 算 gap]
  S --> T[執行紀錄的時間格 等了 N]
```

### 8.1 多久被叫一次 × 一次多貴（4.6）

| Boundary | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| B4 `waitingOn` | 任務、關係、任務清單其中一個換了才算（`useMemo`）。輪詢每 10 秒換一次資料，所以最多每 10 秒一次；計時器每秒走不算 | 建一張全部任務的 Map（N = 目前任務總數），再判這一筆。不讀檔、不發請求 |
| B2 `waitedTime` | 跟既有的 `*Steps.ts` 同一個時機（資料換了才算） | 一次減法 |
| B3 「等了 N」 | 固定的數字，不吃時鐘，不起計時器 | 一次 `formatElapsed` |

不新增請求。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| B1 | 單元：上面邊界條件那張表每一列一個測試 |
| B2 | 單元：每一站各一個。10 分鐘整、9 分 59 秒、讀不到開頭、第 1 輪（`-Infinity`）、跑過又在等，各一列。斷言步驟清單裡沒有做完的「待派工」 |
| B3 | 元件：「等了 2 小時 35 分」的字；沒有 `waited` 時沒有那一格；編號是連結；`more` 寫「另 N 筆」 |
| B4 | 元件：「等待中」「待派工」兩種標題；沒有 context 時照舊；手機版同一份 |
| 驗收 Requirement 1 第 2 條 | 單元：#2636 的形狀（分辨站做完、任務已在別的框）整張 stepper 沒有「待派工」也沒有「在等子任務」 |
| **請求預算** | 在 `triage.budget.test.tsx` 加一條：渲染任務頁並走 10 次輪詢更新，`waitingOn` 最多被叫 10 次（上限寫死），`fetch` 的次數與改動前相同（不多於改動前記下的那個數字）。它跑在 `checks.json` 的 `commands.test`，CI 擋得到 |
| 預覽 | 驗證站錄第 11 節的情境，證據項目寫在 `tasks.md` |

## 10. Integration & Migration Notes

上線順序：B1、B2、B5 可以並行；B3 等 B1、B2；B4 最後。B4 之前，B2 已經讓做完的「待派工」消失，目前這一步的「待派工」照舊（沒有 context 等於現在的畫面），所以每一筆合併之後 CI 都是綠的。

不用遷移。以前每一輪的等待沒有存原因，不補。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 關係還沒讀到 | `waitingOn` 回 `pending` 時，等待中的任務暫時寫「待派工」加短句，讀到之後才換成「等待中」。可能閃一下。不另外處理，與首頁卡片一致 |
| 手機分辨站不是 stepper | 手機的分辨站用 `TriageScene.tsx` 的情境畫面，不是 stepper。這一筆只讓它的「待派工」情境用 `WaitBody`；手機版沒有「做完的待派工」那一步，所以不用改別的 |
| 「超過 3 筆」是工人定的 | requirements 已寫明，沿用卡片上的 `BLOCKERS_SHOWN` |
| `waitReason` 的對照表 | 讀 `dispatch.py` 比對的測試已存在，這一筆不動它 |
| 預覽造得出 `blocked-by` 嗎 | 第 12 節之前 B5 要先查；見 `tasks.md` |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`，各加自己的情境） | 不用等 |
| #2598 seed-one-file-each | 不是，只是改同一個檔案（`src/server/source/seed.ts`）。它把任務資料搬進模組，B5 要加的初始資料放在哪，以動手時預設分支上的樣子為準 | 不用等 |
| #2670 article-lightbox | 不是，只是改同一個檔案（`src/web/styles.css`、`Verify.tsx`、`contract.json`），改的是不同的段落 | 不用等 |
| #2675 decide-bar-unify | 不是，只是改同一個檔案（`src/web/styles.css`），改的是不同的選擇器 | 不用等 |
| #2676 task-run-log | 不是，只是改同一個檔案（`src/web/styles.css`、`Triage.tsx`、`SpecSteps.tsx`、`contract.json`）。它改的是「執行紀錄」那一步裡面的動作清單；這一筆改的是「待派工」那一步與時間格，不動動作清單 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| Requirement 1 第 1 條：不畫做完的「待派工」，六站 | B2 |
| Requirement 1 第 2 條：#2636 離開分辨站後沒有「待派工」與「在等子任務」 | B2、B4 |
| Requirement 2 第 1 條：超過 10 分鐘寫「等了 N」 | B2、B3 |
| Requirement 2 第 2 條：10 分鐘以內不寫 | B2 |
| Requirement 2 第 3 條：讀不到開始時間不寫 | B2 |
| Requirement 3 第 1 條：「等待中」寫「在等 #編號」 | B1、B4 |
| Requirement 3 第 2 條：編號可點 | B3 |
| Requirement 3 第 3 條：超過 3 筆列前 3 筆，其餘「另 N 筆」 | B1、B3 |
| Requirement 3 第 4 條：判法與派工一致 | B1、B4（用既有的 `waitingOn`，不另算） |
| Requirement 4 第 1 條：等子任務寫出子任務編號 | B1、B3 |
| Requirement 5 第 1 條：沒有編號的照現在的短句 | B1、B3 |
| Requirement 5 第 2 條：讀不到只寫名稱 | B1、B3 |
| Requirement 6 第 1 條：手機版一樣 | B4（手機的分辨站 `TriageScene.tsx`；其餘站與電腦版共用元件） |
| （B5 沒有對到驗收條件） | 它只造預覽情境，給驗證站錄證據用；不算在做沒人要的東西 |
