# 設計文件 — tip-count-direction

## 1. Overview

名詞提示底下的倒數條，現在用 CSS 動畫從滿縮到空。這一筆把動畫方向反過來：從空長到滿。只改樣式與測試，不改計時邏輯。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 條從左邊空的開始、六秒長滿；換則回到空；停住停在當下位置；減少動態不播動畫 |
| Non-Goals | 六秒長度、一秒緩衝、停住的外框與圖示、顏色粗細位置、別處的進度條。理由見 requirements 的「不包含」 |

## 3. Boundary Commitments

只有一塊：**倒數條方向**。樣式改一個動畫、補測試，一起合併才能讓 CI 保持綠，不再拆。

## 4. Architecture

計時由 `Tip.tsx` 的 `setTimeout` 負責（六秒換則、一秒緩衝）。條是純 CSS：`<i key={i}>` 每換一則就重新掛上，動畫從頭開始。停住用 `animation-play-state: paused`。

所以「長滿」與「換則」同時發生，靠的是動畫長度與計時器都用 `TIP_MS`。這一點不變。

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/styles.css` | `.loading-screen .tip .count > i` 起始 `transform: scaleX(0)`；`@keyframes tip-count` 改成 0 → 1 |
| `src/web/load/loadingStyles.test.ts` | 加條的方向測試 |

`Tip.tsx` 不改：`key={i}` 與 `animationDuration` 已經符合。

## 6. Components & Interfaces

**倒數條方向**（Summary Only）：

- 基底樣式 `transform-origin: left` 保持，起始 `scaleX(0)`，動畫 `forwards`，結束 `scaleX(1)`。
- 停住與緩衝的規則不動：`animation-play-state: paused` 讓條停在當下。
- 減少動態：規則不動，`animation: none`，條停在基底的空狀態。換則照常（那是計時器）。
- 這一塊沒有新欄位，不碰資料。

## 7. Data Models

無。

## 8. System Flows

一則出現 → `<i>` 掛上，動畫從 0 開始 → 六秒後計時器 `tick`，`i` 加一，`<i>` 以新 key 重掛，回到 0。停住 → 動畫暫停；放開後一秒緩衝再 `tick`。

頻率：條由 CSS 驅動，不觸發 React 重繪或請求。計時器每六秒一次，一次只 dispatch 一個動作，成本沒有變。

## 9. Testing Strategy

- 樣式測試：讀 `styles.css`，驗 `@keyframes tip-count` 的 `from` 是 `scaleX(0)`、`to` 是 `scaleX(1)`；`.count > i` 起始是 `scaleX(0)`。
- 既有測試（減少動態 `animation: none`、停住 `paused`）照舊要過。
- 沒有新的輪詢或請求，不排請求預算測試。

## 10. Integration & Migration Notes

單一 PR，無遷移。`specs/console-loading-lazy/` 不動。

## 11. Open Questions / Risks

- 減少動態時，條原本停在滿的，現在停在空的。requirements 只說「不播動畫」，視為可接受；猜錯了只要改一行起始值。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2051 mobile-station-drawer | 不是，只是改同一個檔案 `src/web/styles.css`。它改手機抽屜，這一筆改 `tip-count` 動畫，沒有共用的名字或值 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 出現時從空開始 | 倒數條方向（起始 `scaleX(0)`） |
| R1.2 六秒左往右長滿 | 倒數條方向（keyframes 0 → 1，`TIP_MS`） |
| R1.3 長滿換下一則 | 倒數條方向＋既有計時器 |
| R1.4 換則回到空 | 倒數條方向（`key={i}` 重掛） |
| R1.5 長滿與換則同為六秒 | 倒數條方向（同用 `TIP_MS`） |
| R2.1 停住停在當下位置 | 倒數條方向（既有 `paused`） |
| R2.2 放開緩衝後換則、從空開始 | 倒數條方向＋既有計時器 |
| R2.3 緩衝中停在當下 | 倒數條方向（既有 `grace` 規則） |
| R2.4 減少動態不播動畫 | 倒數條方向（既有 `animation: none`） |
