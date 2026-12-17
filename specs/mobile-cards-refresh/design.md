# 設計文件 — mobile-cards-refresh

## 1. Overview

兩件事，各自獨立：

- 手機產線頁的四張現況卡改成可以點。點了在卡片下面展開那張卡算進去的任務，點一筆在新分頁開 GitHub。
- 手機規格頁與答覆頁加入每 10 秒重讀。重讀只換資料，不重掛輸入框，打到一半的字不會不見。

**全部重用現成零件。** 展開的清單用電腦版同一個 `computeCards` 的 `items`；重讀用同一條 `usePoll`；開 GitHub 用手機既有的 `GithubLinks`（它攔下 `#/task/<n>` 連結，改在新分頁開 GitHub）。不新增路由，不新增送 GitHub 事件的動作，不新增 API，電腦版不動。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 現況卡點開、列任務、點一筆開 GitHub | 已完成頁、更新日誌頁、更多頁的自動重讀（requirements 已列「不包含」） |
| 規格頁與答覆頁每 10 秒重讀，字不被洗掉 | 現況卡直接跳到某一筆任務、手機任務頁 |
| 重讀失敗保留舊資料並出橫幅 | 待決定頁的現況卡 |
| 手機可點的東西高度不低於 44 像素 | 改電腦版任何畫面 |

## 3. Boundary Commitments

| 塊 | 做什麼 | 對到的驗收條件 |
|---|---|---|
| A. 現況卡展開 | `MobileStatusCards` 的卡改成按鈕，點了在 2×2 下面展開任務列表；`MobileLine` 的 `GithubLinks` 已包住它，不用改 | Requirement 1 |
| B. 規格頁與答覆頁重讀 | `App.tsx` 讓 `m-spec`、`m-answer` 也啟動 `usePoll`，兩頁的 `tasks` 改用重讀後的版本並收橫幅；`MobileSpec` 跟著重讀成功時間再讀一次規格；重讀失敗保留舊資料 | Requirement 2 |

兩塊改的檔案不重疊（A 在 `MobileStatusCards`、`MobileLine`、`mobile.css`；B 在 `App.tsx`、`MobileSpec`、`MobileAnswer`），可以並行。兩塊都會動 `mobile.css`，各加自己的區段；同一檔不同區段，合併時若衝突由後合併的那一塊處理。

## 4. Architecture

```mermaid
flowchart LR
  Poll[usePoll] --> App[App.tsx]
  App --> Line[MobileLine]
  App --> Spec[MobileSpec]
  App --> Ans[MobileAnswer]
  Line --> Cards[MobileStatusCards]
  Cards --> Compute[computeCards]
  Line --> Links[GithubLinks]
  Spec --> Api["GET /api/specs/名稱"]
```

| 元素 | 說明 |
|---|---|
| `computeCards` | 電腦版同一個。`Card.items` 就是展開要列的任務 |
| `GithubLinks` | 手機既有。列表裡的 `<a href="#/task/N">` 被它攔下，改開 `https://github.com/<repo>/issues/N` |
| `usePoll` | 電腦版同一條。手機多兩頁啟動 |
| `GET /api/specs/<名稱>` | 既有，規格頁打開時就打這一條 |

憑證規則：沒有新增任何憑證處理。重讀走既有的 `GET /api/poll` 與 `GET /api/specs/<名稱>`，前端不持有憑證。

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/mobile/MobileStatusCards.tsx` | 卡改成按鈕，展開狀態、任務列表 | A |
| `src/web/mobile/MobileLine.tsx` | 不改（`GithubLinks` 已包住現況卡）。若展開狀態需要提升才改 | A |
| `src/web/mobile/mobile.css` | A：展開的卡、任務列；B：規格頁橫幅位置 | A、B |
| `src/web/App.tsx` | `onMobileLive` 加上 `m-spec`、`m-answer`；兩頁的 `tasks` 用 `pageTasks`；傳 `mobileBanners` 與重讀成功時間給兩頁 | B |
| `src/web/mobile/MobileSpec.tsx` | 收 `banners`、`readAt`；重讀成功時間一變就再讀一次規格；重讀失敗保留舊的 | B |
| `src/web/mobile/MobileAnswer.tsx` | 收 `banners`；頂端放橫幅 | B |

`.factory/contract.json` 不改：沒有新增預覽造情境的方法。預覽的 seed 模式本來就有進行中讀取失敗與多筆任務可以錄；規格頁重讀會不會變，沿用 `spec-auto-refresh` 登記的情境。

## 6. Components & Interfaces

### A. 現況卡展開 — Full Block（碰失敗不能畫成 0、點的是別人寫的標題）

`MobileStatusCards` 內部持有 `open: CellKey | null`。

| 規則 | 內容 |
|---|---|
| 卡 | `<button type="button" aria-expanded>`，取代原本的 `<div>`。`min-height: 44px` |
| 點卡 | `open` 是這一張就設成 `null`（收起）；否則設成這一張（換過去）（1.1、1.2、1.5） |
| 展開處 | 在 2×2 下面一個 `<section>`，標題是那張卡的 `label`。展開的卡加粗框與底色 |
| 列 | 照 `Card.items` 的順序，一筆一列：`#編號`、標題、`pill`；整列是 `<a href={item.href}>`，高度不低於 44 像素 |
| 點列 | `href` 是 `#/task/N`，由 `MobileLine` 的 `GithubLinks` 攔下，新分頁開 GitHub（1.4）。`MobileStatusCards` 自己不開視窗 |
| 沒有任務 | `Card.items` 空且 `Card.failed` 假：寫「沒有任務」（1.6） |
| 讀取失敗 | `Card.failed` 真：寫「這張卡讀取失敗，列不出任務」，不寫「沒有任務」（1.7） |
| 標題很長 | 標題 `overflow-wrap: anywhere`，折行（1.8） |
| 重讀成功 | `open` 是元件自己的狀態，`tasks` 換成新陣列時它不動；列表由新 `computeCards` 重算（1.10） |
| 待決定頁 | `MobileHome` 本來就不放這個元件，不動（1.11） |

欄位來源（4.4）：

| 欄位 | 從哪來 |
|---|---|
| 卡標題、數字、讀取失敗 | `Card.label`、`Card.count`、`Card.failed`，已存在 |
| 展開的任務編號 | `CardItem.number`，已存在 |
| 任務標題 | `CardItem.title`（`string \| null`），已存在。`null` 時寫「（沒有標題）」 |
| 旁邊那一格字 | `CardItem.pill`，已存在，電腦版同一格 |
| 連結 | `CardItem.href`，已存在 |
| 展開哪一張 | 新增，元件本地的 `useState<CellKey \| null>`，不持久化 |

`GithubLinks` 只攔 `#/task/N` 形狀的 `href`。如果 `CardItem.href` 不是這個形狀（例如別的卡用了別的連結），那一種連結點下去會走電腦版的路由。實作站要在測試裡對四張卡各驗一次：每一列的 `href` 都符合 `#/task/N`。

### B. 規格頁與答覆頁重讀 — Full Block（碰輸入框、碰請求量）

**輪詢啟動。** `onMobileLive` 現在是 `m-home` 或 `m-line`。加上 `m-spec` 與 `m-answer`。其他手機頁（`m-done`、`m-specs`、`m-spec-view`、`m-learn`、`m-more`）仍為假（2.9）。離開頁面 `active` 變假，`usePoll` 自己停（2.7）。

**資料。**

| 欄位 | 從哪來 |
|---|---|
| 答覆頁的任務 | `pageTasks`（`useQueuedLocal(poll.tasks ?? ready.tasks)`），取代 `load.ready.tasks`。任務找不到、不在等回答的判斷在 `MobileAnswer` 裡，照舊（2.8） |
| 規格頁的任務 | `pageTasks`，取代 `ready?.tasks` |
| 橫幅 | `mobileBanners`，`MobileHome`、`MobileLine` 用的同一份。`MobileSpec`、`MobileAnswer` 各多收一個 `banners` 並放在頂端（2.5、2.6） |
| 重讀成功時間 | `poll.polled ? poll.lastOk : null`，型別 `PollStamp \| null`，傳給 `MobileSpec` 當 `readAt` |

**規格頁重讀。** `MobileSpec` 現在只在 `name` 變時讀。改成 effect 依賴 `name` 與 `readAt`：`readAt` 換了就再讀一次（2.1）。

| 規則 | 內容 |
|---|---|
| 不回到讀取中 | 已有 `feature` 時重讀不動它，直到新結果回來。畫面不閃 |
| 成功 | `setFeature` 換成新的（2.3）；`setLoadError(null)`，橫幅消失（2.6） |
| 失敗，已有 `feature` | **不設 `loadError`**，保留 `feature`，另存一個 `Stale`（`at` 是最後成功的時間，`reason` 是錯誤文字），用 `StaleBanner` 畫（2.5）。現在失敗就整頁換成「讀不到」，那條路只留給「從來沒讀到過」 |
| 失敗，沒有 `feature` | 照舊：寫「讀不到：…」 |
| 舊回應 | 每次請求有遞增序號，不是最新的丟掉；元件卸載後的回應不處理。避免慢回應蓋掉新資料 |
| 輸入框 | `SpecBar` 的退回原因（`reason`、`returning`）是它自己的本地狀態。只要 `SpecBar` 不卸載，字就在。重讀成功但這一道仍待核准時，元件樹不變，字保留（2.4）。**重讀發現已經不是待核准**，`gate === null`，頁面改寫「這一筆現在沒有要核准的」，`SpecBar` 卸載（2.8）。這是要的：不讓廠主對已經變了的東西送出 |
| 送出後的重讀 | `onDone` 的 `load()` 照舊，它與輪詢的重讀共用同一個序號 |

**答覆頁重讀。** `MobileAnswer` 的 `text`、`to` 是它自己的本地狀態，頁面不重掛、只是 `task` 換成新物件，所以字與改判選項保留（2.4）。`waiting` 變假時顯示「這筆現在不在等回答」，輸入框卸載（2.8）；`text` 仍留在狀態裡，但看不到也送不出。`task` 變成 `null` 顯示「找不到任務 #N」。`MobileAnswerRoute` 的重讀失敗由 `usePoll` 保留舊 `tasks`，橫幅由 `MobileAnswer` 頂端的 `banners` 出現（2.5）。

### 與已完成頁的邊界

`m-done` 的 `tasks` 維持 `ready?.tasks`，不接重讀（2.9）。

## 7. Data Models

不新增型別，不新增持久化。`MobileSpec`、`MobileAnswer` 各多兩個選填的 props（`banners`、`readAt`）。

## 8. System Flows

```mermaid
sequenceDiagram
  participant P as 手機規格頁
  participant U as usePoll
  participant S as server
  U->>S: GET /api/poll（每 10 秒）
  S-->>U: tasks
  U-->>P: readAt 換了
  P->>S: GET /api/specs/名稱
  S-->>P: 新的規格
  P->>S: GET /api/specs/名稱（失敗）
  P-->>P: 保留舊規格，出重讀失敗橫幅
```

### 請求量（4.6）

| 塊 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 規格頁重讀 | 手機停在規格頁、分頁看得見時，每 10 秒一次 `/api/poll`，成功後再一次 `/api/specs/<名稱>` | `/api/poll` 與首頁同一條，讀快取；`/api/specs/<名稱>` 讀該功能 4 個檔（`spec.json` 與三份 md） |
| 答覆頁重讀 | 同上，每 10 秒一次 `/api/poll` | 一次，與首頁同一條 |
| 現況卡展開 | 點一下一次 | 在記憶體裡取 `Card.items`，不讀網路與檔案 |

規格頁每 10 秒最多 5 個讀取（1 次 poll、4 個檔）。乘起來約每秒 0.5 個檔案讀取，只在規格頁開著且分頁看得見時。離開頁面就停。

時鐘與資料時間分開：規格重讀只吃 `readAt`（資料進來的時間），不吃每秒走的 `clockNow`。

## 9. Testing Strategy

| 要驗 | 怎麼驗 |
|---|---|
| 點卡展開、再點收起、點另一張換過去 | 元件測試：四張卡各點一次，看 `aria-expanded` 與展開的標題 |
| 任務同順序、一筆一列、有編號標題與旁邊那一格 | 測試：同一份 `tasks` 下，展開的列等於 `computeCards` 同一張卡的 `items` |
| 0 筆寫「沒有任務」，讀取失敗寫失敗那一句 | 元件測試：沒有任務；進行中卡 `failed` |
| 每一列 `href` 都是 `#/task/N`、點了在新分頁開 GitHub | 測試：四張卡各驗；在 `GithubLinks` 裡點一列，斷言 `window.open` 的網址 |
| 長標題折行、44 像素 | 元件測試：很長的標題；樣式表有 `min-height: 44px` |
| 重讀後展開維持 | 元件測試：展開後換 `tasks`，仍展開、列表換新 |
| 待決定頁沒有現況卡 | 既有測試 |
| 規格頁與答覆頁重讀、離開就停、其他頁不重讀 | 元件測試：假計時器，依序停在 `m-spec`、`m-answer`、`m-done`、`m-more`，數 `/api/poll` 的請求數 |
| **請求預算** | 測試：手機停在規格頁，假計時器走 60 秒，`/api/poll` 不超過 7 次，`/api/specs/<名稱>` 不超過 7 次，其他 `/api/*` 不因重讀增加。再同樣驗答覆頁的 `/api/poll`。超過就紅。跑在 `commands.test` 裡 |
| 字不被洗掉 | 元件測試：在規格頁退回原因框與答覆頁回答框、改判選項打字或選，換一輪成功的重讀，值還在 |
| 重讀失敗保留舊資料、橫幅出現與消失 | 元件測試：第一次成功、第二次失敗、第三次成功 |
| 重讀發現狀態變了 | 元件測試：規格頁那一道變成已核准，寫「這一筆現在沒有要核准的」；答覆頁那一筆換了標籤，寫「這筆現在不在等回答」，送出鈕不在 |
| 舊回應不蓋新的 | 元件測試：先發的請求後回，結果不蓋掉新的 |
| 已完成頁、更新日誌頁、更多頁不重讀 | 同「其他頁不重讀」那一條 |
| 看得到的畫面 | 驗證站證據：視窗設成手機寬度，錄現況卡點開、換卡、收起、點一筆任務；規格頁與答覆頁打字後等一輪重讀，字還在 |

## 10. Integration & Migration Notes

A、B 互不依賴，可以並行。這一筆要等 #1607 上線（`MobileStatusCards`、手機的 `usePoll`、橫幅都是它加的），規格寫的時候 #1607 已關。沒有資料遷移、沒有設定，電腦版畫面不變。

## 11. Open Questions / Risks

| # | 事 | 我怎麼處理 | 風險 |
|---|---|---|---|
| 1 | 展開列的標題與編號是別人寫的 | 一律當文字節點放，不用 `dangerouslySetInnerHTML` | 無 |
| 2 | `CardItem.href` 若不是 `#/task/N`，手機點了會走電腦版路由 | 測試四張卡每一列的 `href`（第 9 節） | 有一張卡不是這個形狀就要加一個攔截規則 |
| 3 | 規格頁重讀失敗的橫幅用 `Stale`，與 `usePoll` 的 `stale` 可能同時出現兩條 | `poll.stale` 在 `banners` 裡，規格頁自己的在它下面；同一頁最多兩條。猜錯了（要合成一條）要改 `MobileSpec` | 畫面上多一條 |
| 4 | requirements 的兩題是照建議走的 | 見 requirements；猜錯要退回 requirements | 無 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1614 | 不是，只是改同一個檔案（`mobile.css` 加它兩頁的樣式、`App.tsx` 加兩個 case）。這一筆加的是現況卡展開的樣式與 `onMobileLive` 的條件 | 不用等 |
| #1615 | 不是，只是改同一個檔案（`mobile.css` 用量區樣式、`App.tsx` 的 `useUsage` 條件）。這一筆加的是別的區段與別的條件 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到的塊 |
|---|---|
| R1.1 點卡展開任務 | A |
| R1.2 再點收起 | A |
| R1.3 任務同順序、一筆一列 | A |
| R1.4 點一筆開 GitHub | A |
| R1.5 點另一張換過去 | A |
| R1.6 沒任務寫「沒有任務」 | A |
| R1.7 讀取失敗寫失敗 | A |
| R1.8 長標題折行 | A |
| R1.9 44 像素 | A |
| R1.10 重讀後維持展開 | A |
| R1.11 待決定頁沒有現況卡 | A（不動 `MobileHome`） |
| R2.1 規格頁每 10 秒重讀 | B |
| R2.2 答覆頁每 10 秒重讀 | B |
| R2.3 重讀成功換新資料 | B |
| R2.4 字與選的值保留 | B |
| R2.5 失敗保留並出橫幅 | B |
| R2.6 成功橫幅消失 | B |
| R2.7 離開就停 | B |
| R2.8 狀態變了不讓送出 | B |
| R2.9 已完成、更新日誌、更多頁不重讀 | B |

塊對不到驗收條件的：沒有。
