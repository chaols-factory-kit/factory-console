# 技術設計 — task-goto-current

## 1. Overview

電腦版任務頁頂端現在有三樣東西：狀態標籤（`statusLine` 組出「驗證，第 2 輪，跑了 3 分鐘」）、`task-head-notice` 那一句（「還沒走到：X。先開 Y」）、頂端下面的 `Moved`（「已經到 X 了，去看」）。這一筆把狀態標籤換成「前往目前位置」按鈕，只在看的不是目前那一站時出現，並拿掉另外兩句。

只動前端。不碰資料、不碰授權、不新增請求。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 按鈕取代標籤；按鈕與 GitHub 圖示並排；看的就是目前那一站、或任務已關掉時不出現；兩句提示拿掉；網址指到走不到的站時照舊直接開現在那一站並補網址 |
| Non-Goals | 手機任務頁頂端（`MobileTaskHead`、`MobileTask`）。它是另一個畫面，requirements 的範圍只寫任務頁頂端，不動它。`Moved.tsx` 與 `statusLine` 因此留著給手機用 |
| Non-Goals | GitHub 圖示本身（#1954）、麵包屑（#1953）、左欄副標（#1957、#1958）、子任務標題（#1955，已關閉） |

## 3. Boundary Commitments

只有一塊：

| Boundary | 內容 |
|---|---|
| 頂端按鈕 | `ThreeColHead` 換按鈕、`TaskPage` 拿掉兩句提示與相關 state、樣式與測試跟著改 |

一塊就能獨立合併：它不依賴別的塊，合併後 CI 照綠。

## 4. Architecture

沿用 `specs/task-three-columns/` 的架構。「看的是哪一站」仍由網址決定（`selected`），「目前那一站」仍由 `stationStates` 與 `statusWaiting` 決定（`current`）。按鈕只是一個比較：`selectedStation !== current`。按下去的動作沿用 `select(current)`，即 `window.location.replace(stepHref(...))`。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/task/ThreeColHead.tsx` | 改。拿掉 `status`、`notice` 兩個 prop 與狀態按鈕、`task-head-notice` 段落；新增 `showGoto: boolean` 與 `onGoto`。按鈕放在 `three-col-head-line` 裡、GitHub 圖示前面。`statusLine` 留著匯出（手機在用） |
| `src/web/task/TaskPage.tsx` | 改。拿掉 `notice` state 與設它的 `useEffect`、拿掉 `seen`／`moved` 與 `Moved` 的渲染；算 `showGoto`；不再 import 用不到的 `Moved`、`stepLabel`、`STATION_META`（以實際用到為準） |
| `src/web/styles.css` | 改。`.three-col-head-status` 換成按鈕的樣式；`.task-head-notice` 不再有人用就刪（`.line-moved` 手機還在用，留著） |
| `src/web/task/TaskPage.test.tsx` | 改。原本查狀態標籤、`task-head-notice`、`已經到…去看` 的測試改成查按鈕與「沒有那兩句」 |

## 6. Components & Interfaces

### 頂端按鈕（Full Block）

`ThreeColHead` 新的 props：

| prop | 型別 | 來源 |
|---|---|---|
| `showGoto` | `boolean` | `TaskPageBody` 算：`task.place !== null && selectedStation !== current` |
| `onGoto` | `() => void` | `TaskPageBody` 傳 `() => select(current)` |

畫面欄位：

| 欄位 | 從哪來 |
|---|---|
| 按鈕字「前往目前位置」 | 寫死的字，不帶輪數與時間，不需要任何資料 |
| 是否顯示 | `showGoto`，由既有的 `task.place`、`selectedStation`、`current` 算 |
| GitHub 圖示 | 既有的 `repo` prop，不動 |

邊界條件：

| 情況 | 行為 |
|---|---|
| `task.place === null`（已關掉） | 不顯示 |
| `selectedStation === current`（含規格站內換文件頁籤） | 不顯示 |
| `selectedStation === null`（看的是沒有站的步驟） | 顯示，因為它不等於目前那一站 |
| 網址指到走不到的站 | `selected` 已經落回 `current`，所以不顯示；網址由既有的 `useEffect` 補成現在那一站 |
| 輪詢帶來新的目前那一站、廠主看別的站 | `selected` 由網址決定所以不動；`current` 變了所以按鈕出現。不需要 `seen` |
| 按鈕按下 | `select(current)`，換網址，不新增歷史 |

按鈕用既有的 Mantine `UnstyledButton`（沿用現在的狀態按鈕），`type="button"`、`data-part="goto-current"`。

站名之處照設計規範用圖示加站名：這個按鈕的字不含站名，不適用。

### 兩句提示（Summary Only）

整段拿掉。`TaskPageBody` 不再保存提示字串，也不再追蹤「上次看到的現在那一站」。

## 7. Data Models

沒有新資料、沒有新型別。

## 8. System Flows

| 情況 | 流程 |
|---|---|
| 看別的站 | 網址 `#/task/N/review`，目前是驗證 → `showGoto` 為真 → 按鈕在標題右邊那一行 |
| 按下 | `select(current)` → `window.location.replace(#/task/N/verify)` → 重新算 → `showGoto` 為假 → 按鈕消失 |
| 網址指到走不到的站 | `selected` 落回 `current` → 既有的補網址 `useEffect` 換成現在那一站；沒有提示句 |

這一塊不新增輪詢、計時器或路由。多久被叫一次：跟任務頁原本的重繪一樣；一次做多少事：一個字串比較。比拿掉的 `useEffect` 與 `useState` 更少。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 看別的站：有按鈕，字是「前往目前位置」，不含「第」「輪」「分鐘」 | `TaskPage.test.tsx` |
| 看的就是目前那一站：沒有按鈕 | 同上 |
| 已關掉的任務：沒有按鈕 | 同上 |
| 按下按鈕：網址變成目前那一站 | 同上 |
| 按鈕在 GitHub 圖示的同一行（同一個 `.three-col-head-line`） | 同上 |
| 網址指到走不到的站：網址補成現在的站，頁面沒有 `.task-head-notice`、沒有「還沒走到」那一句 | 同上，改寫原本 312 行附近的測試 |
| 輪詢帶來新的現在那一站：停在原本那一站、出按鈕、沒有「已經到」那一句 | 同上，改寫原本 449 行附近的測試 |
| 手機頂端不受影響 | 既有的 `MobileTaskHead.test.tsx` 照舊要綠 |

沒有輪詢或請求，不排請求預算測試。

## 10. Integration & Migration Notes

單塊，一次合併上線。沒有資料搬移。`Moved.tsx` 與 `statusLine` 不刪，因為手機還用；之後手機若要照辦是另一筆任務。

## 11. Open Questions / Risks

| | |
|---|---|
| 手機頂端還有「已經到 X 了，去看」與狀態那一行 | 這一筆不動。要不要照辦是廠主的決定，核准 requirements 時範圍只寫任務頁頂端 |
| `TaskPage.tsx`、`ThreeColHead.tsx` 同時被別的規格改 | #1955 已關閉，沒有並行的衝突；實作站開工前要從最新的預設分支起 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| R1.1 以按鈕取代標籤 | 頂端按鈕：`ThreeColHead` |
| R1.2 放在標題右邊那一行，與 GitHub 圖示並排 | 頂端按鈕：`three-col-head-line` |
| R1.3 看別的站時顯示 | 頂端按鈕：`showGoto` |
| R1.4 看目前那一站時不顯示 | 頂端按鈕：`showGoto` |
| R1.5 按下開啟目前那一站 | 頂端按鈕：`onGoto` → `select(current)` |
| R1.6 已關掉不顯示 | 頂端按鈕：`task.place !== null` |
| R1.7 不寫輪數與時間 | 頂端按鈕：寫死的字 |
| R2.1 拿掉「已經到 X 了，去看」 | 兩句提示：拿掉 `Moved` 的渲染與 `seen`／`moved` |
| R2.2 拿掉「還沒走到…先開 Y」 | 兩句提示：拿掉 `notice` |
| R2.3 網址指到走不到的站直接開現在那一站並補網址 | 頂端按鈕：既有的補網址 `useEffect` 不動 |
| R2.4 輪詢帶來新的站，停在原站並顯示按鈕 | 頂端按鈕：`selected` 由網址決定，`showGoto` 由 `current` 算 |
