# 實作任務 — held-short-line

- [x] 1. 資料帶 cause
- [x] 1.1 等待紀錄與任務帶出 cause
  - `WaitingRecord` 加 `cause`，讀檔時只收字串，其他型別當作沒有
  - `WaitingNote` 加 `cause?: string`，`toWaitingNote` 照放
  - `toWaitingNote` 的理由上限由 80 字放寬到 300 字，超過加「…」；既有測試的上限一起改
  - `seed/dispatch-waiting.json`：801、802 的 held 補 `"cause": "mismatch"`，168 補 `"cause": "other"`
  - 可觀察完成狀態：測試看得到：紀錄有字串 `cause` 時任務的 `waiting_note.cause` 等於它；`cause` 是數字、空、沒有時，`waiting_note` 沒有 `cause` 這個欄位；一百五十字的理由原樣放進 `reason`；一批任務的 GitHub 請求次數與檔案讀取次數跟改之前一樣
  - _Requirements: 3.1, 3.2, 3.3, 2.1_
  - _Boundary: 資料帶 cause_

- [ ] 2. 第三行短句與提示
- [ ] 2.1 對字、判親自決定、滑鼠提示
  - `waitingLine` 依 `cause` 對 design 6.2 的表；`fac-needs-spec` 的 `held` 與 `spec-hold` 寫「規格有問題要你回答」；`verify-rerun` 寫「重跑驗證中」
  - 新增 `waitingTitle`，有第三行而且 `reason` 不是空字串才回 `reason`
  - `taskHandling` 加：`fac-needs-spec`、`held`、`spec-hold` 判親自
  - `HandlingNote` 多收 `title`，`noteText` 一併回它；`MapCard` 的 `title` 改用 `waitingTitle`；手機若另有渲染就改成同一個來源
  - 可觀察完成狀態：測試看得到：design 6.2 每一個 `cause` 都對到表上那一句；`held` 沒有 `cause` 或值不認得時是「派工停下來了，看留言」；改掉 `reason` 的句子，第三行不變；`spec-hold` 的任務在親自決定的筆數與清單分段裡，`verify-rerun` 的任務在自動；同一筆任務在產線圖卡片、待決定清單、決定頁、手機取到同一句；第三行有字而 `reason` 有內容時元件有 `title`，沒有 `reason` 時不帶 `title` 屬性
  - 驗證站證據：預覽裡 #801 與 #802 的第三行都是「兩次新版畫面不同，看差異」，滑鼠移上去 #802 看得到完整理由
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 2.4_
  - _Boundary: 第三行短句與提示_

## 跟別的規格重疊

`push-spec.sh` 若印出重疊的規格，照下面一列一列補。目前這一份檔案清單與 `waiting-reason-line`（已上線）改的是同一批檔案，加的不是同一個東西，不用等。
