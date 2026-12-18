# 設計文件 — task-follow-current

## 1. Overview

任務頁電腦版現在把「選中的站」寫進網址，所以網址永遠帶站，頂端另有「前往目前位置」按鈕（`showGoto`）。這一筆改成：**網址就是跟隨與否的狀態**。網址不帶站、不帶 run 段就是跟隨中，顯示正在進行的站；帶了站或 run 段就是暫停。stepper 最下面新增一顆跟隨按鈕，頂端的按鈕拿掉。

只改電腦版（`src/web/task/`）。手機版（`src/web/mobile/`）一個檔案都不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 跟隨中自動切到正在進行的站，網址不變 | 手機版任務頁（需求「不包含」） |
| 點別的站、上下鍵、看執行紀錄算暫停 | 左欄 stepper 與標題列的外觀（#1988 已做完） |
| 按鈕四種樣子、滑鼠移上去換字 | 新的請求、新的輪詢、新的路由 |
| 輸入框有字時先不切 | 把草稿寫到任何地方（草稿照舊只在記憶體） |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 跟隨狀態 | `DraftStore` 多一個「有沒有字」的讀法；新增 `useFollow` 與純函式 `followView`。沒有畫面 |
| 2 | 任務頁接線與按鈕 | `TaskPage` 改用跟隨狀態決定選中的站與網址；新增 `FollowButton`；拿掉頂端按鈕與它的樣式；改測試 |

2 等 1：它用到 1 新增的 `useFollow`。

## 4. Architecture

```mermaid
flowchart LR
  URL[網址 station／run] --> F[useFollow]
  D[DraftStore 有沒有字] --> F
  C[stationStates 的 current] --> F
  F --> S[選中的步驟]
  F --> B[FollowButton 的模式]
  B -->|按下| H[改網址回不帶站]
```

| 項 | 說明 |
|---|---|
| 狀態在哪 | 跟隨與否**不另存**，由網址推：沒有 station 也沒有 run 段 = 跟隨。重新整理、書籤、貼給別人都自然對（需求 1.5、1.6） |
| 只有兩份要記的 | 「畫面上目前顯示的站」（輸入框有字時要凍住）與「暫停那一刻的正在進行的站」（判斷有沒有新進度）。兩份都是 `useFollow` 裡的 ref，不進 state、不進網址、不進任何儲存 |
| 資安 | 不碰資料、不碰憑證，只讀已經在記憶體裡的 `tasks` 與草稿 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/DraftStore.tsx` | 改：store 多 `filled()`，沒有 provider 時回 `false` | 1 |
| `src/web/task/DraftStore.test.tsx` | 改：加 `filled` 的測試 | 1 |
| `src/web/task/useFollow.ts` | 新增 | 1 |
| `src/web/task/useFollow.test.tsx` | 新增 | 1 |
| `src/web/task/TaskPage.tsx` | 改：`DraftProvider` 上移到 `TaskPage`（讓 `TaskPageBody` 讀得到），用 `useFollow` 決定選中的站與網址，拿掉 `showGoto` | 2 |
| `src/web/task/FollowButton.tsx` | 新增 | 2 |
| `src/web/task/ThreeColHead.tsx` | 改：拿掉 `showGoto`、`onGoto` 與那一行 | 2 |
| `src/web/styles.css` | 改：拿掉 `.three-col-head-line`、`.three-col-head-goto`，加按鈕樣式（照設計稿） | 2 |
| `src/web/task/TaskPage.test.tsx` | 改：「前往目前位置」的測試換成跟隨的測試 | 2 |
| `src/web/task/clickableHover.test.ts`、`columnsStyle.test.ts` | 改：若它們點名了被拿掉的 class | 2 |

## 6. Components & Interfaces

### 6.1 `useFollow`（Full Block）

輸入：

| 輸入 | 從哪來（既有） |
|---|---|
| `station: StepKey \| "unknown" \| null`、`run` | `TaskPage` 的 props |
| `current: StationKey` | `TaskPageBody` 已算好的 `current` |
| `filled: boolean` | `DraftStore.filled()` |
| `settled: boolean`、`closed: boolean` | props 的 `settled`；`task.place === null` |

輸出：`{ following, shown, mode, newsStation, follow, pause }`

| 欄位 | 規則 |
|---|---|
| `following` | `station === null && run === undefined` |
| `shown` | 跟隨中而 `!filled`：就是 `current`，並記下。跟隨中而 `filled`：沿用上一次記下的（凍住）。暫停：不用它，選中的由網址決定 |
| `mode` | `closed` → `"none"`。跟隨中且 `shown === current` → `"on"`。跟隨中且 `shown !== current`（打字先不切）→ `"news"`。暫停且 `anchor === current` → `"paused"`。暫停且 `anchor !== current` → `"news"` |
| `anchor` | 暫停那一刻的 `current`。由 `pause()` 記下；網址帶站打開時，在 `settled` 後第一次記下 `current`（需求 1.5 的新進度基準） |
| `newsStation` | `mode === "news"` 時就是 `current` |
| `follow()` | 把網址換成 `stepHref(number)`（不帶站），用 `replace`，不新增歷史 |
| `pause(key)` | 記下 `anchor`，把網址換成 `stepHref(number, key)` |

邊界條件：

| 情況 | 行為 |
|---|---|
| 任務已關掉（`place === null`） | `mode` 是 `"none"`，不畫按鈕；沒有正在進行的站，`shown` 用 `current` 照舊 |
| 網址帶的站不存在或走不到，而 `settled` 已經 true | 補成不帶站（跟隨中）。`settled` 還沒 true 就不補，照舊（現況的保護不丟） |
| 暫停中點到的站就是 `current` | 呼叫 `follow()`，不是 `pause()`（需求 1.4） |
| 輸入框清空或送出，`filled` 轉 false | 跟隨中的 `shown` 在下一次渲染跟上 `current`，自動切（需求 3.2） |
| 暫停中輸入框有字 | 不影響。暫停本來就不自動切 |

### 6.2 `DraftStore`（Summary Only）

store 多一個 `filled()`：有任何一筆草稿 trim 之後非空就回 true。草稿本來就在 `DraftProvider` 的 map 裡，不新增儲存。`DraftProvider` 上移後，`TaskPageBody` 才讀得到。「輸入框有字」指這一頁的任何一個輸入框，不分哪一站，因為草稿跨站留著。

### 6.3 `FollowButton`（Full Block，有畫面）

照 `docs/design/task-follow-current/mock.html` 的 `.follow`、`.fb` 寫。放在 `TaskPage` 的 `<nav className="three-col-left">` 裡、`StepRail` 後面，上方一條分隔線。

| 畫面欄位 | 從哪來 |
|---|---|
| 模式（跟隨中／已暫停跟隨／有新進度） | `useFollow().mode` |
| 新進度的站名 | `stepLabel(newsStation)`，`StepRail.tsx` 既有，用 `STATION_META` 的 `label` |
| 點了的動作 | `useFollow().follow` |

| 模式 | 字 | 點了 | 樣子 |
|---|---|---|---|
| `on` | 跟隨中 | 沒有動作 | 淡色，脈動小點，滑鼠移上去不變 |
| `paused` | 已暫停跟隨；移上去「回到正在進行的站」 | `follow()` | 有框 |
| `news` | 有新進度：＜站名＞；移上去「回到正在進行的站」 | `follow()`，草稿留著 | 紫色 |
| `none` | 不畫 | — | — |

滑鼠移上去換字用 CSS（兩段字都在，用 `:hover` 切顯示），不用 JS state。按鈕要鍵盤可用（`button`），`on` 時 `aria-disabled`。`on` 的脈動動畫尊重 `prefers-reduced-motion`。

### 6.4 `TaskPage` 接線（Summary Only）

`select(key)` 改成：`key === current` 呼叫 `follow()`，否則 `pause(key)`。`StepRail` 的 `selected` 在跟隨中用 `shown`，暫停用網址的站。移除 `showGoto` 與取代網址的那個 effect（只留「網址帶了走不到的站」那一條，補成不帶站）。`ThreeColHead` 不再收那兩個 props。

## 7. Data Models

沒有新的資料。沒有新的型別會出 `src/web/task/`。`useFollow` 的回傳型別只在這一個資料夾用。

## 8. System Flows

| 動作 | 流程 |
|---|---|
| 從產線頁進來 | 網址 `#/task/N` → `following` → `shown = current` |
| 輪詢帶來新的站，沒字 | `current` 變 → `shown` 跟上，網址不動 |
| 輪詢帶來新的站，有字 | `shown` 凍住，`mode = news` |
| 點別的站 | `pause(key)` → `replace` 成 `#/task/N/<站>`，`anchor` 記下 |
| 點正在進行的站，或按鈕 | `follow()` → `replace` 成 `#/task/N` |
| 打開一輪執行紀錄 | 網址有 run 段 → `following = false`，`anchor` 在第一次暫停時記下 |

**會被反覆叫的成本（4.6）：** 這一筆沒有新增輪詢、計時器或請求。多出來的只有每次渲染掃一遍草稿 map（個位數筆，字串 trim），畫面開著跟既有輪詢同一個頻率（每次輪詢一次）。不另外起計時器。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `useFollow` 的 `mode` 與 `shown` 全部轉換（表 6.1） | 單元測試，用 `renderHook`，餵 `current`、`filled`、網址 |
| `DraftStore.filled` | 單元測試：空、只有空白、有字、沒有 provider |
| 網址規則（設計稿第 3 節那張表每一列） | `TaskPage.test.tsx`：不帶站是跟隨、帶站是暫停、點正在進行的站回不帶站、run 段是暫停 |
| 頂端沒有「前往目前位置」，已關掉的任務沒有按鈕 | `TaskPage.test.tsx` |
| 輸入框有字時站換了先不切；清空後切；按按鈕草稿留著 | `TaskPage.test.tsx` |
| 沒有新請求 | 沿用 `taskPage.budget.test.tsx` 的請求預算，切換跟隨、暫停不增加請求數 |
| 按鈕滑鼠移上去換字 | 檢查兩段字都在 DOM 且 CSS 規則存在（jsdom 沒有 `:hover`，不模擬） |

要真瀏覽器才看得到的（脈動動畫、移上去變紫、聊天室式的整體感）：驗證站證據，見 tasks。

## 10. Integration & Migration Notes

先 1 後 2。1 單獨合併時沒有任何人用 `useFollow`，CI 照綠。2 才改畫面。網址格式不變（`#/task/N`、`#/task/N/<站>` 都早就存在），舊書籤照開，只是現在開出來是暫停。

## 11. Open Questions / Risks

| 項 | 說明 |
|---|---|
| 送出會不會清掉草稿 | 假設各處送出後都把草稿設成空字串（需求 3.2「送出」）。實作站要逐一確認 `Review`、`Triage`、`WontDo` 三處；沒清的那一處會讓「先不切」卡住，要在那一塊的 PR 說明 |
| 「有字」是全頁的 | 在別的站打的字也讓跟隨中的畫面不切。這是照需求「輸入框有字」的最簡讀法，不是漏做 |
| `anchor` 在 `settled` 前不記 | 網址帶站打開、規格還沒讀完時，`current` 可能還會變；等 `settled` 才記，避免一打開就出「有新進度」 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.2、1.6 | 6.1 `following`、`shown`；6.4 接線 |
| 1.3 | 6.1 `pause()`；6.4 `select`；`StepRail` 上下鍵本來就走 `onSelect` |
| 1.4 | 6.1「點到的站就是 current」；6.4 `select` |
| 1.5 | 6.1 `following`（網址有站就是暫停）與 `anchor` |
| 2.1 | 6.3 放在 nav 裡 `StepRail` 後面 |
| 2.2 | 6.3 `on` |
| 2.3 | 6.1 `mode = paused`；6.3 |
| 2.4 | 6.1 `mode = news`、`newsStation`；6.3 |
| 2.5 | 6.3 CSS 換字 |
| 2.6 | 6.3 `follow()`；6.1 |
| 3.1 | 6.1 `shown` 凍住；`DraftStore.filled`（6.2） |
| 3.2 | 6.1「輸入框清空或送出」 |
| 3.3 | 6.3 `news` 點了 `follow()`；草稿在 `DraftProvider`，不受影響 |
| 4.1 | 6.4 拿掉 `showGoto`；第 5 節 `ThreeColHead.tsx` |
| 4.2 | 6.1 `closed` → `mode = none`；6.3 |

每一塊都對得到驗收條件：Boundary 1 對 1.x、3.x；Boundary 2 對 2.x、4.x 與畫面接線。
