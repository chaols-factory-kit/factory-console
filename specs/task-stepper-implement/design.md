# 技術設計 — task-stepper-implement

## 1. Overview

任務頁實作站的中欄（`src/web/task/stations/Implement.tsx`）現在是「退回原因」放最上面、PR 清單新到舊。這一筆把它改成一條 stepper，照歷史排輪與步驟，預設只展開最後一步。

骨架用 `src/web/task/stepper/Stepper.tsx`（middle-stepper 已合併，#2486 已關）。這一筆只寫實作站自己的步驟推導與內容。畫面照 `docs/design/task-stepper/`（必須遵循），不重畫。右欄、其他站、主任務的「子任務」那一步不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 實作站的輪與步驟推導：退回原因、待派工、執行紀錄、PR | 改 `Stepper` 的介面 |
| PR 那一步：一行編號、狀態、CI，第 1 輪接說明全文，第 2 輪起接「這一輪改了什麼」 | 右欄、其他站、「子任務」那一步 |
| PR 細節多帶 PR 上的留言，供「這一輪改了什麼」用 | 新的寫入動作 |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. PR 留言進 PR 細節 | `PullDetail` 多一個 `round_notes`；`getPullDetail` 讀 PR 的留言；seed 的 `pull-details.json` 補 #2470 | 只加欄位，舊畫面不讀它，CI 照綠 |
| B. 實作站歷史 | 純函式 `implementSteps`：吃任務與輪列，回「輪 → 步驟」 | 只加純函式與測試，沒有畫面 |
| C. 實作站接上 | 重寫 `Implement.tsx` 用 `Stepper`；四種步驟內容；初始資料補 #2470 的兩輪（輪列、退回那一則） | 用到 A 與 B，排最後 |

## 4. Architecture

```mermaid
flowchart LR
  T[Task] --> B[implementSteps]
  R[輪列 runRows] --> B
  B --> C[Implement 中欄]
  P[PullDetail 含 round_notes] --> C
  C --> S[Stepper 骨架]
  C --> X[各步驟內容]
```

| 元素 | 說明 |
|---|---|
| `implementSteps` | 純函式，不碰網路。輸入實作站的 `label_events`、`comments`、實作站的輪列、`task.pulls`。輸出每一輪的步驟 |
| `usePullDetail` | 既有，快取 PR 細節。這一筆只多讀 `round_notes` |
| `Stepper` | 既有。內容以 children 傳入 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/pull-detail.ts` | 加 `round_notes` | A |
| `src/server/source/github.ts` | `getPullDetail` 多讀 PR 留言 | A |
| `src/server/source/seed.ts` | 初始資料也回 `round_notes` | A |
| `seed/pull-details.json` | 補 #2470 的兩輪 | A |
| `src/server/source/github.pull-detail.test.ts` | 跟著改 | A |
| `src/server/routes/pull-detail.seed.test.ts` | 跟著改 | A |
| `src/web/task/stations/implementSteps.ts` | 新增 | B |
| `src/web/task/stations/implementSteps.test.ts` | 新增 | B |
| `src/web/task/stations/Implement.tsx` | 重寫 | C |
| `src/web/task/stations.test.tsx` | 跟著改 | C |
| `src/web/task/stations/stationSwitch.test.tsx` | 跟著改 | C |
| `seed/issues.json`、`seed/timeline/rounds.jsonl` | 補 #2470 實作站兩輪與退回那一則 | C |
| `scripts/seed-verify.mjs` | 檢查涵蓋這一種 | C |

## 6. Components & Interfaces

### 6.1 A. PR 留言進 PR 細節（Full Block）

```
PullDetail.round_notes: { body: string; at: string }[]   由舊到新
```

| 規則 | 說明 |
|---|---|
| 來源 | PR 的留言（`issues/{pr}/comments`），只收第一行是 `## 這一輪改了什麼`（標題用 `#` 開頭的任何層級）的那幾則 |
| 讀不到 | 跟其他欄位同一組：有一讀失敗整個回 `unreadable` |
| 不給 | 留言者的帳號與其他留言都不回，只回符合的 `body` 與 `at` |
| 舊資料 | 欄位缺時前端當空陣列 |

### 6.2 B. 實作站歷史（Full Block）

`implementSteps(task, rows)` 回 `{ rounds }`。步驟是 `退回原因`、`待派工`、`執行紀錄`、`PR` 之一，加 `state`、`from`、`to`（這一輪的時間範圍）、`runN`。

| 規則 | 說明 |
|---|---|
| 一輪的開頭 | 實作站的 `label_events` 裡任務貼上 `fac-ready` |
| 新的一輪 | 之後又貼上 `fac-ready`（退回再做）。第 1 輪讀不到開頭是 -Infinity |
| 退回原因 | 第 2 輪起才有。放那一輪開頭之前最近一則實作站留言，第一行標題是「派工退回實作」或「autopilot 退回實作」。找不到就不畫這一步 |
| 待派工 | 沿用分辨站的規則：現在在這一輪、沒在跑、沒失敗，一定有目前這一步；否則貼上之後到第一次起工人之間有時間差才有 |
| 執行紀錄 | 這一輪有輪列，或現在正在跑；失敗與正在跑是 `current` |
| PR | 這一輪的時間範圍內，任務身上有 PR 才有。沒有就不畫（R3.3） |
| 這一輪的 PR | 任務身上編號最大的 PR（退回是在同一個 PR 分支上修，見 `fac-implement`） |

沒有站名註記的留言不進來：只拿 `StationView.comments`；`impersonated` 的排除。

### 6.3 C. 各步驟內容（Summary Only，欄位照 4.4 列）

| 畫面欄位 | 從哪來 |
|---|---|
| 退回原因全文 | 實作站 `comments` 裡 B 挑出的那一則 |
| 待派工的原因 | 既有的 `waitReason(task)`（`triageScene.ts`） |
| 執行紀錄 | 既有的 `Running`、`Failed`、`DoneRun`（`Triage.tsx` 匯出）。目前這一步用 `share.live`，做完的展開才讀那一輪（`useRunRecord`） |
| PR 一行：編號、狀態、CI | `PullRequest.number`、`state`、`ci`；既有的 `PR_STATE`、`CI_STATE` |
| 第 1 輪的 PR 說明全文 | `PullDetail.body`（既有） |
| 第 2 輪起的「這一輪改了什麼」 | `PullDetail.round_notes`，取這一輪時間範圍內最新一則；沒有就寫「這一輪沒有寫改了什麼。」 |
| 改的檔案清單 | `PullDetail.files`（既有），收合放最下面，照舊 |
| 圖示 | 退回原因 `Warn`、待派工 `StateDispatchWait`、執行紀錄 `StateRunning`、PR `BoxIcon.實作` |

要新增的欄位：只有 `round_notes`（6.1）。

## 7. Data Models

只多 `PullDetail.round_notes`。其餘是控制台程式裡的步驟型別。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 輪詢 as 任務頁輪詢
  participant 歷史 as implementSteps
  participant 骨架 as Stepper
  participant 廠主
  輪詢->>歷史: 新的 task 與輪列
  歷史->>骨架: 輪與步驟
  廠主->>骨架: 點標題
  骨架->>骨架: 只切換那一步
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `implementSteps` | 每次 `task` 或輪列變就算一次 | 掃實作站的標籤事件與留言，各約幾十筆；不打網路 |
| PR 細節 | 沿用 `usePullDetail`，一個任務一次，有快取 | 三讀加 PR 留言一讀（分頁） |
| 執行紀錄 | 只有 `current` 的那一步讀；做完的展開才讀一輪一份 | 讀一份既有的紀錄路由 |

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元（A） | `getPullDetail` 只收標題對的留言、順序由舊到新、其他留言不外流、讀失敗整個 `unreadable` |
| 單元（B） | #2470 兩輪（第 1 輪三步、第 2 輪四步）；沒有退回的任務沒有「退回原因」；沒有 PR 不畫 PR 步驟；找不到退回那一則時不畫該步；標籤事件缺時照舊排 |
| 元件（C） | 預設只展開最後一步；第 2 輪退回原因展開是那一則全文；第 1 輪 PR 是一行加說明全文；第 2 輪 PR 是一行加「這一輪改了什麼」；右欄與「子任務」不變 |
| 請求預算 | 在測試裡數：收合的步驟不打紀錄路由、PR 細節一個任務只打一次，超過寫死的上限就紅。跑在 `checks.json` 的 `commands.test` |

## 10. Integration & Migration Notes

順序：A 與 B 並行，C 等兩者。C 合併之前畫面不變。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| PR 的狀態與 CI 是現在的值 | 第 1 輪的那一行顯示的是現在的狀態，不是當時的。設計稿也是這樣示意 |
| 工人沒照標題寫留言 | `fac-implement` 只說「PR 留言列出這一輪改了哪幾點」，沒規定標題。工人沒寫那個標題時，這一輪寫「這一輪沒有寫改了什麼。」。標題要固定得改 `fac-implement`，那是共用層，走外迴圈 |
| 第 1 輪與第 2 輪看同一個 PR | 退回是在同一個 PR 分支上修，所以兩輪的那一行相同 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.6 | 6.2、6.3 |
| R2.1–R2.3 | 6.2（退回原因）、6.3 |
| R3.1 | 6.3 |
| R3.2 | 6.1、6.3 |
| R3.3 | 6.2 |
| R4.1–R4.3 | 6.3（只改實作站中欄） |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R3.2 |
| 6.2 | R1.1–R1.6、R2.1–R2.3、R3.3 |
| 6.3 | R1.1–R1.5、R2.1–R2.2、R3.1–R3.2、R4.1–R4.3 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2491 task-stepper-review | 不是，只是改同一個檔案（`stations.test.tsx`、`seed/issues.json`、`scripts/seed-verify.mjs`）。各加各站的案例與檢查 | 不用等 |
