# 技術設計 — station-name-icon

## 1. Overview

畫面上顯示站名的地方，一律改成「圖示＋站名」。做法是新增一個共用元件 `StationName`，內部用 `Icon` 加 `BoxIcon`，再把各處原本直接印站名字串的地方換成它。另加一條測試掃 `src/web/`，站名沒配圖示就紅，並把規則寫進 `docs/design-system.md`。

不碰資料來源、不碰授權、不新增請求。圖示庫與十六個框的圖示不改。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 一個共用元件，所有畫面用同一個 | 改 `BoxIcon`、`CardBoxIcon` 的內容 |
| 重大卡膠囊能帶圖示（資料多一格） | 改站名的字、顏色、順序 |
| 掃描測試加例外名單，每條有原因 | 動已經有圖示的地方（產線圖、抽屜、待決定區、鈴鐺、設定頁） |
| 規則寫進設計規範 | 改 `CONTEXT.md`（見 requirements 照建議走的第五題） |
| | 動 `src/web/line/LineView.tsx`、`StationBox.tsx`（沒人用） |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 共用元件 | `StationName` 與它的樣式、單元測試。其他塊都用它，排第一 |
| 2 | 首頁重大卡 | `CardItem` 多一格 `mark`，膠囊依它畫圖示 |
| 3 | 任務頁與決定頁 | 「目前」、「經過」、「各站紀錄」分頁與面板標題 |
| 4 | 其他畫面 | 關聯卡、用量頁三處、手機版，與實作站掃出的候選 |
| 5 | 規則與掃描測試 | `design-system.md` 一節，加掃描測試與例外名單。排最後 |

每一塊合併後 CI 都綠：第 1 塊只新增元件，沒人用；第 2 到 4 塊各自把畫面換過去，掃描測試還不存在；第 5 塊加測試時，前面三塊已經把該補的都補完，例外名單只剩純文字處與沒人用的元件。

## 4. Architecture

```mermaid
flowchart LR
  A[BoxIcon<br/>icons/index.ts] --> B[StationName]
  C[Icon] --> B
  B --> D[首頁重大卡]
  B --> E[任務頁與決定頁]
  B --> F[關聯卡 用量頁 手機版]
  G[掃描測試] -. 檢查 .-> D
  G -. 檢查 .-> E
  G -. 檢查 .-> F
```

| 節點 | 意思 |
|---|---|
| `BoxIcon` | 圖示的唯一入口，十六個框各一個圖示。已存在 |
| `StationName` | 新增。圖示加字，同一行 |
| 掃描測試 | 新增。虛線表示它只讀原始碼，不走資料 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/icons/StationName.tsx` | 新增 | 1 |
| `src/web/icons/StationName.test.tsx` | 新增 | 1 |
| `src/web/styles.css` | 改：加 `.station-name` 一組樣式 | 1 |
| `src/web/standing/cells.ts` | 改：`CardItem` 加 `mark` | 2 |
| `src/web/standing/StatusCard.tsx` | 改：`ItemRow` 依 `mark` 畫 | 2 |
| `src/web/detail/Now.tsx` | 改：小字與句子 | 3 |
| `src/web/detail/Walked.tsx` | 改：經過的每一站 | 3 |
| `src/web/detail/StationTabs.tsx` | 改：分頁 | 3 |
| `src/web/line/StationPanel.tsx` | 改：面板標題 | 3 |
| `src/web/related/RelatedCard.tsx` | 改：`placeText` | 4 |
| `src/web/usage/where/StationShareCard.tsx` | 改 | 4 |
| `src/web/usage/where/HeavyRoundsTable.tsx` | 改 | 4 |
| `src/web/usage/timeline/CompareTable.tsx` | 改：`stationRows` 的標籤 | 4 |
| `src/web/mobile/MobileAnswer.tsx` | 改：「分辨站的提問」 | 4 |
| `src/web/mobile/MobileHome.tsx` | 改：「分辨站的提問」 | 4 |
| `docs/design-system.md` | 改：加一節 | 5 |
| `src/web/icons/station-name-scan.test.ts` | 新增 | 5 |

候選（`relations/Children.tsx`、`history/ThreadTable.tsx`、`line/TraceCard.tsx`、`map/StationList.tsx`、`detail/ContainerCard.tsx`、`detail/BlockedNow.tsx`）由第 4 塊的實作站掃過，確實畫站名的才改，改了就寫進 PR 內文。檔案清單以掃出來的為準。

## 6. Components & Interfaces

### 6.1 StationName（Full Block，第 1 塊）

多處共用，而且掃描測試靠它認「有配圖示」，所以寫清楚。

| 項目 | 內容 |
|---|---|
| 位置 | `src/web/icons/StationName.tsx` |
| props | `box: Box`（必填）、`children?: ReactNode`（站名後面接的字，例如「站」「（現在）」。省略時只印框名） |
| 輸出 | 一個 `<span class="station-name">`，裡面依序是 `<Icon of={BoxIcon[box]} />` 與站名文字 `<span class="station-name-text">` |
| 圖示 | 從 `../icons/index.ts` 取 `BoxIcon`。不傳 `label`，所以是 `aria-hidden`，站名的字照舊被讀 |
| 排版 | `display: inline-flex`、`align-items: center`、`gap` 取小間距。圖示 `flex: none`，文字 `min-width: 0` 並 `text-overflow: ellipsis`、`white-space: nowrap`，放不下截文字、保留圖示 |
| 邊界 | `box` 不在 `BoxIcon` 裡時，型別擋住；執行時拿到未知字串就只印字不印圖示，不丟例外 |

「決定」膠囊不是框名，不走 `StationName`；它自己用 `StateIcon` 的圖示加「決定」兩個字，樣式沿用 `.station-name`，見 6.2。

### 6.2 首頁重大卡（Full Block，第 2 塊）

`CardItem` 多一格：

| 欄位 | 型別 | 意思 |
|---|---|---|
| `mark` | `{ kind: "box"; box: Box } ｜ { kind: "decide" } ｜ null` | 膠囊要畫的圖示。只有重大與重要卡的項目有值，其他卡一律不帶 |
| `pill` | `string`（不變） | 膠囊的字。沿用，所以其他卡與既有測試不動 |

`majorItems` 的對應：

| 任務 | `pill` | `mark` |
|---|---|---|
| `place === null` | `"—"` | `null` |
| `place.state === "waiting"` | `"決定"` | `{ kind: "decide" }` |
| 其他 | `place.box` | `{ kind: "box", box: place.box }` |

`ItemRow` 畫膠囊時：`mark` 是 `box` 就畫 `<StationName box>`；是 `decide` 就畫 `StateIcon state="waiting"` 的圖示加「決定」；`null` 或沒有就照舊畫 `pill`。

畫面欄位從哪來：

| 畫面欄位 | 來源 |
|---|---|
| 膠囊的框名 | `Task.place.box`，經 `CardItem.mark`（新增） |
| 膠囊的決定圖示 | `StateIcon` 的 `waiting`（已有，與待決定卡上段同一個） |

### 6.3 任務頁與決定頁（Summary Only，第 3 塊）

「目前」小字 `sub` 目前是字串，要能帶圖示，改成 `ReactNode`（`Heading` 的 `sub` 型別若只收字串，一併放寬，並列進這一塊的檔案）。句子裡的站名（`Sentence` 的「在『審查』」「上線站」「監控站」）把框名換成 `StationName`。「經過」每一站與「各站紀錄」的分頁、面板標題一樣。

畫面欄位從哪來：

| 畫面欄位 | 來源 |
|---|---|
| 目前小字與句子的框名 | `task.place.box`（已有） |
| 經過的站 | `WalkedStep.station`（已有，`Station` 是 `Box` 的子集） |
| 各站紀錄分頁與標題 | `task.line.stations[].station`（已有） |

`task.place === null` 時「目前」維持「已關掉」，不畫圖示。「（退回後）」「（現在）」「（沒走過）」「（走過）」「站」這些字放在 `StationName` 的 `children`，字不動。

### 6.4 其他畫面（Summary Only，第 4 塊）

| 畫面 | 改法 | 欄位來源 |
|---|---|---|
| 關聯卡 | `placeText` 回傳 `ReactNode`，有框就用 `StationName`；「讀不到」「已關掉」照舊 | `card.task.place.box`（已有） |
| 站別佔比 | `{s.station}站` 換成 `StationName` | `WhereStation.station`（已有） |
| 最重的幾輪 | `{r.station}站` 換成 `StationName` | 該列的 `station`（已有） |
| 前後比較 | `stationRows` 的 `label` 目前是字串，要能帶圖示，改成 `ReactNode`（它的使用處一併改） | `Station`（已有） |
| 手機版 | 「分辨站的提問」兩處換成 `StationName` 加「站的提問」 | 寫死的站名，不是資料 |

用量頁一列沒有站別時不畫圖示。手機版 `MobileHome.tsx` 第 47 行是回傳字串的函式，若那個字串只進 `title` 或 `aria-label` 就列為例外並寫原因；進畫面的就改。

### 6.5 規則與掃描測試（Full Block，第 5 塊）

掃描測試靠文字比對，沒有型別幫忙，所以寫清楚。

| 項目 | 內容 |
|---|---|
| 位置 | `src/web/icons/station-name-scan.test.ts` |
| 掃哪裡 | `src/web/` 底下的 `.tsx`，排除 `*.test.tsx` |
| 抓什麼 | 兩種：(a) JSX 裡直接印框名或站名的運算式：`.box}`、`.station}`、`station.station}`、`s.station}` 這幾種形狀；(b) JSX 文字裡寫死的站名加「站」，例如「分辨站」 |
| 算有配圖示 | 同一個 JSX 元素裡有 `<StationName`、`<Icon of=`、`BoxIcon` 或 `CardBoxIcon`。`<Icon of=` 讓圖示從變數傳進來的寫法（例如設定頁的 `grp.icon`）也算 |
| 失敗訊息 | 每一筆列檔案與行號 |
| 例外名單 | 寫在測試檔裡的一張表，每一條：檔案、行的特徵、原因。原因只准兩種：純文字處（`title`、`aria-label`、分頁標題）、沒人用的元件 |
| 例外名單自檢 | 名單裡的條目若已經掃不到對應的行，測試也紅，免得名單只增不減 |
| 跑在哪 | 檔案放在 `src/web/` 底下，`npm test` 就跑到，CI 的 `commands.test` 擋得到 |

已經有圖示的地方（產線圖、抽屜、待決定區、鈴鐺、設定頁）自己直接用 `Icon of={BoxIcon[...]}`，同一個元素裡有 `BoxIcon`、`CardBoxIcon` 或 `<Icon of=` 就算配了圖示，不用改成 `StationName`。

規則文字寫進 `docs/design-system.md`「資料呈現」之後新加一節「站名」：一律圖示加站名、圖示用 `BoxIcon`、純文字處除外、新畫面用 `StationName`。

## 7. Data Models

只有 `CardItem.mark` 一格（見 6.2）。它是前端算出來的畫面資料，不進 API、不落盤。

## 8. System Flows

沒有新請求、沒有新輪詢、沒有新計時器。`StationName` 是純渲染；重大卡的 `mark` 由已經在跑的 `computeCards` 順手算出，不多讀任何東西。

| 項目 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `computeCards`（多算一格 `mark`） | 沿用現有，不增加 | 每筆多一次物件建立，不讀檔不打請求 |
| 掃描測試 | 只在 `npm test` | 讀 `src/web/` 底下的原始碼一次 |

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| `StationName.test.tsx` | 十六個框都畫出圖示與字；圖示 `aria-hidden`；字被讀出；樣式有截斷設定 |
| `cells` 既有測試 | 補三種 `mark`：框、決定、沒位置；其他四張卡的項目沒有 `mark` |
| 各畫面元件測試 | 各改一筆斷言：圖示在字前面、字不變（「（現在）」等） |
| 掃描測試 | 故意餵一段沒配圖示的原始碼字串，確認它會紅並列出行；例外名單失效會紅 |
| 預覽 | 見第 10 節 |

不排請求預算測試：這一筆沒有新增輪詢或每次請求都跑的路由（4.6）。

## 10. Integration & Migration Notes

**預覽的初始資料不用新增。** 任務頁、決定頁、用量頁與重大卡的 seed 已經有（等級那一組在 `scripts/seed-verify.mjs` 已檢查，用量頁在 `seed/where-traces/` 與 `seed/timeline/`）。Requirement 6.2 要的「待決定、在某一站、沒有位置各至少一筆」要實作站第 2 塊動手前先對 seed 查一遍，缺的才補，並在 PR 內文寫補了什麼。`contract.json` 的 `preview.scenarios` 不用動：這一筆沒有新增造情境的方法。

上線順序：第 1 塊先，第 2、3、4 塊在它之後各自合併，第 5 塊最後。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1189 poll-countdown-bar | 不是，只是改同一個檔案 `src/web/styles.css`。它加 `.poll-bar`，這一筆加 `.station-name` | 不用等 |

## 11. Open Questions / Risks

| 風險 | 怎麼辦 |
|---|---|
| 掃描測試靠文字比對，可能誤報或漏報 | 例外名單有原因、有自檢；漏報的靠實作站掃一遍補，掃描測試抓到的比沒有強 |
| `Heading` 的 `sub` 若只收字串，要放寬型別，會碰到別的使用處 | 第 3 塊實作站先查使用處再改；放寬成 `ReactNode` 對字串相容 |
| `stationRows` 的 `label` 改成 `ReactNode`，下游若拿它當 key 或做字串比對會壞 | 第 4 塊先查使用處；有拿來比對的，另留一格字串 |
| 手機版窄螢幕圖示加字可能放不下 | `StationName` 截字保圖示（Requirement 1.5）；驗證站錄手機寬度 |
| 待決定卡的 `CardBoxIcon` 與這一筆的 `BoxIcon` 對三個關卡圖示不同（旗子 vs 規格等） | 照 requirements 建議走，兩邊並存；猜錯了改共用元件一處 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 每處站名前有圖示 | 6.1、6.2、6.3、6.4、6.5 |
| R1.2 取自 `BoxIcon` | 6.1 |
| R1.3 同一行 | 6.1 |
| R1.4 圖示當裝飾 | 6.1 |
| R1.5 放不下截字保圖示 | 6.1 |
| R2.1 膠囊顯示框的圖示與框名 | 6.2 |
| R2.2 膠囊「決定」加待決定圖示 | 6.2 |
| R2.3 沒位置只顯示「—」 | 6.2 |
| R3.1 目前小字 | 6.3 |
| R3.2 目前句子 | 6.3 |
| R3.3 經過 | 6.3 |
| R3.4 各站紀錄分頁與標題 | 6.3 |
| R3.5 沒位置不畫圖示 | 6.3 |
| R4.1 關聯卡 | 6.4 |
| R4.2 用量頁三處 | 6.4 |
| R4.3 用量頁沒站別不畫圖示 | 6.4 |
| R4.4 手機版 | 6.4 |
| R4.5 實作站掃出其他處 | 6.4、第 5 節候選 |
| R5.1 規則寫進設計規範 | 6.5 |
| R5.2 測試掃站名沒配圖示 | 6.5 |
| R5.3 掃到就失敗並列檔案與行 | 6.5 |
| R5.4 跑在 `commands.test` | 6.5 |
| R5.5 例外名單寫原因 | 6.5 |
| R6.1 預覽不加參數錄得到 | 第 10 節 |
| R6.2 seed 三種各至少一筆 | 第 10 節 |

塊對得到驗收條件：6.1 對 R1，6.2 對 R2，6.3 對 R3，6.4 對 R4，6.5 對 R5。
