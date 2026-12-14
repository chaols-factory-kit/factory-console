# 設計文件 — ready-marker

requirements 已核准。畫面沒有看得見的變化，沒有 `ui/`。

## 1. Overview

每一頁的內容區（電腦版 `Shell` 的 `main`、手機版 `MobileShell` 的 `main`）多一個屬性 `data-ready="true"`，值只在「這一頁進來要讀的資料都回來了」之後才有，沒讀完時整個屬性不存在。選擇器是 `main[data-ready="true"]`，填進 `.factory/contract.json` 的 `preview.ready_selector`。

做法是一個很小的登記處：外殼提供，頁面登記自己還欠哪幾項，全部登記的都完成才放屬性。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 每個畫面（電腦、手機）一個同樣的標記 | 加容許清單、拿掉現有容許清單 |
| 讀失敗算讀完，失敗原因顯示之後才放 | 改讀取的先後、讓它更快 |
| 輪詢重讀、重試、鈴鐺、版本、額度不收回標記 | 改驗證站怎麼等它（`fac-verify`，共用） |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 標記登記處與外殼 | 登記處 context、兩個外殼的 `main` 放屬性、換頁清掉 |
| 2 | 各頁登記讀取 | 逐頁列出「進來要讀的」，登記進去，最後在 `contract.json` 填選擇器 |

2 依賴 1 的登記處。

## 4. Architecture

```mermaid
flowchart LR
  App --> Registry[ReadyRegistry]
  Registry --> Shell
  Registry --> MobileShell
  Page[各頁] -->|useReadyWhen| Registry
  Registry -->|全部完成| Attr[main data-ready]
```

| 名 | 說明 |
|---|---|
| ReadyRegistry | 一個 context 提供者，包在電腦與手機兩個外殼外面，由 `App` 掛。持有「這一頁登記了哪幾項、各自完成沒」 |
| `useReadyWhen(key, done)` | 頁面呼叫。掛上時登記 `key`，`done` 為真時標成完成，卸載時取消登記 |
| 放屬性 | 外殼的 `main` 讀登記處：至少登記了一項而且全部完成，才放 `data-ready="true"`；一項都沒登記的頁面由外殼的 `immediate` 判斷（見前情知識） |
| 閂鎖 | 一頁一旦全部完成就閂住，之後項目又變成未完成（輪詢、重試）也不收回。換頁（路由 key 變）才清掉 |

換頁清掉：登記處以路由的 `page` 加參數（編號或名字）當 key，key 一變整份重設。這就是 Requirement 1 第 5 條。

## 5. File Structure Plan

| 檔案 | 動作 | 對應塊 |
|---|---|---|
| `src/web/ready/ReadyRegistry.tsx` | 新增。context、提供者、`useReadyWhen`、閂鎖 | 1 |
| `src/web/Shell.tsx` | `main` 讀登記處放 `data-ready` | 1 |
| `src/web/mobile/MobileShell.tsx` | `main` 同上 | 1 |
| `src/web/App.tsx` | 掛提供者，傳路由 key；首頁、任務頁、決定頁、已完成頁、手機各頁登記 | 1、2 |
| `.factory/contract.json` | `preview.ready_selector` 填 `main[data-ready="true"]`（等 2 登記完才填，見第 10 節） | 2 |
| `src/web/specs/SpecIndex.tsx` | 登記規格列表 | 2 |
| `src/web/specs/SpecPage.tsx` | 登記規格頁（成功與失敗） | 2 |
| `src/web/mobile/MobileSpecs.tsx` | 登記手機規格列表與規格頁 | 2 |
| `src/web/mobile/MobileSpec.tsx` | 登記手機規格頁（任務規格） | 2 |
| `src/web/usage/UsagePage.tsx` | 登記用量頁五區 | 2 |
| `src/web/usage/weekly/WeeklySection.tsx`、`src/web/usage/timeline/TimelineSection.tsx`、`src/web/usage/where/WhereSection.tsx`、`src/web/usage/reports/ReportsSection.tsx` | 各區回報讀完（成功或失敗） | 2 |
| `src/web/learn/LearnPage.tsx` | 一進來就算完成 | 2 |

「目前用量」那一區在選單裡，這一頁不讀 `/api/usage`（`UsagePage` 註解），所以用量頁實際是四個會讀的區加一行靜態字。

## 6. Components & Interfaces

### 6.1 ReadyRegistry — Full Block

| 介面 | 型別與行為 |
|---|---|
| `<ReadyRegistry routeKey={string}>` | `routeKey` 變了就清掉所有登記與閂鎖 |
| `useReadyWhen(key: string, done: boolean): void` | 掛上登記；`done` 為真標完成；卸載取消 |
| `useReadyNow(): void` | 登記一項並直接完成（不讀資料的頁） |
| `useIsReady(): boolean` | 外殼用。登記數 ≥ 1 且全部完成，或已閂鎖 |

邊界條件：

| 情況 | 行為 |
|---|---|
| 一項都沒登記 | 不放。每一頁都要至少登記一項，由 Boundary 2 保證 |
| 讀取畫面在內容區（`LoadingScreen`） | 那時頁面元件還沒掛上，沒有登記，所以不放（Requirement 2 第 4 條）；`App` 的讀取分支不登記 |
| 完成之後某一項又變未完成 | 已閂鎖，留著（Requirement 3） |
| 登記晚於第一次畫 | 先沒有屬性，登記完成才有；不會先真後假 |
| 後來才登記的項目（例：任務的規格要等任務找到才讀） | 閂鎖之前算進去；閂鎖之後不收回 |
| 時間 | 完成要在失敗原因已經畫出的同一輪或之後。`done` 只在狀態已經是 `loaded` 或 `failed` 時設真，畫面由同一個狀態畫出，所以原因先於屬性或同時 |

欄位來源：沒有畫面欄位。

### 6.2 外殼 — Summary Only

兩個外殼的 `main` 加 `data-ready={ready ? "true" : undefined}`。不加 class、不改版面。

### 6.3 各頁登記 — Full Block

逐頁列出「進來要讀的」。登記的 `done` 為真的條件寫在右欄。「失敗」都算完成。

| 頁 | 登記項（key） | `done` 條件，資料來源 |
|---|---|---|
| 首頁（含手機首頁、產線） | `tasks`、`relations` | `load.lines` 的 `tasks` 是 `done` 或 `fail`；`relations` 是 `RelationsState.phase` 不是 `loading`（`App` 的 `relations`） |
| 任務頁、決定頁 | `specs`、`traces`、`relations`、`spec`、`full`、`closed` | 前三個：`load.lines` 對應 key 為 `done` 或 `fail`（`neededKeys` 已擋住，到這裡必為完成）；`spec`：`useSpec` 的 `phase` 不是 `loading`（`idle` 算完成）；`full`：`useFullTask` 的 `state` 不是 `loading`；`closed`：`useClosedRelations` 這頁要讀的那一筆已經有結果或失敗（見下） |
| 已完成頁（含手機） | `closed` | 所有已關任務的關係：`closedToRead` 的 `numbers` 每一筆都有 `fetched` 或整體 `failure`；沒有已關任務算完成 |
| 規格列表 | `specs` | `SpecIndex` 自己的讀取成功或失敗 |
| 規格頁（含手機的規格頁） | `spec` | 該頁自己的讀取成功或失敗；404 找不到也算（Requirement 4 第 7 條） |
| 用量頁 | `weekly`、`timeline`、`where`、`reports` | 各區第一次讀取結果出來（成功、失敗、空都算）。只算第一次，之後每輪重讀不影響 |
| 前情知識（含手機） | `useReadyNow` | 立刻 |
| 手機更多、手機回答 | 回答頁：`tasks`；更多：`useReadyNow` | 同首頁的 `tasks` 條件；更多不讀資料 |

「`closed`」的前提：`useClosedRelations` 目前只回 `retry.failed` 與合併後的狀態，沒有「讀完了」這一格。要在這個 hook 的回傳多一個 `settled: boolean`：`key` 為 null 或 `numbers` 為空時為真；否則在 `readAll` 結束（成功或失敗）後為真，`key` 換了就回到假。這個欄位新增在 `src/web/relations/useRelations.ts`（要列進 Boundary 2 的檔案）。

另外 `useSpec` 回傳的 `SpecState.phase` 已經有 `idle`、`loading`、`loaded`、`failed`，不用改。

補列檔案：

| 檔案 | 動作 | 對應塊 |
|---|---|---|
| `src/web/relations/useRelations.ts` | `useClosedRelations` 回傳多 `settled` | 2 |

## 7. Data Models

沒有資料模型。登記處的狀態只在記憶體：`Map<string, boolean>` 與一個 `latched: boolean`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant R as 路由
  participant P as 頁面
  participant G as 登記處
  participant M as main
  R->>G: routeKey 變，整份重設
  P->>G: useReadyWhen 登記
  P->>G: 讀回來，done 設真
  G->>M: 全部完成，放 data-ready
  P->>G: 輪詢重讀，done 變假
  G->>M: 已閂鎖，留著
```

會被反覆叫的東西：登記處本身不讀任何資料，不發請求、不讀檔。

| 寫什麼 | 數字 |
|---|---|
| 多久被叫一次 | 每次頁面重畫、`done` 變動才更新一次登記，不開計時器 |
| 一次做多少事 | 在記憶體裡更新一個 Map 的一格，再看一次是否全部完成。登記的項目最多 6 項 |

輪詢、重試不新增請求。

## 9. Testing Strategy

| 測試 | 內容 |
|---|---|
| `ReadyRegistry` 單元測試 | 沒登記不放；一項未完成不放；全部完成放；完成後某項變未完成仍放；`routeKey` 變清掉 |
| 逐頁（元件測試） | 首頁、任務頁、決定頁、已完成、規格列表、規格頁、用量、前情知識，各一個：讀取中沒有屬性，讀完有；讀失敗有；「找不到」有 |
| 換頁 | 從有標記的頁換到另一頁，新頁讀完之前沒有屬性 |
| 輪詢 | 標記出現後模擬輪詢重讀與重試，屬性仍在 |
| 手機 | 手機外殼同樣的前三項 |
| 請求預算 | 登記處不發請求；在既有的 `src/web/home-request-budget.test.tsx` 加一條：加了標記之後首頁打開那段時間的請求數不超過原本的上限 |
| 合約 | `src/server/contract.test.ts` 加一條：`ready_selector` 不是 null，且是 `main[data-ready="true"]` |

## 10. Integration & Migration Notes

先 Boundary 1（登記處、外殼、選擇器），再 Boundary 2（各頁登記）。

Boundary 1 合併後，選擇器已經填了，但沒有頁面登記，所以每一頁的 `main` 都沒有屬性，驗證站會等到逾時。**所以 `contract.json` 的 `ready_selector` 改到 Boundary 2 才填**：Boundary 1 只放登記處與外殼，Boundary 2 登記完所有頁再填選擇器，兩塊合併後 CI 都綠，預覽也不會在中間卡住。

（因此第 5 節 `.factory/contract.json` 那一列屬於 Boundary 2。）

## 11. Open Questions / Risks

| 項目 | 風險 |
|---|---|
| 任務頁、決定頁在任務還沒出現在清單時（`needsPoll`），規格與完整版的登記要等任務才有 | 閂鎖之前沒任務就是不放，任務找到之後才登記；網址指向不存在的任務由 `pageLoading` 結束後走「找不到」並放標記 |
| 用量頁各區第一次讀取在頁面不 `active`（輪詢暫停）時不讀 | 用量頁的 `active` 在 `ready` 之後為真，預覽下會讀；若不讀就不放標記，驗證站逾時。實作要確認各區在 `active=false` 時也會讀第一次 |
| 登記處多一層 context，每次完成重畫外殼 | 外殼只讀一個布林，成本可以忽略 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。它改 `up_command` 與它自己的情境，這一筆只改 `preview.ready_selector` | 不用等 |
| #1305 merge-queue-visible | 不是，只是改同一個檔案 `.factory/contract.json`。它加 `preview.scenarios` 三條，這一筆只改 `preview.ready_selector` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 塊 |
|---|---|
| R1.1、R1.2 | 6.1 登記處、6.2 外殼 |
| R1.3 | 5 檔案表（`contract.json`）、第 10 節 |
| R1.4 | 6.2 外殼（只加屬性） |
| R1.5 | 6.1（`routeKey` 重設） |
| R2.1、R2.2 | 6.1（全部完成才放）、6.3 |
| R2.3 | 6.1 時間、6.3（失敗算完成） |
| R2.4 | 6.1 邊界條件（讀取畫面沒有登記） |
| R2.5 | 6.3（登記的項目就是這一頁進來要讀的全部） |
| R3.1、R3.2、R3.3 | 6.1 閂鎖；6.3 不登記鈴鐺、版本、額度 |
| R4.1 | 6.3 首頁 |
| R4.2 | 6.3 任務頁、決定頁 |
| R4.3 | 6.3 已完成頁 |
| R4.4 | 6.3 規格列表、規格頁 |
| R4.5 | 6.3 用量頁 |
| R4.6 | 6.3 前情知識 |
| R4.7 | 6.3 規格頁（404）、第 11 節 |
