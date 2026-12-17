# 技術設計 — mobile-gates

## 1. Overview

手機多兩個決定畫面：審查關卡、驗證關卡。首頁上這兩種卡片改成連過去，不再寫「回電腦做」。畫面只用電腦版已有的動作路由：`/reviewed`、`/api/pulls/:n/review`、`/api/pulls/:n/merge`、`/api/tasks/:n/step-back`，加讀取 `/api/pulls/:n/diff` 與 `/api/pulls/:n/evidence-index`。

server 只改一處：`/reviewed` 多收一個選填的 `seen`，讓手機的「看過了」也有過期檢查（R5.3）。桌面版不動。

手機首頁現在用 `line.waiting.length > 0` 找待決定的任務，審查關卡的任務沒有等待項目，所以不在上面。電腦版用 `decisionQueue`（`src/web/decide/queue.ts`）。第 1 塊讓手機改用同一份，R1.5 的數量與順序才會一致。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 手機能按「看過了」、送評論、合併、退回；第一屏只放決定要的；難撤銷 × 大範圍明寫並回電腦做；合併與退回先確認 |
| Non-Goals | 手機上的 diff 全文、其他種類的卡片、批次、改 `SPEC.md`、桌面版改動（理由見 requirements 的「不包含」） |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 路由與首頁入口 | 兩條新路由與外殼；首頁清單改用電腦版同一份；兩種卡片改成連結；外殼先放空殼 |
| 2 | 共用零件 | 格與限制的判斷、畫面頂端（編號、格、CI）、退回區、難撤銷的說明。沒有自己的畫面 |
| 3 | 手機審查畫面 | 風險說明、「看過了」、改動檔案、評論；server `/reviewed` 加選填 `seen` |
| 4 | 手機驗證畫面 | 證據、風險說明、合併與確認、「我認帳」 |

順序：1 與 2 互相獨立。3、4 各自等 1 與 2，3 與 4 互相獨立。

## 4. Architecture

```mermaid
flowchart LR
  Home[手機首頁] --> RV[審查畫面]
  Home --> VF[驗證畫面]
  RV --> A1[POST /api/tasks/:n/reviewed]
  RV --> A2[POST /api/pulls/:n/review]
  RV --> A3[GET /api/pulls/:n/diff]
  VF --> A4[POST /api/pulls/:n/merge]
  VF --> A5[GET /api/pulls/:n/evidence-index]
  RV --> A6[POST /api/tasks/:n/step-back]
  VF --> A6
```

| 節點 | 說明 |
|---|---|
| 首頁、兩個畫面 | 手機頁，掛在 `MobileShell` 裡 |
| 六條 API | 電腦版已在用。前端只走 `sendAction`，同源、不持有憑證。只有 `/reviewed` 多收一個選填欄位 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/route.ts` | 加 `m-review`、`m-verify` 與 `#/m/review/<編號>`、`#/m/verify/<編號>`，壞編號帶 null 與原字，沿用 `m-answer` 的寫法 | 1 |
| `src/web/load/pageNeeds.ts` | 兩條新路由與 `m-answer` 同一組 | 1 |
| `src/web/nav/navModel.ts` | 兩條新路由與 `m-answer` 同一組 | 1 |
| `src/web/mobile/MobileShell.tsx` | `tabOf` 兩條新路由回 `waiting` | 1 |
| `src/web/mobile/MobileHome.tsx` | 清單改用電腦版同一份；卡片依狀態標籤連到兩個新網址；兩種卡片不再寫「回電腦做」 | 1 |
| `src/web/mobile/MobileGatePage.tsx` | 新增：兩個畫面共用的外殼（返回「待決定」、讀取中、找不到、關掉了） | 1 |
| `src/web/App.tsx` | 手機的 `switch` 加兩個 case；`onMobileLive` 加兩條路由；`pending` 改用同一份清單 | 1、3、4 |
| `src/web/mobile/gateRules.ts` | 新增：純函式，見 6.2 | 2 |
| `src/web/mobile/MobileGateHead.tsx` | 新增：畫面頂端 | 2 |
| `src/web/mobile/MobileStepBack.tsx` | 新增：收起的退回區 | 2 |
| `src/web/mobile/MobileReview.tsx` | 新增 | 3 |
| `src/server/routes/actions.ts` | `/api/tasks/:number/reviewed` 讀選填的 `seen`，有就用 `freshTask(c, seen)` | 3 |
| `src/web/mobile/MobileVerify.tsx` | 新增 | 4 |
| `src/web/mobile/mobile.css` | 加兩個畫面與共用零件的樣式 | 1、2、3、4 |

`App.tsx` 與 `mobile.css` 多塊都會碰。塊 1 先放空殼與 case；塊 3、4 只換掉各自那一個元件與各自的樣式區段。

## 6. Components & Interfaces

### 6.1 路由與首頁入口（Full Block）

| 項目 | 說明 |
|---|---|
| 路由 | `{ page: "m-review"; number: number \| null; raw: string }`、`{ page: "m-verify"; … }`，結尾斜線可有可無 |
| 分頁列 | `tabOf` 兩條新路由回 `waiting`，「待決定」那一格亮起 |
| 讀取 | `neededKeys` 與 `m-answer` 同一組；`onMobileLive` 加兩條，所以任務會每輪重讀，畫面不重掛，勾選與評論草稿不會被洗掉 |
| 清單 | 手機首頁與 `pending` 數字都改用 `decisionQueue(tasks, gate)`（`src/web/decide/queue.ts`），`gate` 來自 `useReviewGate()`。`waitingCards` 改成薄薄一層呼叫它，或刪除並讓兩個呼叫端直接用，由實作站挑，只要首頁與 `pending` 同一份 |
| 卡片連結 | 狀態標籤含 `fac-review-clean` 或 `fac-review-flagged` → `#/m/review/<編號>`；含 `fac-evidence` → `#/m/verify/<編號>`。其他照 `resolve` 原樣。兩種新卡片不畫 `.m-card-desktop` |
| 卡片說明字 | 審查卡寫「看風險說明，決定要不要往下走」（`AutoMark.tsx` 既有那句）；驗證卡沿用 `waiting_items` 的「看證據，然後合併或退回」 |
| 外殼 | `MobileGatePage`：最上面一行 `‹ 待決定`（沿用 `MobileAnswer` 的 `BACK`）。任務還沒讀完寫讀取中；讀失敗寫原因；找不到寫「找不到任務 #N」；已關掉寫已關掉；現在不在那一關寫「這筆現在不在審查（或驗證）關卡」並連回首頁 |

桌面：路由在電腦外殼上落在首頁（既有的 `m-` 開頭判斷）。

### 6.2 共用零件（Full Block）

`gateRules.ts` 的純函式，兩個畫面共用，**判斷只寫這一份**：

| 函式 | 輸入 → 輸出 |
|---|---|
| `cellOf(task)` | `task.severity`（`SeverityView`）→ `{ level, name, scope, reversibility } \| null`。`level` 是 null 時回 null，畫面寫「還沒分級」 |
| `handsOffToDesktop(task)` | 格是 null（含矛盾）或 `major` → true。R4.3、R4.5 |
| `needsAccountable(task)` | 格是 `important` → true。R4.4 |
| `stepBackOf(task)` | 直接用 `src/web/actions/StepBack.tsx` 匯出的那個，**不另寫一份**。R6.6 |
| `ciText(pull)` | `pull.ci` → 顏色加文字：成功、失敗、等待中、沒有 CI |

`MobileGateHead`：畫面每個欄位與來源：

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 編號與標題 | `Task.number`、`useSubtask(task).shown`（沿用 `MobileAnswer` 的標題） |
| 格 | `cellOf(task)`，名稱與軸取自 `SEVERITY`（`src/shared/severity.ts`），顏色加文字 |
| CI | `PullRequest.ci` 經 `ciText` |
| 要逐行讀 diff 的說明與連結 | `handsOffToDesktop(task)`；連結 `https://github.com/${repo}/pull/${pull.number}/files`，`repo` 是 `Console.repo`（App 已有 `ready.info.repo`，由呼叫端傳入，`MobileTask` 已這樣用） |

`MobileStepBack`（Full Block：它改任務標籤）：

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 收起的區塊 | 原生 `<details>`，預設收起 |
| 目標標籤 | `stepBackOf(task)`，`from` 與 `to` 是 `Task.status_labels[0]` 與 `Task.line.previous_state` |
| 不能退回的原因 | `stepBackOf` 回 null 時，依序判：已關掉、`line.anomaly`、不是剛好一個狀態標籤、沒有上一個標籤，各寫一句 |

行為：

| 情況 | 結果 |
|---|---|
| 展開 | 顯示「退回到 `<to>`」按鈕；按下才出確認（「會把這一筆從 `<from>` 退回 `<to>`」、「確定退回」、「取消」）。**這時不呼叫送出** |
| 按「確定退回」 | `sendAction("/api/tasks/<n>/step-back", { from, to })`，與電腦版 `StepBack` 同一個 body。server 重算，不同就回 `STALE` |
| 送出中 | 按鈕停用，確認收起 |
| 成功 | 顯示成功與回首頁連結；不整頁重讀（不用 `reloadPage`） |
| 失敗 | 顯示「送出失敗：原文」；不顯示成功 |

四格都開，包括難撤銷 × 大範圍（R6.2）。

### 6.3 手機審查畫面（Full Block）

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 頂端 | `MobileGateHead` |
| 風險說明全文 | `PullRequest.risk_note.body`（`PullNote`）。標題行與格那一行由 `riskCell(pull)`（`src/web/actions/Review.tsx`）取出，其餘用 `src/web/Text.tsx` 的 `Text` 畫（已處理圖片位址）。**一律當文字節點，不當 HTML** |
| 風險說明是 clean | `risk_note` 有、除去標題與格那一行後沒有內容 → 「clean，沒有要看的點」 |
| 風險說明讀不到 | `risk_note === null` → 讀取失敗與原因，不畫成沒風險，「看過了」不出現 |
| 「看過了」是否出現 | `needsReviewed(task, settings, parent)`（`src/web/decide/Reviewed.tsx`）且 `!handsOffToDesktop(task)` 且風險說明讀得到。`settings` 用 `useGateSettingsContext()`，`parent` 用 `useHandlingCtx` 同一條路 |
| 改動檔案（收起） | 展開時才 `GET /api/pulls/:n/diff`，從 `diff --git a/<路徑> b/<路徑>` 那幾行取出路徑；一次，不輪詢；讀失敗寫原因 |
| 評論欄（收起） | 本頁 state。**不用** `useDraft`（那是電腦版草稿庫） |
| 退回（收起） | `MobileStepBack` |

行為：

| 情況 | 結果 |
|---|---|
| 按「看過了」 | `sendAction("/api/tasks/<n>/reviewed", { seen: task.status_labels })`。server 的 `freshTask(c, seen)` 發現標籤變了回 `STALE` |
| 送評論 | 去空白後為空：不送、提示要填內容；否則 `sendAction("/api/pulls/<n>/review", { body })`，writer 固定只送評論 |
| 過期 | 按之前比對「載入時的狀態標籤」與「現在 App 手上那一筆的狀態標籤」，不同就不送，寫「畫面已過期，請重新整理」。這是前端的第二道，評論路由只認 PR、沒有任務可比，所以評論靠這一道 |
| 送出中 | 「看過了」、送評論、退回全部停用 |
| 成功 | 顯示成功與回首頁連結；不用 `reloadPage` |
| 失敗 | 顯示「送出失敗：原文」 |
| 任務有兩個以上開著的 PR | 每個 PR 一段，各自的風險說明與評論。「看過了」是任務層級，只出現一顆在最上面 |

### 6.4 手機驗證畫面（Full Block）

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 頂端 | `MobileGateHead` |
| 證據（展開） | `EvidenceFiles`（`src/web/line/EvidenceFiles.tsx`）原樣重用，加 `PullRequest.evidence.body` 用 `Text` 畫。證據一打開就是展開（不變量 7） |
| 風險說明 | 同 6.3，但收進一段不佔第一屏的區塊，預設收起 |
| 沒有證據 | `PullRequest.evidence === null` → 寫「沒有證據」，不出現「合併 PR」 |
| 「合併 PR」是否出現 | `canMerge(pull)`（`Merge.tsx`）且 `!handsOffToDesktop(task)` |
| 停用與原因 | `mergeBlockers(task, pull)`（`Merge.tsx`）有東西就停用並逐條寫出 |
| 確認區 | 本頁 state `asking`。文字：「合併會直接上線，上線站不回滾，壞了要你自己回滾」；按鈕「確定合併」「取消」 |
| 「我認帳」 | 本頁 state `ack`，只有 `needsAccountable(task)` 時出現；沒勾「確定合併」停用 |
| 已送進佇列 | `r.queued`、`r.position`，用 `queuedText`（`Merge.tsx`）；已合併寫已合併。**不呼叫 `markQueuedLocal`**（那是桌面首頁的本機標記，手機沒有那一塊） |
| 退回（收起） | `MobileStepBack` |

行為：

| 情況 | 結果 |
|---|---|
| 按「合併 PR」 | `asking = true`。**這時不呼叫送出** |
| 按「確定合併」 | `sendAction("/api/pulls/<n>/merge", { headSha: pull.head_sha })`，**恰一次**。與電腦版 `Merge` 同一個 body，server 的 `mergePull` 重驗 head sha、證據、審查標籤 |
| head sha 變了 | server 回 `STALE`，畫面顯示原文並請重新整理 |
| 送出中與成功後 | 確認、「合併 PR」、退回全部停用，直到畫面換掉；「確定合併」不能被按第二次 |
| 取消 | `asking = false`，不送出 |
| 失敗 | 顯示「送出失敗：原文」，確認收起，勾選保留 |
| 多個開著的 PR | 每個 PR 一段，各自一顆「合併 PR」與各自的確認；**一次只有一個確認開著**（開另一個就收掉前一個），所以沒有一次合併兩個的路 |

## 7. Data Models

不新增型別。用到的都已存在：`Task`、`PullRequest`、`PullNote`、`SeverityView`、`EventResult`、`Console`。

`/reviewed` 的請求內容多一個選填的 `seen: string[]`。不帶就跟現在一樣（桌面版不帶）；帶了就比對，不同回 `STALE`。

## 8. System Flows

審查：廠主點首頁卡片 → 看風險說明 → 按「看過了」→ `POST /reviewed` → server 貼 `fac-gate-reviewed` → 畫面顯示成功。

驗證：廠主點首頁卡片 → 看證據 → 按「合併 PR」→ 確認 → 按「確定合併」→ `POST /merge` → server 送進佇列或合併 → 畫面顯示結果。

頻率與成本（4.6）：

| 路徑 | 多久一次 | 一次做多少事 |
|---|---|---|
| 兩個畫面，閒置 | 跟手機首頁同一條輪詢（`onMobileLive`，既有的任務重讀，不新增計時器） | 既有的任務重讀。本畫面不另外打 |
| 審查：展開改動檔案 | 展開時一次，不輪詢 | 讀一份 diff 文字，前端取 `diff --git` 行 |
| 驗證：進畫面 | 每個開著的 PR 一次 `evidence-index` | 讀證據資料夾的目錄 |
| 送出 | 按一次送一次 | 一次 POST |

手機首頁清單改用 `decisionQueue`：它只讀記憶體裡的任務與設定，不發請求；每次渲染多做一次排序，筆數是待決定的幾十筆，可忽略。

## 9. Testing Strategy

| 範圍 | 測試 |
|---|---|
| 路由 | `route.test.ts`：兩個網址解析成對的 `Route`，壞編號帶 null 與原字，結尾斜線同其他 `m-` 路由 |
| 首頁清單 | 審查標籤的任務出現在手機首頁，筆數與順序跟 `decisionQueue` 一致；`pending` 與清單筆數相同；兩種卡片是連結、不含「回電腦做」；其他種類卡片不變（沿用既有測試） |
| 判斷函式 | `gateRules` 逐格：`normal`、`notice`、`important`、`major`、null、矛盾；`handsOffToDesktop`、`needsAccountable` 各格的真假表 |
| 審查畫面 | 第一屏有編號、格、CI、風險說明、「看過了」；`major` 與沒分級時沒有「看過了」並寫回電腦做與連結；風險說明讀不到、clean 兩種；空評論不送；「看過了」body 帶 `seen`；送出中三個按鈕停用；成功、失敗、過期；改動檔案收起時零次 diff 請求，展開一次 |
| 驗證畫面 | 按「合併 PR」先出確認、**這時送出函式零次呼叫**；「確定合併」恰一次；取消不送；`important` 沒勾「我認帳」時停用；`major` 沒有「合併 PR」；沒有證據、CI 紅、head sha 變了；送出中不能再按；兩個 PR 時一次只有一個確認 |
| 退回 | 兩個畫面各一組：展開才有按鈕、先確認、送出恰一次且 body 與電腦版 `StepBack` 相同；異常、沒有上一個標籤、已關掉時不出現並寫原因；`major` 也開 |
| server | `/reviewed` 帶 `seen` 與現在不同回 `STALE`；不帶時行為與現在相同（既有測試不改） |
| 樣式 | 讀 `mobile.css`，斷言兩個畫面的按鈕 `min-height: 48px`（沿用 `MobileShell.test.tsx` 讀 CSS 的寫法） |
| 請求預算 | 兩個畫面閒置，假計時器推進 60 秒，`/diff`、`/evidence-index`、任何 POST 都是零次增加（`evidence-index` 只有進畫面那一次）。這條跑在 `npm test` 裡 |
| 桌面不變 | `Reviewed`、`Merge`、`StepBack` 既有測試不改且仍綠 |

驗證站證據：手機寬度下，`normal` 格走完審查「看過了」；`important` 格走完驗證合併（勾「我認帳」、確認）；`major` 格兩個畫面都只有說明與連結；退回展開與確認。實作站只寫上面測試看得到的那一半。

## 10. Integration & Migration Notes

先塊 1 與塊 2（可並行），再塊 3 與塊 4（可並行）。塊 1 合併後，兩種卡片連到只有返回連結與任務標題的空殼，CI 仍綠；這一段時間廠主在手機點進去沒有按鈕，所以塊 1 不單獨放行到上線之外的任何地方，由子任務順序保證 3、4 緊接著。塊 2 沒有畫面：驗證寫「沒有可操作的畫面」，證據指向測試。沒有資料搬移，沒有新環境變數。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 評論的過期檢查只在前端 | `/api/pulls/:n/review` 沒有任務可比，所以評論只靠前端比對「載入時」與「現在」的標籤。評論不放行任何東西，風險低。要 server 也擋，要改評論路由多收任務編號 |
| 清單改用 `decisionQueue` 會改變手機首頁的內容 | 審查標籤的任務會多出現在首頁，數字與底部分頁列的徽章跟著變。這是 R1.5 要的，但廠主會看到筆數增加 |
| 預覽的初始資料 | `seed/issues.json` 已有 `fac-evidence` 與 `fac-review-flagged` 的任務。四格各要有一筆待決定的任務，才錄得到限制；不夠就在驗證站停下來回報，不在這一筆改 seed |
| 預覽裡合併與評論 | seed 模式下 `/merge`、`/review` 的行為沿用電腦版，不在這一筆改 |
| 誤觸合併 | 靠確認、「確定合併」與「取消」不並排連點的位置、`important` 的「我認帳」擋。手機沒有一鍵合併 |
| 難撤銷 × 大範圍 | 手機上完全不放行，只寫說明與連結。「看過了」與「合併 PR」兩個按鈕不渲染，不是停用 |
| 沒有格標籤 | 一律當難撤銷 × 大範圍（R4.5）：寧可擋，也不要沒分級的合併 |
| 退回在四格都開 | 工人定的，不是廠主答的（requirements 已列）。猜錯要改的是 `MobileStepBack` 一個判斷式 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2 卡片連到畫面 | 6.1 卡片連結 |
| R1.3 不再寫回電腦做 | 6.1 卡片連結 |
| R1.4 其他卡片維持 | 6.1 卡片連結（其他照 `resolve` 原樣） |
| R1.5 數量順序一致 | 6.1 清單 |
| R2.1 第一屏 | 6.2 `MobileGateHead`、6.3 欄位表 |
| R2.2 預設收起 | 6.3 改動檔案、評論欄、退回 |
| R2.3 風險說明全部點 | 6.3 風險說明全文 |
| R2.4 看過了 | 6.3 行為 |
| R2.5、R2.6 評論 | 6.3 行為 |
| R2.7 讀不到 | 6.3 風險說明讀不到 |
| R2.8 clean | 6.3 風險說明是 clean |
| R2.9 失敗 | 6.3 行為 |
| R2.10 送出中 | 6.3 行為 |
| R2.11 成功 | 6.3 行為 |
| R3.1 第一屏 | 6.2 `MobileGateHead`、6.4 欄位表 |
| R3.2 先確認 | 6.4 按「合併 PR」 |
| R3.3 同一組檢查 | 6.4 `canMerge`、`mergeBlockers`、按「確定合併」 |
| R3.4 沒有證據 | 6.4 沒有證據 |
| R3.5 CI 失敗 | 6.4 停用與原因 |
| R3.6 head sha | 6.4 head sha 變了 |
| R3.7 失敗 | 6.4 失敗 |
| R3.8 送出中 | 6.4 送出中與成功後 |
| R3.9 成功 | 6.4 已送進佇列 |
| R3.10 不一次兩個 | 6.4 多個開著的 PR |
| R3.11 退回收起 | 6.2 `MobileStepBack`、6.4 退回 |
| R4.1 顯示格 | 6.2 `MobileGateHead` |
| R4.2 要逐行讀 diff 與連結 | 6.2 `MobileGateHead` |
| R4.3 不提供 | 6.2 `handsOffToDesktop`、6.3、6.4 |
| R4.4 我認帳 | 6.2 `needsAccountable`、6.4 |
| R4.5 沒有格標籤 | 6.2 `cellOf`、`handsOffToDesktop` |
| R5.1 一個事件、一個目標 | 6.3、6.4 行為（每個送出只帶一個編號） |
| R5.2 不讓 JS 讀憑證 | 4 Architecture（`sendAction` 同源） |
| R5.3 過期 | 6.3 過期、`/reviewed` 的 `seen`；6.4 head sha；6.2 退回的 server 重算 |
| R5.4 沒有憑證 | 既有 `NO_CREDENTIAL` 經 `sendAction` 的失敗路徑 |
| R6.1 退回收起 | 6.2 `MobileStepBack` |
| R6.2 四格都開 | 6.2 `MobileStepBack` |
| R6.3 寫明退到哪 | 6.2 `MobileStepBack` 目標標籤 |
| R6.4 先確認 | 6.2 行為 |
| R6.5 同一個動作 | 6.2 行為（`/step-back`） |
| R6.6 不能退回 | 6.2 不能退回的原因 |
| R6.7 失敗 | 6.2 行為 |
| R6.8 成功 | 6.2 行為 |

塊 1、2、3、4 各自對得到至少一條驗收條件；每條驗收條件都對得到塊。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1616（`specs/mobile-task-page/`） | 不是，只是改同一個檔案（`route.ts`、`MobileShell.tsx`、`navModel.ts`、`pageNeeds.ts`、`App.tsx`、`mobile.css`）。它加 `m-task`，這一筆加 `m-review`、`m-verify`；`m-task` 已經在 `route.ts` 裡 | 不用等 |
| #1614（`specs/mobile-actions/`） | 不是，同上（`route.ts`、`App.tsx`、`mobile.css`、`MobileShell.tsx`）。它已經完成 | 不用等 |
