# 實作任務 — update-log-filter-fix

- [ ] 1. 篩選與縮圖版面
- [ ] 1.1 選單開收改由篩選列管
  - `Menu` 拿掉內部的 `open` 狀態，改收 `open` 與 `onOpenChange`
  - 篩選列加 `openMenu` 狀態，預設 `null`；開一個就收另一個，再點同一個收起
  - 兩個 `Menu` 包進一個 `.ul-seg` 群組元素；展示版只剩「類型」一個鈕
  - 可觀察完成狀態：測試裡點「類型」再點「證據」，畫面上只剩一個選單，兩個鈕的 `aria-expanded` 一真一假；再點同一個鈕全收；開收前後篩選與網址 hash 不變
  - _Requirements: 2.2, 2.3, 2.4, 2.5_
  - _Boundary: 篩選與縮圖版面_
- [ ] 1.2 兩鈕連接與選單寬度
  - `.ul-seg` 裡兩個 `.ul-ctl` 中間無間隔、邊框合一，只有最外側圓角
  - `.ul-pop` 寬度跟著最長選項（`max-content`），選項不斷行，`overflow-wrap: normal` 蓋掉手機的 `anywhere`；數字與文字之間至少 16px
  - 手機：選單最大寬度為螢幕寬減兩側留白，對群組左邊對齊
  - 可觀察完成狀態：測試讀 `updatelog.css`，看得到 `.ul-seg` 的相接規則與 `.ul-pop` 的 `max-content`、`overflow-wrap: normal`、`max-width` 宣告；展示版測試確認群組裡只有「類型」一個鈕
  - 驗證站證據：390 與 1440 寬各錄一段，兩鈕相連、選單字在同一行、數字不壓字、選單不超出螢幕、一次只開一個
  - _Requirements: 2.1, 3.1, 3.2, 3.3, 3.4_
  - _Boundary: 篩選與縮圖版面_
- [ ] 1.3 「+N」置中
  - `.ul-thumb.more` 用置中排版（`display: flex`、上下左右置中），不補邊距；小事列沿用同一條規則
  - 可觀察完成狀態：測試讀 `updatelog.css`，看得到 `.ul-thumb.more` 的置中宣告，且 `.ul-row.minor .ul-thumb.more` 沒有覆蓋它
  - 驗證站證據：一般列與小事列、一位數到三位數的「+N」各截一張，文字在格子正中
  - _Requirements: 1.1, 1.2, 1.3, 1.4_
  - _Boundary: 篩選與縮圖版面_

## 跟別的規格重疊

沒有被列出重疊的規格。
