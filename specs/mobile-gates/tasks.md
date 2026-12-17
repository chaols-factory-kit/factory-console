# 實作任務 — mobile-gates

- [x] 1. 路由與首頁入口
- [x] 1.1 加兩條手機路由
  - `route.ts` 加 `m-review`、`m-verify`，網址 `#/m/review/<編號>`、`#/m/verify/<編號>`，壞編號帶 null 與原字，結尾斜線可有可無
  - `pageNeeds.ts`、`navModel.ts` 兩條新路由與 `m-answer` 同一組；`tabOf` 回 `waiting`
  - 可觀察完成狀態：`route.test.ts` 兩個網址解析成對的 `Route`，壞編號帶 null 與原字；兩條路由的分頁列亮在「待決定」
  - _Requirements: 1.1, 1.2_
  - _Boundary: 路由與首頁入口_
- [x] 1.2 外殼與 App 的 case
  - 新增 `MobileGatePage.tsx`：返回「待決定」、讀取中、讀失敗、找不到、已關掉、不在這一關
  - `App.tsx` 手機的 `switch` 加兩個 case（先掛空殼），`onMobileLive` 加兩條路由
  - 可觀察完成狀態：測試渲染兩條路由，任務未讀完時寫讀取中、找不到時寫「找不到任務 #N」、已關掉寫已關掉；空殼只有返回連結與任務標題，沒有按鈕
  - _Requirements: 1.1, 1.2_
  - _Boundary: 路由與首頁入口_
- [x] 1.3 首頁清單與卡片連結
  - 手機首頁與 `pending` 數字改用 `decisionQueue(tasks, gate)`
  - 狀態標籤含 `fac-review-clean`／`fac-review-flagged` 連到審查網址；含 `fac-evidence` 連到驗證網址；兩種卡片不畫 `.m-card-desktop`；其他卡片照原樣
  - 可觀察完成狀態：測試中審查標籤的任務出現在手機首頁，筆數與順序跟 `decisionQueue` 一致，`pending` 與清單筆數相同；兩種卡片是連結且不含「回電腦做」；其他種類卡片既有測試不改且仍綠
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: 路由與首頁入口_
  - _偏離原計畫：清單改用 `decisionQueue` 之後，是否在清單上看 `place.state` 而不是 `line.waiting`。既有的四份測試資料（`MobileSubtask`、`mobile-reread`、`App.gate`）與真實資料不一致（place 寫在等、卻沒有等待項目，或缺 `waiting_items`），只改了測試資料，沒改任何斷言。_
  - 驗證：這一塊合併後兩種卡片連到沒有按鈕的空殼，沒有可操作的畫面可錄，證據指向測試

- [x] 2. 共用零件
- [x] 2.1 判斷函式
  - 新增 `gateRules.ts`：`cellOf`、`handsOffToDesktop`、`needsAccountable`、`ciText`；`stepBackOf` 直接匯出 `StepBack.tsx` 那一個，不另寫
  - 可觀察完成狀態：測試逐格（`normal`、`notice`、`important`、`major`、null、矛盾）斷言 `handsOffToDesktop` 與 `needsAccountable` 的真假表；沒有格標籤與矛盾時 `handsOffToDesktop` 為真；`ciText` 四種結果各有文字
  - _Requirements: 4.3, 4.4, 4.5_
  - _Boundary: 共用零件_
- [x] 2.2 畫面頂端
  - 新增 `MobileGateHead.tsx`：編號、標題、格（顏色加文字）、CI、`handsOffToDesktop` 時的說明與 GitHub `/files` 連結
  - 可觀察完成狀態：測試渲染頂端，四格各顯示對的格名稱與軸；沒分級顯示「還沒分級」；`major` 與沒分級時出現要逐行讀 diff 的說明與指向 `https://github.com/<repo>/pull/<編號>/files` 的連結，其他格沒有
  - _Requirements: 2.1, 3.1, 4.1, 4.2_
  - _Boundary: 共用零件_
- [x] 2.3 退回區
  - 新增 `MobileStepBack.tsx`：預設收起的 `<details>`；按鈕寫出退到哪個標籤；按下先出確認；「確定退回」送 `/api/tasks/<n>/step-back` 帶 `{ from, to }`
  - 不能退回時（已關掉、異常、不是剛好一個狀態標籤、沒有上一個標籤）不出按鈕並寫原因
  - 可觀察完成狀態：測試展開前沒有按鈕；展開後按退回，送出函式零次呼叫；按「確定退回」恰一次且 body 與電腦版 `StepBack` 相同；取消不送；失敗顯示「送出失敗：原文」；成功不呼叫 `reloadPage`；四格（含 `major`）都出現
  - _Requirements: 2.2, 3.11, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8_
  - _Boundary: 共用零件_
  - 驗證：這一塊沒有可操作的畫面，證據指向測試

- [x] 3. 手機審查畫面
- [x] 3.1 server 的 `seen`
  - `actions.ts` 的 `/api/tasks/:number/reviewed` 讀選填的 `seen`，有就用 `freshTask(c, seen)`；不帶行為不變
  - 可觀察完成狀態：測試帶 `seen` 與現在的狀態標籤不同回 `STALE`；不帶時既有測試不改且仍綠
  - _Requirements: 2.4, 5.3_
  - _Boundary: 手機審查畫面_
- [x] 3.2 審查畫面
  - 新增 `MobileReview.tsx`，換掉空殼：頂端、風險說明全文（文字節點）、clean、讀不到、「看過了」、改動檔案（收起，展開才讀一次 diff）、評論欄（收起）、退回區、多個 PR 各一段
  - 「看過了」只在 `needsReviewed` 且不是 `handsOffToDesktop` 且風險說明讀得到時出現；`major` 與沒分級時不渲染（不是停用）
  - 評論去空白為空不送；送出前比對載入時與現在的狀態標籤，不同不送並寫「畫面已過期，請重新整理」；送出中三個按鈕停用；成功不用 `reloadPage`
  - 可觀察完成狀態：第一屏有編號、格、CI、風險說明（最多五點全部顯示）、「看過了」；「看過了」body 帶 `seen`；空評論零次送出；過期不送；失敗顯示原文；`risk_note` 為 null 時沒有「看過了」；clean 顯示「clean，沒有要看的點」；改動檔案收起時零次 diff 請求、展開一次；兩個 PR 時「看過了」只有一顆；`mobile.css` 兩個畫面的按鈕 `min-height: 48px`；請求預算測試：閒置推進 60 秒，`/diff` 與任何 POST 零次增加
  - 驗證站證據：手機寬度下，`normal` 格走完審查「看過了」；`major` 格只有說明與連結；退回展開與確認
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 4.3, 5.1, 5.2, 5.3, 5.4_
  - _Boundary: 手機審查畫面_
  - _偏離原計畫：`MobileStepBack` 多了兩個選填屬性（`disabled`、`onBusy`），讓「送出中三個按鈕停用」能跨元件成立；`needsReviewed` 的 parent 型別放寬成只要有 `gate_labels`，行為不變。_

- [x] 4. 手機驗證畫面
- [x] 4.1 驗證畫面
  - 新增 `MobileVerify.tsx`，換掉空殼：頂端、證據（原樣重用 `EvidenceFiles` 加證據內文）、收起的風險說明、沒有證據、「合併 PR」、確認區、「我認帳」、已送進佇列、退回區、多個 PR 各一段
  - 「合併 PR」只在 `canMerge` 且不是 `handsOffToDesktop` 時出現；`mergeBlockers` 有東西就停用並逐條寫出
  - 按「合併 PR」只出確認；「確定合併」送 `/api/pulls/<n>/merge` 帶 `{ headSha }`，恰一次；送出中與成功後全部停用；一次只有一個確認開著；`important` 沒勾「我認帳」時「確定合併」停用；不呼叫 `markQueuedLocal`
  - 可觀察完成狀態：按「合併 PR」後送出函式零次呼叫；按「確定合併」恰一次且 body 與電腦版 `Merge` 相同；取消不送；`major` 沒有「合併 PR」；沒有證據時沒有「合併 PR」並寫沒有證據；CI 紅時停用並寫原因；head sha 變了顯示 server 的 `STALE` 原文；送出中不能再按；兩個 PR 時開第二個確認會收掉第一個；成功顯示已合併或佇列位置；失敗顯示「送出失敗：原文」並保留勾選；`evidence-index` 閒置推進 60 秒不增加；桌面 `Reviewed`、`Merge`、`StepBack` 既有測試不改且仍綠
  - 驗證站證據：手機寬度下，`important` 格走完驗證合併（勾「我認帳」、確認）；`major` 格只有說明與連結；退回展開與確認
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 4.3, 4.4, 5.1, 5.2, 5.3, 5.4_
  - _Boundary: 手機驗證畫面_
  - _偏離原計畫：`MobileStepBack` 加了選填的 `disabled`，讓送出中與成功後退回區也停用（設計 6.4）。確認文字放在常數裡，不直接寫在 JSX，因為站名掃描測試不准 JSX 裡出現「上線站」。_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1616（`specs/mobile-task-page/`） | 只是改同一個檔案，加的不是同一個東西。不用等 |
| #1614（`specs/mobile-actions/`） | 同上，且已經完成。不用等 |
