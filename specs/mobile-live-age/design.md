# 技術設計 — mobile-live-age

## 1. Overview

在 `specs/live-data-age/` 做好的那一格之上，讓手機頂端也畫它。資料全是現成的：App 已經組好 `LiveAgeProvider` 的值，手機外殼本來就包在它裡面。要改的只有三件事：App 的 `show` 條件放寬到手機會重讀的那幾頁、手機頂端放 `LiveAgeCell`、手機頂端的樣式。不新增請求、不新增計時器。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 手機頂端、鈴鐺左邊放同一個 `LiveAgeCell` | 改 `liveAgeText`、文字、倒數寫法 |
| `show` 在手機的六個重讀頁為真 | 改 `usePoll`、重讀頻率 |
| 窄螢幕：先截 Fac Console，這一格與鈴鐺不縮 | 手機頂端的頭像（#2066） |
| | 動電腦版頂端的樣式 |

## 3. Boundary Commitments

| Boundary | 內容 | 可獨立完成 |
|---|---|---|
| 手機這一格 | `App.tsx` 放寬 `show`、`MobileShell.tsx` 放 `LiveAgeCell`、`mobile.css` 樣式、測試 | 是。一塊就夠，三處改動互相點名，拆開任何一塊單獨合併都看不到東西 |

點名的東西都已經在 code 裡：`LiveAgeCell`、`LiveAgeProvider`、`liveAgeText` 是 `live-data-age` 做好並上線的，不是別塊新增的。

## 4. Architecture

```mermaid
flowchart LR
  P[usePoll] --> A[App.tsx]
  C[useClock] --> A
  A --> X[LiveAgeProvider]
  X --> M[MobileShell]
  X --> T[TopBar]
  M --> L[LiveAgeCell]
  T --> L
```

| 節點 | 說明 |
|---|---|
| usePoll、useClock、LiveAgeProvider、LiveAgeCell | 現有。不改 |
| App.tsx | 只改 `liveShow` 那一行 |
| MobileShell | 在 `<Bell>` 前面多放 `<LiveAgeCell />` |
| mobile.css | 這一格在 `.m-header` 裡的樣式 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/App.tsx` | 改。`liveShow` 去掉 `!isMobile` |
| `src/web/mobile/MobileShell.tsx` | 改。頂端鈴鐺左邊放 `LiveAgeCell` |
| `src/web/mobile/mobile.css` | 改。`.m-header .live-age` 的樣式，Fac Console 先截 |
| `src/web/mobile/mobile.test.tsx` | 改。加手機頂端這一格的測試 |
| `src/web/nav/LiveAgeCell.test.tsx` | 改。加請求預算的測試的手機情況（若放這裡） |

## 6. Components & Interfaces

### 6.1 show 條件（Full Block）

`App.tsx` 的 `liveShow` 現在是 `polling && !SHOWCASE && !isMobile`，改成 `polling && !SHOWCASE`。

| 情況 | `polling` | `show` |
|---|---|---|
| 手機 `m-home`、`m-line`、`m-spec`、`m-answer`、`m-review`、`m-verify`（已有 `ready`） | 真（`onMobileLive`） | 真 |
| 手機其他頁（已完成、更多、任務頁、規格列表） | 假 | 假 |
| 手機，`ready` 還沒到 | 假 | 假 |
| 展示版 | 任何 | 假（`!SHOWCASE`） |
| 電腦版 | 不變 | 不變 |

`polling` 已經把「手機只有這六頁重讀」排好，不另外重寫一份頁面清單。

| 欄位 | 在畫面這一側從哪拿到 |
|---|---|
| `now`、`lastOk`、`reading`、`stale` | 現有 `LiveAgeValue`，同一個 `liveAge` 物件，手機與電腦版共用 |

沒有新欄位。

**第一次重讀之前：** `clockNow` 在第一次輪詢回來前是空字串，`lastOk` 在手機是 `ready` 到手時的值。手機外殼已經有同一個問題的處理（`mobileNow`），但 `LiveAgeCell` 讀 context 的 `now`，不讀它。`liveAgeText` 對讀不懂的輸入回 `null`，那一格不畫，等第一秒 tick 就有。實作站照這個行為，不為了第一秒去改 context 的 `now`。

### 6.2 MobileShell 與樣式（Summary Only）

`MobileShell.tsx` 的 `<header className="m-header">` 裡，`<Bell>` 前面放 `<LiveAgeCell />`。`.m-header` 已經是 `display: flex; flex-wrap: nowrap`。

`mobile.css` 加 `.m-header .live-age`：

| 規則 | 對到 |
|---|---|
| `flex: none`、`white-space: nowrap` | 不縮、不換行（Requirement 3.2） |
| 已有 `.m-repo` 的 `flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis` | 放不下先截 Fac Console（Requirement 3.1），不改它 |
| 小字、淡色、`tabular-nums` | 樣式與電腦版同一格，沿用 `.live-age`、`.live-age-num` 的 class（它們不依賴 `.top-bar`，但 `.live-age` 的 `display`、`font-size`、`color` 與警告的外框是掛在 `.top-bar .live-age` 底下，手機要另寫） |
| 警告 `.live-age-warn` 的黃色外框、底色 | 同電腦版的值，改掛在 `.m-header` 底下 |

鈴鐺按鈕保持 `.m-header .bell-button` 的 44px，不動它。

### 6.3 320px 寬放得下嗎

左右 padding 各 16px，gap 8px，鈴鐺 44px。可用寬度 320 − 32 = 288。警告文字「畫面停在 HH:MM，不是最新」約 12 字加圖示加外框，小字 12px 約 170 至 180px。288 − 44 − 8 − 8 − 180 ≈ 48px 留給 Fac Console，已經幾乎全截，但這一格與鈴鐺都在。這是 Requirement 3.3 的依據；實作站要用 320px 寬的測試證實（測試裡 jsdom 沒有版面，所以這一條靠驗證站的證據，見第 9 節）。

## 7. Data Models

沒有新資料。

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
| 多久被叫一次 | 這一格每秒重畫一次，跟著 `useClock` 的 tick。手機的 `useClock` 在 `polling` 時本來就開著，這次不新增計時器 |
| 一次做多少事 | 一次減法與整數除法，不讀檔、不發請求 |
| 新增的請求 | 0 |

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| Requirement 1.1、1.2 | 渲染 App 在手機寬度，路由六頁各有這一格，已完成、更多、任務頁、規格列表各沒有 |
| Requirement 1.3 | 展示版手機沒有這一格 |
| Requirement 1.4 | 請求預算：假時鐘跑一分鐘，數 `fetch` 呼叫，這一格存在與否次數一樣，上限寫死。跑在 `commands.test` 裡 |
| Requirement 2.1 到 2.6 | 給 context 值，在 `MobileShell` 裡畫：平常、更新中、失敗警告、時間推進、失敗後成功回平常。`LiveAgeCell` 本身的測試已存在，不重寫；只驗它掛在手機頂端 |
| Requirement 2.7 | 電腦版 `TopBar` 現有的測試照樣過，不改 |
| Requirement 3.1、3.2 | 讀 `mobile.css`，斷言 `.m-header .live-age` 是 `flex: none` 與 `nowrap`，`.m-repo` 仍可截；鈴鐺 44px 的規則沒被改 |
| Requirement 3.3 | 驗證站證據：360 與 320 兩種寬度、失敗警告，錄到這一格與鈴鐺都在。jsdom 量不到版面，所以不寫成測試 |

預覽造情境：不需要。現有 `seed-poll-ms`、`seed-fail` 造得出平常、更新中、失敗，不登記新的 `preview.scenarios`。

## 10. Integration & Migration Notes

沒有資料或設定的遷移。#2066 也改同一行（`MobileShell.tsx` 的 `<header>`）。放的位置：這一格在鈴鐺左邊，頭像進來後的寬度由後做的那一筆重看（requirements 已定）。

## 跟別的規格重疊

| 編號 | 狀況 | 怎麼辦 |
|---|---|---|
| #2057 | 都改 `src/web/mobile/mobile.css`。對方改 `.m-tab-bar` 的位移，這一筆加 `.m-header .live-age`，加的不是同一個東西 | 不用等 |
| #2066 | 都改 `src/web/mobile/MobileShell.tsx` 的 `<header>` 與 `src/web/mobile/mobile.css` 的 `.m-header`，加的不是同一個東西（頭像選單與這一格） | 不用等。不掛 blocked-by，並行較快。後合併的那一筆處理版面衝突與 320px 寬度 |

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 頭像進來後 320px 放不放得下 | 警告全寫約 180px，加頭像後這一格與鈴鐺、頭像三者可能擠不下。這一筆按 requirements 只管沒有頭像的寬度；後做的那一筆重看 |
| 手機重讀間隔 | 手機的 `usePoll` 沿用同一份間隔，這一格的「N 秒前」會跟電腦版一樣在間隔內往上數再歸零，這是對的 |
| 分頁看不見時 | `usePoll` 暫停，秒數一直走到回來，跟電腦版一致 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1.1、1.2、1.3 | 6.1 `show` 條件 |
| Requirement 1.4 | 第 8 節；6.1 不新增請求 |
| Requirement 2.1 到 2.6 | 6.2 沿用 `LiveAgeCell`、`liveAgeText`（不改） |
| Requirement 2.7 | 第 5 節不動電腦版檔案；6.2 樣式只掛在 `.m-header` |
| Requirement 3.1、3.2 | 6.2 樣式 |
| Requirement 3.3 | 6.3 |
