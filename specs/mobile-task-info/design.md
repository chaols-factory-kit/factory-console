# 設計文件 — mobile-task-info

## Overview

手機任務頁補三樣：「誰處理」旁邊的停下來原因、頂端的 PR 卡住提示與合併佇列經過、可以點的決定。資料都在現有的 `Task` 與現有的合併佇列路由裡，不加 server 路由，不改資料來源。畫面照 `docs/design/mobile-task-info/`（必須遵循）。

下面寫的「原稿」都指那一個資料夾的 `mock.html` 與 `README.md`。

## Goals / Non-Goals

**Goals**
- 三樣的判法跟電腦版用同一段 code，字不各寫一份。
- 沒點「看合併佇列的經過」就不多發任何請求。

**Non-Goals**
- 不改電腦版的畫面與行為。
- 不新增決定的種類，不改決定怎麼判。
- 不做停下來的詳細內容（#2940），不做完整歷史入口（#2942）。

## Boundary Commitments

| Boundary | 做什麼 | 深度 |
|---|---|---|
| B1 初始資料 | 讓預覽造得出「經過超過 6 列」與「結果超過兩行」，登記三條情境 | Summary Only |
| B2 頂端 | 停下來的原因標籤、PR 卡住的提示、合併佇列的經過 | Full Block |
| B3 決定 | 決定區的新樣子、點了換站捲過去 | Full Block |

B2 與 B3 互不相等，都等 B1。

## Architecture

都在 `src/web/`。沒有 server 的改動。

```mermaid
flowchart TD
  T[MobileTask] --> H[MobileTaskHead]
  T --> C[StepContent]
  T --> L[MobileTaskLists]
  H --> S[MobileStuckNote]
  L --> D[MobileDecisions]
  S --> Q[useQueueTrail]
  D --> J[useDecisionJump]
  J --> C
```

| 圖上的字 | 是什麼 |
|---|---|
| `MobileStuckNote`、`MobileDecisions`、`useDecisionJump` | 這次新增 |
| `useQueueTrail` | 現有的 hook，電腦版同一個 |
| `useDecisionJump` 到 `StepContent` | 換站、展開、捲過去、亮 |

## File Structure Plan

| 檔案 | Boundary | 改什麼 |
|---|---|---|
| `seed/merge-queue.json` | B1 | `trails` 加 `9590` |
| `seed/issues/2473.json` | B1 | 第二則派工留言的第一行加長 |
| `.factory/contract.json` | B1 | `preview.scenarios` 加三條 |
| `src/web/mobile/MobileTaskHead.tsx` | B2 | 「誰處理」改成標籤、加停下來原因；清單下面掛提示 |
| `src/web/mobile/MobileStuckNote.tsx` | B2 | 新增：提示與經過 |
| `src/web/mobile/MobileStuckNote.test.tsx` | B2 | 新增 |
| `src/web/task/InfoRail.tsx` | B2 | 提示那一句抽成匯出的 `stuckText`，畫面不變 |
| `src/web/mobile/MobileTaskHead.test.tsx` | B2 | 補停下來原因與提示 |
| `src/web/mobile/mobile.css` | B2、B3 | 兩邊各加自己的規則 |
| `src/web/mobile/MobileDecisions.tsx` | B3 | 新增：決定的每一筆 |
| `src/web/mobile/useDecisionJump.ts` | B3 | 新增：點了之後換站、展開、捲、亮 |
| `src/web/mobile/MobileTaskLists.tsx` | B3 | 決定區改用 `MobileDecisions`，多一個 `onDecision` |
| `src/web/mobile/MobileTask.tsx` | B3 | 接上 `useDecisionJump`，用 `RevealContext` 包住 `StepContent` |
| `src/web/task/decisionLine.ts` | B3 | 收 `GATE_TEXT`；沒有人用的 `decisionLine` 函式拿掉 |
| `src/web/task/decisionLine.test.ts` | B3 | 跟著函式拿掉 |
| `src/web/task/DecisionRow.tsx` | B3 | `GATE_TEXT` 改從 `decisionLine.ts` 拿，畫面不變 |
| `src/web/mobile/MobileTaskLists.test.tsx` | B3 | 照新的樣子改 |
| `src/web/mobile/MobileTask.test.tsx` | B3 | 按鈕清單多決定那幾顆；補點了之後的行為 |

`src/web/styles.css` 不改。

## Components & Interfaces

### B1 初始資料（Summary Only）

三件事：

1. `seed/merge-queue.json` 的 `trails` 加 `"9590"`（任務 #9190 的 PR，CI 失敗）。8 筆，送進與被移出交錯。其中一筆原因 200 字以上，一筆 `reason` 是 `null`，至少一筆有 `ci_url`。`#9190` 沒有 `fac-evidence`，清單不讀它的經過，首頁不受影響。`entries` 不動。
2. `seed/issues/2473.json` 第二則派工留言（排進合併佇列那一則）的第一行接長到 80 字以上。開頭「派工：autopilot 」不動，判法靠它。
3. `preview.scenarios` 加三條，`from` 都是 `specs/mobile-task-info/`：

| name | how |
|---|---|
| 手機任務頁：停下來的原因 | seed 模式，寬 390。`#/m/task/9200` 工人失敗、`#/m/task/9201` 工人停了、`#/m/task/9202` 標籤沒變、`#/m/task/9203` 連續被砍掉；`#/m/task/110` 沒停下來 |
| 手機任務頁：PR 卡住的提示 | seed 模式，寬 390。`#/m/task/9190` CI 失敗，經過 8 筆，有很長的原因、沒寫原因、CI 連結；`#/m/task/2381` 派工停手；`#/m/task/9864` 展開寫「還沒進過合併佇列」；`#/m/task/110` 與 `#/m/task/9731` 沒有提示。讀取失敗：網址在 `#` 前面加 `?seed-fail=queue` |
| 手機任務頁：可以點的決定 | seed 模式，寬 390。`#/m/task/2473`：兩筆驗證的決定，先點「內文」那一步再點決定看換站；舊的那一筆在收著的第 1 輪。`#/m/task/9130`：一筆規格的決定。`#/m/task/9731`：沒有決定 |

### B2 頂端（Full Block）

**停下來的原因**

「誰處理」那一列的 `dt`、`dd` 加 `data-row="who"`。`dd` 裡是 `span.chip`（`HANDLING_NAME`），`stoppedKind(task)` 不是 `null` 時多一個 `span.chip`（`stoppedKindName`）。兩個都是 `span`，不能點。折行、間距 4px。

**提示**

```ts
// InfoRail.tsx：現有的 prStuck 照舊匯出；多匯出這一句，StuckRow 改用它。
export function stuckText(pull: PullRequest): string; // ci 是 failure："CI 失敗，PR 卡住了"；否則 "派工停手，PR 還沒合併"

// MobileStuckNote.tsx
export function MobileStuckNote(props: { task: Task; pull: PullRequest }): ReactNode;
```

- `MobileTaskHead` 在 `</dl>` 之後掛它，`pull` 是 `shownPull(task)`。沒有 PR 不掛。
- `prStuck(task, pull)` 不成立就回 `null`。
- 紅底、左邊 3px 紅線，顏色用 Mantine 變數（`--mantine-color-red-light`、`--mantine-color-red-6`），亮暗自己跟。
- 第一行粗體寫 `stuckText(pull)`。下面一顆 `type="button"`、`data-part="queue-toggle"`、`aria-expanded`，字是「看合併佇列的經過」或「收起合併佇列的經過」。高 44px。預設收著。
- 快取放在 `MobileStuckNote` 自己的 `useRef<Held | null>`。它收著的時候還掛著，所以再展開不重讀。
- 經過那一塊展開才掛載，裡面叫 `useQueueTrail(task.number, cache)`。

**經過**（同一個檔裡，不匯出）

| 狀態 | 畫什麼 |
|---|---|
| 還在讀 | 「讀取中」，`role="status"` |
| `unreadable` | 「讀取失敗：<原因>」，`role="alert"` |
| 沒有事件 | 「還沒進過合併佇列」 |
| 有事件 | 清單，最近的在上面 |

- 一列：時間 `formatTime(e.at).slice(5)`、標籤「送進」或「被移出」（`span.chip`）。被移出的接原因，沒有就「沒有寫原因」。有 `ci_url` 就接「那一次的 CI」連結，新分頁，`rel="noreferrer noopener"`，高 44px。列與列之間一條線。
- 原因整段折行，不截斷，不用 Tooltip。文字節點。
- 超過 `TRAIL_SHOWN`（從 `QueueTrail.tsx` 匯入）：列最近 6 列，寫「共 N 筆，列出最近 6 筆」，一顆「展開全部」，`data-part="queue-all"`，高 44px。
- 不用 `QueueTrail` 元件本身：它有標題、次數、問號、外框卡片與截斷。

**畫面欄位從哪裡來**

| 欄位 | 來源 |
|---|---|
| 誰處理 | 現有：`taskHandling(task, ctx)` 與 `HANDLING_NAME` |
| 停下來的原因 | `stoppedKind(task)` 與 `stoppedKindName`。它讀 `task.waiting_note`、`task.status_labels`、`task.place`、`task.line.stations[].comments` |
| 提示的字 | `PullRequest.state`、`PullRequest.ci`、`task.dispatch_stopped.merged_at` |
| 經過的時間、種類、原因、CI 網址 | `QueueTrail.events[]` 的 `at`、`kind`、`reason`、`ci_url` |
| 讀取失敗的原因 | `QueueTrail.reason` |
| 總數 | `events.length` |

### B3 決定（Full Block）

```ts
// MobileDecisions.tsx
export function MobileDecisions(props: { task: Task; onDecision: (d: Decision, key: string) => void }): ReactNode;

// useDecisionJump.ts
export function useDecisionJump(opts: {
  steps: Step[];
  select: (key: StepKey) => void;
  contentRef: RefObject<HTMLElement | null>;
}): {
  reveal: string | null; // 給 RevealContext
  pick: (d: Decision, key: string) => void;
  clear: () => void; // 廠主自己換步驟時
};
```

**樣子**

- `details`、`summary`「決定（N）」、預設收起、「沒有決定」照舊。
- 新的在上面：依 `at` 由新到舊排。`key` 用 `decisionKey(task, d)`，算的是原本的位置，排序不影響。
- 每一筆是一顆 `type="button"`、`data-part="decision"`，整顆能點，最低 44px，筆與筆之間一條線。
- 第一行：站名標籤（電腦右欄同一個：`Chip`、`BoxIcon`、`chipKind`）、`WHO` 加 `ACTION`、時間靠右 `formatTime(d.at).slice(5)`。`who` 是 `unknown` 時在 `ACTION` 後面接「（不知道誰）」。
- 第二行：`station` 是 `spec` 而且有 `gate` 寫 `GATE_TEXT[gate]`，否則寫 `result`。最多兩行（`-webkit-line-clamp: 2`）。文字節點。

**點了之後**

| 情況 | 做什麼 |
|---|---|
| `steps` 裡沒有 `d.station` 那一步 | 什麼都不做 |
| 審查、驗證，找得到 `[data-decision-key="<key>"]` | 換站、展開那一步、捲到它（`block: "center"`）、亮 |
| 審查、驗證，找不到 | 換站、捲到內容開頭 |
| 規格與其他站 | 換站、捲到內容開頭，不亮 |

- 看的是「步驟列裡有沒有」，不是能不能點。已關任務的步驟用精簡版算，能不能點不準。
- 已經選著那一站也照做。所以要記的是「這一次點擊」，不是「站換了沒」。
- 展開走現有的 `RevealContext`。`pick` 先把 `reveal` 清成 `null`，換好站找到那一步之後再設成 `key`。`Stepper` 同一個值只展開一次，先清掉才能再展開。
- **展開之後才捲、才亮。**
- 亮：加 `data-flash`，沿用 `.stepper-step[data-flash]` 的動畫。加之前先拿掉舊的，同一筆再點要再亮一次。`animationend` 拿掉。
- 減少動態：`mobile.css` 加一條 `@media (prefers-reduced-motion: reduce)`，`.m-task .stepper-step[data-flash]` 不跑動畫、畫外框。沒有 `animationend`，外框留到下一次點或換站。
- `MobileTask` 裡 stepper、浮著的按鈕、狀態那一行的換步驟都先叫 `clear()`，免得換回來時自己展開。
- 不寫網址。

**畫面欄位從哪裡來**

| 欄位 | 來源 |
|---|---|
| 筆數 | `task.decisions.length` |
| 站名 | `Decision.station` 與 `STATION` |
| 誰決定與動作 | `Decision.who`、`WHO`、`ACTION` |
| 時間 | `Decision.at` |
| 結果 | `Decision.gate` 與 `GATE_TEXT`，否則 `Decision.result` |
| 要換到哪一步 | `Decision.station`，跟 `taskSteps` 的 `Step.key` 同一組字 |
| 捲到哪裡 | `Stepper` 步驟上的 `data-decision-key`，`Review.tsx` 與 `Verify.tsx` 已經在寫 |

## Data Models

不改。`Decision`、`QueueTrail`、`Task` 照現有的。

## System Flows

點一筆驗證的決定：

```mermaid
sequenceDiagram
  participant D as 決定區
  participant J as useDecisionJump
  participant T as MobileTask
  participant S as Stepper
  D->>J: pick
  J->>T: 換到驗證
  T->>S: 畫出驗證站
  J->>S: 找到決定那一步，設 reveal
  S->>S: 展開
  J->>S: 捲過去、亮
```

## Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 四種停下來各一個標籤，沒停下來沒有 | `MobileTaskHead.test.tsx` |
| 提示出現與不出現：CI 失敗、派工停手、兩者、已合併、已關掉、沒 PR | `MobileStuckNote.test.tsx` |
| 經過的四種狀態、超過 6 列、長原因、沒原因 | 同上 |
| **請求預算**：沒點是 0 次；展開、收起、再展開一共 1 次 | 同上，數 `fetch` |
| 決定的順序、兩行的字、不知道誰、空的 | `MobileTaskLists.test.tsx` |
| 點審查、驗證、規格；收著的那一步；找不到；步驟列裡沒有；同一站再點；網址不變 | `MobileTask.test.tsx` |
| 可點範圍 44px、減少動態的外框 | 讀 `mobile.css` 的規則 |
| 電腦版不變 | 現有的 `InfoRail`、`DecisionRow` 測試照舊綠 |

審查的決定現在系統不會產生，只用測試驗。「讀取中」在預覽錄不到，只用測試驗。

## Integration & Migration Notes

B1 先合併。B2、B3 不分先後。沒有資料要搬。

## Open Questions / Risks

- **現有的問題，這一筆不修：** 派工「退回實作」的留言，決定那裡寫「自動合併」。判法在 `src/server/line/decider.ts`，電腦版也一樣。預覽的 #2473 舊那一筆看得到。這一筆只改顯示。
- 多久叫一次：合併佇列的經過每次進任務頁最多讀 1 次，只在按了之後，沒有輪詢。
- 多久叫一次：`stoppedKind` 在頂端每次重畫時跑，跟電腦右欄一樣。一次是把這一筆任務已經在手上的留言掃一遍，不讀檔、不發請求。
- #2940 之後接在停下來的標籤後面，#2942 在「決定」後面加入口。兩筆動同一批檔案。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
| #2793 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
| #2806 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
| #2826 | 不是，只是改同一個檔案。它用 `ArticlePullSource` 包 `MobileTask.tsx`，這一筆接點決定的行為；情境也是別的 | 不用等 |
| #2887 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
| #2918 | 不是，只是改同一個檔案。它改 `seed/merge-queue.json` 的 `entries`，這一筆只加 `trails` 的 `9590`；情境也是別的 | 不用等 |
| #2947 | 不是，只是改同一個檔案（`.factory/contract.json`）。它改一條現有情境的 `how`，這一筆加新的 | 不用等 |
| #2949 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |
| #2957 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是別的情境 | 不用等 |

## Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5 | B2 |
| 2.1、2.2、2.3、2.4、2.5、2.6、2.7、2.8、2.9 | B2 |
| 3.1、3.2、3.3、3.4、3.5、3.12、3.13、3.14 | B2 |
| 3.6、3.7、3.8、3.9、3.10、3.11 | B2（預覽的資料在 B1） |
| 4.1、4.2、4.3、4.4、4.6、4.7、4.8、4.9、4.10、4.11、4.12 | B3 |
| 4.5 | B3（預覽的資料在 B1） |
| 5.1、5.2、5.3、5.4、5.5、5.6、5.7、5.8、5.9、5.10、5.11、5.12、5.13 | B3 |
| 6.1、6.2、6.3、6.4、6.5、6.6 | B2、B3 |
