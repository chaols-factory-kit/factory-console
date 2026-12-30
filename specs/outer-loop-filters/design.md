# 設計文件 — outer-loop-filters

## 1. Overview

在找問題、查原因、分層級三張表與外迴圈紀錄頁加篩選，紀錄另外加搜尋。篩選全部在前端做：資料已經整份在畫面上，不加路由、不改回應、不多發請求。四處共用同一組篩選元件。畫面照 `docs/design/outer-filters/`（必須遵循）。

## 2. Goals / Non-Goals

**做：**
- 一組共用的篩選元件：帶數量的按鈕、搜尋框、手機收合、結果那一行
- 三張表與紀錄頁接上它
- 找問題的表多一欄「種類」
- 預覽資料與情境

**不做：**
- 不在伺服器端篩：`/api/factory-log` 與 `/api/outer-loop` 本來就回整份
- 不記住選過的篩選，不寫進網址與 `localStorage`（需求 5.15）
- 不改 `OuterHistory`、`TaskPanel`、`ApplyPanel`、`SourceList`（需求 1.3）
- 不改六站（`Stations.tsx`）：那是 #3399

## 3. Boundary Commitments

| Boundary | 負責什麼 | 不負責什麼 |
|---|---|---|
| B1 預覽資料 | 讓預覽裡四處都超過 8 列，並登記情境 | 任何畫面 |
| B2 篩選元件 | 篩、數數量、站名歸類、按鈕與搜尋框、手機收合 | 哪一張表篩什麼 |
| B3 三張表 | 找問題、查原因、分層級接上篩選，多「種類」一欄 | 紀錄頁 |
| B4 紀錄頁 | 搜尋、兩排篩選、標色、分批顯示 | 三張表 |

## 4. Architecture

| 層 | 改動 |
|---|---|
| 伺服器 | 只改預覽讀的種類清單（`seed-outer.ts`） |
| 共用資料型別 | 不改 |
| 前端 | 新資料夾 `src/web/filters/`；`StationPanels.tsx` 與 `FactoryLogPage.tsx` 用它 |

篩選分成兩層。純函式決定「哪幾列、每一顆幾個」，React 元件只畫。這樣規則用單元測試守得住。

手機與電腦用同一份 DOM，收合靠 `max-width: 700px` 的樣式。跟現有表改直排的做法一樣。

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `seed/outer/filters/9960.json` | 新增：18 個問題的狀態檔 | B1 |
| `seed/outer/filters/task.json` | 新增：外迴圈任務 | B1 |
| `src/server/source/seed-outer.ts` | 種類清單加 `filters` | B1 |
| `src/server/seed-outer.test.ts` | 種類對 phase 的表加一筆 | B1 |
| `seed/factory-log.md` | 加幾列舊日期的紀錄 | B1 |
| `src/server/routes/factory-log.test.ts` | 守住新加的那幾種寫法 | B1 |
| `.factory/scenarios/3408-outer-filters.json` | 新增：登記情境 | B1 |
| `src/web/filters/filterRows.ts` | 新增：篩與數數量 | B2 |
| `src/web/filters/stations.ts` | 新增：站名歸類 | B2 |
| `src/web/filters/useFilters.ts` | 新增：選了什麼、打了什麼 | B2 |
| `src/web/filters/FilterBar.tsx` | 新增：按鈕、搜尋框、結果那一行 | B2 |
| `src/web/filters/FilterBar.module.css` | 新增：樣式 | B2 |
| `src/web/filters/filterRows.test.ts` | 新增：規則的測試 | B2 |
| `src/web/filters/FilterBar.test.tsx` | 新增：元件的測試 | B2 |
| `src/web/outer/StationPanels.tsx` | 三張表接篩選，列用固定的編號認 | B3 |
| `src/web/outer/OuterLoopPage.module.css` | 五欄、種類標籤 | B3 |
| `src/web/outer/OuterLoopPage.test.tsx` | 改欄名那一條，加篩選的測試 | B3 |
| `src/web/factorylog/FactoryLogPage.tsx` | 接搜尋與篩選 | B4 |
| `src/web/factorylog/FactoryLogPage.module.css` | 標色、帶出的那一句 | B4 |
| `src/web/factorylog/FactoryLogPage.test.tsx` | 加搜尋與篩選的測試 | B4 |

## 6. Components & Interfaces

### B1 預覽資料（Summary Only）

新的預覽種類 `?seed-outer=filters`，`stage` 是 `decide`，三站都點得開。`?seed-outer=decide` 維持 3 個問題，正好拿來看「8 列以下不畫篩選」。內容全部是合成的，不抄真的工廠紀錄。

| 資料 | 要有什麼 |
|---|---|
| 問題 18 個 | 「驗證」加「失敗」剛好 7 個 |
| 要查的 | 12 個：10 個有原因，2 個還在查 |
| 有原因的 10 個 | 三種層級都有，1 個沒寫層級 |
| 認不得與沒寫的 | 1 個站寫「對話」，1 個沒寫站，1 個沒寫種類，1 個站寫「派工」 |
| 變淡的按鈕 | 至少有一組「選某一站之後，某個種類是 0」 |
| 點得開的列 | 至少 3 列有來源，各指到不同的任務，而且指到預覽裡真的有的紀錄 |
| 很長的字 | 1 個很長的問題標題 |

`seed/factory-log.md` 加的列，日期一律比現有的每一列都早。前 20 條才不會變。要有：影響哪一站寫「七站」、「全部」、「驗證站」、「對話」各一列，以及一列只有內容含某個英文詞、標題不含（大小寫混寫）。

情境檔的 `how` 寫兩個網址：`/?seed-outer=filters#/outer-loop` 點「找問題」，與 `#/outer-loop-log`（手機各加 `m/`）。`tasks` 寫 `"all"`。

### B2 篩選元件（Full Block）

#### `filterRows.ts`（純函式）

```ts
export const FILTER_OVER = 8; // 列數超過它才畫

export interface FilterGroup<T> {
  name: string;                                // 「哪一站」
  options: readonly string[];                  // 固定順序
  valuesOf: (row: T) => readonly string[];     // 沒寫回空陣列
}

export interface FilterState {
  picked: Readonly<Record<string, string>>;    // 組名 → 值。沒有這個鍵就是「全部」
  text: string;
}

export interface Chip { value: string | null; label: string; count: number; pressed: boolean; disabled: boolean }
export interface ChipRow { name: string; chips: Chip[] }

export function filterRows<T>(rows, groups, state, textOf?): { rows: T[]; chips: ChipRow[]; active: boolean }
export function matches(text: string, query: string): boolean
```

| 規則 | 需求 |
|---|---|
| 每一排第一顆是「全部」，`value` 是 `null` | 5.1 |
| 不同排要同時符合 | 5.3 |
| 一顆的數量，照其他排與搜尋篩完再數 | 5.5 |
| `disabled` 是「數量 0 而且沒選中」 | 5.6、5.7 |
| 整份 `rows` 都沒有的選項不畫 | 5.8 |
| 選中的值已經不在整份 `rows` 裡，當成「全部」 | 5.8 |
| `valuesOf` 回空陣列的列，只在「全部」裡 | 5.14 |
| 搜尋：打的字去頭尾空白，兩邊轉小寫比 | 4.6 |
| `active` 是有任何一排選了值，或搜尋字不是空的 | 5.9 |

#### `stations.ts`

```ts
export const STATION_OPTIONS = ["分辨","規格","實作","審查","驗證","上線","監控","派工","其他"] as const;
export function stationsOf(raw: string | null): string[]
```

用 `、`、`,`、`，` 切開，去頭尾空白與結尾的「站」字，結果不重複。

| 切出來的 | 歸到 | 需求 |
|---|---|---|
| 七個站名或「派工」 | 它自己 | 4.12 |
| 「七」（原文「七站」） | 分辨到監控七個 | 4.10 |
| 「全部」 | 七站加派工 | 4.11 |
| 其他非空的字 | 「其他」 | 4.13、2.8 |
| 空字串或 `null` | 沒有 | 5.14 |

#### `useFilters.ts`

```ts
export function useFilters<T>(rows, groups, opts?: { textOf?: (row: T) => string; onChange?: () => void }):
  { show: boolean; rows: T[]; total: number; chips: ChipRow[]; active: boolean; state: FilterState;
    pick(group: string, value: string | null): void; setText(text: string): void; clear(): void }
```

| 情況 | 行為 |
|---|---|
| `rows.length <= 8` | `show` 是 `false`，回全部的列，存著的選擇與字清掉（需求 1.2、5.13） |
| 再按一次選中的那一顆 | 那一排回「全部」（需求 5.4） |
| 資料重讀（`rows` 換了） | 選擇與字留著（需求 5.12） |
| `pick`、`setText`、`clear` | 呼叫 `onChange` |

狀態存在呼叫它的元件裡。元件卸掉就沒了（需求 5.15）。

#### `FilterBar.tsx`

兩個元件。

`FilterBar`：吃 `chips`、`pick`、選了幾排、`search?: { label, placeholder, value, onChange }`。

| 東西 | 寫法 |
|---|---|
| 搜尋 | Mantine `TextInput`，`type="search"`，有左邊的字「搜尋」與 `aria-label`。手機也一直在，字 16 px |
| 「篩選」鈕 | `UnstyledButton`，`aria-expanded`。只在 700 以下看得到。選了 N 排寫「篩選 N」並加 `data-on`。N 不算搜尋 |
| 一排 | `role="group"`、`aria-label` 是組名。左邊寫組名 |
| 一顆 | `UnstyledButton`，`aria-pressed`、`disabled`，字是「驗證 7」 |

`FilterResult`：吃 `active`、符合幾個、共幾個、`clear`。

| 情況 | 畫什麼 |
|---|---|
| 符合 0 個 | 「沒有符合的」與「清除篩選」，`role="status"` |
| `active` 而且有符合的 | 「符合 N 個，共 M 個」與「清除篩選」，`role="status"` |
| 其他 | 不畫 |

樣式只用主題變數。選中用藍色的淺底與字色，`disabled` 用透明度。按鈕的選擇器寫兩個類別，才蓋得過 `.m-shell button`。700 以下按鈕、搜尋框、「清除篩選」高至少 44 px。

### B3 三張表（Summary Only）

`Table` 的每一列帶一個固定的編號 `id`，打開哪一列記 `id`，不記畫面上第幾列。找問題的 `id` 是篩選前在 `problems` 裡的位置。`SourceList` 的 `problem` 用同一個數字，所以篩過之後來源不會錯開（需求 7.1）。表用篩選狀態當 `key`，篩選一變就收起打開的那一列（需求 7.2）。

三個 Panel 各自叫 `useFilters`。換站就卸掉，回來是「全部」。`show` 是 `false` 時不畫 `FilterBar`。

| 表 | 排 | 值從哪裡來 |
|---|---|---|
| 找問題 | 哪一站 | `stationsOf(problem.station)` |
| 找問題 | 種類 | `problem.kind`：`error` 失敗、`slow` 太久、`tokens` 太花 token |
| 找問題 | 要不要查 | `problem.investigate`：查、不查 |
| 查原因 | 結果 | `problem.cause`：是 `null` 就「還在查」，否則「查到了」 |
| 分層級 | 層級 | `problem.level`：`factory` 工廠、`scaffold` 腳手架、`unsure` 不確定 |

找問題的表畫的每一欄：

| 欄 | 來源 |
|---|---|
| 問題 | `OuterProblem.title` |
| 哪一站 | `OuterProblem.station`，照舊用 `ProductStations` |
| 種類 | `OuterProblem.kind`，帶底色的小標籤：失敗紅，另兩種黃。`null` 畫「—」 |
| 遇到幾次 | `OuterProblem.count` 與 `kind`（`countOf`） |
| 要不要查 | `OuterProblem.investigate` |

表的 `data-cols="four"` 改成 `five`，欄寬照原稿。抽屜開著而寬度不夠時，沿用現在「問題自己一行」的排法，斷點放寬到問題欄讀得下。卡片標題照舊數全部問題。

### B4 紀錄頁（Summary Only）

`List` 叫 `useFilters`，整份 `entries` 進去，篩完才切前 20 條。`onChange` 把分批的數字設回 20、收起打開的那一列。`FilterBar` 在清單框外面、`ScaffoldDoor` 下面。`FilterResult` 在框裡最上面。

| 排 | 值從哪裡來（`LedgerEntry`） |
|---|---|
| 影響哪一站 | `stationsOf(entry.stations)`。壞列是空的 |
| 種類 | `kind`：`change` 工廠自己改的、`upgrade` 腳手架更新。壞列是空的 |

| 紀錄的種類 | 標題 | 內容（依這個順序） |
|---|---|---|
| `change` | `title` | `why`、`what`、`quote`、`files`、每一個 `links[].text` |
| `upgrade` | 「腳手架更新 `count` 項」 | 每一個 `items[]` |
| `raw` | `text` | 沒有 |

欄名、「當時沒有記」、「另有 N 項，帳本沒有記」是固定的字，不算內容。

標色照原稿：只標第一個符合的地方，用 `<mark>`，字一律當純文字畫。標題不符合而內容符合時，在站名下面帶出第一個符合的那一欄：符合處往前最多 16 字、往後共 50 字，切掉的那一端加「…」。

## 7. Data Models

沒有新的資料模型。`OuterProblem`、`LedgerEntry` 不改。

## 8. System Flows

| 步 | 找問題 | 紀錄頁 |
|---|---|---|
| 1 | 外迴圈的資料照舊輪詢進來 | 打開時讀一次 `/api/factory-log` |
| 2 | `useFilters` 用現在的選擇篩 | 同左，加搜尋 |
| 3 | 按一顆，只重算前端 | 打字或按一顆，只重算前端 |
| 4 | 重讀後選擇留著 | 不重讀 |

沒有新增或改到輪詢、計時器、路由。重算只在資料進來、按按鈕、打字時發生。一次最多是幾百列乘十幾顆按鈕。

## 9. Testing Strategy

| 怎麼驗 | 驗什麼 |
|---|---|
| `filterRows.test.ts` | B2 那張規則表一條一條；「驗證」加「失敗」剩 7；站名歸類每一列 |
| `FilterBar.test.tsx` | `aria-pressed`、`aria-expanded`、`disabled`、「篩選 2」、8 列與 9 列、重讀後的行為 |
| `OuterLoopPage.test.tsx` | 五欄、篩過點開的是那一列的來源、換站回「全部」、前三站還在跑時沒有篩選 |
| `FactoryLogPage.test.tsx` | 找得到第 20 條以後的、不分大小寫、帶出的那一句、打字不多發請求 |
| `seed-outer.test.ts`、`factory-log.test.ts` | 預覽資料有 B1 表上的那幾種 |
| 驗證站 | 手機寬度、深色、左右不捲。jsdom 量不到樣式 |

全站守門測試照 `docs/tech-spec.md`：不寫原生控件（`noDefaultControls`），`station-name-scan` 維持綠。

## 10. Integration & Migration Notes

| 順序 | Boundary | 等誰 |
|---|---|---|
| 1 | B1 預覽資料 | 不用等 |
| 1 | B2 篩選元件 | 不用等 |
| 2 | B3 三張表 | B1、B2 |
| 2 | B4 紀錄頁 | B1、B2 |

每一步合併之後都能單獨上線。沒有資料搬移。

## 11. Open Questions / Risks

| 風險 | 怎麼辦 |
|---|---|
| 查原因與分層級平常只有 3 列左右，看不到篩選 | 需求寫明了。預覽用 `filters` 那一種看 |
| 篩選按鈕的站名沒配圖示，跟設計規範不一樣 | 原稿必須遵循。需求寫明了 |
| #3399 同時改同一頁的樣式檔與測試檔 | 加的東西不同。後合併的那一筆解衝突 |
| 700 到 640 之間走電腦版外殼，但篩選是收著的 | 照需求 6.1 的寬度，不另處理 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2 | B2（判斷）、B3、B4 |
| 1.3、1.4 | B3 |
| 2.1、2.2、2.3 | B3 |
| 2.4 | B2（順序）、B3 |
| 2.5、2.7 | B3 |
| 2.6 | B3；B1 給剛好剩 7 的資料 |
| 2.8 | B2 |
| 3.1、3.2、3.3 | B3；B1 給超過 8 列的資料 |
| 4.1、4.3、4.4、4.5 | B4 |
| 4.2 | B2（順序）、B4 |
| 4.6 | B2 |
| 4.7、4.8、4.9 | B4；B1 給只有內容符合的那一列 |
| 4.10、4.11、4.12、4.13 | B2；B1 給那幾種寫法 |
| 4.14、4.15、4.16、4.17 | B4 |
| 5.1 到 5.8 | B2 |
| 5.9、5.10、5.11 | B2（元件）、B3、B4 |
| 5.12、5.13、5.14 | B2 |
| 5.15 | B2、B3、B4 |
| 6.1、6.3、6.4、6.6 | B2 |
| 6.2 | B2、B4 |
| 6.5 | B3、B4 |
| 6.7 | B2（按鈕）、B3（種類標籤）、B4（標色） |
| 7.1 | B3、B4 |
| 7.2 | B3、B4 |
| 7.3、7.4 | B2 |

## 跟別的規格重疊

| 規格 | 重疊在哪 | 怎麼處理 |
|---|---|---|
| #3399（`specs/outer-loop-running-group/`） | `OuterLoopPage.module.css`、`OuterLoopPage.test.tsx`。它加六站分組，這一筆加表的樣式與測試 | 不用等 |
