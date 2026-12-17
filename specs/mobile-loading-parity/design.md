# 設計文件 — mobile-loading-parity

requirements 已核准。畫面照 `ui/mobile-loading.html`。

## 1. Overview

電腦版在 `ready` 之前，整個外殼內容區畫 `LoadingScreen`。手機版在同一個時候，每一頁各自寫 `<p>讀取中</p>`。這一次讓手機版在 `ready` 之前，統一在 `MobileShell` 的內容區畫同一個 `LoadingScreen`。讀取畫面本身不改。

## 2. Goals / Non-Goals

**Goals**
- 手機每一頁，`ready` 之前畫 `LoadingScreen`（Requirement 1、2）
- 讀取畫面在手機寬度下不橫向捲動（Requirement 3）
- 讀失敗停在讀取畫面（Requirement 4）

**Non-Goals**
- 改讀取畫面的內容、讀取順序、擋不擋的分類：照 `specs/console-loading/` 與 `specs/console-loading-lazy/`
- 手機各頁進去之後局部的「讀取中」
- 重試按鈕：違反不變量 3

## 3. Boundary Commitments

| 塊 | 做什麼 | 依賴 |
|---|---|---|
| P1 手機讀取畫面 | `App.tsx` 手機分支在 `ready === null` 時，在 `MobileShell` 裡畫 `LoadingScreen`；手機寬度的樣式；改測試 | 無 |

只有一塊：改動集中在一個分支與一段樣式，拆開沒有一半能單獨驗。

## 4. Architecture

```mermaid
flowchart LR
  L[useLoad] --> A{ready 到了沒}
  A -- 沒有 --> S[MobileShell 內容區]
  S --> LS[LoadingScreen]
  A -- 有 --> P[手機各頁]
```

| 圖上 | 說明 |
|---|---|
| `useLoad` | 既有，電腦與手機共用同一份 |
| `MobileShell` | 既有。頂端與底部導覽照舊（Requirement 1 第 3 條） |
| `LoadingScreen` | 既有，電腦版同一個元件，同一份 `LoadState` |

手機各頁的 `neededKeys` 都是空的（`src/web/load/pageNeeds.ts`），所以手機只有 `ready` 之前這一種讀取畫面，不會有換頁再讀。

## 5. File Structure Plan

| 檔案 | 改或新增 | 塊 |
|---|---|---|
| `src/web/App.tsx` | 手機分支：`ready === null` 時 `shell(<LoadingScreen state={load} />)`，放在 `switch` 之前 | P1 |
| `src/web/mobile/mobile.css` | `.m-main .loading-screen` 手機寬度樣式 | P1 |
| `src/web/mobile/mobile.test.tsx`、`src/web/App.test.tsx`（或新增 `src/web/mobile/MobileLoading.test.tsx`） | 手機讀取畫面測試；改掉期待「讀取中」三個字或失敗頁重試的舊測試 | P1 |

## 6. Components & Interfaces

### 6.1 P1 手機讀取畫面 — Full Block

它決定畫面何時出現，且動到失敗的停點，所以寫到介面。

**判斷：** 手機分支裡，`ready === null` 一律畫 `LoadingScreen`，不論網址是哪一頁。不看 `neededKeys`。

| 情況 | 畫什麼 |
|---|---|
| `ready === null`，還在讀 | `MobileShell` 內容區畫 `LoadingScreen` |
| `ready === null`，擋住進入的一類失敗（`load.failed`） | 同上，`LoadingScreen` 自己標失敗、自動展開明細、顯示原因與「重新整理瀏覽器」說明 |
| `ready` 到了 | 照舊，各頁自己畫 |

**畫面上的每個欄位從哪裡來：** 全部是 `LoadingScreen` 既有的，這一塊不新增欄位。

| 欄位 | 從哪裡來 |
|---|---|
| 標題、repo、進度、秒數、現在那一項、明細、失敗說明、名詞提示 | 既有：`LoadingScreen` 讀 `LoadState` 與 `useGlossary` |
| 傳進去的 `LoadState` | 既有：`useLoad()` 的 `load`，`App` 已持有 |

**外殼參數：** `shell()` 傳 `info={null}`、`pending={null}`、`closedTask={false}`、`toast={null}`，`ready` 之前這些本來就是空的。鈴鐺 `feed` 照傳，跟電腦版 `ready` 之前同一個做法。

**不留重複的路徑：** `ready === null` 在手機分支一律被擋在最前面，`MobileAnswerRoute`、`MobileHome` 等裡面「`ready` 是空的就寫讀取中」那幾行就走不到。**那幾行不在這一塊刪**：它們在 `tasks` 失敗但 `ready` 已到的情況（`pollRetry` 之後）仍可能被用到，刪了是另一件事。只確認它們不再於第一次打開時出現。

**手機版重試按鈕：** `MobileTask` 的 `onRetry={() => window.location.reload()}` 只在 `ready` 之後的失敗才畫。第一次打開失敗現在停在讀取畫面，沒有按鈕，符合 Requirement 4 第 4 條與不變量 3。

**手機寬度樣式（`mobile.css`）：**

| 規則 | 怎麼做 |
|---|---|
| 不佔滿視窗高度 | `.m-main .loading-screen { min-height: 0; padding: 16px 12px; }`，跟電腦版 `.shell-main .loading-screen` 同一個做法 |
| 單欄、不橫向捲動 | `.load-box` 已是 `width: 100%; max-width: 640px; min-width: 0`；確認手機寬度下沒有東西撐出去 |
| 筆數與秒數不被擠掉 | 沿用 `Details` 既有的 `meta` 不換行、`name` 與 `sub` 換行；手機只補 `min-width: 0`，不改規則 |
| 失敗原因完整可讀 | 沿用 `.why` 的 `max-height` 與 `overflow: auto`、`overflow-wrap: anywhere` |

樣式只動 `.m-main` 底下，不碰電腦版的 `.loading-screen`。

**登記處：** `MobileShell` 的 `data-ready` 看 `useIsReady()`。`ready` 之前沒有任何頁登記，實作站要確認 `ReadyRegistry` 在沒有登記時回傳的值，不讓驗證站以為「讀取畫面」已經是準備好的頁。電腦版 `ready` 之前同一個情況，照它的行為。

## 7. Data Models

不改。

## 8. System Flows

```mermaid
sequenceDiagram
  participant B as 手機瀏覽器
  participant S as /api/load
  B->>S: GET
  S-->>B: 各類事件
  Note over B: ready 之前 內容區畫讀取畫面
  S-->>B: ready
  Note over B: 換成網址指向的那一頁
```

**多久一次 × 一次多貴：** 讀取畫面每 100 毫秒重畫一次讓秒數在走（既有 `useNow`），只動這個元件內部，不送請求、不讀檔。名詞提示讀一次 `useGlossary`。手機版 `ready` 之前本來也有 `useGlossary`，沒有新增請求。`ready` 到了元件就卸掉，計時器清掉。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 | 塊 |
|---|---|---|
| 手機任一頁（產線、待決定、已完成、更新日誌、更多）`ready` 之前畫 `LoadingScreen`，沒有只寫「讀取中」的頁 | Testing Library，餵還沒 `ready` 的 `LoadState`，逐頁網址 | P1 |
| 頂端與底部導覽還在 | 同上 | P1 |
| `ready` 到了，讀取畫面消失、網址那一頁出現 | 同上 | P1 |
| 同一份 `LoadState`，電腦版與手機版的百分比、秒數、每一項狀態與筆數文字一樣 | 同上，兩邊渲染後比對 | P1 |
| 點「詳細」展開收合，不呼叫 `fetch` | 同上，`fetch` 換成會記錄的假的 | P1 |
| 失敗：停在讀取畫面、明細自動展開、原因原文、重新整理說明、沒有按鈕 | 同上 | P1 |
| 手機寬度不橫向捲動、筆數秒數不被擠掉、長原因框內捲動 | **驗證站的證據**：手機寬度預覽錄影，帶很長的名稱與原因；jsdom 量不到版面 | P1 |

**請求預算：** 這一塊不新增輪詢、計時器之外的請求（計時器是畫面內部）。用既有的首頁請求預算測試涵蓋，不另排。

## 10. Integration & Migration Notes

單一塊，沒有順序。沒有資料要搬。預覽的 `CONSOLE_SEED_DELAY_MS` 照舊；讀取畫面停的時間若太短，驗證站錄不到，那是合約的事（廠主），見第 11 節。

## 11. Open Questions / Risks

| # | 事 | 建議 |
|---|---|---|
| 1 | 預覽 seed 讀得快，驗證站可能錄不到完整的讀取畫面 | 驗證站可以用單元測試的證據補，或請廠主調 `CONSOLE_SEED_DELAY_MS`。不在這一筆做 |
| 2 | `ready` 之後各手機頁還有自己的「讀取中」判斷（例如 `tasks === null`），第一次打開之後不應再出現，但死碼沒刪 | 照 6.1，不刪，避免動到 `ready` 之後的失敗路徑 |

## 12. Requirements Traceability

| 驗收條件 | 塊 |
|---|---|
| 1.1 手機任何一頁第一次打開顯示讀取畫面 | P1 判斷 |
| 1.2 讀完顯示網址那一頁 | P1 判斷，`ready` 到了 |
| 1.3 頂端與底部導覽照舊 | P1 外殼參數 |
| 2.1 每一項內容跟電腦版一樣 | P1 欄位表，同一個元件 |
| 2.2 同一組數字 | P1 欄位表，同一份 `LoadState` |
| 2.3 點「詳細」展開收合不送請求 | P1 沿用 `Details` |
| 3.1 不橫向捲動 | P1 手機寬度樣式 |
| 3.2 筆數與秒數不被擠掉 | P1 手機寬度樣式 |
| 3.3 失敗原因完整、框內捲動 | P1 手機寬度樣式 |
| 4.1 失敗停在讀取畫面 | P1 判斷 |
| 4.2 自動展開、標失敗、原因 | P1 判斷，沿用 `LoadingScreen` |
| 4.3 重新整理說明 | P1 判斷，沿用 `LoadingScreen` |
| 4.4 沒有送出請求的按鈕 | P1 手機重試按鈕 |
