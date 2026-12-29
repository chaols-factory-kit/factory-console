# 設計文件 — page-opens

## 1. Overview

前端在換到一種頁時送一個請求給本機的控制台。控制台把「哪一種裝置、哪一種頁」寫在日誌那一行的路徑樣板裡。用量頁與手機的新次數頁讀同一份日誌，數出過去 7 天的次數。監控站現有的 `traffic` 指令照樣讀得到，不用改。

## 2. Goals / Non-Goals

**Goals：**
- 每一種頁、電腦版與手機版各記一次
- 用量頁與手機看得到過去 7 天的次數
- 日誌的形狀不變

**Non-Goals：**
- 不改監控站的指令、`factory.json`、`run-worker.sh`
- 不另開第二份紀錄檔
- 不做比較、歷史圖、提醒

## 3. Boundary Commitments

| Boundary | 管什麼 | 深度 | 畫面 |
|---|---|---|---|
| 開頁紀錄 | 頁的清單、什麼時候算一次、送出、寫進日誌 | Full Block | 沒有 |
| 次數讀取與預覽 | 從日誌數次數、結論與排序、預覽的資料與情境 | Full Block | 沒有 |
| 用量頁區塊 | 電腦版「每週結論」的那一區 | Summary Only | 有 |
| 手機次數頁 | 手機「更多」的入口與次數頁 | Summary Only | 有 |

順序：開頁紀錄先做，但要等 #3177：它新增一種手機路由，開頁紀錄要把每一種路由都歸類。次數讀取與預覽等開頁紀錄。用量頁區塊等次數讀取與預覽。手機次數頁最後做，沿用用量頁區塊建好的表。

## 4. Architecture

```mermaid
flowchart LR
  A[App 的路由] --> B[開頁紀錄器]
  B --> C[POST 開頁]
  C --> D[日誌中介層]
  D --> E[本機日誌]
  E --> F[GET 次數]
  E --> G[監控站 traffic]
  F --> H[用量頁區塊]
  F --> I[手機次數頁]
```

| 決定 | 理由 |
|---|---|
| 由前端送，不從 API 路徑猜 | 好幾頁共用同一條 API |
| 一次開頁只寫一行。那一行的 `path` 換成 `/api/page-open#<裝置>/<頁>` | 四個欄位不變（`SPEC.md` 不變量 12），舊的讀法照舊 |
| `path` 只用清單裡的固定字組出來 | 網址裡的字進不了日誌 |
| 送出的函式由 `main.tsx` 交給 `App` | 現有畫面測試不帶它，請求數不變 |
| 用 `fetch` 的 `POST`，不用 `sendBeacon` | `guard` 要 `Origin` 與 `application/json`；`sendBeacon` 帶不對 |

## 5. File Structure Plan

| 檔案 | Boundary | 做什麼 |
|---|---|---|
| `src/shared/page-opens.ts` | 開頁紀錄、次數讀取與預覽 | 新增。頁的清單、裝置、路徑樣板的組法；次數回應的型別 |
| `src/server/routes/page-open.ts` | 開頁紀錄 | 新增。`POST /api/page-open` |
| `src/server/monitor-log/middleware.ts` | 開頁紀錄 | 路由指定了樣板就用它 |
| `src/server/app.ts` | 開頁紀錄、次數讀取與預覽 | 註冊兩條路由 |
| `src/web/page-opens/record.ts` | 開頁紀錄、手機次數頁 | 新增。路由對到頁的種類、送出 |
| `src/web/page-opens/useRecordPageOpen.ts` | 開頁紀錄 | 新增。換頁才記一次 |
| `src/web/App.tsx` | 開頁紀錄、手機次數頁 | 接上紀錄器；手機落點；新路由 |
| `src/web/main.tsx` | 開頁紀錄 | 把送出的函式交給 `App` |
| `src/server/local/page-opens.ts` | 次數讀取與預覽 | 新增。讀日誌、數次數 |
| `src/server/routes/usage-page-opens.ts` | 次數讀取與預覽 | 新增。`GET /api/usage/page-opens` |
| `src/server/main.ts` | 次數讀取與預覽 | 日誌檔與預覽檔的路徑 |
| `src/server/routes/usage.ts` | 次數讀取與預覽 | `UsageDirs` 加兩格 |
| `src/web/page-opens/model.ts` | 次數讀取與預覽 | 新增。結論、沒打開過的頁、排序、長條長度 |
| `src/web/page-opens/usePageOpens.ts` | 次數讀取與預覽 | 新增。讀次數 |
| `seed/page-opens.json` | 次數讀取與預覽 | 新增。固定的次數與情境 |
| `scripts/seed-verify.mjs` | 次數讀取與預覽 | 檢查上面那一份與情境登記 |
| `.factory/contract.json` | 次數讀取與預覽 | 改 `preview.scenarios` |
| `src/web/page-opens/PageOpensSection.tsx` | 用量頁區塊 | 新增 |
| `src/web/page-opens/PageOpensTable.tsx` | 用量頁區塊、手機次數頁 | 新增。兩邊共用的表 |
| `src/web/page-opens/PageOpens.module.css` | 用量頁區塊、手機次數頁 | 新增 |
| `src/web/usage/weekly/WeeklySection.tsx` | 用量頁區塊 | 三題下面放這一區 |
| `src/web/usage/usage.test.tsx` | 用量頁區塊 | 「不讀即時用量」那一條放行新的網址 |
| `src/web/ready/ReadyPages.test.tsx` | 用量頁區塊 | 用量頁的就緒多等一個讀取 |
| `src/web/page-opens/MobilePageOpens.tsx` | 手機次數頁 | 新增 |
| `src/web/mobile/MobileMore.tsx` | 手機次數頁 | 多一項 |
| `src/web/mobile/MobileShell.tsx` | 手機次數頁 | 新頁算在「更多」那一格 |
| `src/web/route.ts` | 手機次數頁 | `#/m/page-opens` |
| `src/web/nav/navModel.ts` | 手機次數頁 | 同上 |
| `src/web/load/pageNeeds.ts` | 手機次數頁 | 同上 |

`PageOpensTable.tsx` 與 `PageOpens.module.css` 由用量頁區塊建立，手機次數頁沿用。所以手機次數頁排在它之後。

## 6. Components & Interfaces

### 6.1 開頁紀錄（Full Block）

**`src/shared/page-opens.ts`**

```ts
export type Device = "desktop" | "mobile";
// 順序就是 Requirement 2 那張表的順序。
export const PAGES = [
  { kind: "task",            label: "任務頁",           desktop: true,  mobile: true },
  { kind: "line",            label: "產線",             desktop: true,  mobile: true },
  { kind: "waiting",         label: "待決定",           desktop: false, mobile: true },
  { kind: "decide",          label: "做決定的頁",       desktop: false, mobile: true },
  { kind: "done",            label: "已完成",           desktop: true,  mobile: true },
  { kind: "more",            label: "更多",             desktop: false, mobile: true },
  { kind: "update-log",      label: "更新日誌",         desktop: true,  mobile: true },
  { kind: "update-log-item", label: "更新日誌內頁",     desktop: true,  mobile: false },
  { kind: "spec",            label: "規格頁",           desktop: false, mobile: true },
  { kind: "usage",           label: "用量",             desktop: true,  mobile: false },
  { kind: "learn",           label: "前情知識",         desktop: true,  mobile: true },
  { kind: "new-task",        label: "新任務",           desktop: false, mobile: true },
  { kind: "dispatch",        label: "跑派工",           desktop: false, mobile: true },
  { kind: "factory-log",     label: "外迴圈紀錄",       desktop: true,  mobile: true },
  { kind: "page-opens",      label: "每一頁被打開幾次", desktop: false, mobile: true },
] as const;
export type PageKind = (typeof PAGES)[number]["kind"];

export const PAGE_OPEN_PREFIX = "/api/page-open#";
export function pageOpenPath(device: Device, kind: PageKind): string;
// 認得且那一種裝置有這一頁才回；其他回 undefined。
export function parsePageOpen(device: unknown, page: unknown): { device: Device; kind: PageKind } | undefined;
export function parsePageOpenPath(path: string): { device: Device; kind: PageKind } | undefined;
```

**`POST /api/page-open`**

| 項目 | 內容 |
|---|---|
| 請求 | `{ "device": "desktop" 或 "mobile", "page": <PageKind> }` |
| 認得 | 回 204，並把這一次的日誌樣板設成 `pageOpenPath(device, kind)` |
| 認不得、JSON 壞掉、本文超過 1 KB | 回 400，樣板維持 `/api/page-open`，收到的字不寫進任何地方 |
| 檢查 | 跟其他 POST 一樣先過 `guard`：Host、Origin、Content-Type、配對 |
| 憑證 | 不需要。不打 GitHub |
| 寫檔 | 路由自己不寫。由日誌中介層寫。預覽沒有中介層，所以一行都不寫 |

**日誌中介層**多讀一個脈絡變數 `logPath`。有就用它當 `path`，沒有照舊。只有這一條路由設它。

**`src/web/page-opens/record.ts`**

```ts
// 回 null 是不記。id 是「哪一頁」的識別：同一個 id 不重記。
export function pageOfRoute(route: Route, isMobile: boolean): { kind: PageKind; id: string } | null;
export function sendPageOpen(device: Device, kind: PageKind): void;
```

`pageOfRoute` 照畫面實際畫的那一頁對：

| 路由 | 手機外殼 | 電腦外殼 |
|---|---|---|
| `task`、`m-task` | `m-task` 是任務頁；`task` 畫的是待決定 | `task` 是任務頁；`m-task` 畫的是產線 |
| `home`、`m-line`、`m-home` | `m-line` 產線；`m-home` 與 `home` 待決定 | `home` 產線 |
| `m-answer`、`m-review`、`m-verify`、`m-spec`、`m-wont-do`（#3177 新增的不處理決定頁） | 做決定的頁 | 產線 |
| `done`、`m-done` | `m-done` 已完成 | `done` 已完成 |
| `update-log`、`m-specs` | `m-specs` 更新日誌 | `update-log` 更新日誌 |
| `update-log-item` | 待決定 | 更新日誌內頁 |
| `m-spec-view` | 規格頁 | 產線 |
| `usage` | 待決定 | 用量 |
| `learn`、`m-learn` | `m-learn` 前情知識 | `learn` 前情知識 |
| `factory-log`、`m-factory-log` | `m-factory-log` 外迴圈紀錄 | `factory-log` 外迴圈紀錄 |
| `m-more`、`m-new-task`、`m-dispatch` | 更多、新任務、跑派工 | 產線 |
| `spec` | 待決定 | 不記：它馬上換到別頁 |

- 上表沒列的組合，照「畫面實際畫的那一頁」：手機外殼畫不了的路由是待決定，電腦外殼遇到 `m-` 路由是產線。
- 實作用 `Record<Route["page"], …>` 寫。多一種路由而沒歸類，`tsc` 就紅（`npm test` 先跑它）。
- `id`：任務頁帶編號原字，更新日誌內頁帶編號原字，規格頁帶名稱，做決定的頁帶路由名加編號或名稱。其他只用種類。`id` 只留在瀏覽器記憶體，不送出去。
- 站、執行紀錄、完整歷史、前情知識的課、更新日誌的篩選不進 `id`。
- `sendPageOpen`：展示版（`SHOWCASE`）直接回。`fetch` 帶 `keepalive: true`，失敗吞掉，不顯示任何東西。

**`useRecordPageOpen(route, isMobile, hold, record)`**

- 用 `ref` 記上一次記過的 `id`。跟這次不同才呼叫 `record`。重新整理等於新的 `ref`，所以會再記。
- `hold` 為真時什麼都不做。
- `record` 是 `undefined` 時什麼都不做。
- 手機隔壁分頁的預先讀取不換路由，所以不會記。

**手機落點。** 手機打開在 `#/m` 時，`App` 要先決定停在待決定還是換到產線。決定之前 `hold` 是真。停下來才記待決定；換到產線只記產線。現在的 `landingDecided` 是 `ref`，要多一個會觸發重畫的狀態。

**`App` 的介面**：`App({ recordOpen? })`。`main.tsx` 傳 `sendPageOpen`。`main.tsx` 有沒有傳，用一條讀原始碼的測試守。

### 6.2 次數讀取與預覽（Full Block）

**`src/server/local/page-opens.ts`**

```ts
export function readPageOpens(file: string, nowMs: number): PageOpensResponse;
```

```ts
// 放 src/shared/page-opens.ts
export type PageOpensResponse =
  | { ok: false }
  | {
      ok: true;
      from: string;               // ISO
      to: string;                 // ISO
      since: string | null;       // 開頁紀錄開始還不到 7 天才有
      counts: Partial<Record<PageKind, { desktop: number; mobile: number }>>;
    };
```

| 規則 | 內容 |
|---|---|
| 窗口 | 跟每週結論同一個函式 `windowOf(now)`，左閉右開 |
| 哪幾行算 | 路徑以 `/api/page-open#` 開頭、`checkLine` 合格、狀態碼 204、解得出裝置與頁 |
| 先篩字串 | 不含 `/api/page-open#` 的行不解析 |
| `since` | 整份日誌裡最早的一行開頁紀錄。它晚於 `from` 才填 |
| 檔案不存在 | `ok: true`，`counts` 是空的 |
| 其他讀檔錯誤 | `ok: false` |
| 讀檔 | 用 `readTextCached`，不直接讀 |

**`GET /api/usage/page-opens`**：`Cache-Control: no-store`。丟錯一律回 `{ ok: false }`。
`github` 模式讀 `monitorLogPath(local_path)`。`seed` 模式讀 `seed/page-opens.json`，只認 `?seed-page-opens=all|none|partial|fail`，其他值當沒帶。
展示版的白名單不加這一條，展示版也不畫這一區。

**`seed/page-opens.json`**：鍵是 `default`、`all`、`none`、`partial`、`fail`，值是上面的回應形狀。

| 情境 | 內容 |
|---|---|
| `default` | 有兩邊都是 0 的頁，也有只有一邊是 0 的頁。`since` 是 `null` |
| `all` | 每一種頁、它有的每一邊都大於 0 |
| `none` | `counts` 是空的 |
| `partial` | 跟 `default` 同樣的次數，`since` 有值 |
| `fail` | `{ "ok": false }` |

四個情境登記進 `.factory/contract.json` 的 `preview.scenarios`，`tasks` 寫 `"all"`，`from` 寫 `specs/page-opens/`。預設那一種也登記一條。「重讀失敗」預覽造不出來，由測試守。

**`src/web/page-opens/model.ts`**（兩個畫面共用，純函式）

| 函式給什麼 | 規則 |
|---|---|
| 狀態 | `failed`、`none`（窗口內總和 0）、`ready` |
| 結論 | 有一邊是 0 的頁數 N 大於 0：「N 種頁這週沒有打開過」；N 是 0：「每一種頁這週都打開過」 |
| 沒打開過的頁 | 兩邊都有這一頁而且都是 0 的排前面，其他照清單順序。括號寫「電腦」「手機」「電腦、手機」 |
| 表的列 | 15 種全列。照兩邊和由多到少，一樣多照清單順序 |
| 每一格 | 次數；沒有這一頁是「—」 |
| 長條 | 兩邊和除以最大的和 |

**`usePageOpens(active, tick)`**：打開時讀一次，之後 `tick` 變了而且 `active` 才重讀。沒有自己的計時器。重讀失敗保留上一次的結果，回 `stale: true`。回應是 `ok: false` 也算失敗。

### 6.3 用量頁區塊（Summary Only）

`PageOpensSection` 放在 `WeeklySection` 的三題之後、圖例之前，整寬。版面照原稿 `docs/design/page-opens/mock.html?v=b`。展開狀態由元件持有。展示版整區不畫、不發請求。它有自己的就緒登記，讀完（成功或失敗）才算就緒。「看全部 N 種」用 Mantine 元件，不用原生控件。

欄位從哪裡來：

| 畫面上的欄位 | 來源 |
|---|---|
| 小標、說明那一句 | 固定的字 |
| 結論、沒打開過的頁、「看全部 N 種」的 N | `model.ts`；N 是 `PAGES.length` |
| 頁名 | `PAGES[].label` |
| 電腦、手機次數 | `PageOpensResponse.counts` |
| 長條 | `model.ts` |
| 「開始記，還不滿 7 天」的日期時間 | `PageOpensResponse.since`，格式用 `weekly/format.ts` 的 `fullTime` |
| 讀取失敗、重讀失敗、還沒有紀錄 | `usePageOpens` 與 `model.ts` |

各種狀態寫什麼：

| 狀態 | 畫什麼 |
|---|---|
| 第一次還沒讀到 | 小標與占位條 |
| `failed` | 小標、「次數讀取失敗」 |
| 重讀失敗 | 原本的內容，加一行「重讀失敗，顯示的是上一次的結果」 |
| `none` | 小標、「還沒有紀錄」、說明那一句 |
| `since` 有值 | 原本的內容，加一行「<日期時間> 開始記，還不滿 7 天」 |
| `since` 有值而且 `none` | 照 `none` |

每週結論三題讀取失敗或還在讀，這一區照自己的狀態畫。這一區失敗不影響三題。

### 6.4 手機次數頁（Summary Only）

「更多」多一項 `#/m/page-opens`，排在「前情知識」之後、「亮暗切換」之前，展示版不放。頁用 `MobileActionPage`（最上面是「‹ 更多」），依序：標題、「過去 7 天」、結論、整張表、說明那一句。表用 `PageOpensTable`，不帶長條。不列沒打開過的頁名。各種狀態跟 6.3 同一張表。展示版直接打網址，換到「更多」。頁面打開時讀一次，不重讀。

欄位從哪裡來：同 6.3。「過去 7 天」是固定的字。沒有長條、沒有展開鈕。

## 7. Data Models

日誌的一行，形狀不變：

| 欄位 | 開頁那一行 |
|---|---|
| `t` | 寫入時間 |
| `path` | `/api/page-open#desktop/task` 這一類 |
| `status` | 204 |
| `kind` | 空字串 |

回應的形狀見 6.2。控制台不新增任何檔案、不存狀態。日誌照舊保留 30 天。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 廠主
  participant 前端
  participant 控制台
  participant 日誌
  廠主->>前端: 換到一種頁
  前端->>控制台: POST 開頁（裝置、頁）
  控制台->>日誌: 一行
  前端->>控制台: GET 次數（用量頁或手機次數頁）
  控制台->>日誌: 讀
  控制台-->>前端: 過去 7 天的次數
```

| 哪一個請求 | 多久一次 | 一次做多少事 |
|---|---|---|
| `POST /api/page-open` | 廠主每換一次頁一次。自動更新不送 | 附加一行 |
| `GET /api/usage/page-opens`，用量頁 | 開著時跟著現有重讀，約每 10 秒一次 | 讀整份日誌一次，只解析開頁的行 |
| 同上，手機次數頁 | 打開一次讀一次 | 同上 |

日誌每個請求都會變，所以快取多半不中，等於每次重讀整份。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 清單與路由對得上 | `tsc` 的 `Record<Route["page"], …>`；`pageOfRoute` 逐列對 6.1 那張表 |
| 什麼時候算一次 | 掛 `App`、傳假的 `record`：換頁、重新整理、換站、換另一筆、手機落點、滑動、隔壁分頁 |
| 只寫固定字 | 送清單外的字、多的欄位、超長本文，日誌裡找不到那串字 |
| 一次一行 | 送一次開頁，日誌只多一行，形狀過 `checkLine` |
| 預覽不寫 | `seed` 模式送一次，沒有任何檔案 |
| 打開一次多 1 | 寫入後讀次數，電腦與手機各自多 1 |
| 窗口、`since`、舊行 | 注入時間與日誌內容；舊格式的行照舊讀得到、不算略過 |
| 監控站 | `traffic` 的 `by_route` 看得到開頁的路徑，沒有 0 次的 |
| 請求預算 | 用量頁區塊：`tick` 不變 60 秒只打 1 次；`tick` 變 N 次最多打 N+1 次。`GET` 一次只讀日誌 1 次 |
| 畫面 | 各狀態各一條；重讀後展開狀態還在 |

## 10. Integration & Migration Notes

- 沒有資料要搬。上線前寫的日誌行照舊。
- 第一筆合併後就開始記，畫面晚幾筆才有。
- 上線後前 7 天，畫面寫「還不滿 7 天」。
- #3203 要在日誌加「花了幾毫秒」。開頁那一行走同一個中介層，它加的欄位自然帶上。次數讀取用 `checkLine` 判合格，所以它新增的形狀照舊認得。哪一筆後做，哪一筆跑一次對方的測試。

## 11. Open Questions / Risks

| 風險 | 怎麼辦 |
|---|---|
| 窗口的結束時間照每週結論取到 10 分鐘，剛打開的那一次最多晚 10 分鐘才算進畫面 | 照 Requirement 5 第 14 條。上線後第一天看到「還沒有紀錄」，最多 10 分鐘 |
| 日誌大了之後，用量頁開著時每次重讀整份 | 只解析開頁的行。慢到看得出來再另開任務 |
| `traffic` 的總筆數多了開頁那幾行 | 量很小，不處理 |
| 超過 30 天沒開控制台，舊的開頁行被清掉，會再寫一次「還不滿 7 天」 | 不處理 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案 `contract.json`，情境不同 | 不用等 |
| #3071 | 不是，只是改同一個檔案 `contract.json`，情境不同 | 不用等 |
| #3079 | 不是。它加的是網址的 `at` 段與它自己的情境 | 不用等 |
| #3086 | 不是，只是改同一個檔案 `contract.json`，情境不同 | 不用等 |
| #3128 | 不是同一個東西。但它的 #3177 新增路由 `m-wont-do`，開頁紀錄要歸類它 | 開頁紀錄那一筆等 #3177，把它歸到「做決定的頁」 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1–1.11 | 開頁紀錄 |
| 2.1、2.2 | 開頁紀錄 |
| 3.1–3.5 | 開頁紀錄 |
| 3.6 | 開頁紀錄（不送）、用量頁區塊、手機次數頁 |
| 3.7、3.8 | 開頁紀錄 |
| 4.1、4.2、4.3 | 開頁紀錄 |
| 5.1、5.2、5.5–5.7、5.9、5.11、5.15–5.17 | 用量頁區塊 |
| 5.3、5.4、5.8、5.10、5.12、5.13 | 次數讀取與預覽（`model.ts`）、用量頁區塊 |
| 5.14 | 次數讀取與預覽 |
| 6.1–6.5、6.7–6.9 | 手機次數頁 |
| 6.6 | 次數讀取與預覽（`model.ts`）、手機次數頁 |
| 7.1–7.3 | 次數讀取與預覽、用量頁區塊、手機次數頁 |
| 7.4–7.6 | 次數讀取與預覽、用量頁區塊、手機次數頁 |
| 8.1–8.4 | 次數讀取與預覽 |
