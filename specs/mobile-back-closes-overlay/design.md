# 技術設計 — mobile-back-closes-overlay

## 1. Overview

手機版的全螢幕視窗（更新日誌光箱、說明視窗、站的抽屜）開著時，多記一筆瀏覽紀錄。回上一頁就是退掉那一筆，視窗跟著關。用叉叉、點遮罩、Esc 關掉時，把那一筆也退掉，不留多出來的紀錄。

做法是一個共用的 hook，三個視窗各接一行。另外在 `SPEC.md` 加第 13 條不變量。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 一個共用 hook 管「視窗開著 ↔ 一筆瀏覽紀錄」 | 電腦版。hook 在電腦版什麼都不做 |
| 光箱、說明視窗、抽屜接上它 | 改視窗外觀與內容 |
| 疊著的視窗一次關最上面一個 | 改網址或新增路由 |
| 與抽屜「上一頁回來還開著」並存 | 改 `station-drawer` 已有的記錄方式（`history.state` 的 `stationDrawer`） |
| `SPEC.md` 加第 13 條 | 動第 1 到 12 條 |

## 3. Boundary Commitments

| Boundary | 內容 | 可獨立完成 |
|---|---|---|
| A. 不變量 | `SPEC.md` 加第 13 條 | 是 |
| B. 共用 hook 與三個視窗 | `useBackCloses` 與測試，光箱、說明視窗、抽屜各接上 | 是。三個視窗共用同一支，放同一塊才不會有一個漏接 |

A 不依賴 B，B 也不依賴 A。分兩塊是因為 A 只有文字、B 才有 code，各自審查。

## 4. Architecture

```mermaid
flowchart LR
  Open[視窗開著] --> Hook[useBackCloses]
  Hook -->|開 push 一筆| Hist[瀏覽紀錄]
  Back[回上一頁] --> Hist
  Hist -->|popstate| Hook
  Hook -->|onClose| Open
  X[叉叉 遮罩 Esc] -->|onClose| Open
  Open -->|關閉時| Hook
  Hook -->|自己 push 的 退一格| Hist
```

| 步驟 | 發生什麼 |
|---|---|
| 開 | 手機版且視窗開著，hook 在 `history.state` 加記號 `overlay: <深度>`，`pushState` 一筆，網址不變 |
| 回上一頁 | `popstate`。記號的深度低於還開著的視窗數，就關最上面一個 |
| 叉叉 | 視窗自己關。hook 在視窗關掉時發現那一筆還在，呼叫 `history.back()` 退掉，並忽略那一次 `popstate` |
| 疊著 | 模組內一個深度陣列。每開一個深度加一，一次 `popstate` 只關最上面的 |
| 電腦版 | `enabled` 是 `false`，不 push、不聽 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `SPEC.md` | 改：不變量表加第 13 條 |
| `src/web/overlayHistory.ts` | 新增：`useBackCloses` 與深度陣列 |
| `src/web/overlayHistory.test.tsx` | 新增：行為與請求預算以外的測試 |
| `src/web/help/HelpProvider.tsx` | 改：開著時接 hook |
| `src/web/updatelog/Lightbox.tsx` | 改：接 hook |
| `src/web/Home.tsx` | 改：抽屜開著時接 hook |
| `src/web/map/drawerHistory.ts` | 不改。`writeDrawer` 已保留其他欄位，記號會留著 |
| `src/web/useIsMobile.ts` | 不改。三處用它判斷手機版 |

## 6. Components & Interfaces

### 6.1 `useBackCloses(open, onClose, enabled)`　Full Block

簽名：`useBackCloses(open: boolean, onClose: () => void, enabled: boolean): void`。`enabled` 由呼叫端傳 `useIsMobile()`。

| 情況 | 行為 |
|---|---|
| `enabled` 且 `open` 變 `true`，目前這筆沒有自己的記號 | `pushState({ ...目前的 state, overlay: n }, "")`，`n` 是深度陣列長度加一，網址參數省略，所以不改網址 |
| `open` 變 `true`，目前這筆已經有記號（重新整理後 `history.state` 還在，或上一頁回到抽屜那一筆） | 不 push，把它當成自己的，深度陣列補上。重新整理不多出一筆（Requirement 3 第 3 條） |
| `popstate`，新的 `history.state.overlay` 小於深度陣列長度 | 對最上面那一個呼叫 `onClose`，陣列去掉最後一個。一次只關一個 |
| `open` 變 `false`，而且是自己 `onClose` 之外關的（叉叉、遮罩、Esc） | 陣列去掉自己，記一個「預期的退一格」，呼叫 `history.back()`；之後那一次 `popstate` 看到記號就吃掉，不再呼叫 `onClose` |
| `open` 變 `false`，是 `popstate` 引起的 | 不再 `history.back()` |
| 元件卸載而視窗還開著 | 同「關在外面」處理 |
| `enabled` 變 `false`（視窗拉寬、按了電腦版） | 同「關在外面」處理，之後不再 push |
| `window.history` 不可用 | 什麼都不做 |

邊界條件：

| | |
|---|---|
| 其他欄位 | `pushState` 的新 state 帶上目前的全部欄位，不吃掉 `stationDrawer`。這一筆也帶著抽屜的記憶，所以回到它時抽屜照開 |
| 連按兩次叉叉 | 第二次視窗已經不在，什麼都不發生 |
| `back()` 之後使用者馬上又開視窗 | 「預期的退一格」是計數，一次一個，吃完才恢復；`popstate` 到之前再開的視窗，先 push 排在 `back()` 之後，順序由瀏覽器序列化，不重疊 |

### 6.2 說明視窗　Summary Only

`HelpProvider` 持有 `block`。`useBackCloses(block !== null, close, useIsMobile())`。`close` 已經做送回焦點，回上一頁關掉時一樣走它。

### 6.3 光箱　Summary Only

`Lightbox` 掛上時就是開著。`useBackCloses(true, onClose, useIsMobile())`。光箱疊在抽屜或別的視窗上時，深度自然是 2，只關光箱。

### 6.4 抽屜　Full Block

抽屜在 `Home` 持有 `shown`。`useBackCloses(shown !== null, close, useIsMobile())`。

| 欄位／行為 | 從哪來 |
|---|---|
| 開著 | 既有的 `shown` 狀態（`Home.tsx`） |
| 站與捲動位置 | 既有的 `writeDrawer`／`readDrawer`，寫在目前這一筆 `history.state` 的 `stationDrawer`。不新增欄位 |
| 換站（開著再點另一框） | `shown` 從甲變乙，`open` 一直是 `true`，不 push。`writeDrawer` 改寫目前這一筆的記憶 |
| 從抽屜進任務頁，再上一頁 | 回到有記號、有 `stationDrawer` 的那一筆。首頁掛載時 `readDrawer` 讀到它，抽屜開在同一站同一個捲動位置；hook 看到記號已在，採用它不 push（Requirement 3 第 1、2 條） |
| 再按上一頁 | 退到沒有記號的首頁那一筆，`popstate` 關抽屜。離開首頁要再按一次，照 Requirement 2 第 2 條 |

收起時 `Home` 現有的 effect 呼叫 `writeDrawer(null)`，它對目前那一筆做 `replaceState` 且保留記號。hook 的 `history.back()` 隨後把那一筆退掉，兩者不衝突。

## 7. Data Models

不新增資料模型。`history.state` 多一個欄位：

| 欄位 | 型別 | 意思 |
|---|---|---|
| `overlay` | 正整數 | 這一筆瀏覽紀錄是第幾層全螢幕視窗開出來的。不存別的東西，不進 `localStorage` |

## 8. System Flows

開著再叉叉關：

```mermaid
sequenceDiagram
  participant U as 廠主
  participant W as 視窗
  participant H as hook
  participant B as 瀏覽器
  U->>W: 開
  W->>H: open 為 true
  H->>B: pushState overlay 1
  U->>W: 按叉叉
  W->>H: open 為 false
  H->>B: history.back
  B->>H: popstate 預期的
  H->>H: 吃掉，不再 onClose
```

回上一頁關：

```mermaid
sequenceDiagram
  participant U as 廠主
  participant B as 瀏覽器
  participant H as hook
  participant W as 視窗
  U->>B: 回上一頁
  B->>H: popstate 無記號
  H->>W: onClose
  W->>H: open 為 false
  H->>H: 已退過，不再 back
```

被叫的次數與成本（第 4.6 節）：

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `pushState`／`back()` | 每開關一次視窗一次，沒有計時器、沒有輪詢 | 一次呼叫，不讀檔、不打 API |
| `popstate` 處理 | 每次回上一頁一次 | 比較一個整數 |
| 抽屜捲動寫入 | 既有的：停下來 100 毫秒後一次 `replaceState` | 不變，這一份不增加 |

這一份沒有新增輪詢、計時器或請求，所以不排請求預算測試。

## 9. Testing Strategy

用 jsdom 與 `window.history`，在 `overlayHistory.test.tsx`：

| 測 | 判準 |
|---|---|
| 手機版開視窗 | `history.length` 加一，網址不變 |
| 手機版 `popstate` 回上一筆 | 視窗關，`onClose` 一次，網址不變 |
| 叉叉關 | 呼叫一次 `history.back`，不呼叫第二次 `onClose` |
| 開關重複五次 | 回上一頁的紀錄筆數（往前能退幾步）與開之前一樣 |
| 疊兩個視窗 | 一次 `popstate` 只關最上面那個 |
| 電腦版 | 不 push、不聽 `popstate` |
| 重新整理後採用 | state 已有記號時不再 push |
| 抽屜上一頁回來 | 抽屜開在同站同捲動位置，再回上一頁關掉 |
| 三個視窗各一條 | 說明、光箱、抽屜在手機版都接上 |
| `SPEC.md` 第 13 條 | 有第 13 條，第 1 到 12 條的字沒變 |

證據（驗證站）：手機寬度下開光箱、說明、抽屜各一次，按回上一頁，錄到視窗關、頁面沒變。

## 10. Integration & Migration Notes

先後不拘。A 與 B 互不等。B 合併後不用改設定、不用遷移資料。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| `history.length` 不會因為 `back()` 變小 | 瀏覽器退一格後，前面那一筆留在「往前」那一邊，`length` 到下次導覽才縮。Requirement 2 第 3 條說的「長度與開之前一樣」，實際驗的是**往回能退幾步**，不是 `length`。測試照這個寫。使用者看得到的行為（再按上一頁離開首頁一次）一樣 |
| 退一格是非同步 | `back()` 之後到 `popstate` 之間又開視窗。用「預期的退一格」計數處理，見 6.1 |
| 從外部連結直接帶記號進來 | 記號只在 `history.state`，網址帶不了，所以不會 |
| 抽屜兩種記憶放同一筆 | `stationDrawer` 與 `overlay` 都在同一個 state 物件。`writeDrawer` 保留其他欄位已有測試 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 | 6.1 `popstate` 列；6.4 |
| R1.2 | 6.1：只關視窗，不動網址、不 `back` 第二次 |
| R1.3 | 6.2、6.3、6.4 |
| R1.4 | 6.1 `enabled` 為 `false` 不 push |
| R1.5 | 6.1 深度陣列、一次 `popstate` 關一個 |
| R2.1 | 6.1「關在外面」列 |
| R2.2 | 6.4 最後一列 |
| R2.3 | 6.1、9 的「開關重複」測試與第 11 節 |
| R2.4 | 6.1 `pushState` 不帶網址參數 |
| R3.1 | 6.4「從抽屜進任務頁」列 |
| R3.2 | 6.4 同一列的採用記號 |
| R3.3 | 6.1 已有記號不 push |
| R4.1 到 R4.6 | A 塊：`SPEC.md` 第 13 條，見 tasks |

塊對得到驗收條件：A 對 R4，B 對 R1 到 R3。
