# 設計文件 — mobile-station-drawer

## 1. Overview

手機產線頁點框，改開電腦版首頁同一個 `StationDrawer`，不再在圖下面展開 `StationList`。抽屜開關、記在瀏覽紀錄的狀態、回上一頁關抽屜，從 `Home` 抽成共用的一份，兩邊用同一份。手機上抽屜蓋滿畫面。清單、問號說明一起刪。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 手機點框開抽屜、蓋滿、右滑進來 | 改電腦版抽屜的外觀與行為 |
| 回上一頁關抽屜；用關閉鈕關不留多餘紀錄 | 改卡片內容 |
| 刪 `StationList`、`TaskLink`、「各站的框」說明 | 抽屜加問號 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 1. 手機開抽屜 | 抽出共用的抽屜狀態；手機產線頁改用它；手機上蓋滿畫面的樣式 |
| 2. 清理 | 刪清單元件、`TaskLink`、問號說明與只為它們存在的測試。等 1 合併（1 合併之後，沒有東西再引用清單） |

## 4. Architecture

```mermaid
flowchart LR
  Hook[useStationDrawer] --> Home
  Hook --> MobileLine
  Home --> SD[StationDrawer]
  MobileLine --> SD
  Hook --> Back[useBackCloses]
```

| 節點 | 說明 |
|---|---|
| useStationDrawer | 新。持有 `shown`、從 `history.state` 還原、寫 `history.state`、捲動記憶、Esc |
| Home | 改用它。行為不變 |
| MobileLine | 改用它。抽屜開著時掛 `useBackCloses` |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/web/map/useStationDrawer.ts` | 新增。從 `Home.tsx` 搬出狀態與 effect | 1 |
| `src/web/Home.tsx` | 改。用共用的那一份 | 1 |
| `src/web/mobile/MobileLine.tsx` | 改。點框開抽屜，拿掉清單 | 1 |
| `src/web/styles.css` | 改。手機上抽屜蓋滿 | 1 |
| `src/web/map/StationList.tsx` | 刪除 | 2 |
| `src/web/map/StationList.test.tsx` | 刪除 | 2 |
| `src/web/home-subtask.test.tsx` | 改。拿掉用 `TaskLink` 的那幾條 | 2 |
| `src/web/severity/severity.test.tsx` | 改。拿掉用 `TaskLink` 的那幾條 | 2 |
| `src/web/icons/station-name-screens.test.tsx` | 改。拿掉用 `StationList` 的那一條 | 2 |
| `src/shared/blockHelpParse.test.ts` | 改。名單與專屬那一條拿掉「各站的框」 | 2 |
| `CONTEXT.md` | 改。刪「各站的框」那一段 | 2 |

## 6. Components & Interfaces

### useStationDrawer（Full Block）

介面：`useStationDrawer()` 回傳 `{ shown, toggle, close, initialScroll, onScroll }`。

| 欄位 | 從哪來 |
|---|---|
| `shown: Box \| null` | 新。初始值用既有的 `readDrawer()`（`map/drawerHistory.ts`） |
| `toggle(box)` | 新。同一框再點收起，同 `Home` 現有的 `toggle` |
| `close()` | 新。設 `shown` 為 null |
| `initialScroll` | 新。來自 `readDrawer()` 的 `scroll`，換站為 0 |
| `onScroll(top)` | 新。停下約 100 毫秒後 `writeDrawer`（既有） |

邊界條件：

- 開、換站、收起寫 `history.state`（`writeDrawer`）；從任務頁回上一頁時 `readDrawer` 還原，抽屜仍開著。
- Esc 關抽屜。點外面關抽屜只在電腦版掛：手機抽屜蓋滿，沒有「外面」。判斷用 `useIsMobile`。
- 手機抽屜開著才掛 `useBackCloses(true, close, true)`。順序同 `Home` 現有的 `BackCloses`：先 push 那一筆，再寫記憶。`BackCloses` 元件一起搬進這個檔案並匯出，兩邊用同一個。

### MobileLine（Summary Only）

`PipelineMap` 的 `onPick` 接 `toggle`。`shown` 不為 null 就畫 `StationDrawer`（`tasksInBox(tasks, shown)`、`kinds`、`now`）與 `BackCloses`。拿掉 `StationList`。

### 手機樣式（Summary Only）

寬度小於 640 像素（同 `useIsMobile`）時，`.station-drawer` 寬度 100vw、不要左邊框與陰影。滑入沿用現有 200 毫秒與減少動態規則，不新增動畫。

### 清理（Summary Only）

刪元件與測試；`CONTEXT.md` 刪「各站的框」一段；`blockHelpParse.test.ts` 不再要求那一節。`StationDrawer` 沒有問號，不動。

## 7. Data Models

無新資料。`DrawerMemo`（`drawerHistory.ts`）原樣沿用。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 使用者
  participant M as MobileLine
  participant H as history
  U->>M: 點框
  M->>H: pushState overlay、寫抽屜記憶
  U->>H: 回上一頁
  H->>M: popstate，close
```

| 項目 | 數字 |
|---|---|
| 多久被叫一次 | 只在點框、回上一頁、捲動停下時。沒有輪詢、沒有計時器 |
| 一次做多少事 | 寫一次 `history.state`；`tasksInBox` 對已讀進來的任務過濾一次 |

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 手機點框開抽屜、再點同框收起、點另一框換內容 | 元件測試，模擬手機寬度 |
| 回上一頁關掉抽屜並停在產線頁；關閉鈕關掉不留多餘紀錄 | 測試 `history`，用既有 `overlayHistory.test.tsx` 的做法 |
| 點卡片進任務頁後回來抽屜還開著 | 測試 `readDrawer` 還原 |
| 沒任務的站寫「現在沒有任務」 | 元件測試 |
| 手機圖下面沒有清單 | 元件測試 |
| 電腦版 `Home` 行為不變 | 既有 `Home` 測試照跑 |
| 樣式：手機寬度蓋滿 | 樣式檔測試，看媒體查詢規則在；真的滑入由驗證站錄影 |
| 說明解析不再要求「各站的框」 | `blockHelpParse.test.ts` |

## 10. Integration & Migration Notes

先做 Boundary 1，合併後再做 2。1 合併後 `StationList` 沒人引用但還在，CI 綠。2 刪掉它與測試，CI 綠。

## 11. Open Questions / Risks

- `Home` 抽狀態有回歸風險（捲動還原、Esc、點外面）。靠既有 `Home` 測試擋。
- 手機抽屜的 z-index 與頂端那一條、底部導覽的關係：沿用 150，由驗證站的錄影確認沒被擋。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.4、R1.5、R1.6 | useStationDrawer、MobileLine |
| R1.2、R1.3 | 手機樣式 |
| R1.7 | MobileLine |
| R2.1、R2.2、R2.3 | useStationDrawer |
| R3.1、R3.2、R3.3 | 清理 |

## 跟別的規格重疊

推時若 `push-spec.sh` 印出重疊再補。
