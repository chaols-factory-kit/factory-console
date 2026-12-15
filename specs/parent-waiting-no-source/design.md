# 技術設計 — parent-waiting-no-source

來源任務：#1411。蓋過 `specs/parent-waiting-children/` 的 Requirement 2 第 2 條，那一份不動。

## 1. Overview

母任務「在等子任務」那一行，現在在停於待裁決的子任務旁邊寫來源。資料從 `waitingOn` 的 `ChildItem.source` 來，卡片（`MapCard.tsx` 的 `Children`）與任務頁（`BlockedNow.tsx`）各畫一次。

這次把兩處的來源文字拿掉，連資料欄位 `ChildItem.source` 與算它的 `childSource` 一起拿掉：沒有人讀的欄位不留。子任務自己卡片的來源（`sourceWord`、`sourceText`）還在用，不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 兩處畫面不寫子任務旁邊的來源 | 動 `sourceWord`、`sourceText`、`stopped_from`：待裁決卡片與任務頁自己的「來源」那一列還在用 |
| 拿掉 `ChildItem.source` 與 `childSource` | 動母任務的分類、編號排序、「另 N 筆」、兩個例外 |
| 任務頁圖示旁邊只留「待決定」 | 新增請求、讀檔、按鈕 |
| `CONTEXT.md` 那一句改掉 | 改舊規格 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 拿掉來源文字 | `waiting-on.ts` 拿掉欄位；卡片與任務頁不畫；測試跟著改；`CONTEXT.md` 改句子 |

只有一塊。三個檔案互相依賴型別（欄位拿掉，畫面不能還在讀），拆開任何一塊單獨合併都過不了型別檢查。

## 4. Architecture

```mermaid
flowchart LR
  A[任務清單與 Relations.children] --> B[waitingOn]
  B --> C[BlockView children]
  C --> D[產線圖卡片 Children]
  C --> E[任務頁 BlockedNow]
```

| 節點 | 說明 |
|---|---|
| B、C | `ChildItem` 只剩 `number`、`state`、`waitingFor` |
| D、E | 只畫圖示與編號連結；任務頁停在等廠主的那一筆多寫「待決定」 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/shared/waiting-on.ts` | `ChildItem` 拿掉 `source`；刪 `childSource`；`waitingOn` 不再算 `source`。`sourceText` 仍有別處用，留著 |
| `src/web/map/MapCard.tsx` | `Children` 不畫 `mc-owner` 那一格；更新上方註解 |
| `src/web/detail/BlockedNow.tsx` | 子任務旁邊只寫 `stateText("waiting")`，不接來源 |
| `src/shared/waiting-on.test.ts` | 期望值拿掉 `source`；原本驗來源的那一條改成驗「停在待裁決的子任務不帶來源」 |
| `src/web/map/MapCard.test.tsx` | 「只寫來源」那條改成不寫任何 `mc-owner`；保留 `title` 狀態文字那條 |
| `src/web/detail/BlockedNow.test.tsx` | 「待決定・來源：實作站」改成只有「待決定」，且不含「來源」 |
| `CONTEXT.md` | 「那一筆子任務旁邊另寫它的來源」改成不寫、去看那一筆自己的卡片 |

## 6. Components & Interfaces

### 拿掉來源文字（Summary Only）

純刪除，沒有新介面。畫面欄位從哪來：

| 欄位 | 來源 |
|---|---|
| 子任務狀態圖示 | 既有 `ChildItem.state` |
| 子任務編號連結 | 既有 `ChildItem.number` |
| 任務頁圖示旁的「待決定」 | 既有 `stateText("waiting")`，由 `ChildItem.state === "waiting"` 決定 |
| 連結 `title` | 既有 `stateText(c.state)` |

沒有新欄位，不需要新資料。

## 7. Data Models

`ChildItem` 由 `{ number, state, waitingFor, source }` 變成 `{ number, state, waitingFor }`。沒有儲存的資料，沒有 migration。

## 8. System Flows

不變：畫面開著照原本的輪詢，`waitingOn` 是純函式，不讀檔、不發請求。這次只少算一個欄位，成本只降不升。多久被叫一次不變，一次做的事少掉一次 `childSource` 查找。

## 9. Testing Strategy

| 驗什麼 | 在哪 |
|---|---|
| `waitingOn` 回的子任務沒有 `source`，狀態與 `waitingFor` 照舊 | `waiting-on.test.ts` |
| 卡片：停在待裁決的子任務旁邊沒有任何來源字，圖示與連結還在，`title` 還是狀態文字 | `MapCard.test.tsx` |
| 任務頁：停在等廠主的子任務只寫「待決定」，輸出不含「來源」「待開工」「來源不明」 | `BlockedNow.test.tsx` |
| 待裁決卡片、任務頁自己的「來源」那一列照舊 | 既有測試不動，照樣要綠 |
| 沒有新請求、沒有新讀檔 | 既有的請求預算測試照樣要綠，不新增 |

## 10. Integration & Migration Notes

一次合併，沒有順序問題。預覽不需要新情境，不動 `contract.json`；初始資料不用改（不帶來源欄位）。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 「待開工」消失 | 廠主知道的代價（requirements）。不是風險 |
| 其他地方讀 `ChildItem.source` | 動工時用型別檢查抓；抓到就一起改，不留欄位 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1 第 1、2、3 條 | 拿掉來源文字：`MapCard.tsx`、`waiting-on.ts` |
| Requirement 2 第 1、2、3 條 | 拿掉來源文字：`BlockedNow.tsx` |
| Requirement 3 第 1 條 | 拿掉來源文字：`CONTEXT.md` |
| Requirement 3 第 2、3、4 條 | 拿掉來源文字：不動的檔案，由既有測試守 |
| Requirement 4 第 1、2、3 條 | 拿掉來源文字：純刪除，不加請求、憑證、按鈕 |
