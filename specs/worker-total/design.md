# 設計文件 — worker-total

## 1. Overview

主機的工人數在控制台一律寫總數，也就是 `dispatch.parallel` 加 1。加 1 放在兩個地方：server 回「上限」的介面，與設定選單（它照舊收原值，自己加 1、減 1）。工廠宣告、派工、寫入工廠宣告的路由都不改。設定選單主機旁邊多一個 info 圖示。

## 2. Goals / Non-Goals

**做：**

- 設定選單主機的工人數顯示總數、用總數填，最少 2、最多 33。
- 主機旁邊的 info 圖示與說明。
- 頭像選單主機的上限、首頁「進行中」的上限用同一個總數。
- 首頁「進行中」的問號說明改一句。
- 預覽多一個「主機 5 個在跑」的情境。

**不做：**

- 不改派工、`.factory/factory.json`、`POST /api/settings` 收的值與 `GET /api/settings` 回的值。
- 不改輔機。
- 不新增手機版的設定選單。
- 不改用量頁的設定改動紀錄。

## 3. Boundary Commitments

| Boundary | 內容 | 有沒有畫面 |
|---|---|---|
| B1 上限用總數 | 加 1 的共用函式、三個讀取介面、首頁問號說明、預覽情境 | 有（頭像選單、首頁） |
| B2 設定選單 | 總數的顯示與儲存、範圍、info 圖示與說明 | 有 |

順序：B1 先做。B2 用 B1 的共用函式，等 B1。

## 4. Architecture

```mermaid
flowchart LR
  F[F] --> T[T]
  T --> U[U]
  T --> M[M]
  T --> S[S]
  U --> A[A]
  M --> A
  M --> H[H]
  S --> H
  F --> G[G]
  G --> C[C]
  T --> C
  C --> W[W]
  W --> F
```

| 代號 | 是什麼 |
|---|---|
| F | 工廠宣告的 `dispatch.parallel` |
| T | 加 1 的共用函式 `totalWorkers` |
| U | `GET /api/usage` 的 `workers.limit` |
| M | `GET /api/machines` 主機的 `slots` |
| S | `GET /api/standing/runs` 的 `max`（值本來就是總數） |
| A | 頭像選單，電腦與手機 |
| H | 首頁「進行中」卡片 |
| G | `GET /api/settings` 的 `parallel`，原值 |
| C | 設定選單 |
| W | `POST /api/settings`，收原值 |

## 5. File Structure Plan

| 檔案 | 新增或改 | Boundary | 做什麼 |
|---|---|---|---|
| `src/shared/machines.ts` | 改 | B1 | 加 `RESERVED_WORKERS` 與 `totalWorkers`；`slots` 的註解 |
| `src/shared/model.ts` | 改 | B1 | `workers.limit` 的註解改成總數 |
| `src/server/routes/standing.ts` | 改 | B1 | 改用共用函式，回的值不變 |
| `src/server/routes/usage.ts` | 改 | B1 | `workers.limit` 回總數 |
| `src/server/local/machines.ts` | 改 | B1 | 主機的 `slots` 回總數 |
| `src/server/routes/usage.test.ts` | 改 | B1 | 4 回 5 |
| `src/server/local/machines.test.ts` | 改 | B1 | 主機回總數，輔機不變 |
| `src/server/routes.machines.test.ts` | 改 | B1 | 主機的數字；新情境 |
| `src/web/standing/cells.machines.test.ts` | 改 | B1 | 主機加輔機的上限 |
| `CONTEXT.md` | 改 | B1 | 只改「這個產品」的「進行中」區塊說明 |
| `src/shared/blockHelpParse.test.ts` | 改 | B1 | 新的說明字 |
| `src/web/standing/StatusCard.machines.test.tsx` | 改 | B1 | 新的說明字 |
| `seed/machines/full.json` | 新增 | B1 | 主機 5 個在跑、輔機 1 個在跑 |
| `scripts/seed-verify.mjs` | 改 | B1 | 情境清單加 `full` |
| `.factory/scenarios/3338-worker-total.json` | 新增 | B1 | 登記預覽情境 |
| `src/web/settings/SettingsContent.tsx` | 改 | B2 | 總數的顯示、儲存、範圍、圖示的位置 |
| `src/web/settings/WorkerTotalTip.tsx` | 新增 | B2 | 圖示與說明 |
| `src/web/settings/WorkerTotalTip.module.css` | 新增 | B2 | 圖示與說明的樣式 |
| `src/web/settings/WorkerTotalTip.test.tsx` | 新增 | B2 | 開關與字 |
| `src/web/settings/SettingsContent.test.tsx` | 改 | B2 | 主機的範圍與儲存的值 |
| `src/web/settings/SettingsContent.helpers.test.tsx` | 改 | B2 | 同上，有輔機時 |
| `src/web/machines/MachineName.tsx` | 改 | B2 | 名稱那一行後面可以放東西 |
| `src/web/icons/index.ts` | 改 | B2 | 加 `Info` |
| `src/web/styles.css` | 改 | B2 | 設定列名稱旁放圖示的對齊 |

其他因為主機數字改變而紅的測試，跟著那一個 Boundary 改。

## 6. Components & Interfaces

### B1 上限用總數（Full Block）

**介面**

```ts
// src/shared/machines.ts
export const RESERVED_WORKERS = 1; // 固定留給分辨、上線、監控
// dispatch.parallel 換成總數。不是 1 以上的安全整數回 null，不猜。
export function totalWorkers(parallel: unknown): number | null;
```

**三個讀取介面**

| 介面 | 欄位 | 現在 | 改成 |
|---|---|---|---|
| `GET /api/usage` | `workers.limit` | 原值 | `totalWorkers(原值)` |
| `GET /api/machines` | 主機的 `slots` | 原值 | `totalWorkers(原值)` |
| `GET /api/standing/runs` | `max` | 原值加 1 | 不變，改用同一個函式 |

- 輔機的 `slots` 不變。
- `usage.ts` 裡讀到的原值如果別處要用就留著，只有回給 `workers.limit` 的那一份換算。
- 沒有登記輔機時 `/api/machines` 照舊回空清單。

**畫面上的欄位從哪裡來**

| 畫面欄位 | 從哪裡來 |
|---|---|
| 頭像選單「工人」那一列的上限（沒有輔機） | `UsageResponse.workers.limit` |
| 頭像選單「機器」主機的「跑著 / 上限」 | `MachineRow.running`、`MachineRow.slots` |
| 首頁「進行中」上限（沒有輔機） | `StandingRuns.max` |
| 首頁「進行中」上限（有輔機） | 各台 `MachineRow.slots` 加總 |

`usageMenuModel.ts` 與 `cells.ts` 不用改：它們照拿到的數字畫。

**問號說明。** `CONTEXT.md` 「區塊說明」的「進行中」最後一句改成「有輔機時，上限是各台位子數加總。」

**展示版。** 快照抓的就是這三個介面，不用另外處理。

**預覽情境。** `seed/machines/full.json` 的形狀同 `two.json`：`factory.parallel` 4、一台輔機 `slots` 1、`remote` 只有 `2393`。搭配 `seed-tasks=121,122,812,2393,9702,9704`，主機 5 個、輔機 1 個在跑。

登記的情境名稱是「工人總數：主機 5 個在跑」，`how` 寫：

| 看什麼 | 網址 |
|---|---|
| 有輔機 | `/?seed-tasks=121,122,812,2393,9702,9704&seed-machines=full#/`。首頁「進行中」上限 6；打開頭像選單，主機「5 / 5」、輔機「1 / 1」 |
| 沒有輔機 | `/?seed-tasks=121,122,812,2393,9702,9704&seed-usage=no-workers#/`。頭像選單「工人」寫「0 / 5」，首頁「進行中」上限 5 |

`tasks` 寫 `[121, 122, 812, 2393, 9702, 9704]`。手機版網址相同，視窗寬 390。

### B2 設定選單（Full Block）

**數字的換算。** `GateSettings.parallel` 與送出的 `parallel` 照舊是原值。換算只在 `SettingsContent`：

| 時候 | 做法 |
|---|---|
| 讀到設定、重讀、按「還原」 | 主機的數字框填 `totalWorkers(settings.parallel)`；`null` 就空著 |
| 判斷改過沒 | 數字框的字跟上面那一個值比 |
| 儲存 | 送 `填的數字 - RESERVED_WORKERS` |

**範圍。** `parseParallel` 加上下限參數。主機用 2 到 33，輔機照舊 1 到 32。三句錯誤訊息只換數字。主機的數字框 `min` 是 2、`max` 是 33。離開數字框時的行為照元件現在的預設，不改（見第 11 節）。

**圖示放哪。** 圖示是 `<label>` 的兄弟，不放在 `<label>` 裡面，否則點圖示會把焦點帶到數字框。

| 情況 | 位置 |
|---|---|
| 有輔機、有位址那一行 | 「主機」那一行的右邊，不是兩行整塊的右邊 |
| 有輔機、沒有位址那一行（展示版） | 「主機」右邊 |
| 沒有輔機 | 「工人數」右邊 |
| 輔機那幾列 | 沒有 |

`MachineName` 的介面改成下面這樣。沒給 `after` 時畫出來的跟現在一樣，頭像選單不受影響。`address` 是 `undefined` 而有 `after` 時，名稱與 `after` 排在同一行。

```ts
MachineName({ label, address, after }: { label: ReactNode; address: string | undefined; after?: ReactNode })
```

左邊兩行的中心照舊對齊數字框的中心。圖示不可以把第一行撐高。

**圖示與說明**

```ts
// total：數字框是合格的整數就給它，否則給已存的總數，都沒有是 null。
WorkerTotalTip({ total }: { total: number | null })
```

| 項目 | 做法 |
|---|---|
| 按鈕 | Mantine 的 `UnstyledButton`，不用原生樣子。`aria-label` 是「主機工人數的說明」，`type="button"` |
| 圖示 | `Icon` 加 `icons/index.ts` 的 `Info`，灰色（dimmed）；滑上去、有焦點、開著時變成正文色 |
| 說明 | Mantine `Tooltip`，自己控制開關，`position="top"`、`multiline`、寬 264。深淺色用元件預設：淺色模式深底，深色模式淺底 |
| 層級 | 說明要畫在設定浮層上面。浮層的 `z-index` 是 300，說明要比它大。說明掛在浮層外面（元件預設），不會被浮層的捲動區切掉 |
| 打開 | 滑鼠移上去、鍵盤焦點移上來、點一下 |
| 收起 | 滑鼠移開、焦點離開、按在別處 |
| 觸控 | 有些手機瀏覽器點按鈕不給焦點，所以開著時要另外聽按在別處的事件 |
| 390 px | 靠元件的自動平移留在畫面裡 |
| 展示版 | 照樣可以點開。它不改任何東西 |

**說明的字**

| `total` | 字 |
|---|---|
| 是數字 | 「N 個裡固定留 1 個給分辨、上線、監控，其他 N-1 個給規格、實作、審查、驗證。」 |
| `null` | 「固定留 1 個給分辨、上線、監控，其他給規格、實作、審查、驗證。」 |

## 7. Data Models

不新增儲存的資料。`factory.json` 不改。只改 `workers.limit` 與主機 `slots` 兩個回應欄位的意思，型別不變。

## 8. System Flows

```mermaid
flowchart TD
  a[a] --> b[b]
  b --> c[c]
  c --> d{d}
  d -- 否 --> e[e]
  d -- 是 --> f[f]
  f --> g[g]
  g --> b
```

| 代號 | 是什麼 |
|---|---|
| a | 廠主打開設定 |
| b | 讀到原值，數字框填原值加 1 |
| c | 廠主改數字，說明裡的數字跟著變 |
| d | 是 2 到 33 的整數嗎 |
| e | 寫錯誤訊息，不能儲存 |
| f | 按儲存 |
| g | 送出原值，也就是填的數字減 1，再重讀 |

這次沒有新增或改動輪詢、計時器，也沒有多任何請求。

## 9. Testing Strategy

開 PR 前跑 `npm run test:related`。

| 測什麼 | 怎麼算過 | Boundary |
|---|---|---|
| 換算函式 | 4 回 5；0、-1、2.5、字串、`null` 回 `null` | B1 |
| 三個讀取介面 | 原值 4 時都是 5；輔機的 `slots` 不變 | B1 |
| 首頁上限 | 主機 5 加輔機 1 是 6 | B1 |
| 問號說明 | 是新的那一句 | B1 |
| 設定的顯示與儲存 | 原值 4 顯示 5；改成 4 儲存送 `{ parallel: 3 }`；重讀原值 3 顯示 4 | B2 |
| 設定的範圍 | 1 與 34 有錯誤訊息、不能儲存；2 與 33 可以，送 1 與 32 | B2 |
| 沒有原值 | 數字框空著；說明不寫數字 | B2 |
| 輔機 | 顯示、範圍、送出的值都跟現在一樣；沒有圖示 | B2 |
| 圖示與說明 | 滑上、焦點、點一下會開；移開、失焦、按別處會收；字跟著數字框 | B2 |
| 圖示的位置 | 有輔機、沒輔機、沒有位址三種都有圖示，而且不在 `<label>` 裡 | B2 |

對齊、390 px 不超出畫面、淺色與深色，由驗證站看截圖。

## 10. Integration & Migration Notes

- 沒有資料要搬。工廠宣告不改，跑的量不變。
- B1 合併後、B2 合併前：頭像選單與首頁寫 5，設定選單還寫 4。B2 合併後三處一致。

## 11. Open Questions / Risks

| 事情 | 影響 |
|---|---|
| 數字框元件離開時會把超出範圍的值拉回最小或最大。現在填 0 再點別處會變 1；改完後填 1 再點別處會變 2，那時可以儲存 2 | 照現在的樣子，不改。填 1 的錯誤訊息要在游標還在數字框裡的時候看、錄 |
| 預覽不寫工廠宣告，「存完重新打開顯示 4」造不出來 | 由測試驗 |
| B1 與 B2 之間，設定選單與另外兩處的數字差 1 | 只在兩筆合併之間。B2 接著做 |
| 寫入路由的錯誤訊息仍寫「1 到 32」 | 它檢查的是原值。畫面先擋，正常操作看不到 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.5、1.6、1.7 | B2 |
| 1.3、1.4 | B1、B2（兩邊都不改工廠宣告與派工） |
| 2.1、2.2、2.3、2.4 | B2 |
| 3.1、3.2、3.3、3.4、3.5、3.6 | B2 |
| 3.7、3.8、3.9、3.10、3.11、3.12、3.13、3.14 | B2 |
| 4.1、4.2、4.3、4.4 | B1 |
| 5.1、5.2、5.3 | B1 |
| 6.1 | B1（介面）、B2（圖示與設定的數字） |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3289 | 不是，只是改同一個檔案。它改決定模式那一塊（`SettingsContent.tsx`、`GateSettings`），不是工人數那幾列 | 不用等 |
| #3310 | 不是，只是改同一個檔案（`model.ts`、`styles.css`） | 不用等 |
| #3366 | 不是，只是改同一個檔案（`model.ts`） | 不用等 |
