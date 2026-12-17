# 設計文件 — mobile-home-parity

## 1. Overview

手機的待決定頁與產線頁補四樣電腦版首頁已有的東西：每 10 秒重讀、橫幅、四張現況卡、新關卡的頁內提示。

**全部重用電腦版現成的零件與資料來源。** 手機只是另一種擺法：同一條 `usePoll`、同一組橫幅元件、同一個 `computeCards`、同一個 `GateTip`。不新增路由，不新增送 GitHub 事件的動作，電腦版不動。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 手機兩頁重讀，數字與橫幅跟電腦版同一時刻一致 | 新任務、即時用量、手機任務頁、審查與驗證關卡、跑派工：requirements 已列「不包含」 |
| 重讀失敗保留舊資料並顯示橫幅 | 已完成頁、規格頁、答覆頁、規格書頁、更多頁的自動重讀：有輸入框，會洗掉字 |
| 頁內提示在手機每一頁出現，沒有「允許桌面通知」 | 現況卡點了有反應 |
| 手機可點的東西高度不低於 44 像素 | 改電腦版任何畫面 |

## 3. Boundary Commitments

| 塊 | 做什麼 | 對到的驗收條件 |
|---|---|---|
| A. 手機重讀 | `App.tsx` 讓手機的待決定頁與產線頁啟動 `usePoll`，兩頁的 `tasks`、`now` 改用重讀後的版本，額度跟著重讀 | Requirement 1 |
| B. 手機橫幅 | 新元件 `MobileBanners`，放在待決定頁與產線頁上方；產線頁原有的關聯讀取失敗列併進來 | Requirement 2 |
| C. 手機現況卡 | 新元件 `MobileStatusCards`，放在產線頁最上面 | Requirement 3 |
| D. 手機頁內提示 | `MobileShell` 在頂端下面畫 `GateTip`；`GateTip` 加一個旗標藏掉桌面通知那一行 | Requirement 4 |

依賴順序：A 先。B 等 A（要重讀的 `stale`、`gaps`、額度）。C 等 B（兩塊都改 `MobileLine.tsx`，同一時間改會衝突）。D 等 A（兩塊都改 `App.tsx`）。C、D 彼此不用等。

## 4. Architecture

```mermaid
flowchart LR
  Poll[usePoll] --> App[App.tsx]
  App --> Home[MobileHome]
  App --> Line[MobileLine]
  App --> Shell[MobileShell]
  Home --> Banners[MobileBanners]
  Line --> Banners
  Line --> Cards[MobileStatusCards]
  Shell --> Tip[GateTip]
  Cards --> Compute[computeCards]
```

| 元素 | 說明 |
|---|---|
| `usePoll` | 電腦版首頁那一條。手機兩頁開著時啟動，間隔、失敗處理、分頁看不見就暫停都沿用 |
| `MobileBanners` | 重用 `CredentialBanner`、`QuotaBanner`、`LoadGapBanner`、`RetryBar`、`StaleBanner`，順序與電腦版 `Home.tsx` 相同 |
| `MobileStatusCards` | 呼叫 `computeCards` 取數字，只畫標題與數字 |
| `GateTip` | 電腦版同一個元件，加 `hideDesktopAllow` 旗標 |

憑證規則：沒有新增任何憑證處理。重讀走既有的 `GET /api/poll`，額度走既有的 `GET /api/quota`，前端不持有憑證。

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/App.tsx` | 手機兩頁啟動 `usePoll`；`now`、`tasks`、額度、`stale`、`gaps` 傳給手機兩頁；把 `stale`、`gaps` 傳給橫幅；把 `watch.toast` 傳給 `MobileShell` | A、B、D |
| `src/web/mobile/MobileHome.tsx` | 頂端放 `MobileBanners` | B |
| `src/web/mobile/MobileLine.tsx` | 頂端放 `MobileBanners`（取代原本單獨的 `RetryBar`）與 `MobileStatusCards` | B、C |
| `src/web/mobile/MobileBanners.tsx`（新） | 五條橫幅 | B |
| `src/web/mobile/MobileStatusCards.tsx`（新） | 2×2 現況卡 | C |
| `src/web/mobile/MobileShell.tsx` | 頂端下面放 `GateTip`，收 `toast` | D |
| `src/web/notify/GateTip.tsx` | 加 `hideDesktopAllow` 旗標 | D |
| `src/web/mobile/mobile.css` | 橫幅、現況卡、頁內提示的手機樣式 | B、C、D |

`.factory/contract.json` 不改：預覽用既有起法，驗證站把視窗設成手機寬度。沒有新增預覽造情境的方法。

## 6. Components & Interfaces

### A. 手機重讀 — Full Block（碰輪詢與請求量）

`usePoll` 的 `active` 現在只在 `!isMobile` 時為真。改成：

| 條件 | `active` |
|---|---|
| 電腦版，頁面是 `home`、`task`、`usage` | 為真，照舊 |
| 手機，`rawRoute.page` 是 `m-home` 或 `m-line` | 為真，新增 |
| 手機，其他頁（`m-done`、`m-spec`、`m-answer`、`m-specs`、`m-spec-view`、`m-learn`、`m-more`） | 為假 |

離開那兩頁，`active` 變假，`usePoll` 自己中止請求並取消排程；回來立刻讀一次（沿用既有行為）。這兩條對到驗收 1.2、1.5。

手機兩頁拿到的資料：

| 欄位 | 從哪來 |
|---|---|
| `tasks` | `useQueuedLocal(poll.tasks ?? ready.tasks)`，電腦版同一個 `pageTasks` |
| `now` | `useClock` 的 `clockNow`，電腦版同一個。手機的 `polling` 旗標在這兩頁也為真 |
| 底部「待決定」筆數 | `waitingCards(pageTasks).length`，取代現在的 `ready.tasks` |
| 額度 | `poll.rate` 轉 `quotaFromRate`，沒有就用 `useQuotaState` 讀到的；`useQuotaState` 的 `active` 在手機兩頁也為真 |
| `stale`、`gaps`、`intervalMs` | `usePoll` 的輸出 |

重讀失敗：`usePoll` 失敗時不動 `tasks`，只記 `stale`（既有行為），所以 1.4「保留上一次的資料」成立。成功時 `stale` 變 `null`，橫幅消失（2.4）。

其他手機頁（答覆頁、規格頁等）的 `tasks` 維持 `ready.tasks`，不接重讀，輸入框不會被洗掉。

### B. 手機橫幅 — Summary Only

`MobileBanners` 收 `info`、`version`、`relations`、`quota`、`readAt`、`gaps`、`stale`、`intervalMs`、`staleLevel`，照 `Home.tsx` 的順序畫五條：`CredentialBanner`、`QuotaBanner`、`LoadGapBanner`、`RetryBar`、`StaleBanner`。條件與文字都在那五個元件裡，所以與電腦版自然相同（2.1、2.2）。`MobileLine` 原本單獨畫的 `RetryBar` 移進來，避免同一頁出現兩條。手機樣式只管折行（`overflow-wrap: anywhere`，不出橫向捲軸）與按鈕 `min-height: 44px`（2.5、2.6）。

每個要畫的欄位的來源（4.4）：

| 欄位 | 從哪來 |
|---|---|
| 憑證狀態 | `CredentialBanner` 的 `info`、`version`、`relations`，已存在 |
| 額度 | `Quota`，來自 A 塊的額度欄位 |
| 沒讀到的幾類 | `LoadGap[]`：`poll.gaps === null ? loadGaps(load.lines) : pollGaps(poll.gaps)`，電腦版同一行 |
| 關聯讀取失敗 | `RelationsRetryContext`，已存在 |
| 重讀失敗 | `Stale`、`useStaleLevel`，已存在 |

### C. 手機現況卡 — Full Block（數字要與電腦版一致，失敗不能畫成 0）

`MobileStatusCards` 的輸入與 `StatusRow` 相同：`tasks`、`now`、`pollAt`、`gaps`、`relations`。它呼叫同一個 `computeCards(tasks, now, runs, relations, handling)`，所以數字同一個來源（3.5）。`runs` 來自 `useStationRuns(pollAt)`，`handling` 來自 `useHandlingCtx(tasks)`，與 `StatusRow` 一樣。

| 欄位 | 從哪來 |
|---|---|
| 標題 | `Card.label` |
| 數字 | `Card.count` |
| 讀取失敗 | `Card.failed` |
| 順序 | `computeCards` 回傳的順序（待決定、重大與重要、進行中、待派工與等待中） |

| 情況 | 行為 |
|---|---|
| `Card.failed` 為真 | 數字位置寫「讀取失敗」，不寫 0（3.6） |
| `Card.count` 是 0 且沒失敗 | 寫 0（3.7） |
| 其他 | 標題加數字，不畫說明行、清單與輪播 |

排版：兩欄兩列，卡片用 `<div>`，不是連結也沒有點擊處理（3.4）。卡片 `min-height: 44px`。`MobileHome`（待決定頁）不放它（3.3）。

### D. 手機頁內提示 — Summary Only

`MobileShell` 多收 `toast`，在 `m-header` 與 `m-main` 之間畫 `GateTip`，所以手機每一頁都有（4.2）。`GateTip` 加 `hideDesktopAllow`：為真就不畫 `gate-tip-foot`，內容、叉、「還有 N 筆」、自動收起都不動（4.3、4.4、4.5）。叉與「還有 N 筆」按鈕在手機樣式裡 `min-height: 44px`（4.6），標題 `overflow-wrap: anywhere`（4.7）。

畫面欄位來源：全部是 `GateTip` 現有的，`toast` 是 `useGateWatch` 的 `watch.toast`，已存在。

## 7. Data Models

不新增型別，不新增持久化。

## 8. System Flows

```mermaid
sequenceDiagram
  participant P as 手機畫面
  participant U as usePoll
  participant S as server
  P->>U: 在待決定頁或產線頁，active 為真
  U->>S: GET /api/poll（每 10 秒）
  S-->>U: tasks、gaps、rate
  U-->>P: 換 tasks，橫幅依新資料重算
  U->>S: GET /api/poll（失敗）
  U-->>P: 保留舊 tasks，stale 橫幅出現
```

### 請求量（4.6）

| 塊 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 手機重讀 | 畫面在待決定頁或產線頁且分頁看得見時每 10 秒一次 | 一次 `GET /api/poll`，與電腦版首頁同一條，server 讀的是同一份快取 |
| 額度 | 輪詢沒帶額度時，每輪結束一次 | 一次 `GET /api/quota`，讀一個快取。預覽的 seed 模式才會發生 |
| 現況卡 | 每次 `tasks` 換新 | 在記憶體裡算 `computeCards`，不讀網路與檔案 |

手機分頁看不見時 `usePoll` 暫停計時器（既有行為），所以背景的手機不耗請求。

## 9. Testing Strategy

| 要驗 | 怎麼驗 |
|---|---|
| 兩頁重讀、其他頁不重讀、離開就停 | 元件測試：假計時器，依序停在 `m-home`、`m-line`、`m-done`、`m-answer`，數 `/api/poll` 的請求數 |
| **請求預算** | 測試：手機停在產線頁，假計時器走 60 秒，`/api/poll` 不超過 7 次，`/api/quota` 不超過 7 次，其他 `/api/*` 的請求不因重讀增加。超過就紅。跑在 `commands.test` 裡 |
| 失敗保留舊資料、橫幅出現與消失 | 元件測試：第一次成功、第二次失敗、第三次成功 |
| 橫幅與電腦版同條件 | 元件測試：同一組輸入餵 `Home` 與 `MobileBanners`，出現的橫幅文字相同 |
| 現況卡 | 元件測試：四張順序、2×2、0 筆、四位數、單張讀取失敗寫讀取失敗、不能點（沒有連結、沒有按鈕）、待決定頁沒有 |
| 現況卡與電腦版一致 | 測試：同一份 `tasks` 下，`MobileStatusCards` 的數字等於 `StatusRow` 的 |
| 頁內提示 | 元件測試：`hideDesktopAllow` 時沒有「允許桌面通知」也沒有「瀏覽器已拒絕桌面通知」；叉收起且鈴鐺紅點照舊；每個 `m-*` 頁都畫得出來 |
| 看得到的畫面 | 驗證站證據：視窗設成手機寬度，錄產線頁（現況卡、橫幅）、待決定頁（橫幅）、有提示時的頂端 |

## 10. Integration & Migration Notes

1. A 先合併。
2. B 等 A。
3. C 等 B。
4. D 等 A，與 B、C 並行。

沒有資料遷移、沒有設定。電腦版畫面不變。

## 11. Open Questions / Risks

| # | 事 | 我怎麼處理 | 風險 |
|---|---|---|---|
| 1 | `App.tsx` 同時是 A、B、D 的改動點 | 照第 3 節的順序，同時只有一塊在改它 | 順序被打破會衝突 |
| 2 | `polling` 旗標被 `useClock`、`useUsage` 以外的地方共用 | 只放寬 `usePoll` 與 `useClock` 的條件，用量頁仍只在電腦版 | 實作時多放寬了會讓用量頁在手機多讀；請求預算測試會抓到 |
| 3 | requirements 的四題是照建議走的 | 見 requirements；猜錯要退回 requirements | 無 |

## 12. Requirements Traceability

| 驗收條件 | 對到的塊 |
|---|---|
| R1.1 兩頁每 10 秒重讀 | A |
| R1.2 其他頁不重讀 | A |
| R1.3 重讀成功換新資料與筆數 | A |
| R1.4 失敗保留舊資料並出橫幅 | A、B |
| R1.5 離開就停 | A |
| R2.1 兩頁上方顯示橫幅 | B |
| R2.2 與電腦版同條件同文字同等級 | B |
| R2.3 重讀失敗橫幅 | A、B |
| R2.4 重讀成功橫幅消失 | A、B |
| R2.5 長文字折行 | B |
| R2.6 按鈕不低於 44 像素 | B |
| R3.1 產線頁最上面四張，順序同電腦版 | C |
| R3.2 2×2，只有標題與數字 | C |
| R3.3 待決定頁沒有現況卡 | C |
| R3.4 不能點 | C |
| R3.5 數字同一個資料來源 | C |
| R3.6 讀取失敗寫讀取失敗 | C |
| R3.7 0 顯示 0 | C |
| R4.1 頂端下面顯示提示 | D |
| R4.2 每一頁都能出現 | D |
| R4.3 沒有桌面通知那兩行 | D |
| R4.4 叉收起不改任務 | D |
| R4.5 自動收起 | D |
| R4.6 按的東西不低於 44 像素 | D |
| R4.7 長標題折行 | D |

塊對不到驗收條件的：沒有。
