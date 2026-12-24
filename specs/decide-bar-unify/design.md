# 技術設計 — decide-bar-unify

## 1. Overview

只改外觀。兩件事：核准列的分隔線收成一條並碰到中欄的框；規格、審查、驗證三站的決定按鈕改成跟待裁決頁「送出回答」一樣大（高 44px、寬至少 9em、間距 8px）。送出的路徑與內容不動。畫面照 `docs/design/decide-bar/`（必須遵循）。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 規格頁一條線、碰到框；`.action-dock` 在規格關卡不再畫線；待裁決、待補充的線碰到框；四站按鈕同大小；手機版核准列按鈕 44px、不超出畫面 |
| Non-Goals | 按鈕滑上去的顏色（#2658）；審查、驗證加線；改按鈕文字或送出動作；改 `ActionButton` 的顏色 |

## 3. Boundary Commitments

| Boundary | 內容 | 深度 |
|---|---|---|
| A. 按鈕大小 | `ActionButton` 加一個選用屬性，讓決定按鈕套統一大小；規格、審查、驗證的決定按鈕與「送出退回」套用 | Full Block |
| B. 規格頁的線 | `.spec-bar` 收成一條線、碰到中欄的框；空的 `.action-dock` 不畫線 | Full Block |
| C. 待裁決、待補充的線 | `.answer-bar` 與等決定的 `.action-dock` 的線碰到框；若 #2653 已拿掉線，照 `docs/design/task-decide/` | Summary Only |
| D. 手機版核准列 | `.m-shell .spec-bar` 的按鈕 44px、不超出畫面 | Summary Only |

## 4. Architecture

純 CSS 加一個 props。不新增路由、不碰資料、不碰授權。

```mermaid
flowchart LR
  AB[ActionButton decide] --> SB[SpecBar]
  AB --> RV[Reviewed / DockStepBack]
  AB --> MG[Merge]
  SB --> CSS[styles.css]
  CSS --> MOB[mobile.css]
```

| 節點 | 說明 |
|---|---|
| ActionButton decide | 共用按鈕，新增選用屬性 |
| SpecBar | 規格核准列 |
| Reviewed / DockStepBack | 審查的看過了與退回，也用在驗證的退回 |
| Merge | 驗證的合併 |
| styles.css | 桌面樣式 |
| mobile.css | 手機覆蓋 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/web/feedback/ActionButton.tsx` | 加選用屬性 `decide` | A |
| `src/web/feedback/ActionButton.module.css` | 加 `.decide`：`min-height: 44px; min-width: 9em` | A |
| `src/web/task/stations/SpecBar.tsx` | 按鈕列改成跟 `.triage-buttons` 同間距，三顆按鈕帶 `decide` | A、B |
| `src/web/decide/Reviewed.tsx` | 按鈕帶 `decide` | A |
| `src/web/task/ActionDock.tsx` | `DockStepBack` 按鈕帶 `decide`；規格關卡不畫空容器的線 | A、B、C |
| `src/web/actions/Merge.tsx` | 按鈕帶 `decide` | A |
| `src/web/styles.css` | `.spec-bar`、`.action-dock`、`.answer-bar` 的線；審查、驗證按鈕列的間距 | B、C |
| `src/web/mobile/mobile.css` | `.m-shell .spec-bar` 的按鈕與寬度 | D |
| `src/web/task/Chip.test.tsx`、`gatePanels.test.tsx`、`MobileSpec.test.tsx` | 跟著改現有的 CSS 規則斷言 | A–D |

## 6. Components & Interfaces

### A. 按鈕大小（Full Block）

- `ActionButton` 新增 `decide?: boolean`，預設 `false`。為 `true` 時 className 多帶 `css.decide`。其他屬性、狀態、顏色不動。
- `.decide`：`min-height: 44px`、`min-width: 9em`、`flex: none`。字比 9em 長就自然變寬，高度不變。
- 套用處：SpecBar 的「核准」「退回」「送出退回」；`Reviewed` 的「看過了」；`DockStepBack` 的「退回」；`Merge` 的「合併」。
- 按鈕列間距統一 8px：SpecBar 的 `Group gap="xs"` 改成 8px；審查、驗證的 `.review-decide`、`.verify-decide` 改成 `display: flex; flex-wrap: wrap; gap: 8px`。
- `.triage-buttons > button` 的規則維持原樣（9em、44px），不動「送出回答」。

畫面欄位來源：按鈕是文字標籤，沒有新欄位。

邊界條件：`disabled`、`sent`、`locked` 狀態不改大小。

### B. 規格頁的線（Full Block）

現況：`.spec-bar` 放在 `.stepper-step` 裡（`padding-left: 40px`），所以它的 `border-top` 從縮排處開始；`.action-dock` 另有自己的 2px 線。

- `.spec-bar` 的線改 1px，用負的左右外距抵銷步驟的縮排與中欄框的內距，讓線碰到框。內容的左緣用 padding 補回，按鈕與標題對齊內文。實際數字實作時量，不寫死在規格。
- 貼底時（`position: sticky; bottom: 0`）背景維持不透明的 `--mantine-color-body`，`z-index` 維持，確保不透出後面的內文。
- 規格關卡的 `ActionDock` 的 `body` 是 `null`：此時 `.action-dock` 不畫線（沒有內容就不畫容器，或容器沒有邊線）。審查、驗證、待補充、待裁決的 `.action-dock` 不受影響。
- 沒有等核准的規格（`SpecBar` 回 `null`）：不畫線。

### C. 待裁決、待補充的線（Summary Only）

`.answer-bar` 與等決定的 `.action-dock[data-flow="true"]` 的 `border-top` 左右碰到框，粗細跟 B 一樣。**實作時先看 #2653 合併後的樣子**：那條線已經不在，就照 `docs/design/task-decide/`，不加回來，驗收條件 Requirement 1 第 6 條。

### D. 手機版核准列（Summary Only）

`.m-shell .spec-bar` 是 `position: fixed; left: 0; right: 0`，本來就貼滿寬。要確認按鈕列換行後不超出畫面（`max-height: 50vh` 還在）、按鈕高 44px。`.m-doc` 底部留白（140px）若不夠就加大。

## 7. Data Models

沒有。

## 8. System Flows

沒有新請求，也沒有輪詢或計時器。按鈕送出的路徑不變。多久被叫一次：不適用。一次做多少事：不適用。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 按鈕帶 `decide` | 元件測試：規格、審查、驗證的決定按鈕有那個 class；「送出退回」也有 |
| 一條線 | 讀 `styles.css` 的規則斷言：`.spec-bar` 的 `border-top` 1px、左右負外距；規格關卡 `.action-dock` 沒有線 |
| 審查、驗證沒有線 | 斷言 `.review-decide`、`.verify-decide` 沒有 `border-top` |
| 貼底不透出 | 斷言 `.spec-bar` 的 `position: sticky`、`bottom: 0`、`background` 不透明 |
| 手機版 | 斷言 `.m-shell .spec-bar` 規則與按鈕高度 |
| 現有測試 | `Chip.test.tsx` 讀 `.triage-buttons > button` 規則、`gatePanels.test.tsx` 與 `MobileSpec.test.tsx` 讀 `.spec-bar` 規則，一併更新 |

CSS 在 jsdom 量不到真正的像素，像素由驗證站在預覽裡錄。

## 10. Integration & Migration Notes

#2653 已合併（`e70da9d`）。順序：A 先（其他都用它），B、C、D 之後。沒有資料遷移。

## 11. Open Questions / Risks

- 負外距抵銷的數字跟中欄框的內距綁在一起。框的內距改了這條線會再斷。實作時用一個 CSS 變數放那個內距，兩邊共用。
- 審查、驗證的按鈕可能出現在 `.action-dock`（右欄或底部）與 `ReviewButtons`／`VerifyButtons`（步驟內）兩處，兩處都要一樣大。因為 `decide` 屬性在元件上，兩處自然一樣。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| Requirement 1 第 1 條 | B |
| Requirement 1 第 2 條 | B |
| Requirement 1 第 3 條 | A（審查、驗證列不加線，只改間距） |
| Requirement 1 第 4 條 | C |
| Requirement 1 第 5 條 | B |
| Requirement 1 第 6 條 | C |
| Requirement 2 第 1 條 | A |
| Requirement 2 第 2 條 | A |
| Requirement 2 第 3 條 | A |
| Requirement 2 第 4 條 | A |
| Requirement 2 第 5 條 | A |
| Requirement 3 第 1 條 | D |
| Requirement 3 第 2 條 | D |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2670 | 不是，只是改同一個檔案（`src/web/styles.css`）。它加的是燈箱按鈕，這一筆改的是決定按鈕列與分隔線 | 不用等 |
| #2676 | 不是，只是改同一個檔案（`src/web/styles.css`）。它改的是執行紀錄清單，這一筆改的是決定按鈕列與分隔線 | 不用等 |
