# 設計文件 — preview-task-seed

## 1. Overview

清單寫在網址上：`/?seed-tasks=9701#/task/9701`。預覽的 server 看到這個參數，就用一份只讀得到那幾筆的來源回答。沒有參數就跟今天一樣。

情境在 `.factory/contract.json` 多一欄 `tasks`。CI 的測試檢查新情境有沒有寫、寫的網址對不對。

## 2. Goals / Non-Goals

**做：**
- 預覽照網址上的清單出現任務、PR、規格與更新日誌。
- 不用重開預覽。兩個分頁開不同清單，互不影響。
- CI 擋下漏寫的新情境。
- 把「執行紀錄：做完、有失敗、超過 12 個動作」改成只要 #9701。

**不做：**
- 不改舊情境。不刪初始資料。
- 不重排 `.factory/contract.json` 的情境。
- 不改正式版讀 GitHub 的路。
- 用量頁、監控報告、外迴圈紀錄、設計稿不挑，照舊讀整包。

## 3. Boundary Commitments

| 編號 | Boundary | 做完可以獨立看到什麼 | 深度 |
|---|---|---|---|
| B1 | 預覽照清單讀資料 | 帶參數打 API，只回清單裡的任務 | Full Block |
| B2 | 網頁帶上清單 | 用帶參數的網址開畫面，只看到那幾筆 | Summary Only |
| B3 | 情境寫明清單與 CI 檢查 | 漏寫的新情境讓測試紅；第一條情境照新寫法 | Full Block |

順序：B1 → B2 → B3。

## 4. Architecture

選的做法：**一份清單，一個自己的 app。** 只有預覽會這樣做。

```mermaid
flowchart LR
  A[A] --> B[B]
  B --> C{C}
  C -->|1| D[D]
  C -->|2| E[E]
  E --> F[F]
```

| 代號 | 是什麼 |
|---|---|
| A | 瀏覽器。網址帶 `seed-tasks` |
| B | 網頁的每一個 `/api/` 請求都帶上同一個參數 |
| C | server 最外層看參數 |
| D | 沒有參數：原本那一個 app，一行都不變 |
| E | 有參數：照清單建的 app。第一次用到才建，之後重用 |
| F | 只讀得到清單那幾筆的初始資料來源 |

為什麼這樣做：`createApp` 裡的暫存（通知、輪詢、更新日誌）是一個 app 一份。一份清單一個 app，它們自然分開。既有路由不用改。

不選的做法：

| 做法 | 不選的理由 |
|---|---|
| 每一條路由自己挑來源 | 要改十幾支路由，漏一支就漏出別的任務 |
| 起預覽時用環境變數指定 | 換一條情境要重開預覽（違反 Requirement 2 第 4 條） |
| 存在 cookie | 兩個分頁會互相蓋掉 |
| 讀 `Referer` 標頭 | 要放寬 `Referrer-Policy`，那是安全標頭 |
| 只濾回應內容 | 讀取進度的筆數仍是整包的，也沒有少讀檔 |

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/server/source/seed-scope.ts` | 新增。解析參數、算出看得到的任務 | B1 |
| `src/server/source/seed-scope.test.ts` | 新增 | B1 |
| `src/server/source/seed.ts` | `createSeedSource` 多一個 `only` | B1 |
| `src/server/scoped-app.ts` | 新增。照參數分給不同的 app | B1 |
| `src/server/scoped-app.test.ts` | 新增 | B1 |
| `src/server/app.ts` | `AppOptions` 多兩欄；照編號讀檔的路由擋掉清單外的 | B1 |
| `src/server/routes/standing.ts` | 進行中的工人只回清單裡的 | B1 |
| `src/server/main.ts` | 只有 seed 模式給 `scopedReader` | B1 |
| `src/web/seedTasks.ts` | 新增。把參數帶到每一個 `/api/` 請求 | B2 |
| `src/web/seedTasks.test.ts` | 新增 | B2 |
| `src/web/main.tsx` | 畫面畫出來之前裝上 | B2 |
| `src/server/scenario-tasks.ts` | 新增。檢查情境的純函式 | B3 |
| `src/server/scenario-tasks.test.ts` | 新增。拿真的 `contract.json` 與 `seed/` 跑 | B3 |
| `src/server/scenario-legacy.json` | 新增。舊情境的名稱清單 | B3 |
| `.factory/contract.json` | 改一條情境；`preview` 多一欄說明 | B3 |

## 6. Components & Interfaces

畫面沒有新的欄位。所有畫面照原本的型別畫，只是筆數變少。

### B1 預覽照清單讀資料（Full Block）

**解析與挑選**（`seed-scope.ts`）：

```ts
export function parseSeedTasks(raw: string | null | undefined): number[] | undefined;
export function visibleTasks(seedDir: string, listed: readonly number[]): Set<number>;
```

| 事項 | 規則 |
|---|---|
| 合法的值 | 逗號分開的正整數。回傳去重、由小到大 |
| 其他值（沒帶、空的、`all`、打錯） | 回 `undefined`，讀整包。跟別的 `seed-*` 參數一樣，不合法當沒帶 |
| 看得到的任務 | 清單 ∪ 它們的主任務 ∪ 它們的子任務。只展開一層 |
| 主任務與子任務怎麼認 | `relations.parent` 與 `relations.sub_issues`，兩邊有一邊寫就算 |
| 清單裡沒有這一筆 | 略過。全部都沒有就是空的工廠 |

**來源**（`createSeedSource(seedDir, { delayMs, only })`）。`only` 沒給，行為跟今天一樣。有給時：

| 讀什麼 | 回什麼 |
|---|---|
| 任務清單、單一任務、時間線、隱藏任務 | 只有看得到的。其他當作不存在 |
| 關係（主任務、子任務、擋住、提到） | 看得到的任務照原檔回編號，不刪。畫面照「清單裡沒有」畫 |
| 「它擋住的」 | 照整包算，只回編號。跟上一列一致 |
| PR | 只有配得上看得到的任務的（`matchPulls`） |
| diff、PR 細節、證據、commit、佇列經過 | 清單外的 PR 回空的 |
| 合併佇列 | 只留看得到的 PR。位置號碼不重編 |
| 規格 | 只有 `spec.json` 的 `issue` 看得到的那幾個資料夾。讀不出 `issue` 的不回 |
| 規格的歷史版本 | 同上 |
| 更新日誌的檔案 | 只有 `<編號>.json` 的編號看得到的 |
| 設計稿、`gates.json`、`factory.json` | 照舊 |

清單外的檔案不讀內容、不等 `delayMs`。讀取進度的筆數因此是挑過的數。

**分派**（`scoped-app.ts`）：

```ts
export function createConsoleApp(opts: AppOptions): Hono;
```

| 條件 | 行為 |
|---|---|
| `source` 不是 `seed`，或沒有 `scopedReader` | 直接回 `createApp(opts)`，不看參數 |
| 沒有合法的 `seed-tasks` | 原本那一個 app |
| 有 | 用清單當鍵找 app；沒有就建。最多留 32 個，滿了丟最早的 |

`AppOptions` 多兩欄：

| 欄位 | 誰給 | 用途 |
|---|---|---|
| `scopedReader?: (only: ReadonlySet<number>) => ReadSource` | `main.ts`，只有 seed 模式 | 建挑過的來源 |
| `visibleTasks?: ReadonlySet<number>` | `scoped-app.ts` | 不經過來源的兩件事，見下面 |

不經過來源的兩件事：

| 路由 | 有 `visibleTasks` 時 |
|---|---|
| `/api/tasks/:number/runs`、`/rounds`、`/containers` 及其底下 | 清單外的編號回 404 |
| `/api/standing/runs` | 只回清單裡任務的工人 |

每一個分出去的 app 都照樣經過 `guard` 與安全標頭。`startServer` 改用 `createConsoleApp`。

### B2 網頁帶上清單（Summary Only）

`installSeedTasks()` 在畫面畫出來之前包住 `fetch`。頁面網址帶 `seed-tasks` 時，同源的 `/api/` 請求接上同一個值；沒帶就什麼都不做。展示版不裝。

換頁只改 `#` 後面，參數留著。手機版是同一份網頁。

圖片與影片的網址不經過 `fetch`。它們只出現在清單裡任務的頁面上，不用帶。

### B3 情境寫明清單與 CI 檢查（Full Block）

情境多一欄 `tasks`：

| 寫法 | 意思 | `how` 要怎麼寫 |
|---|---|---|
| `"tasks": [9701]` | 只要這幾筆 | 每一個 `#/` 網址前面帶 `?seed-tasks=9701` |
| `"tasks": "all"` | 要整包 | 不帶 `seed-tasks` |
| 沒寫 | 舊情境 | 不帶 `seed-tasks` |

```ts
export function checkScenarios(
  scenarios: { name: string; how: string; tasks?: unknown }[],
  legacy: string[],
  seedNumbers: ReadonlySet<number>,
): string[]; // 空陣列是通過；每一行一個問題
```

| 檢查 | 失敗時 |
|---|---|
| 沒有 `tasks` 的情境，同名的筆數不超過 `legacy` 裡那個名稱的筆數 | 見下面第一則訊息 |
| `tasks` 是 `"all"` 或非空的正整數陣列 | 指出情境 |
| 陣列裡的編號在 `seed/issues/` 都有 | 指出情境與編號 |
| 陣列：`how` 至少一個 `#/` 網址，每一個都帶 `seed-tasks`，值跟 `tasks` 同一組 | 見下面第二則訊息 |
| 陣列：`how` 不含 `/showcase` | 指出情境。展示版讀快照，挑不了 |
| `"all"` 或沒寫：`how` 不含 `seed-tasks=` | 指出情境 |

`how` 裡的值用 B1 的 `parseSeedTasks` 讀，檢查跟 server 認的是同一套。

訊息要寫明怎麼改。停著的 PR 會第一次遇到這個檢查：

```
情境「X」沒寫要哪幾筆任務。
在 .factory/contract.json 這一條加一欄：
  "tasks": [9701]   只看這幾筆；how 的網址寫成 /?seed-tasks=9701#/task/9701
  "tasks": "all"    要整包；how 不用改
不要把名稱加進 scenario-legacy.json。
```

```
情境「X」寫了只要 9701，但 how 的網址沒有只帶這幾筆。
每一個 #/ 網址前面要有 ?seed-tasks=9701，例如 /?seed-tasks=9701#/task/9701。
```

**舊情境清單**（`scenario-legacy.json`）：實作時把當下沒有 `tasks` 的情境名稱全部列進去，之後只減不增。

**`contract.json` 只動兩處：**
1. 9701 那一條：加 `"tasks": [9701]`，`how` 的網址改成 `/?seed-tasks=9701#/task/9701`，寫出手機版與首頁的網址。原本的說明文字照舊。
2. `preview` 底下加 `scenarios_note`：上面那張寫法表的短版。

其他情境的內容與順序不動。

## 7. Data Models

| 資料 | 改動 |
|---|---|
| `Task`、`PullRequest`、`SpecFeature` 等 | 不改 |
| `seed/` 的檔案 | 不改 |
| `contract.json` 的情境 | 多一欄選填的 `tasks` |
| `scenario-legacy.json` | `{ "names": [string] }` |

## 8. System Flows

打開 `/?seed-tasks=9701#/task/9701`：

1. 網頁讀到參數，裝上 `seed-tasks`。
2. 第一個 `/api/` 請求帶著參數到 server。
3. 這份清單還沒有 app：算出看得到的任務，建來源與 app。
4. 之後的讀取、重讀、換頁都進同一個 app。

成本：

| 什麼 | 多久一次 | 一次多貴 |
|---|---|---|
| 算看得到的任務、建 app | 一份清單一次 | 讀一次全部任務檔（有快取） |
| 帶清單的輪詢 | 畫面開著每 10 秒一次 | 看每一份 `spec.json` 一次（有快取），其餘只讀清單那幾筆。比整包少 |
| 不帶清單 | 跟今天一樣 | 不變 |

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 展開規則與不合法的值 | `seed-scope.test.ts` |
| 任務、PR、規格、更新日誌只有清單那幾筆 | `scoped-app.test.ts` 對 `/api/tasks`、`/api/load`、`/api/poll`、`/api/specs`、`/api/update-log`，比對回應裡的編號 |
| 清單裡任務的內容跟整包一樣 | 同一筆帶參數與不帶參數比：標籤、留言、PR、證據、執行紀錄 |
| 指到清單外的任務照常就緒 | 只列一筆有擋住者的任務，`/api/load` 送得出 `ready` |
| 兩份清單交錯讀，互不污染 | 同一個 app 依序打兩份清單，再打不帶參數的 |
| 讀取預算 | 只列一筆時，`/api/load` 的時間線與規格筆數等於看得到的數，不是整包的數 |
| github 模式不理參數 | 帶參數，回全部任務 |
| 網頁帶參數 | `seedTasks.test.ts`：`/api/` 接上、其他網址不動、沒帶不裝 |
| CI 檢查擋得住 | `scenario-tasks.test.ts` 用故意寫壞的情境各一條，再跑真的 `contract.json` |

測試的筆數與編號從 `seed/` 讀出來比。

驗證站證據用兩條情境，電腦與手機：

| 情境 | 要看到 |
|---|---|
| 「執行紀錄：做完、有失敗、超過 12 個動作」 | 任務頁照舊；回首頁只有 #9701 |
| 「執行紀錄：工人剛起來」（沒改的舊情境） | 照舊讀整包 |

## 10. Integration & Migration Notes

- 不搬資料。正式版沒有行為改動。
- B3 最後合併。它合併時，清單以當下的 `contract.json` 為準。
- 清單寫好到合併之間，別的 PR 加了新情境，合併佇列的 CI 會紅。重跑前把那幾條補進清單（它們在這個檢查之前就登記了）。
- B3 合併之後，停著的 PR 加的新情境會紅，照訊息補 `tasks`。

## 11. Open Questions / Risks

沒有要廠主回答的。

| 風險 | 說明 |
|---|---|
| 從別的任務推出來的字會跟著清單變 | 例如「在等 #N」、子任務進度。#N 不在清單就照「清單裡沒有」畫。情境要看它，就把編號寫進清單 |
| 網址打錯值會安靜地讀整包 | 登記的情境有 CI 守。手打的網址沒有 |
| 直接打圖片網址或標註用的另一個 port，仍讀得到清單外的檔案 | 畫面不會去打。內容是合成的初始資料 |
| 用量頁的加總含清單外任務的編號 | Requirement 1 第 7 條要的 |
| 首頁就緒與 #3187 | 兩筆裡後做的那一筆，檢查首頁的關聯讀取 |

## 跟別的規格重疊

它們加的是各自的情境或各自的接線。沒有一份加 `tasks` 欄、`scenarios_note` 或 `seed-tasks`。

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案 | 不用等 |
| #3071 | 不是，只是改同一個檔案 | 不用等 |
| #3076 | 不是，只是改同一個檔案 | 不用等 |
| #3079 | 不是，只是改同一個檔案 | 不用等 |
| #3086 | 不是，只是改同一個檔案 | 不用等 |
| #3128 | 不是，只是改同一個檔案 | 不用等 |

它們還沒登記的新情境，如果在 B3 合併之後才加，一樣要寫 `tasks`。CI 訊息會說怎麼寫。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 只出現清單、主任務、子任務 | B1 |
| 1.2 PR、規格、更新日誌只屬於那幾筆 | B1 |
| 1.3 不把其他內容送到瀏覽器 | B1、B2 |
| 1.4 清單裡任務的內容跟整包一樣 | B1 |
| 1.5 9701 那一條寫明 | B3 |
| 1.6 指到沒出現的任務照常就緒 | B1 |
| 1.7 用量頁照舊 | B1（用量路由不經過來源，不改） |
| 2.1 手機一樣 | B2 |
| 2.2 重讀之後一樣 | B1、B2 |
| 2.3 換頁一樣 | B2 |
| 2.4 不用重開預覽 | B1 |
| 2.5 跟別的預覽參數都生效 | B1、B2 |
| 2.6 首頁照常就緒 | B1 |
| 3.1 沒指定讀整包 | B1 |
| 3.2 舊情境畫面不變 | B1、B2 |
| 3.3 寫明整包就讀整包 | B1、B3 |
| 4.1 新情境漏寫 CI 失敗 | B3 |
| 4.2 編號不存在 CI 失敗 | B3 |
| 4.3 開法不對 CI 失敗 | B3 |
| 4.4 舊情境放行 | B3 |
| 5.1 正式版忽略 | B1 |
