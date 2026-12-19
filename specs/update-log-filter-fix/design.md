# 技術設計 — update-log-filter-fix

## 1. Overview

只動更新日誌頁的前端版面與開收狀態，桌面與手機同一份改動。三件事：

- 「+N」那一格改成置中排版。
- 「類型」與「證據」兩個篩選鈕接成一組，由上層一個狀態管開收，一次只開一個。
- 選單寬度跟著最長的選項，手機上不被「字元可在任意處斷行」的規則擠成一字一行。

不動資料、不動 GitHub、不動篩選本身的邏輯。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 「+N」上下左右置中，一般列與小事列都是 | 翻週選單（頁尾） |
| 兩鈕緊接，單一開收狀態 | 點選單外面收起來 |
| 選單放得下字，手機不橫向捲動 | 篩選選項、順序、數字、搜尋框寬度 |
| | 燈箱側欄的縮圖 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 篩選與縮圖版面 | `UpdateLog.tsx` 的選單開收狀態、`updatelog.css` 的「+N」、兩鈕連接、選單寬度。只有一塊：三件事改同一個檔案群，拆開會互相改到同一段樣式 |

## 4. Architecture

```mermaid
flowchart TD
  A[UpdateLog 篩選列] -->|openMenu 狀態| B[Menu 類型]
  A -->|openMenu 狀態| C[Menu 證據]
  A --> D[搜尋框]
  E[Thumbs] --> F[+N 格]
```

| 節點 | 說明 |
|---|---|
| UpdateLog 篩選列 | 新增一個 `openMenu`：`null`、`"類型"`、`"證據"`。只存在畫面狀態裡 |
| Menu | 不再自己存 `open`，改由上層傳入 |
| +N 格 | 只改樣式 |

## 5. File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/web/updatelog/UpdateLog.tsx` | `Menu` 的 `open` 改成 props；篩選列加 `openMenu` 狀態；兩個 Menu 包進一個群組元素 |
| `src/web/updatelog/updatelog.css` | `.ul-thumb.more` 置中；群組與兩鈕連接；`.ul-pop` 寬度與斷行；手機的 `.ul-m .ul-pop` |
| `src/web/updatelog/UpdateLog.test.tsx` | 開收與連接的測試 |

## 6. Components & Interfaces

**Menu**（Full Block：有互動狀態）

| 項目 | 內容 |
|---|---|
| 新增 props | `open: boolean`、`onOpenChange: (open: boolean) => void` |
| 行為 | 點鈕呼叫 `onOpenChange(!open)`；不再有內部 `useState` |
| 欄位來源 | 選項與數字照舊：`KINDS`、`KIND_LABEL`、`EVIDENCE_FILTERS`、`countKind`、`countEv`，都是既有的 |

**篩選列**

| 項目 | 內容 |
|---|---|
| 狀態 | `openMenu: "kind" \| "evidence" \| null`，預設 `null` |
| 開一個 | `setOpenMenu("kind")` 會自動讓證據收起，反之亦然 |
| 再點同一個 | 設回 `null` |
| 展示版 | 沒有證據選單，群組裡只剩「類型」一個鈕，圓角兩側都保留 |
| 群組元素 | 新增 `.ul-seg`：`display: inline-flex`，無間隔 |

**樣式**（Summary Only）

- 「+N」：`.ul-thumb.more` 設 `display: flex; align-items: center; justify-content: center`。置中排版，不補邊距，所以位數不影響。小事列同一條規則涵蓋，因為它只改寬度。
- 兩鈕連接：`.ul-seg` 裡的 `.ul-ctl` 去掉中間的圓角與一側邊框（相鄰鈕邊框合一）；只有最外側是圓角。群組在 `.ul-bar` 裡是一個 flex 子項，`gap` 只作用於群組之間。
- 選單寬度：`.ul-pop` 加 `width: max-content`、`max-width: calc(100vw - 32px)`，選項列 `white-space: nowrap`，並設 `overflow-wrap: normal` 蓋掉 `.ul-m` 的 `anywhere`。數字 `<i>` 左側留 `margin-left`（至少 16px）。兩個選單都從群組左邊對齊往下開，同時只有一個，不會互蓋。
- 手機：`.ul-m .ul-pop` 的 `max-width` 保留；群組在最窄時整體不換行（兩個短標籤放得下）。選單 `left: 0` 相對群組，不是相對各鈕，才不會超出螢幕右緣。`.ul-dd` 的 `position: relative` 改在群組上，選單對群組定位。

## 7. Data Models

無。`openMenu` 只在畫面元件裡，不寫進 `viewState`、不進網址、不存檔。

## 8. System Flows

```mermaid
flowchart LR
  A[點類型鈕] --> B{openMenu 是類型嗎}
  B -- 是 --> C[設為 null 收起]
  B -- 否 --> D[設為類型 證據自動收起]
```

| 項目 | 數字 |
|---|---|
| 多久被叫一次 | 只在廠主點鈕時 |
| 一次做多少事 | 設一個狀態，重畫篩選列。沒有新的輪詢、計時器、請求 |

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 開一個、另一個收起 | `UpdateLog.test.tsx`：點「類型」再點「證據」，只剩一個 `role="group"` 選單，`aria-expanded` 對得上 |
| 再點同一個收起 | 同上 |
| 開收不改篩選 | 開收前後 `filter` 不變、網址 hash 不變 |
| 展示版只有一個鈕 | `UpdateLog.showcase.test.tsx` 既有的情境，加確認群組裡只有「類型」 |
| 樣式規則 | 測試讀 `updatelog.css` 文字，確認 `.ul-thumb.more` 有置中宣告、`.ul-pop` 有 `max-content` 與 `overflow-wrap: normal`（jsdom 沒有排版，只能驗宣告在不在） |
| 實際排版 | 驗證站在預覽裡以 390 與 1440 寬錄：「+N」置中、兩鈕相連、選單字不擠。這一半由驗證站證據負責，不寫成實作站的完成狀態 |

沒有輪詢或每次請求都跑的路由，不排請求預算測試。

## 10. Integration & Migration Notes

單一塊，一個 PR。沒有資料搬移、沒有順序問題。

## 11. Open Questions / Risks

- 相鄰鈕共用邊框的做法在深色與淺色主題下邊框色要一致，用既有的 `--ul-line`。
- 「類型」鈕選了項目時鈕裡會多一個標籤 `em`，鈕變寬，選單仍對齊群組左邊，不跟著鈕移動。這是照建議定的，改成對齊各自的鈕只要改定位那一條。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1 第 1–4 條 | §6 樣式：「+N」 |
| Requirement 2 第 1 條 | §6 篩選列的群組元素與樣式：兩鈕連接 |
| Requirement 2 第 2、3、4 條 | §6 篩選列 `openMenu` 與 Menu 的 `open` props |
| Requirement 2 第 5 條 | §7：`openMenu` 只在畫面狀態裡 |
| Requirement 3 第 1、2 條 | §6 樣式：選單寬度 |
| Requirement 3 第 3 條 | §6 樣式：手機 |
| Requirement 3 第 4 條 | §6 篩選列：同時只開一個，選單都對群組左邊 |

## 跟別的規格重疊

push 時若列出重疊的規格，依 5.5 處理；只改同一個檔案的寫「不用等」。
