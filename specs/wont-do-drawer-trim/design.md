# 技術設計 — wont-do-drawer-trim

## 1. Overview

「不處理」抽屜每一筆卡片下面的 `WontDoActions`（理由、輸入欄、「關掉」、「送回分辨」）整塊拿掉，抽屜每一站都只畫 `StationCard`。決定頁（`src/web/detail/Now.tsx` 的「目前」區塊）照留，補測試。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 抽屜不再 import、不再畫 `WontDoActions` | 改 `Now.tsx` 或 `WontDo.tsx` 的行為 |
| 抽屜的「不處理」站與其他站畫法一致 | 改動作路由 `src/server/routes/actions.ts` |
| 決定頁畫「關掉」「送回分辨」與理由有測試守著 | 改 `specs/wont-do-box/` |
| 拿掉抽屜裡包卡片的 `station-card-wrap` | 卡片點下去到哪裡（#1215） |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 抽屜拿掉動作 | `StationDrawer.tsx` 與它的測試。`station-card-wrap` 只是 className，樣式檔裡沒有規則，不用清 |

只有一塊。決定頁的測試已在 `Now.wontdo.test.tsx`，併進同一塊，一起合併。

## 4. Architecture

純前端的畫面刪減。不碰資料、不碰授權、不碰路由。`WontDoActions` 只剩 `Now.tsx` 一個使用者。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/map/StationDrawer.tsx` | `DrawerList` 不再分「不處理」；移除 `WontDoActions` 的 import |
| `src/web/map/StationDrawer.test.tsx` | 「不處理」那一條測試改成：沒有「關掉」「送回分辨」「理由」、沒有輸入欄；0 筆顯示「這一站現在沒有任務」 |
| `src/web/detail/Now.wontdo.test.tsx` | 補：唯一狀態標籤是 `fac-wont-do` 才有兩顆按鈕；任務已關閉或同時帶別的狀態標籤時沒有；兩顆按鈕各打原本的動作路由 |

## 6. Components & Interfaces

### 抽屜拿掉動作（Summary Only）

`DrawerList` 的 `tasks.map` 對每個站都回 `<StationCard key task now view />`。`name` 參數若不再用到就移除。每一個欄位都是 `StationCard` 既有的，不新增資料來源。

### 決定頁（Summary Only，不改 code）

`Now.tsx` 的 `box === "不處理"` 分支維持 `<Sentence/>` 加 `<WontDoActions/>`。理由取自 `task.line.stations` 的分辨留言，既有。

## 7. Data Models

無變動。

## 8. System Flows

廠主在抽屜點卡片到決定頁，在那裡按「關掉」或「送回分辨」，打的是拿掉之前同一條動作路由。抽屜不輪詢、不新增請求：這一塊只減少渲染，請求數不變。

## 9. Testing Strategy

| 驗什麼 | 在哪 |
|---|---|
| 抽屜每一站沒有「關掉」「送回分辨」、輸入欄、理由 | `StationDrawer.test.tsx` |
| 0 筆顯示「這一站現在沒有任務」 | `StationDrawer.test.tsx` |
| 決定頁的按鈕與理由、條件 | `Now.wontdo.test.tsx` |
| 動作路由不變 | 既有 `actions.test.tsx`、`routes.actions.test.ts` 不動，仍須綠 |

## 10. Integration & Migration Notes

單一 PR，沒有順序問題。不改合約、不改初始資料。

## 11. Open Questions / Risks

無。理由不留是照建議走的一題（requirements 已寫），猜錯只要在卡片下加回一行唯讀理由。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案。#1215 改 `StationCard` 的 `href`，這一份只改 `DrawerList` 的「不處理」分支與 import | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1.1 | 抽屜拿掉動作 |
| Requirement 1.2 | 抽屜拿掉動作（`WontDoActions` 只剩 `Now.tsx`） |
| Requirement 1.3 | 抽屜拿掉動作（既有空狀態，測試守著） |
| Requirement 2.1 | 抽屜拿掉動作（`Now.wontdo.test.tsx`） |
| Requirement 2.2 | 抽屜拿掉動作（`Now.wontdo.test.tsx`） |
| Requirement 2.3 | 抽屜拿掉動作（`Now.wontdo.test.tsx`，路由既有測試） |
