# 技術設計 — stopped-label-unchanged

來源任務：#2656。需求見 `requirements.md`，畫面見 `ui/four-cases.html`。排版承接 `specs/task-decide-page/`（#2636，已合併）：字頭、標題、副標、虛線框「經過」、每一輪都用它做好的。

## 1. Overview

任務停在「工人失敗」「工人停了沒寫問題」「記成往前了標籤沒變」「連續被砍掉」其中一種時，中欄、左欄那一站、右欄「誰處理」與歷史最新一筆，改成能一眼看出發生什麼、為什麼停、要廠主做什麼，不再跟「還在等派工」一樣。

全部是讀取與畫面。不新增動作、不送 GitHub 事件、不碰 `/api/load` 的回應與次數、不用模型。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 認出四種：前三種靠派工等待代號，第四種見第 6.1 節 | 待裁決（#2636）、分辨站停下來問的（`docs/design/triage-middle-states/`） |
| 中欄用 #2636 的排版元素 | 「重新派工」按鈕（#2661） |
| 左欄、右欄「誰處理」與歷史最新一筆各自寫出是哪一種 | 手機版（照 #2636，維持現狀） |
| 標題、副標由程式組；工人的最後輸出原文引用 | 摘要工人的字（要模型，多花 token） |
| 資料讀不到就不畫那一行 | 改 `.factory/dispatch.py`（共用零件，只能走外迴圈） |

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 等什麼 |
|---|---|---|---|
| 1 | 預覽情境 | seed 加四筆停下來的任務與一筆「還在等派工」的任務，登記進 `preview.scenarios` | 無 |
| 2 | 認種類與組字 | 純函式：哪一種、標題、副標、「要你做什麼」、最後輸出、左欄與右欄的字；`handling.ts` 與 `waitingLine.ts` 補三個代號 | 無 |
| 3 | 任務頁排版 | 中欄、左欄那一站、右欄「誰處理」與最新一筆接上 Boundary 2 | 1、2 |

第 1 與第 2 塊互不相干，可以並行。第 1 塊排最前面：驗證站要有東西可以錄（tasks 5.3 第三關）。

## 4. Architecture

形狀不變：server 把 `waiting_note` 交給前端（`/api/load` 既有欄位），前端用純函式認種類、組字，畫面照 #2636 的元件拼。

```mermaid
flowchart LR
  W[dispatch-waiting.json] --> N[Task.waiting_note]
  C[派工留言] --> T[Task.line 的留言]
  N --> K[stoppedKind]
  T --> K
  K --> X[stoppedText]
  X --> M[中欄 StoppedScene]
  X --> L[左欄一站]
  X --> R[右欄誰處理與最新一筆]
  H[history] --> P[Passage 經過]
  P --> M
```

| 圖上的 | 說明 |
|---|---|
| `Task.waiting_note` | 派工的等待代號，`/api/load` 本來就帶（`toWaitingNote`），標籤沒變才有 |
| `stoppedKind` | 新。回 `failed`、`stopped`、`stuck`、`cut` 或 `null` |
| `stoppedText` | 新。依種類組標題、副標、步驟 |
| `Passage` | #2636 已有，直接用，不畫紅的那一條 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `seed/issues.json` | 改：加五筆任務（9200 到 9204） | 1 |
| `seed/dispatch-waiting.json` | 改：四筆的等待代號，加一筆還在等派工的 | 1 |
| `seed/timeline` | 改：五筆的標籤事件與派工留言（失敗、停了、被砍掉三筆有留言；標籤沒變那筆沒有） | 1 |
| `seed/run-logs` | 改：標籤沒變那一筆的一輪執行紀錄 | 1 |
| `.factory/contract.json` | 改：`preview.scenarios` 加五條 | 1 |
| `src/shared/stoppedKind.ts` | 新：認種類 | 2 |
| `src/shared/stoppedText.ts` | 新：標題、副標、步驟、最後輸出 | 2 |
| `src/web/actions/decision.ts` | 改：加 `isDispatchComment`，與 `isDispatchQuestion` 共用站名註記的判斷 | 2 |
| `src/shared/handling.ts` | 改：`worker-stopped`、`advanced-stuck` 也算要介入 | 2 |
| `src/shared/waitingLine.ts` | 改：三個代號與被砍掉的第三行 | 2 |
| `src/shared/model.ts` | 改：`WaitingNote` 加選填 `at` | 2 |
| `src/server/routes/read.ts` | 改：`toWaitingNote` 帶 `at` | 2 |
| `src/server/local/dispatch-waiting.ts` | 改：讀 `at`（只收字串） | 2 |
| `src/web/task/stopped/StoppedScene.tsx` | 新：中欄 | 3 |
| `src/web/task/stopped/Todo.tsx` | 新：「要你做什麼」 | 3 |
| `src/web/task/stopped/LastOutput.tsx` | 新：最後的輸出（收合） | 3 |
| `src/web/task/decide/decide.module.css` | 改：加「要你做什麼」與標紅的樣式 | 3 |
| `src/web/task/TaskPage.tsx` | 改：`Panel` 多一個分支 | 3 |
| `src/web/task/steps.ts` | 改：左欄那一站不寫「待派工」 | 3 |
| `src/web/task/InfoRail.tsx` | 改：「誰處理」與歷史最新一筆 | 3 |
| `src/web/help/coverage.test.ts` | 視情況補說明清單 | 3 |

## 6. Components & Interfaces

### 6.1 認種類（Boundary 2，Full Block）

`stoppedKind(task)` 回 `"failed" | "stopped" | "stuck" | "cut" | null`。

| 種類 | 怎麼認 | 為什麼 |
|---|---|---|
| `failed` | `task.waiting_note.code === "worker-failed"` | 需求 4.1：只認代號 |
| `stopped` | `code === "worker-stopped"` | 同上 |
| `stuck` | `code === "advanced-stuck"` | 同上 |
| `cut` | 見下面 | 派工沒有給它代號 |

先決條件（四種共用）：任務開著、`waiting_note` 在（`toWaitingNote` 已保證標籤沒變才有）、**那一站不是分辨**（需求 2.5）。「還在等派工」的代號（`dispatched-before`、`slots-full` 等）一律回 `null`，畫面照現在畫（需求 2.4）。

**被砍掉那一種的例外（要廠主知道）。** 派工連續被砍掉 N 次時，把任務換成 `fac-needs-decision`，等待代號是待裁決，不是專屬代號（`dispatch.py` 的 `cut_off`、`report`）。標籤其實變了，只是變成待裁決，沒有人問問題。程式從代號分不出它與一般待裁決。所以 `cut` 是這一節唯一認派工留言的字的地方：

| 規則 | 內容 |
|---|---|
| 條件 | 標籤只有 `fac-needs-decision`，且最新一則**派工貼的**留言（站名註記是 `dispatch`，用 `isDispatchComment`）的第一行之後，第一句開頭是 `派工：` 並含「跑到一半被砍掉」 |
| 比對的是什麼 | 派工程式寫死的字，不是使用者寫的字。只比這一個固定片語，不解析留言的其他內容 |
| 排序 | 在 `decideLayout` 之前判。`cut` 成立就走這一份排版，不走 #2636 的 |
| 認不出 | 回 `null`，照現在畫（待裁決的舊排版） |

這跟需求 4.1「不比對留言的字」有出入。出入寫在第 11 節，並在任務上留言請廠主知道；也寫進工廠回饋，請共用層給一個專屬代號。有了代號之後，這一塊換成認代號，片語比對拿掉。

### 6.2 組字（Boundary 2，Full Block）

`stoppedText(task, kind, now)` 回：

| 欄位 | 內容 |
|---|---|
| `head` | 字頭的幾段：站名、種類名、誰（派工）、幾點貼上、等了多久 |
| `title` | 標題。各種類寫死一句，見下表 |
| `subtitle` | 副標。寫標籤現在在哪、派工怎麼了 |
| `todo` | 「要你做什麼」的編號步驟，各種類寫死，見 6.3 |
| `output` | 工人最後的輸出（原文）或 `null` |

標題與種類名（各種類固定，不從留言取）：

| 種類 | 種類名 | 標題 |
|---|---|---|
| `failed` | 工人失敗 | 工人失敗了，任務的狀態沒有往前 |
| `stopped` | 工人停了 | 工人停下來了，沒有寫問題 |
| `stuck` | 標籤沒變 | 工人記成往前了，標籤卻沒變 |
| `cut` | 連續被砍掉 | 工人連續跑到一半被砍掉 |

副標：`派工留言的第一句（原文）` 加上 `標籤現在是 <標籤>`。沒有派工留言（`stuck` 常常沒有）就只寫標籤那一句，**不補字**（需求 4.4）。「第一句」是站名註記那一行之後的第一行，截到 300 字，跟 `toWaitingNote` 的 `WAITING_REASON_MAX` 同一個上限。

欄位來源：

| 畫面欄位 | 從哪拿 | 新不新 |
|---|---|---|
| 站名 | `task.place.box` 對應的站 | 現有 |
| 種類名、標題 | `stoppedKind` 的結果，寫死的表 | 新 |
| 誰、幾點貼上 | 最新一則派工留言的 `Comment.at`；沒有留言就拿 `waiting_note` 的時間（`WaitingRecord` 檔裡有 `at`，`toWaitingNote` 目前沒帶出來） | `stuck` 沒留言時才要新增 |
| 等了多久 | 現在減上面那個時間，前端的時鐘 | 現有 |
| 副標 | 派工留言第一句；`waiting_note.reason` | 現有 |
| 最後輸出 | 派工留言裡 `~~~~text` 圍起來那一段 | 新（拆法） |
| 經過 | `HistoryEntry`，`useTaskHistory` | 現有（#2636） |
| 結束碼 | 不另外拆。留言第一句原文就有 | 不新增 |

**要新增的一個欄位：** `Task.waiting_note` 加選填的 `at`，`toWaitingNote`（`src/server/routes/read.ts`）把 `rec.at` 帶出去，只收字串。它改的是 `/api/load` 既有欄位多一個選填值，不新增請求。改的三個檔案都列在第 5 節的 Boundary 2。

`output` 的拆法：找第一個 `~~~~text` 行到下一個 `~~~~` 行之間。找不到就是 `null`，中欄不畫那一格（需求 1.7）。回傳原文，不改寫。畫面上以文字顯示，不當 markdown 解析。

### 6.3 要你做什麼（Boundary 2 出字，Boundary 3 畫，Full Block）

只寫派工現在做得到的動作，不畫按鈕（需求 3.5）。

| 種類 | 步驟 |
|---|---|
| `failed` | 1. 看最後的輸出。2. 跟這筆任務無關（機器、網路、用量）：讓派工再派。3. 跟這筆任務有關：補說明，再把標籤換回來 |
| `stopped` | 1. 看最後的輸出，確認做完沒。2. 沒做完：讓派工再派。3. 做完了：自己把標籤換到下一步 |
| `stuck` | 1. 看執行紀錄，確認工人有沒有做。2. 有做：自己換標籤。3. 沒做：讓派工再派 |
| `cut` | 1. 先看這台機器怎麼了（重開、記憶體、行程被砍）。2. 機器好了再讓派工再派。3. 問題不在這筆任務，不用改任務內文 |

「讓派工再派」怎麼做：派工的簽名只看標籤（`dispatch.py` 的 `signature`），同一個標籤派過就不再派；**`--only` 不會繞過這一關**。所以步驟寫「把標籤換成別的、等派工看過，再換回來」，不寫 `dispatch.py run --only`。`stuck` 那一步的「一行能複製的指令」（需求 3.3）：只有在能確定那一行真的能讓派工再派時才放。實作那一筆要先照 `dispatch.py` 驗過；驗不出來就只放文字，不放指令，並在 PR 內文寫明。這是第 11 節的一條。

### 6.4 中欄、左欄、右欄（Boundary 3，Full Block）

`Panel`（`TaskPage.tsx`）多一個分支，放在 #2636 的 `decideLayout` 分支**之前**：`stoppedKind(task) !== null` 就畫 `StoppedScene`，每一輪（實作站的 stepper）當 children 放下面。

中欄由上而下：

| 位置 | 內容 | 來源 |
|---|---|---|
| 字頭 | 站名 · 種類名 · 派工 · 幾點貼上 · 等了多久 | 6.2 |
| 標題、副標 | 左邊有線，`failed` 與 `cut` 的標題標紅 | 6.2 |
| 虛線框 | 只有「經過」。不畫「紅的那一條」 | `Passage`（#2636），`red` 給 `null` |
| 最後的輸出 | 原文，收合，點開才看全文；沒有就整格不畫 | `LastOutput.tsx` |
| 要你做什麼 | 編號步驟 | `Todo.tsx` |
| 每一輪 | 放在下面，中間一條虛線 | 現有 |

沒有「題目與選項」「回答框」（需求「故意不照參考做的地方」）。

左欄那一站：`steps.ts` 照種類名寫（工人失敗／工人停了／標籤沒變／連續被砍掉），不寫「待派工」（需求 2.1）。`worker-failed` 在各站的 stepper 本來就走 `failed`，這裡只改字。

右欄：

| 項目 | 怎麼改 |
|---|---|
| 誰處理 | 在「要你介入」之外，多寫種類名（需求 2.2）。`handling.ts` 讓三個代號都算要介入；`worker-failed` 本來就是 |
| 歷史最新一筆 | 是 `entries[0].text`，跟完整歷史第一眼的第一行同一句（需求 2.3）。`entries[0]` 本來就是派工推算的停手那一行併進標籤事件（#2636 偏離 (4)）；`stuck` 沒有留言時，那一行的字由 `stoppedText` 的標題接上，而不是另造一行 |

## 7. Data Models

| 改 | 內容 |
|---|---|
| `WaitingNote.at` | 選填字串，派工寫的時間 |
| 其他 | 沒有。`Comment`、`HistoryEntry`、`/api/load` 的形狀都不變 |

## 8. System Flows

1. 使用者開任務頁。前端用 `/api/load` 已經有的任務資料算 `stoppedKind` 與字頭、標題、副標、最後輸出、「要你做什麼」（先畫，不等歷史）。
2. `useTaskHistory` 回來後畫經過（現有流程）。

**多久被叫一次 × 一次多貴（4.6）：**

| 項目 | 多久一次 | 一次做多少事 |
|---|---|---|
| `stoppedKind`、`stoppedText` | 每次畫面重畫，跟著輪詢帶來新資料；純函式 | 掃這一筆任務已經在記憶體的留言（單筆，最多幾十則），一次字串比對。不讀檔、不打網路 |
| `/history` | 現有，不新增 | 不變 |
| `/api/load` | 不變 | 不變，只多一個選填欄位 |

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `stoppedKind` | 三個代號各一筆；「還在等派工」的代號回 `null`；分辨站回 `null`；任務關了回 `null`；`cut` 認得出與認不出（留言沒有那個片語、不是派工貼的）各一筆 |
| `cut` 排序 | 同時有 #2636 的提問標題與被砍掉的片語時，走這一份 |
| `stoppedText` | 四種各一筆：標題、副標、步驟；沒有派工留言時副標只有標籤那一句、不補字；最後輸出拆得出、拆不出（`null`） |
| 時間 | `waiting_note.at` 只收字串，其他型別當作沒有 |
| `handling` 與 `waitingLine` | 三個代號都是要介入；左欄、右欄的字各一筆 |
| 畫面 | 元素順序與畫面稿一致；沒有最後輸出就不畫；沒有「題目」「回答框」；「還在等派工」的任務沒有套用 |
| **請求預算** | 在測試裡數：開這四種頁面打 `/api/load` 與 `/history` 的次數，跟 #2636 的待裁決頁同一個上限，超過就紅。跑在 `commands.test` 裡，CI 擋得到。另有一條：`stoppedKind` 不呼叫任何來源 |
| 守門 | 用 Mantine 元件，不用原生控件；`help/coverage.test.ts`；不出現 `wording.test.ts` 禁用的詞；`mergeSlim.test.tsx` 讀取點清單（`waiting_note` 多一個欄位） |
| 驗證站 | 見 4.5：五個情境都在 `preview.scenarios`，第 1 塊登記 |

## 10. Integration & Migration Notes

上線順序：第 1 與第 2 塊先（各自合併後 CI 都綠：1 只加資料，2 只加純函式與一個選填欄位），第 3 塊最後把畫面換上去。第 3 塊之前，頁面照舊。

## 11. Open Questions / Risks

| 風險 | 怎麼處理 |
|---|---|
| **`cut` 沒有專屬代號，只能認派工留言的固定片語**，跟需求 4.1「不比對留言的字」有出入 | 已知。只比派工程式寫死的一個片語，不比使用者寫的字。在任務上留言請廠主知道。工廠回饋寫給共用層要一個專屬代號；有了就換掉 |
| 需求 3.3 要「一行能複製的指令」讓派工再派，但派工的簽名只看標籤，`--only` 繞不過 | 先寫文字（換標籤再換回來）。指令只在實作那一筆驗過 `dispatch.py` 之後才放，驗不出來就不放，PR 內文寫明。需求 3.3 的那一句因此可能只做到一半，廠主看 PR 時知道 |
| `stuck` 通常沒有派工留言（只有 `blocked` 才貼） | 副標只寫標籤那一句，字頭的時間用 `waiting_note.at`；讀不到就不畫那一段，不猜 |
| `advanced-stuck` 的標題要接上歷史最新一筆，而歷史那一行的字是 #2636 的併行規則產的 | 第 3 塊先查 `entries[0]` 在 `stuck` 時長什麼樣；不是停手那一行就在第 3 塊補，只改字不改併行規則 |
| 派工留言的最後輸出圍欄 `~~~~text` 是派工寫死的格式 | 拆不出就不畫那一格，不報錯 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2636 task-decide-page | 不是。它加 `decideLayout`、`DecideScene`、`Passage`，這一筆沿用並在 `TaskPage.tsx` 多一個分支 | 已合併，不用等 |
| #2661（重新派工按鈕） | 不是。它要等這一筆，加按鈕 | 不用等 |
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它改 `up_command` 與它自己的情境，這一筆只加五條情境 | 不用等 |
| #2598 seed-one-file-each | 不是，只是改同一個檔案（`seed/issues.json`）。它搬任務資料的位置 | 不用等。#2598 先合併的話，第 1 塊的五筆任務照當時的位置加 |
| #2667 task-queued-step | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/task/TaskPage.tsx`）。它加自己的情境與 `Panel` 的另一處改動 | 不用等 |
| #2670 article-lightbox | 不是，只是改同一個檔案（`.factory/contract.json`），加的是不同的情境 | 不用等 |
| #2676 task-run-log | 不是，只是改同一個檔案（`.factory/contract.json`），加的是不同的情境 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1.1、1.2、1.3、1.4、1.5 | 6.2、6.4（中欄由上而下那張表） |
| Requirement 1.6、1.7 | 6.2（`output` 的拆法）、6.4（最後的輸出） |
| Requirement 2.1 | 6.4（左欄） |
| Requirement 2.2、2.3 | 6.4（右欄） |
| Requirement 2.4、2.5 | 6.1（先決條件） |
| Requirement 3.1、3.2、3.3、3.4、3.5 | 6.3 |
| Requirement 4.1 | 6.1（含 `cut` 的例外，第 11 節） |
| Requirement 4.2、4.4 | 6.2 |
| Requirement 4.3 | 6.4（`Passage`） |
| Requirement 4.5 | 第 7、8 節 |
| Requirement 5.1、5.2 | 第 9 節的驗證站、第 1 塊的情境 |
