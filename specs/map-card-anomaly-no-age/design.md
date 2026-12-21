# 技術設計 — map-card-anomaly-no-age

## 1. Overview

產線圖卡片（`src/web/map/MapCard.tsx`）頭一行，在 `place.state === "waiting"` 時畫等待時間那一格。異常框的 `place.since` 一律是 `null`，所以畫出「?」。改成：`place.box === "異常"` 時不畫那一格。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 異常框的卡片頭一行不畫等待時間 | 改 `ageShort`、`ageOf` |
| 其他框照舊 | 改 `place.ts` 的 `sinceOf`，也不補起點 |
| | 改抽屜、等待中清單、手機版待決定清單 |
| | 改排序 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 1. 異常框卡片不畫等待時間 | 只改 `MapCard.tsx` 一個條件，並補測試 |

只有一塊。

## 4. Architecture

不變。手機版的產線圖用同一個 `MapCard`，所以一起生效。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/map/MapCard.tsx` | 改。等待時間那一格的條件加上「不在異常框」 |
| `src/web/map/MapCard.test.tsx` | 改。補異常框與非異常框的測試 |

## 6. Components & Interfaces

### MapCard（Summary Only）

頭一行的等待時間那一格，條件由 `place?.state === "waiting"` 改成 `place?.state === "waiting" && place.box !== "異常"`。欄位來源：`place.box`、`place.state`、`place.since` 都是 `Task.place` 既有欄位，不新增。第二行以後不動。

## 7. Data Models

不變。

## 8. System Flows

畫面每次重畫時判一次條件，沒有新的輪詢、計時器或請求。成本不變，少畫一個元素。

## 9. Testing Strategy

- 單元測試：異常框、`state: "waiting"` 的卡片，頭一行沒有 `.mc-age`，整張卡片文字不含「?」；標題、關聯、標記還在。
- 單元測試：非異常框、等待中的卡片，照舊有 `.mc-age`。
- 不用請求預算測試：沒有新增反覆被叫的東西。

## 10. Integration & Migration Notes

單一 PR，沒有上線順序。

## 11. Open Questions / Risks

無。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 異常框不畫等待時間 | Boundary 1 / MapCard |
| 1.2 畫狀態圖示與任務編號 | Boundary 1 / MapCard（不動） |
| 1.3 整張卡片不出現「?」 | Boundary 1 / MapCard |
| 1.4 不在異常框照舊畫 | Boundary 1 / MapCard |
| 1.5 第二行以後不變 | Boundary 1 / MapCard（不動） |
