# 技術設計 — live-data-age

## 1. Overview

在頂端鈴鐺左邊加一格「即時資料多久前更新」。資料全部是現成的：`usePoll` 已經有 `status`、`stale`、`lastOk`、`intervalMs`，`useClock` 已經每秒算一次「畫面上的現在」。這次只把它們接到頂端，不新增任何請求、不改重讀的頻率。另外在 `CONTEXT.md` 加「即時資料」一條。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 頂端新增一格，三種寫法（N 前更新、更新中、警告） | 回到產線時馬上重讀 |
| 只在產線、任務頁、用量三頁畫；展示版不畫 | 改重讀頻率、改 `usePoll` |
| `CONTEXT.md` 加「即時資料」 | 手機外殼的這一格 |
| | 動原本的失敗橫幅 |

## 3. Boundary Commitments

| Boundary | 內容 | 可獨立完成 |
|---|---|---|
| 名詞 | `CONTEXT.md` 加「即時資料」 | 是，純文件 |
| 顯示格 | 時間文字函式、頂端那一格、App 把輪詢狀態經 context 傳下去、樣式 | 是，不依賴名詞那一塊 |

兩塊互不點名對方的新增物，不用 `blocked-by`。

## 4. Architecture

```mermaid
flowchart LR
  P[usePoll] --> A[App.tsx]
  C[useClock] --> A
  A --> X[LiveAgeProvider]
  X --> T[TopBar]
  T --> L[LiveAgeCell]
```

| 節點 | 說明 |
|---|---|
| usePoll、useClock | 現有。不改 |
| App.tsx | 組出一個值，放進 `LiveAgeProvider` |
| LiveAgeProvider | 新的 context，跟 `VersionProvider`、`UsageMenuProvider` 同一個理由：`Shell` 有十處呼叫，不逐層傳 |
| LiveAgeCell | 唯一讀 context 的元件，只有它每秒重畫 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `CONTEXT.md` | 「這個產品」加「即時資料」 |
| `src/web/poll/liveAge.ts` | 新增。把秒數與狀態轉成文字 |
| `src/web/poll/liveAge.test.ts` | 新增。文字函式的測試 |
| `src/web/nav/LiveAgeContext.tsx` | 新增。context 與 Provider |
| `src/web/nav/LiveAgeCell.tsx` | 新增。頂端那一格 |
| `src/web/nav/LiveAgeCell.test.tsx` | 新增。畫面與請求預算的測試 |
| `src/web/nav/TopBar.tsx` | 改。鈴鐺左邊放 `LiveAgeCell` |
| `src/web/App.tsx` | 改。組值、包 Provider |
| `src/web/styles/` 底下現有的頂端樣式檔 | 改。加這一格的樣式（實作站找頂端 `.top-right` 所在的那一檔） |

## 6. Components & Interfaces

### 6.1 時間文字（Full Block）

`src/web/poll/liveAge.ts`

| 項目 | 規則 |
|---|---|
| `liveAgeText(now, lastOk)` | 回傳字串。`secs = floor((now − lastOk) / 1000)`，小於 0 當 0 |
| 小於 60 秒 | `N 秒前更新` |
| 60 秒到不滿 1 小時 | `N 分前更新`，N 是 floor(秒 / 60) |
| 1 小時以上 | `N 時前更新`，N 是 floor(秒 / 3600)。不再往天走（廠主沒要） |
| `now` 或 `lastOk` 讀不懂 | 回傳 `null`，那一格不畫（不寫猜的數字） |

分與時的單位字跟產線卡片的 `ageShort` 同一套，但 `ageShort` 沒有秒，也沒有「前更新」，所以另寫，不改它。不讀瀏覽器時鐘：`now` 一律是 `useClock` 的值。

### 6.2 Context（Summary Only）

`LiveAgeContext.tsx` 提供 `{ show, now, lastOk, reading, stale, }`。

| 欄位 | 從哪來 |
|---|---|
| `show` | App.tsx 的 `polling && !SHOWCASE`。`polling` 已經是「產線、任務頁、用量、電腦版」；手機版 `polling` 也會為真（`onMobileLive`），所以 `show` 另外要 `!isMobile`（手機版外殼不畫） |
| `now` | `clockNow`（`useClock`，每秒） |
| `lastOk` | `poll.lastOk`（沒重讀過就是打開那一次的，滿足 Requirement 2 第 9 條） |
| `reading` | `poll.status === "reading"` |
| `stale` | `poll.stale`（`Stale \| null`，`at` 是最後一次成功的時間） |

沒有 Provider 時（其他測試單獨畫 TopBar）預設 `show: false`，那一格不畫，現有測試不用改。

### 6.3 LiveAgeCell（Full Block，唯一碰顯示邏輯的塊）

`LiveAgeCell.tsx`，放在 `TopBar` 的 `data-top="bell"` 前面，`.top-right` 裡的第一格。

| 狀態 | 判斷（依序） | 畫什麼 |
|---|---|---|
| 不畫 | `!show`、或 `lastOk` 與 `now` 都讀不懂 | `null` |
| 警告 | `stale !== null` | 警告圖示 `Warn` 加「畫面停在 HH:MM，不是最新」，HH:MM 用 `staleMain(stale.at)`（`UpdatedAt.tsx` 現有，同一句話只有一個出處）。黃色 `warning` |
| 更新中 | `reading` | 小的讀取圖示（`LoadWait` 或現有讀取圖示）加「更新中…」 |
| 平常 | 其他 | `liveAgeText(now, lastOk)`，數字用等寬數字 |

| 欄位 | 在畫面這一側從哪拿到 |
|---|---|
| N 秒／分／時 | 新增的 `liveAgeText`，輸入是 context 的 `now`、`lastOk`（現有型別 `ClockTick`、`PollStamp`） |
| 警告的 HH:MM | 現有 `Stale.at`（`usePoll.ts`）加現有 `staleMain` |
| 讀取中 | 現有 `PollView.status` |
| 圖示 | 現有 `icons/index.ts` 的 `Warn`、`LoadWait` |

優先順序：失敗壓過更新中。重讀失敗之後下一輪開始讀時 `status` 是 `reading`，但 `stale` 還沒清；這時要不要寫「更新中…」？照上表，`stale !== null` 先判，所以仍寫警告，直到成功才清（Requirement 2 第 6、8 條）。

無障礙：整格 `role="status"`，但文字每秒變，不用 `aria-live`，免得螢幕閱讀器每秒唸。警告與更新中換狀態時才有意義，所以只在 `stale` 與 `reading` 變的時候設 `aria-live="polite"`，平常 `off`。

### 6.4 TopBar 與 App（Summary Only）

`TopBar.tsx` 加一行 `<LiveAgeCell />`。展示版與手機版由 `show` 擋，`TopBar` 不另判。`App.tsx` 用 `useMemo` 組值，包在現有 Provider 外層或內層都行。

### 6.5 CONTEXT.md（Summary Only）

加一條「即時資料」，內容照 Requirement 3 第 1 到 4 條。放在「這個產品」一節裡跟「重讀」（`#### 重讀`）相鄰的地方，實作站找得到就放那裡。文件用繁體中文、句子短、全形逗號。

## 7. Data Models

沒有新資料。Context 的值是上面五個欄位，全部在記憶體，不存。

## 8. System Flows

```mermaid
sequenceDiagram
  participant P as usePoll
  participant K as useClock
  participant A as App
  participant L as LiveAgeCell
  P->>A: lastOk status stale
  K->>A: now 每秒
  A->>L: context 值
  L->>L: 算文字
```

| 量 | 值 |
|---|---|
| 多久被叫一次 | 這一格每秒重畫一次（跟著 `useClock` 的每秒 tick）。`useClock` 本來就每秒 tick，這次不新增計時器 |
| 一次做多少事 | 一次減法與兩次整數除法，不讀檔、不發請求 |
| 新增的請求 | 0。這一格不讀任何東西 |

`App` 本身每秒因為 `clockNow` 重畫，這是現狀，不是這一筆加的。context 值放進 `useMemo`，依賴 `clockNow` 等五項；只有 `LiveAgeCell` 讀它，所以多出來的成本只有那一格。

時鐘與資料時間分開：`now` 每秒變，`lastOk` 只在重讀成功時變，兩個各自傳，不合成一個。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| `liveAgeText` | 0、59、60、3599、3600 秒的邊界；`lastOk` 比 `now` 晚；讀不懂回 `null` |
| Requirement 1 第 1、2、3、5 條 | 畫 `TopBar`：三頁有、其他頁沒有、展示版沒有、手機版沒有 |
| Requirement 2 第 1 到 5 條 | 給 context 值：平常、更新中、時間推進後文字變 |
| Requirement 2 第 6 到 9 條 | 失敗時是警告；`stale` 清掉後回平常；沒有重讀過用打開時間 |
| Requirement 2 第 10 條 | 數字的 class 帶等寬數字 |
| Requirement 3 | 讀 `CONTEXT.md`，斷言有「即時資料」與 `_避免_` 三詞 |
| **請求預算** | 畫一分鐘假時鐘（`vi.useFakeTimers`），數 `fetch` 呼叫：這一格存在與否，次數都一樣（等於 `usePoll` 該有的次數）。上限寫死，超過就紅。跑在 `commands.test` 裡 |

預覽造情境：不需要。畫面用現有的 `seed-poll-ms` 與 `seed-fail` 就造得出平常、更新中、失敗，不登記新的 `preview.scenarios`。

## 10. Integration & Migration Notes

沒有資料或設定的遷移。兩塊任意順序上線。樣式用現有的設計 token，深色與淺色一起驗。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| Requirement 1 第 4 條與現狀不完全一致 | 產線、任務頁、用量三頁之間切換，輪詢一直開著，不會多讀，這是廠主說的情況。但從**其他頁**（例如設定）回來，`usePoll` 的 `leftHome` 會馬上讀一次（`usePoll.ts` 第 169 行）。這一筆不動 `usePoll`，所以那條行為照舊。要不要連它也拿掉，是另一個決定，不在這一筆。實作站不要為了滿足字面去改 `usePoll` |
| 分頁看不見時 | `usePoll` 暫停計時器，這一格的秒數會一直走到回來。這是對的：它就是在說「資料有多舊」 |
| 窄視窗 | 頂端空間不夠時，這一格先收成只剩圖示與數字，實作站照方案檔的窄版做 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1.1、1.2、1.3、1.5 | 6.2 的 `show`、6.3 `LiveAgeCell`、6.4 |
| Requirement 1.4 | 第 11 節；不新增請求（第 8 節） |
| Requirement 2.1、2.2 | 6.1 `liveAgeText` |
| Requirement 2.3、2.4 | 6.3（跟著 `useClock` 每秒；`lastOk` 一變文字就回 0 秒） |
| Requirement 2.5 | 6.3 更新中那一列 |
| Requirement 2.6、2.7、2.8 | 6.3 警告那一列；橫幅沿用現有，不動 |
| Requirement 2.9 | 6.2 `lastOk` 欄位 |
| Requirement 2.10 | 6.3 平常那一列 |
| Requirement 3.1 到 3.4 | 6.5 |
