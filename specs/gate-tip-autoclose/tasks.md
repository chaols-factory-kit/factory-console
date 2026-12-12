# 實作任務 — gate-tip-autoclose

- [x] 1. 內距
- [x] 1.1 `.gate-tip-rows` 加內距
  - `src/web/styles.css` 加 `.gate-tip-rows` 規則，左右 16px、上下 4px，與標題列對齊；`BellRow` 自帶內距疊加時調整數值
  - 可觀察完成狀態：`styles.css` 含 `.gate-tip-rows` 規則且有四邊 `padding`，左右為 16px；測試讀 `styles.css` 文字斷言這一條；亮暗主題沒有各自覆寫它
  - _Requirements: 1.1, 1.2, 1.3_
  - _Boundary: 內距_
  - 驗證站證據：預覽裡提示的通知列左緣與標題文字左緣對齊

- [x] 2. 自動關閉
- [x] 2.1 停留狀態與計時
  - `GateTip.tsx` 加 `hover`、`focusIn` 狀態與 `.gate-tip` 上的事件；`onBlur` 看 `relatedTarget` 是否仍在提示內
  - 一個 effect 設關閉計時：第一次 5000ms，游標或焦點離開之後 1000ms；到期呼叫 `setDismissed(toast)`；`toast` 換批時重設狀態與秒數
  - 可觀察完成狀態：假計時器測試下，4999ms 還在、5000ms 關；游標在上面 10 秒仍在、移出 1000ms 關；焦點在提示內按鈕 10 秒仍在、失焦 1000ms 關；移出 500ms 又移入不關；換批從 5 秒重算
  - 可觀察完成狀態：自己關閉時 `feed.mark` 沒被呼叫、沒有新請求，`feed.latest` 整段只呼叫一次；按叉立刻關
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 5.1, 5.2, 5.3_
  - _Boundary: 自動關閉_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1094 | 不是，只是改同一個檔案 | 不用等 |
| #1095 | 不是，只是改同一個檔案 | 不用等 |
