# 實作任務 — task-goto-current

- [x] 1. 頂端按鈕
- [x] 1.1 頂端換成「前往目前位置」按鈕，拿掉兩句提示
  - `ThreeColHead` 拿掉 `status`、`notice` 兩個 prop 與狀態按鈕、提示段落；新增 `showGoto`、`onGoto`；按鈕放在 `three-col-head-line`、GitHub 圖示前面，字寫死「前往目前位置」
  - `TaskPage` 的 `TaskPageBody` 拿掉 `notice` state 與設它的 `useEffect`、`seen`／`moved` 與 `Moved` 的渲染；算 `showGoto = task.place !== null && selectedStation !== current`；`onGoto` 傳 `() => select(current)`
  - 補網址的 `useEffect` 不動
  - `statusLine` 與 `Moved.tsx` 不刪、不改（手機頂端在用）
  - `styles.css` 把 `.three-col-head-status` 換成按鈕樣式；沒人用的 `.task-head-notice` 刪掉，`.line-moved` 留著
  - `TaskPage.test.tsx` 改寫原本查狀態標籤、`.task-head-notice`、「已經到…去看」的測試，並補下面的完成狀態
  - 可觀察完成狀態：
    - 看別的站時，頂端有一個字是「前往目前位置」的按鈕，字裡沒有「第」「輪」「分鐘」，而且跟 GitHub 圖示在同一個 `.three-col-head-line` 裡
    - 看的就是目前那一站、或任務已關掉（`place` 為 `null`）時，頂端沒有該按鈕
    - 按下按鈕後網址變成目前那一站（`#/task/<N>/<站>`），按鈕消失
    - 網址指到走不到的站時，網址補成現在那一站，頁面上沒有 `.task-head-notice`，也沒有含「還沒走到」的句子
    - 輪詢帶來新的目前那一站、而廠主看別的站時，仍停在原本那一站、出現按鈕，頁面上沒有含「已經到」「去看」的句子
    - `MobileTaskHead.test.tsx` 不改也維持綠
  - 驗證站證據：錄到頂端「看別的站有按鈕、按下回到目前那一站、按鈕消失」
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4_
  - _Boundary: 頂端按鈕_

## 跟別的規格重疊

沒有並行中的規格改同一個檔案。#1955（`subtask-title-parent`）已關閉，已在預設分支上。
