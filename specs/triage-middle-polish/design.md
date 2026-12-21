# 技術設計 — triage-middle-polish

## 1. Overview

把分辨站中欄的樣式與動作清單改成跟 `docs/design/triage-middle-states/triage.html` 一樣。只動前端的樣式與一個清單元件，不動資料、不動 API、不動各情境的文字與出現條件。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 按鈕固定寬 `9em`、靠左並排 | 左欄、右欄、其他站的中欄 |
| `Chip` 改行內、圖示 `1em` 對齊底線 | 通知列 `BellRow` 自己的 `Chip` |
| 動作清單改成每列一條線、種類與內容兩欄、大標 `h2` | 時間欄（動作紀錄沒有時間，廠主選 A） |
| 正在跑那一句淡色字 | 重新派工的行為 |

## 3. Boundary Commitments

**只有一塊：A. 分辨站中欄照稿。** 三處樣式與一個清單元件都在同一個畫面、同一份 `styles.css`，拆開會互相改同一段 CSS。

## 4. Architecture

純前端。`Chip` 只有 `Triage.tsx` 用（`BellRow.tsx` 有自己的區域函式 `Chip`，不是同一個），所以直接改 `.chip` 不會動到別頁。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/task/Chip.tsx` | 圖示改 `1em`，不再傳 `size={12}` |
| `src/web/styles.css` | 改 `.chip`、`.triage-buttons`；`.triage-call` 換成清單的樣式；加淡色字 |
| `src/web/task/stations/Triage.tsx` | `Calls` 改成清單；大標改 `h2`；正在跑那一句加淡色類別 |
| `src/web/task/Chip.test.tsx` | 樣式斷言改成新規則 |
| `src/web/task/stations.test.tsx` | 動作清單斷言改成新結構 |

## 6. Components & Interfaces

### 6.1 A. 分辨站中欄照稿（Summary Only）

**按鈕。** `.triage-buttons` 加 `flex-wrap: wrap`，按鈕改 `width: 9em`、`min-height: 44px`、`flex: none`。主要實心、其他框線沿用 Mantine 的 `variant`，不改 `TriageButtons.tsx`。

**標籤。** `.chip` 改 `display: inline`、`padding: 1px 6px 1px 5px`、`margin: 0 2px`、`white-space: nowrap`、`box-decoration-break: clone`，拿掉 `vertical-align: middle`。圖示 `1em`、`vertical-align: -.125em`、右邊隔 3px。`.chip-text` 的 `overflow` 與 `inline-flex` 規則拿掉，不然它又變成區塊。

**清單。** `Calls` 輸出 `<h2>` 加 `<ul>`，一個呼叫一個 `<li>`，兩欄：種類、內容。

| 欄位 | 從哪來 |
|---|---|
| 種類 | `RunCall.name`（既有，`src/shared/run-record.ts`）。對照：讀檔→「讀」、指令→「指令」、寫檔→「寫」，其他照工具名。對照表放 `Triage.tsx` 內，工具名以 `RunCall.name` 實際出現的值為準，實作時對 `src/shared/run-record.ts` 與測試資料核一次 |
| 內容 | `RunCall.input`（既有）。空字串時只畫種類欄，內容欄留空 |
| 失敗標紅 | `RunCall.status === "failed"`（既有 `CallStatus`），沿用 `data-status` |

**淡色字。** 正在跑那一句 `<p data-part="scene-text">` 加 `className="dim"`，色用既有的淡色變數。「每幾秒更新一次」那句畫面稿有，但需求沒要，不做。

深度：全部 Summary Only，沒有碰資料或授權。

## 7. Data Models

沒有變。

## 8. System Flows

不新增輪詢與請求。清單從已經讀到的 `record.steps` 取最後 `RECENT_CALLS`（5）筆，跟現在一樣。多久被叫一次：跟現在的畫面更新同頻；一次做多少事：切 5 筆、畫 5 列。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 按鈕 `9em`、不 `flex: 1` | 讀 `styles.css` 規則的測試，同 `Chip.test.tsx` 現有寫法 |
| 標籤是行內、圖示 `1em`、沒有 `vertical-align: middle` | 同上 |
| 清單結構：`h2`、每呼叫一個 `li`、兩欄、失敗那列有 `data-status="failed"`、沒有時間欄 | `stations.test.tsx` 渲染後查 DOM |
| 種類對照 | 渲染測試，三種工具名與一個其他名 |
| 通知列標籤不變 | 既有的 `BellRow` 測試維持綠 |
| 驗證：沒有真瀏覽器看得到的行高對齊 | 驗證站證據：分辨站各情境的畫面，標籤與旁邊的字基線對齊 |

## 10. Integration & Migration Notes

一個 PR 一塊，沒有順序問題，合併後 CI 維持綠。

## 11. Open Questions / Risks

- 動作紀錄的工具名實際有哪些值，要實作時核對。不在對照表的照原名顯示，不會壞。
- 標籤改行內之後，在窄欄換行的樣子靠 `box-decoration-break: clone` 處理，驗證站要看一次。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1 第 1～4 條 | A（按鈕） |
| Requirement 2 第 1～5 條 | A（標籤） |
| Requirement 2 第 6 條 | A（不動 `BellRow.tsx`） |
| Requirement 3 第 1～4 條 | A（清單） |
| Requirement 3 第 5 條 | A（清單不畫時間） |
| Requirement 4 第 1 條 | A（淡色字） |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2288 | 不是，只是改同一個檔案。它改 `Running` 與 `stations.test.tsx` 讓正在跑那一格放整份紀錄，沒有新增跟這一份同名同值的東西 | 不用等。`Calls` 還用在「失敗前最後的動作」與它退回的「最近的動作」，這一份改的是 `Calls` 本身；合併時兩邊各自解自己那一段衝突 |
