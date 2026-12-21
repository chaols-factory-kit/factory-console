# 實作任務 — mobile-diff-gate

- [x] 1. 讀 diff 的共用零件
- [x] 1.1 解析 diff
  - 新增 `src/web/mobile/diffFiles.ts`：`parseDiff(text)`，輸出 `DiffFile[]`（`path`、`lines`、`readable`）
  - 可觀察完成狀態：測試涵蓋一般修改、新增、刪除、只改名、二進位、只改權限、`+++`／`---` 為 `meta`、空字串回空陣列、含 `<script>` 的行原樣保留、CRLF；沒有任何 `diff --git` 時回空陣列
  - _Requirements: 1.2, 1.5, 1.6_
  - _Boundary: 讀 diff 的共用零件_
- [x] 1.2 讀過記號與讀取
  - 新增 `src/web/mobile/useDiffReads.ts`：每個開著的 PR 只請求一次 `GET /api/pulls/:n/diff`，記號鍵 `mdg:<PR>:<head sha>:<路徑>` 存 `sessionStorage`；只有 `toggle(單一路徑)`；回傳 `unreadTotal` 與 `ready`
  - 可觀察完成狀態：測試看得到每個 PR 進畫面只請求一次、任務重讀不重打、同 sha 重掛載保留記號、sha 變了全部未讀且 `ready` 為假、`sessionStorage` 丟例外時不報錯也不放行、0 個檔案時 `ready` 為真、任一 PR 讀不到時 `ready` 為假、介面上沒有收陣列的函式、鍵與值不含 token 字樣
  - _Requirements: 1.4, 1.8, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_
  - _Boundary: 讀 diff 的共用零件_
- [x] 1.3 讀 diff 畫面
  - 新增 `src/web/mobile/MobileDiffReader.tsx` 與 `mobile.css` 的讀 diff 樣式區段
  - 可觀察完成狀態：測試看得到預設全收起、展開才有行、新增刪除有 `+`／`−`、惡意字串顯示成文字而沒有 HTML 節點、沒有文字內容的檔案寫「這個檔案沒有可讀的文字」且可標記、讀失敗寫原因與連到 GitHub 的連結而不是空狀態、0 個檔案寫「沒有改動的檔案」、列與按鈕 `min-height` 不低於 48px
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.7, 1.8_
  - _Boundary: 讀 diff 的共用零件_
- [x] 1.4 判斷函式改名與說明換字
  - `gateRules.ts` 的 `handsOffToDesktop` 改名 `needsDiffRead`、新增 `needsAck`；`MobileGateHead.tsx` 說明換成要讀完才能放行，保留連結，拿掉「回電腦做」；`MobileReview.tsx`、`MobileVerify.tsx` 只換名字
  - 可觀察完成狀態：`needsDiffRead`、`needsAck` 各格真假表測試通過（格是 null 與 `major` 為真）；`needsAccountable` 既有測試不改且通過；畫面頂端沒有「回電腦做」字樣；`npm test` 與型別檢查全綠
  - _Requirements: 2.7, 2.8_
  - _Boundary: 讀 diff 的共用零件_

- [ ] 2. 審查畫面接上
- [ ] 2.1 「看過了」改成讀完才可按
  - `MobileReview.tsx`：`needsDiffRead` 為真時用 `MobileDiffReader` 取代 `ChangedFiles`；「看過了」在 `ready` 為真才可按，否則停用並寫「還有 N 個檔案沒讀」；`stale` 再加 `headChanged`
  - 可觀察完成狀態：`major` 與沒分級的審查畫面，未讀完時「看過了」停用並寫「還有 N 個檔案沒讀」，讀完可按且 body 帶 `seen`、只一個 POST；沒分級寫「還沒分級」；新 commit 時不送並寫畫面已過期；評論與退回在沒讀完時照常；`normal`、`notice`、`important` 不出現讀 diff；兩個畫面閒置 60 秒 `/diff` 每個 PR 只一次、POST 零次
  - _Requirements: 2.1, 2.3, 2.4, 2.8, 2.9, 3.7, 4.1, 4.3_
  - _Boundary: 審查畫面接上_
  - 驗證站證據：手機寬度下 `major` 審查畫面讀完每個檔案後按「看過了」；沒讀完時停用的樣子；PR 有新 commit 的樣子；檔案數 0 與 40

- [x] 3. 驗證畫面接上
- [x] 3.1 「合併 PR」改成讀完才可按，並要「我認帳」
  - `MobileVerify.tsx`：「合併 PR」在不需讀 diff，或該 PR 讀完且沒有 `headChanged` 時才可按，停用時寫「還有 N 個檔案沒讀」；確認區的「我認帳」改呼叫 `needsAck`
  - 可觀察完成狀態：`major` 與沒分級的驗證畫面，「合併 PR」停用到讀完；讀完後仍要有證據、CI 不是失敗、已有審查標籤；確認區要勾「我認帳」才能按「確定合併」，送出恰一次；`important` 同樣要勾，`normal`、`notice` 不勾；兩個 PR 各自的 diff 各自擋
  - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.8, 4.1, 4.2, 4.3_
  - _Boundary: 驗證畫面接上_
  - 驗證站證據：手機寬度下 `major` 驗證畫面讀完、勾「我認帳」、確認合併；沒讀完時停用的樣子

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2167（`specs/answer-choice-controls/`） | 不是，只是同改 `src/web/mobile/mobile.css`，各加自己的樣式區段 | 不用等 |
| #2175、#2174 | 不是，檔案清單不含這一筆的檔案 | 不用等 |
