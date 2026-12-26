# 設計文件 — pr-row

## 1. Overview

中欄那一列補上樣式，並拿掉右欄已經有的字。手機任務頁頂端的 PR 那一列換成 PR、CI、commit 三列。只改畫面，不改 server，不改資料模型。畫面照 `docs/design/pr-row/mock.html`。

## 2. Goals / Non-Goals

**Goals：**
- 驗證站、審查站的那一列只放「看 diff」。兩個以上的 PR 才多寫 `PR #<編號>`。
- 實作站只在兩個以上的 PR 時畫那一列。
- 手機頂端的 PR 跟電腦右欄寫一樣的東西。
- 預覽造得出「兩個以上 PR 的審查站」。

**Non-Goals：**
- 工人寫的文章、手機的審查與驗證關卡頁、手機頂端的其他列、電腦右欄的樣子：都不改。理由見 requirements 的「範圍界定」。
- 手機補上停下來的原因、PR 卡住的提示、決定可以點：#2939。
- `src/web/detail/PullCard.tsx` 與 `src/web/line/StationPanel.tsx` 的 PR 狀態與 CI 用字：它們是別的畫面。

## 3. Boundary Commitments

| Boundary | 做什麼 | 等誰 |
|---|---|---|
| B1 初始資料 | #2474 的一個 PR 補一則風險說明，並登記預覽情境 | 不等 |
| B2 中欄那一列與手機頂端 | 改中欄那一列與手機頂端的 PR | B1 |

中欄與手機頂端放在同一個 Boundary。兩邊共用同一組用字與同一個「挑哪一個 PR」，也改同一支樣式檔。

## 4. Architecture

全部在前端。需要的資料任務身上都有，不發新請求。

用字與「挑哪一個 PR」抽成一支 `src/web/task/pullFacts.ts`。電腦右欄、實作站、手機頂端都從它拿，兩邊就不會寫得不一樣。

電腦與手機任務頁用同一組中欄元件（`Implement`、`Review`、`Verify`）。手機的差別只有「看 diff」高 44px，寫在手機的樣式檔，不傳參數。

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `seed/pulls/9822.json` | 加一則風險說明留言 | B1 |
| `.factory/contract.json` | `preview.scenarios` 加一條 | B1 |
| `src/web/task/pullFacts.ts` | 新增 | B2 |
| `src/web/task/PrLine.tsx` | 只留 PR 編號（有條件）與「看 diff」 | B2 |
| `src/web/task/stations/Review.tsx` | 改傳給 `PrLine` 的參數 | B2 |
| `src/web/task/stations/Verify.tsx` | 改傳給 `PrLine` 的參數 | B2 |
| `src/web/task/stations/Implement.tsx` | 一個 PR 不畫那一列；換用字 | B2 |
| `src/web/task/InfoRail.tsx` | 用字與挑 PR 改從 `pullFacts.ts` 拿，畫面不變 | B2 |
| `src/web/mobile/MobileTaskHead.tsx` | PR 那一列換成三列 | B2 |
| `src/web/styles.css` | `.pr-line`、`.pr-line-diff` 的樣式 | B2 |
| `src/web/mobile/mobile.css` | 44px 與頂端三列的樣式 | B2 |
| `src/web/task/sharedParts.test.tsx` | 改 `PrLine` 的測試 | B2 |
| `src/web/task/gatePanels.test.tsx` | 改驗證站、審查站那一列的測試 | B2 |
| `src/web/task/stations.test.tsx` | 改實作站那一列的測試 | B2 |
| `src/web/mobile/MobileTaskHead.test.tsx` | 改頂端的測試 | B2 |

## 6. Components & Interfaces

### B1 初始資料（Summary Only）

`seed/pulls/9822.json` 的 `comments` 加一則：

| 欄位 | 值 |
|---|---|
| `body` | 開頭是 `## 風險說明 — c3d4e5f`，形狀照 `seed/pulls/203.json` 那一則 |
| `at` | `2026-12-06T08:30:00Z`，跟 #2474 貼 `fac-review-clean` 的時間一致 |
| `actor` | `seed-owner` |

加完之後，#2474 有兩個 PR，審查站有一份風險說明，驗證站照舊有一份證據。

`preview.scenarios` 加一條：

| 欄位 | 值 |
|---|---|
| `name` | `PR 那一列：一個與兩個以上的 PR` |
| `how` | seed 模式。兩個以上的 PR：驗證站開 `#/task/2474/verify`，審查站開 `#/task/2474/review`，實作站開 `#/task/258/implement`。一個 PR：驗證站開 `#/task/9132/verify`，審查站開 `#/task/110/review`，實作站開 `#/task/2470/implement`。舊的輪次開 `#/task/2473/verify` 展開第 1 輪。手機開 `#/m/task/<編號>` 再點那一站；頂端看 `#/m/task/110`（有 PR）與 `#/m/task/9731`（沒有 PR） |
| `from` | `specs/pr-row/` |

### B2 中欄那一列與手機頂端（Full Block）

**`src/web/task/pullFacts.ts`**

| 匯出 | 型別 | 內容 |
|---|---|---|
| `PR_STATE_NAME` | `Record<PullRequest["state"], string>` | 開著、已合併、已關掉 |
| `CI_NAME` | `Record<PullRequest["ci"], string>` | 通過、失敗、跑著、沒有 |
| `shownPull(task)` | `PullRequest \| undefined` | 最後一個開著的 PR，沒有就最後一個 PR。照 `InfoRail.tsx` 現在的算法 |

**`PrLine`**

參數改成 `{ pull: number; repo: string; showNumber: boolean }`。`version`、`at`、`showDiff` 拿掉。

- `showNumber` 是真才寫 `PR #<pull>`。
- 「看 diff」永遠有。用 Mantine 的 `Button`，`component="a"`、`variant="default"`、`size="xs"`、`className="pr-line-diff"`。右邊放 `External` 圖示（`src/web/icons/index.ts`）。
- 連結照舊：`https://github.com/<repo>/pull/<pull>/files`，新分頁，`rel="noreferrer noopener"`。
- 外層照舊是 `class="pr-line"`、`data-block="pr-line"`。

`Review.tsx` 與 `Verify.tsx` 傳 `showNumber={task.pulls.length > 1}`。最新一輪與舊的輪次走同一行，所以規則一樣。個數算 `task.pulls` 全部，不濾狀態。

**`Implement.tsx`**

- `task.pulls.length > 1` 才畫 `data-part="implement-line"` 那一列。
- 狀態寫 `PR_STATE_NAME`。CI 寫 `CI ` 加 `CI_NAME`，例如「CI 通過」。
- 拿掉這一支自己的 `PR_STATE` 與 `CI_STATE` 的 import。
- 說明、「這一輪改了什麼」、檔案清單、讀取中、讀不到：不動。

**`MobileTaskHead.tsx`**

`<dl>` 裡 PR 那一組換成：

| 列 | `data-row` | 值 |
|---|---|---|
| PR | `pr` | 有 `repo`：`<a class="m-task-pr-link">` 包 `<span class="chip">#N</span>`，開 `https://github.com/<repo>/pull/N`，新分頁。沒有 `repo`：只有 `span.chip`。後面一個 `span.chip` 寫狀態 |
| CI | `ci` | `span.chip` 寫 `CI_NAME` |
| commit | `sha` | `span.info-sha` 寫 `head_sha` 前七碼 |

`dt` 與 `dd` 都帶同一個 `data-row`。沒有 PR 時 PR 列寫「還沒有 PR」，不畫 CI 與 commit。其他列不動。

**樣式**

顏色只用主題變數，不寫死色碼。

| 檔案 | 選擇器 | 要點 |
|---|---|---|
| `styles.css` | `.pr-line` | `display: flex`、`flex-wrap: wrap`、置中對齊、`gap: 6px 14px`、下方 14px、14px 灰色字 |
| `styles.css` | `.pr-line-diff` | `margin-left: auto`，靠右 |
| `styles.css` | `.pr-line > a:not(.pr-line-diff)` | 連結色 |
| `mobile.css` | `.m-task .pr-line-diff` | `min-height: 44px`，左右 16px |
| `mobile.css` | `.m-task-facts [data-row="pr"]` | `align-self: center` |
| `mobile.css` | `.m-task-facts dd[data-row="pr"]` | 並排、可換行、`gap: 4px` |
| `mobile.css` | `.m-task-facts dd[data-row] .chip` | `margin: 0` |
| `mobile.css` | `.m-task-pr-link` | `inline-flex`、`min-height: 44px`、沒有底線；裡面的 chip 用連結色 |
| `mobile.css` | `.m-task-facts .info-sha` | 13px |

**畫面上的欄位從哪裡來**

| 畫面 | 欄位 | 來源 |
|---|---|---|
| 驗證站、審查站那一列 | `PR #<編號>` | `reviewSteps`／`verifySteps` 那一步的 `pull.number`（`PullRequest`） |
| 驗證站、審查站那一列 | 要不要寫編號 | `Task.pulls.length` |
| 驗證站、審查站那一列 | 「看 diff」的網址 | `repo` 參數加 `PullRequest.number` |
| 實作站那一列 | 編號、狀態、CI | `PullRequest.number`、`.state`、`.ci` |
| 手機頂端 | 編號、狀態、CI、commit | `shownPull(task)` 的 `.number`、`.state`、`.ci`、`.head_sha` |
| 手機頂端 | 能不能點 | `MobileTaskHead` 現有的 `repo` 參數 |

## 7. Data Models

不改。

## 8. System Flows

沒有新的請求、輪詢或計時器。畫面跟著現有的任務資料重畫。

## 9. Testing Strategy

| 測什麼 | 哪裡 |
|---|---|
| `PrLine`：`showNumber` 是假時整列文字只有「看 diff」；是真時多 `PR #<編號>`；連到 files 頁、新分頁 | `sharedParts.test.tsx` |
| 驗證站、審查站：一個 PR 與兩個 PR（含一個已關掉的）；舊的輪次同一套；整列沒有版本 | `gatePanels.test.tsx` |
| 實作站：一個 PR 沒有 `implement-line`；兩個 PR 各一列，寫狀態與「CI …」 | `stations.test.tsx` |
| 手機頂端：三列、連結、三種 PR 狀態、四種 CI、前七碼、沒有 PR、沒有 `repo`、兩個 PR 時挑的跟右欄一樣 | `MobileTaskHead.test.tsx` |
| 手機樣式檔裡「看 diff」與 PR 連結的 `min-height` 是 44px | `MobileTaskHead.test.tsx` |

亮色、暗色與 360 寬只有真瀏覽器看得到，由驗證站拍。

## 10. Integration & Migration Notes

B1 先合併，B2 後合併。沒有資料搬移。

## 11. Open Questions / Risks

| 風險 | 處理 |
|---|---|
| B1 讓 #2474 的審查站多一份風險說明，可能碰到檢查初始資料的測試 | B1 的 CI 會跑到。紅了就照那條測試的意思補初始資料，不改測試的判準 |
| 預覽裡 #258 的兩個 PR 沒有風險說明與證據 | 實作站用 #258，驗證站與審查站用 #2474 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.3、1.4、1.5、1.6、1.7、1.8 | B2 |
| 1.2 | B2；預覽要看到審查站那一種，靠 B1 |
| 2.1、2.2、2.3、2.4、2.5、2.6、2.7 | B2 |
| 3.1、3.2 | B2 |
| 4.1、4.2、4.3、4.4、4.5、4.6、4.7、4.8、4.9、4.10 | B2 |
| 5.1、5.2 | B2 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2793 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2806 | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/styles.css`），情境與樣式都是另外的 | 不用等 |
| #2826 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2887 | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/styles.css`、`Verify.tsx`）。它管合併佇列那一行，這一筆管 PR 那一列 | 不用等 |
| #2918 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另外兩條情境 | 不用等 |
