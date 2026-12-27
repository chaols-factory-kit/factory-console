# 實作任務 — no-screen-auto-mark

順序：1 → 2。任務 2 的證據要靠任務 1 的初始資料。

- [x] 1. 預覽造得出五種情況
- [x] 1.1 初始資料加一筆主任務、五筆子任務與它們的 PR
  - 新增 `seed/issues/9860.json`：開著的主任務，帶 `fac-gate-pm`，寫法照 #9735
  - 新增 `seed/issues/9861.json` 到 `seed/issues/9865.json`：#9860 的子任務，帶 `fac-evidence` 與 `fac-sev-normal`
  - #9865 自己也帶 `fac-gate-pm`
  - 新增 `seed/pulls/9871.json` 到 `seed/pulls/9875.json`：依序是 #9861 到 #9865 開著的 PR
  - 每一個 PR 有兩則 `seed-owner` 寫的留言：風險說明與證據，標題的 commit 碼都對得上 head
  - 風險說明有一行「落在哪一格：好撤銷 × 小範圍。」
  - 證據有單獨一行「整筆沒有可操作的畫面：是」
  - 各筆的 CI 照 `design.md` 第 6 節 A 的表
  - `seed/dispatch-waiting.json` 加 #9862、#9864 兩筆，欄位與 `reason` 照抄 `design.md` 第 6 節 A
  - 可觀察完成狀態：seed 模式讀得到 #9861 到 #9865 五筆停在驗證關卡的子任務，各有一個開著的 PR；`checks.json` 擋合併的檢查全部通過
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_
  - _Boundary: 預覽造得出五種情況_
  - _偏離原計畫：design 的檔案清單沒有 `seed/poll/clear.json`。`seed:verify` 要求套用它之後待決定是 0 筆，所以五筆子任務也加進去_
- [x] 1.2 檢查與預覽情境登記
  - `scripts/seed-verify.mjs` 檢查五種情況都在
  - `.factory/contract.json` 的 `preview.scenarios` 加一條，`name`、`how`、`from` 照 `design.md` 第 6 節 A
  - 可觀察完成狀態：`npm run seed:verify` 通過；五種情況拿掉任何一種它就失敗；`contract.json` 有「沒有畫面的子任務：自動與親自」那一條
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_
  - _Boundary: 預覽造得出五種情況_
  - 驗證站證據：情境「沒有畫面的子任務：自動與親自」，電腦與 390 寬手機，首頁有 #9861 到 #9865 五張卡
  - _偏離原計畫：新的兩筆等待紀錄 `human` 是 `true`，原本「human 是 true 的」那一條檢查會被它們頂替。那一條改成只認代號 `held`，原本的紀錄拿掉照樣失敗_

- [x] 2. 判法加上例外
- [x] 2.1 讀 CI 時記下派工還會不會接手
  - `src/server/source/types.ts` 的 `PullInfo` 加可省略的 `ci_followup?: true`
  - `src/server/source/github.ts` 讀 CI 時照 `design.md` B1 寫它，用同一份回應
  - 可觀察完成狀態：測試涵蓋全綠、在跑、紅、紅加在跑、取消、取消加在跑、commit status 紅、沒有任何 CI；只有「紅」「紅加在跑」「取消加在跑」這類符合 B1 的寫出 `ci_followup`；讀一次 PR 清單的請求數跟改之前一樣，超過就失敗
  - _Requirements: 1.2, 1.3, 2.8, 2.9_
  - _Boundary: 判法加上例外_
- [x] 2.2 server 算出「沒有東西可看」
  - 新增 `src/server/line/no-screen.ts` 的 `nothingToSee`，七個條件照 `design.md` B2
  - `src/server/line/pull.ts` 取留言與對 head 的兩個函式讓它用得到
  - `src/shared/model.ts` 加 `Task.nothing_to_see`
  - `src/server/routes/read.ts` 的 `toTask` 只在任務開著、狀態標籤只有 `fac-evidence` 時呼叫，回 `true` 才寫
  - 可觀察完成狀態：測試裡七個條件各有一個反例回 `false`；帳號問不到回 `false`；較舊而對得上 head 的證據後面還有一則對不上的回 `false`；不在驗證關卡的任務沒有 `nothing_to_see` 這個欄位
  - _Requirements: 2.3, 2.5, 2.6, 2.7, 2.10_
  - _Boundary: 判法加上例外_
- [x] 2.3 `taskHandling` 加例外
  - `src/shared/handling.ts` 照 `design.md` B3 加 `passesNoScreen` 與 `isCiWait`，改那兩個地方
  - 新增 `src/shared/handling.dispatch.test.ts`，讀 `.factory/dispatch.py` 對在等 CI 的那一句、「不派工。」、三種紅的結果
  - 可觀察完成狀態：測試裡工程師、PM、一般人三種主任務模式都回 `auto`；自己貼模式、主任務沒貼、主任務讀不到、設定讀不到、重大、`hold` 都跟改之前一樣
  - 可觀察完成狀態：等待紀錄是在等 CI 回 `auto`；同一個 `code` 換別的理由回 `owner`；沒有紀錄回 `auto`；停手留言回 `owner`
  - 可觀察完成狀態：用預覽的 #9861 到 #9865 算出 3 筆自動、2 筆親自；分頁標題、鈴鐺、桌面通知是同一個數字
  - 可觀察完成狀態：派工原始碼的那幾個字改掉，對字的測試就失敗
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.4, 2.11, 3.1, 3.2, 3.3, 3.4_
  - _Boundary: 判法加上例外_
- [x] 2.4 名詞表補上例外
  - `CONTEXT.md` 的「親自決定」「自動決定」各加一句，內容照 `design.md` B4
  - 「區塊說明」的「待決定」寫在現有的「自動決定」那一行裡，最多兩句
  - 可觀察完成狀態：三處都寫到子任務沿用主任務的模式、沒有可操作的畫面、好撤銷 × 小範圍、派工停下來改算親自決定；`checks.json` 擋合併的檢查全部通過
  - _Requirements: 3.5_
  - _Boundary: 判法加上例外_
  - 驗證站證據：情境「沒有畫面的子任務：自動與親自」，電腦與 390 寬手機，五張卡的標記與第三行、三個筆數、#9861 與 #9864 任務頁的「誰處理」
  - _偏離原計畫：design 沒提到「區塊說明」的「待決定」整段被 `src/shared/blockHelpParse.test.ts` 照 #1256 定稿逐字比對。照需求 3.5 在那一段補一句，測試裡釘住的那一段同步改成一樣的字，其他檢查不動_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2793 task-run-log-3 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2806 next-decision | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2826 article-image-source | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2886 spec-branch-fast | 不是，只是改同一個檔案。它改找規格分支的查詢與儲存介面，這一份改讀 CI | 不用等 |
| #2887 load-queue-late | 不是，只是改同一批檔案。它加佇列還沒定（`queue_check`），這一份加沒有東西可看（`nothing_to_see`） | 不用等 |
| #2918 merged-awaiting-ship | 不是，只是改同一批檔案。它加合併之後到哪（`Place.ship`），預覽加的是另外兩筆任務與另一筆等待紀錄 | 不用等 |
| #2936 pr-row | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
