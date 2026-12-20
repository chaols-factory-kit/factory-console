# 實作任務 — mobile-task-go-decide

- [ ] 1. A. 去決定按鈕
- [ ] 1.1 手機任務頁頂端放「去決定」連結
  - 在 `MobileTaskHead.tsx` 多收 `specs: SpecRef[]`，在 `m-task-head-line` 之下畫 `<a>`：主字「去決定」，小字 `kindText(r)`，`href` 是 `resolve(task, specs).href`
  - 顯示條件：`task.state !== "closed"`、`task.line.waiting.length > 0`、`resolve` 的 `kind` 不是 `other`；三個都成立才畫
  - 在 `MobileTask.tsx` 把 `specs` 傳給 `MobileTaskHead`
  - 在 `mobile.css` 加樣式：整條寬度、`min-height: 44px`、既有紫色主按鈕、小字折行
  - 不動步驟內容底下原有的連結、不動 `MobileHome.tsx`
  - 可觀察完成狀態：測試看得到，審查、驗證、規格、分辨站提問、待裁決各一筆任務，頂端連結字是「去決定」，`href` 依序是 `#/m/review/<n>`、`#/m/verify/<n>`、`#/m/spec/<名稱>`、`#/m/answer/<n>`、`#/m/answer/<n>`；同一筆任務在 `MobileHome` 卡片上的 `href` 與它相同，同時有好幾條在等也只有一個；`line.waiting` 為空、已關閉、`resolve` 回 `other` 時頁內沒有「去決定」；步驟列換到別的站後連結還在且 `href` 不變；等你決定那一站內容底下原有的連結還在；它是 `<a>` 不是 `button`，點它之後 `fetch` 零次；`mobile.css` 讀得到 `min-height: 44px`；進頁並推進偽造計時器 60 秒，這一塊造成的 `fetch` 為零次；桌面既有測試不改且仍綠
  - 驗證站證據：視窗 390×844，審查、規格、提問、待裁決各一張有按鈕的畫面，加沒有在等、很長的標題、選著別的站；量按鈕高度不低於 44 像素
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4_
  - _Boundary: A. 去決定按鈕_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2175 | 不是，只是改同一個檔案 `mobile.css` | 不用等 |
| #2176 | 不是，只是改同一個檔案 `mobile.css` | 不用等 |
