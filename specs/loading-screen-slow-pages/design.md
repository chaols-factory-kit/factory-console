# 技術設計 — loading-screen-slow-pages

## 1. Overview

四處第一次開要等好幾秒，只有占位塊：設定（`/api/settings`）、規格（`/api/specs/<名稱>`，被更新日誌細節與手機規格頁讀）、用量「每週」（`/api/usage/weekly`）、用量「在哪」（`/api/usage/where`）。

沿用 #1872（`specs/task-load-progress/`）定下來的做法，不另做一套：

1. 每一處各加一條串流路由，路徑是原路由加 `/load`。一行一個事件，格式是 `/api/load` 那一種，最後一行帶原路由回的內容。
2. 前端用一個共用的 `usePageLoad` 讀那條串流，進度記成與首頁同形狀的 `LoadState`。
3. 讀了超過 1 秒還沒到，才在那一處畫 `LoadingScreen`（加一個小尺寸的版本）；之前維持現有占位塊。

原路由與它們的呼叫端（輪詢、重讀、`useGateSettings`）一個字不動。**只有第一次讀**走串流；之後的重讀照舊走原路由，不會回到讀取畫面。

「規格頁」指兩處：更新日誌細節裡的「當時的規格」（桌面與手機）、手機規格頁 `MobileSpec`。桌面 `#/spec/<名稱>` 是導向頁（`SpecRedirect`），不畫等待，不動。任務頁的規格分頁屬於任務頁，不動（Req 4.3）。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 四條串流路由，讀一項回報一項 | 讓讀取變快 |
| 共用的 `usePageLoad`、小尺寸讀取畫面、延遲 1 秒才出現 | 改 `#1872` 已做好的任務頁路由與畫面 |
| 設定、規格、用量每週、用量在哪各換上 | 更新日誌清單、說明、報告、用量時間線與報告區塊 |
| 預覽造得出慢與失敗，登記進 `contract.json` | 重讀時的畫面、`useGateSettings` 的讀法 |

## 3. Boundary Commitments

| Boundary | 內容 | 依賴 |
|---|---|---|
| A. 共用串流器與讀取畫面 | server 的串流器、事件型別、前端 `usePageLoad`、`LoadingScreen` 小尺寸、新增三個項目名稱、預覽參數與登記 | 無 |
| B. 設定 | `/api/settings/load`、`SettingsContent` 第一次讀換上 | A |
| C. 規格 | `/api/specs/:feature/load`、更新日誌細節與手機規格頁換上 | A |
| D. 用量每週與在哪 | `/api/usage/weekly/load`、`/api/usage/where/load`、兩區換上 | A |

B、C、D 檔案互不重疊（第 5 節），彼此不等，都等 A。A 沒有畫面可以操作：它只是元件與函式，有單元測試。B、C、D 有畫面，驗證站錄。

## 4. Architecture

```mermaid
flowchart LR
  P["頁面／區塊"] --> H["usePageLoad"]
  H --> R["readEvents 讀串流"]
  R --> S["原路由加 /load"]
  S --> G["streamLoad 串流器"]
  G --> RD["讀取來源"]
  H --> LS["LoadState"]
  LS --> L["LoadingScreen compact only=本頁項目"]
```

| 元素 | 說明 |
|---|---|
| `streamLoad` | 新，server。給一串「項目」，各自讀、各自回報，最後送結果。失敗、取消、預覽情境都在這裡處理一次 |
| 事件 | `PageLoadEvent<T>`：`run`、`count`、`done`、`fail` 四種同 `LoadEvent`，加 `{ type: "result"; body: T }` 與 `{ type: "not-found" }` |
| `usePageLoad` | 新，前端。讀串流、記 `LoadState`、算「超過 1 秒」。第一次讀專用 |
| `LoadingScreen` | 沿用。加 `compact`：不畫品牌字與 repo，標題可換，詳細不分組。首頁與任務頁照舊 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/model.ts` | 改：`LoadKey` 加 `gates`、`factory`、`weekly`；加 `PageLoadEvent` | A |
| `src/server/routes/stream-load.ts` | 新增：`streamLoad`、預覽參數 | A |
| `src/server/routes/stream-load.test.ts` | 新增 | A |
| `src/web/load/usePageLoad.ts` | 新增 | A |
| `src/web/load/usePageLoad.test.ts` | 新增 | A |
| `src/web/load/useLoad.ts` | 改：`initialLoad` 可帶 `keys`，預設仍是七項 | A |
| `src/web/load/Details.tsx` | 改：`TEXT` 加三項；加 `flat` | A |
| `src/web/load/LoadingScreen.tsx` | 改：加 `compact`、`title` | A |
| `src/web/load/LoadingScreen.test.tsx` | 改：`compact` 的測試 | A |
| `src/web/styles.css`、`src/web/mobile/mobile.css` | 改：`compact` 的樣式（只加 `.loading-screen.compact` 一組，不動既有規則） | A |
| `.factory/contract.json` | 改：`preview.scenarios` 加兩條 | A |
| `src/server/settings/read.ts` | 改：把兩個檔案的讀取抽成 `readSettingsFiles`，`readSettings` 改用它，行為不變 | B |
| `src/server/routes/settings-load.ts` | 新增 | B |
| `src/server/routes/settings-load.test.ts` | 新增 | B |
| `src/web/settings/SettingsContent.tsx` | 改：第一次讀換串流 | B |
| `src/server/routes/specs-load.ts` | 新增 | C |
| `src/server/routes/specs-load.test.ts` | 新增 | C |
| `src/web/updatelog/UpdateLogDetail.tsx` | 改：`ThenSpec` 換串流 | C |
| `src/web/mobile/MobileSpec.tsx` | 改：第一次讀換串流 | C |
| `src/server/routes/usage-weekly.ts` | 改：同一個 register 函式內加 `/load` | D |
| `src/server/routes/usage-where.ts` | 改：同上 | D |
| `src/server/routes/usage-load.test.ts` | 新增 | D |
| `src/web/usage/weekly/useWeekly.ts`、`WeeklySection.tsx` | 改 | D |
| `src/web/usage/where/useWhere.ts`、`WhereSection.tsx` | 改 | D |
| `src/server/app.ts` | 改：註冊 B、C 的兩條 | B、C（各加一行） |

`app.ts` 兩塊各加一行註冊，加的不是同一個東西。

## 6. Components & Interfaces

### 6.1 A. 共用串流器與讀取畫面（Full Block）

**`streamLoad`（server）**

| 輸入 | 說明 |
|---|---|
| `stages` | 一串項目：`key`、`read(progress)`、`total(結果)` |
| `finish` | 全部完成後組出 `body` 的函式 |
| `seed` | 預覽參數 `{ slowMs, failKey }`，呼叫端只在 seed 模式才算它 |

| 情況 | 規定 |
|---|---|
| 項目順序 | 呼叫端決定哪幾項同時開始、哪幾項要等前面的。每一項開始送 `run`，讀完送 `done`（帶筆數或 `null`） |
| 進度 | `read` 拿到 `progress(done, total)` 就送 `count` |
| 某一項失敗 | 送 `fail`（key、原因原文），設停止旗標，還沒開始的不開始，關串流。已經在飛的不取消，回來的結果丟掉、不再送事件 |
| 找不到 | `finish` 回 `undefined`：送 `not-found`，不送 `fail` |
| 全部完成 | 送 `result`，`body` 與原路由回的同一份 |
| 對方取消 | 設停止旗標，不再 enqueue |
| 回應 | `application/x-ndjson`，`Cache-Control: no-store` |
| 讓出事件迴圈 | 每一項之間 `await` 一次讓出。同步讀檔的項目（用量）不讓出的話，事件要到整段讀完才一起送，進度條看起來沒動 |

**預覽參數**（只在 `source === "seed"` 讀，GitHub 模式連看都不看）：

| 參數 | 值 | 效果 |
|---|---|---|
| `seed-page-slow` | 整數毫秒，夾在 0 到 5000 | 每一項各自在讀取之前等這麼久；有計數的項目另在中間送一次 `count`，進度條分好幾段 |
| `seed-page-fail` | 該路由項目 key 其中一個 | 那一項丟「預覽模擬的讀取失敗」（訊息寫死） |

參數名刻意不叫 `seed-fail`，也不重用 `seed-task-*`：前者有白名單測試掃 `contract.json`，後者是任務頁專用。用量頁原有的 `seed-where=slow` 照舊，不動。

`contract.json` 登記兩條：「慢頁讀取慢」、「慢頁讀取失敗」。`how` 寫四處網址各自怎麼加，`from` 是 `specs/loading-screen-slow-pages/`。

**項目名稱表（`Details.tsx` 的 `TEXT`）加三項：**

| key | 名稱 | 說明 |
|---|---|---|
| `gates` | 關卡設定 | 預設分支上的 `.factory/gates.json` |
| `factory` | 工廠設定 | 預設分支上的 `.factory/factory.json` |
| `weekly` | 每週三題 | 升級、有沒有變好、下週看哪一站 |

首頁用的七項與它們的文字不改。`LOAD_KEYS`（首頁那七行）不改；`initialLoad(startedAt, keys?)` 的 `keys` 預設是 `LOAD_KEYS`，這幾頁只帶自己那幾項，所以首頁不會多出新的行。

**`usePageLoad(url | null, keys, delayMs = 1000)`（前端）**

| 回傳 | 型別 | 說明 |
|---|---|---|
| `status` | `"idle" \| "loading" \| "ready" \| "failed" \| "not-found"` | `url` 是 `null` 時 `idle` |
| `body` | `T \| undefined` | `result` 事件的內容 |
| `reason` | `string \| null` | `failed` 時是原因原文 |
| `load` | `LoadState \| null` | `loading` 時有值 |
| `visible` | `boolean` | `loading` 且已過 `delayMs`。畫面看這一格決定畫讀取畫面還是占位塊 |
| `retry` | `() => void` | 清掉失敗與進度，從頭再讀，秒數從 0 起算 |

| 項目 | 規定 |
|---|---|
| 進度 | `run`、`count`、`done` 交給 `reduceLoad`。`fail` 記成 `failed` 與原因，並把 `LoadState.failed` 設為真，讓畫面停在失敗的樣子（不擋類的 key 也一樣） |
| 斷線 | `readEvents` 的 `http-fail`、`broken` 當成失敗，原因原文；已經收尾的不理 |
| 1 秒 | 開始讀時設一個計時器，到了才把 `visible` 設真；讀完（成功、失敗、找不到）就清掉。**這是畫面上的現在**，不是進度，進度只來自事件 |
| 離開 | 中止進行中的請求，清掉計時器 |

失敗發生在 1 秒之前：`status` 變 `failed`，`visible` 不論秒數都視為真（失敗要馬上看得到原因，不能等）。

**`LoadingScreen` 加兩個屬性：**

| 屬性 | 效果 |
|---|---|
| `compact` | 不畫 `brand` 與 `repo`；外層不撐滿視窗；詳細不分「擋住／進去之後」兩組、不寫「不擋進入」，一個清單列出傳進來的每一項。進度條、百分比與秒數、正在讀的一行、詳細、關鍵詞說明都留 |
| `title` | 標題文字，預設沿用現在的三種。四處各傳自己的，例如「正在讀取設定」 |

首頁與任務頁不傳這兩個，畫面不變。手機版用同一個元件，樣式沿用 `MobileLoading` 已驗過的窄螢幕寫法。

欄位來源（4.4）：A 沒有畫面。`compact` 畫的每一個欄位都從 `LoadState` 與 `TEXT` 拿，不新增欄位。

### 6.2 B. 設定（Full Block）

**路由** `GET /api/settings/load`：

| 項目 | 規定 |
|---|---|
| 項目 | `gates`、`factory`，兩項同時開始、各自讀、各自 `done`（`total` 是 `null`） |
| 讀檔失敗 | **不送 `fail`**。與原路由一致：失敗的原因在 `GateSettings` 裡，畫面要寫出來。`done` 之後 `result` 照常送 |
| 結果 | `result.body` 是 `interpretSettings` 的結果，與 `GET /api/settings` 同一份 |
| 沒有憑證、讀取來源不能讀設定 | 與 `readSettings` 一樣的兩種文字，兩項各 `done`，`result` 帶那個結果 |
| 預覽 | `seed-factory` 照原路由放行；`seed-page-fail` 可選 `gates`、`factory` |

**前端：** `SettingsContent` 的第一次讀用 `usePageLoad("/api/settings/load…", ["gates", "factory"])`。`visible` 為假時畫現有的 `SettingsSkeleton`，為真時畫 `LoadingScreen compact`，`ready` 之後畫內容。儲存之後的重讀、`useGateSettings` 不動。

欄位來源（4.4）：

| 欄位 | 從哪來 |
|---|---|
| 進度條、百分比、秒數、兩項細節、關鍵詞說明 | `LoadingScreen`，輸入是 `usePageLoad().load` 與 `["gates", "factory"]` |
| 失敗原因 | `usePageLoad().reason`，由 `LoadingScreen` 的失敗那一行畫 |

### 6.3 C. 規格（Full Block）

**路由** `GET /api/specs/:feature/load`：

| 項目 | 規定 |
|---|---|
| 功能名稱不合法 | 400「功能名稱不合法」，與原路由一樣 |
| 沒有讀取來源 | 404「找不到」 |
| 項目 | `specs`：讀 `listSpecFiles`，帶 `onProgress`，每次送 `count`；完成送 `done`（檔案數） |
| 結果 | 用 `readSpec` 同一套組裝（抽出「從檔案清單組出一個功能」讓兩邊共用，不複製），`result.body` 是 `SpecFeature`；沒有 `spec.json` 送 `not-found` |
| 預覽 | 與原路由一樣經 `simulatedReader`，所以原有的預覽情境照用；`seed-page-fail` 可選 `specs` |

**前端：**

| 處 | 做法 |
|---|---|
| 更新日誌細節 `ThenSpec`（桌面與手機） | 內部的 `useSpec` 換成 `usePageLoad`。`visible` 為假畫現有的占位塊，為真畫 `LoadingScreen compact only=["specs"]`，`failed` 與 `not-found` 在原處顯示 |
| 手機規格頁 `MobileSpec` | 第一次的 `load()` 走串流，結果進同一個 `feature` state；之後 `readAt` 變了的重讀照舊走原路由，不回讀取中 |

欄位來源（4.4）：

| 欄位 | 從哪來 |
|---|---|
| 進度條、百分比、秒數、一項細節、關鍵詞說明 | `LoadingScreen`，輸入是 `usePageLoad().load` 與 `["specs"]` |
| 內容 | `usePageLoad().body`（`SpecFeature`），與現在 `fetch` 回來的同一個型別 |

### 6.4 D. 用量每週與在哪（Full Block）

兩條路由登記在原來的 `registerUsageWeeklyRoutes`、`registerUsageWhereRoutes` 裡，用同一個 `dirs`、`cache`，不另開一份。

**`GET /api/usage/weekly/load`：**

| 項目 | 規定 |
|---|---|
| 項目 | `traces`：讀動作紀錄目錄與每一輪（同 `githubBody` 的第一段）。`weekly`：算三題，每算完一題送 `count`（1／3、2／3、3／3） |
| 順序 | `traces` 完成後才開始 `weekly` |
| 結果 | `result.body` 是 `WeeklyResponse`，與 `GET /api/usage/weekly` 同一份 |
| 讀不到動作紀錄目錄 | 與原路由一致：回 `failBody` 當結果，**不送 `fail`**。三題各自的失敗也在 body 裡（`{ ok: false }`） |
| 預覽 | `seed` 模式原本走 `seedBody`，新路由同樣走它，項目照常回報；`seed-page-fail` 可選 `traces`、`weekly` |

**`GET /api/usage/where/load`：**

| 項目 | 規定 |
|---|---|
| 項目 | `traces`：讀動作紀錄（`readWhereRounds`），一項。檔案是同步讀的，讀的當中沒有可回報的中間值，所以只有 `run` 與 `done`，進度條從 0 直接到 100 |
| 範圍 | `?range=` 照原路由放行 |
| 結果 | `result.body` 是 `WhereResponse`，與 `GET /api/usage/where` 同一份，`ok: false` 的空殼也是結果不是 `fail` |
| 預覽 | 原有的 `seed-where` 各值照原路由生效；`seed-page-fail` 可選 `traces` |

用量的原路由讀不到時回 `ok: false` 而不是錯誤碼，兩條新路由維持這個形狀：進度畫面只在「還沒讀完」時出現，讀完的失敗由區塊自己的「讀取失敗」那一行寫。

**前端：**

| 處 | 做法 |
|---|---|
| `useWeekly` | 第一次的讀（`first` 還沒設）走串流，結果進同一個 `WeeklyState`；`tick` 變了的重讀照舊用 `fetcher`。多回 `load` 與 `visible` |
| `WeeklySection` | `weekly === null` 且沒失敗：`visible` 為假畫現有占位，為真在三欄的位置畫 `LoadingScreen compact only=["traces","weekly"]`。標題與下面的說明列照常 |
| `useWhere`、`WhereSection` | 同上，只有第一次（range 預設那一次）走串流；切時間範圍的重讀、「更新中」照舊。讀取畫面放在 `body` 的位置，標題列、時間範圍按鈕照常 |

`UsagePage` 傳進來的 `fetcher`（測試與預覽用）仍然有效：給了 `fetcher` 就不走串流，照舊用它，既有測試不用改。

欄位來源（4.4）：

| 欄位 | 從哪來 |
|---|---|
| 進度條、百分比、秒數、細節、關鍵詞說明 | `LoadingScreen`，輸入是各自 hook 的 `load` 與那一區的 key 清單 |
| 內容 | 各自 hook 的 `body`（`WeeklyResponse`、`WhereResponse`），型別與現在相同 |

## 7. Data Models

只加 `PageLoadEvent<T>` 與三個 `LoadKey`（6.1）。`LoadState`、`LoadLine`、各原路由的回應型別都不變。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 頁面或區塊
  participant H as usePageLoad
  participant S as 路由加 /load
  U->>H: 第一次讀
  H->>S: GET
  S-->>H: run、count、done
  H-->>U: 超過 1 秒才畫讀取畫面
  S-->>H: result
  H-->>U: 內容
```

### 8.1 多久被叫一次 × 一次多貴

| | 多久一次 | 一次做多少事 |
|---|---|---|
| 四條路由 | 開那一頁或那一區、第一次：一次。重試才再一次。**不輪詢，不跟 `tick`** | 與原路由讀同樣的東西：設定讀兩個檔，規格讀一次檔案清單，每週讀動作紀錄與三題，在哪讀動作紀錄。沒有多讀 |
| 原路由 | 第一次不再打（由串流取代），之後的重讀照舊 | 不變 |
| 事件 | 每次進度回報一行，每項至多每個檔案一行 | 一行幾十個位元組 |
| 計時器 | 每一次讀一個 1 秒的計時器；`LoadingScreen` 內每 100 毫秒重畫秒數 | 只重畫那一塊，不讀資料 |

第一次讀不能兩邊都打：串流與原路由同時讀，等於每次開頁讀兩遍（設定頁就是 GitHub 兩次請求）。所以第一次**只**走串流。

時鐘（秒數、1 秒計時器）與資料時間分開：它們是畫面上的現在，不觸發讀取。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `streamLoad` | 項目順序、`count` 單調、結尾恰一行 `result`；某一項失敗後只有一行 `fail` 且之後沒有事件；`finish` 回 `undefined` 送 `not-found` 不送 `fail`；取消後不再送；每一項之間有讓出 |
| `usePageLoad` | 進度推進到 100%；1 秒內讀完 `visible` 一直是假；超過 1 秒變真；失敗時 `visible` 立刻為真、`LoadState.failed` 為真；斷線；`not-found`；`retry` 秒數從 0；離開中止請求、清計時器。用假計時器 |
| 與原路由相等 | 四條路由各一個：`result.body` 與原路由的回應逐欄相等（含 seed 情境） |
| **請求預算** | 路由：用計數的假讀取來源，設定 `readDefaultBranchFile` 至多兩次、規格 `listSpecFiles` 至多一次、用量讀目錄至多一次，超過就紅。前端：第一次讀只打一條 `/load`、不打原路由；超過就紅。跑在 `commands.test` 裡 |
| 預覽情境 | `seed-page-slow`、`seed-page-fail` 只在 seed 模式生效；GitHub 模式帶了也不延遲不失敗；毫秒數夾住 |
| 畫面 | 四處在 `visible` 前畫占位、之後畫讀取畫面、`ready` 後畫內容；失敗畫原文；用量只換那一區、同頁其他區塊照常；重讀（`tick`、切範圍、`readAt`）不回讀取畫面；給了 `fetcher` 時不走串流 |
| 不動的地方 | 首頁、任務頁、更新日誌清單的讀取畫面測試不改就綠；`LoadingScreen` 不給 `compact` 時輸出與現在逐字相同 |
| 驗證站證據 | 四處各一支：網址加 `?seed-page-slow=1500`（用量加在用量頁網址），錄到進度條分段走完並換成內容；加 `?seed-page-fail=…` 錄到失敗那一項與原文；加 `?seed-page-slow=300` 錄到不出現讀取畫面；手機各一次，窄螢幕沒有橫向捲動 |

## 10. Integration & Migration Notes

1. 順序：A，再 B、C、D（三塊並行）。A 合併後預覽就有情境與元件。
2. 與 #1872（`task-load-progress`）：A 沿用它的 `readEvents` 與事件形狀，不改它的路由與畫面。`streamLoad` 是這一筆新寫的，**任務頁路由不改用它**；兩份相似的程式並存，要不要合併是之後的事，不在這一筆。
3. `LoadKey` 加三個值：型別是共用的，用 `Record<LoadKey, …>` 的地方（`TEXT`）一定要補，編譯會擋。其他用到 `LoadKey` 的 `switch` 由實作站依編譯錯誤補。
4. 上線沒有資料遷移，原路由與呼叫端照舊。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 用量「在哪」進度條是 0 直接到 100 | 檔案讀是同步的，沒有中間值可以回報。要細要改 `readWhereRounds` 回報每個檔案，是另一筆。畫面照樣有項目名稱、秒數與關鍵詞 |
| 設定頁只有兩項 | 設定只讀兩個檔，細節列表只有兩行。這是實際讀的東西，不為了好看加項目 |
| 設定頁是選單裡的小面板 | `compact` 要在那個寬度下排得開。窄的畫面照 `MobileLoading` 寫法，實作站要在預覽裡看過 |
| 兩份串流器 | 任務頁用自己的，這一筆用 `streamLoad`。見第 10 節第 2 點 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Req 1.1 | 6.2、6.3（桌面與手機的規格頁、更新日誌細節） |
| Req 1.2、1.3 | 6.1（`LoadingScreen` 沿用、`TEXT` 加三項） |
| Req 1.4 | 6.4（只換那一區） |
| Req 1.5 | 6.1（`usePageLoad` 的 `ready`）、6.2、6.3、6.4 |
| Req 1.6 | 6.1（手機沿用 `MobileLoading` 寫法）、6.3（`MobileSpec`） |
| Req 1.7 | 6.1（`LoadingScreen compact`） |
| Req 2.1、2.2 | 6.1（`usePageLoad` 的 1 秒與 `visible`） |
| Req 3.1 | 6.1（進度只來自事件）、6.2 到 6.4（各路由的項目） |
| Req 3.2 | 第 1、10 節（沿用 #1872 的串流形狀與 `readEvents`） |
| Req 3.3 | 6.1（`fail` 與 `LoadState.failed`） |
| Req 4.1、4.2、4.3 | 6.1（首頁與任務頁不傳 `compact`）、第 1 節（不動的範圍）、第 9 節（不動的地方） |

塊對驗收條件：A 對 Req 1.2、1.3、1.7、2、3.1、3.3、4，B、C、D 對 Req 1.1、1.4、1.5、1.6，沒有塊沒人要。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049（`showcase-preview`） | 不是，只是改同一個檔案（`.factory/contract.json`）。各加各的 `preview.scenarios`，名稱不同 | 不用等 |
| #1856（`relations-auto-reread`） | 不是，只是改同一個檔案（`src/web/mobile/MobileSpec.tsx`）。它拿掉 `RetryBar` 與自己的 provider，這一筆改第一次規格讀取的那一段 | 不用等 |
| #1891（`task-direct-open`） | 不是，只是改同一個檔案。`src/shared/model.ts`：它改 `TaskLoadEvent` 的 `task` 事件，這一筆加 `PageLoadEvent` 與三個 `LoadKey` 值。`src/web/load/useLoad.ts`：它改 `useLoad(start)`，這一筆改 `initialLoad` 的參數。`.factory/contract.json`：各加各的情境（它是 `seed-load-slow`，這一筆是 `seed-page-slow`、`seed-page-fail`） | 不用等 |
