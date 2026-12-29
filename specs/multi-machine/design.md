# 設計文件 — multi-machine

## 1. Overview

控制台多一條唯讀路由 `GET /api/machines`。它讀主機上的三個檔案，回每一台的工人數、位子數、連不連得到、CPU 與記憶體。「進行中」卡片、頭像選單、頭像的點、任務頁讀這一條。設定頁多一件事：改每一台輔機的位子數。沒有登記輔機時，這一條回空清單，畫面照現在。

資料已經在寫了，不用等腳手架。欄位照寫檔的程式 `.factory/remote.py` 與 `.factory/dispatch.py`。腳手架的 `docs/factory.md` 5.5.5.12 不在這個 repo，這份設計沒有讀到它。

| 檔案 | 誰寫 | 這次用到的欄位 |
|---|---|---|
| `.factory/factory.json` | 廠主、控制台的設定頁 | `dispatch.parallel`、`dispatch.machines[].name`、`dispatch.machines[].slots` |
| `.factory/dispatch-machines.json` | 派工，約每分鐘 | `asked`、`machines[]` 的 `name`、`reachable`、`last_seen`、`cpu_percent`、`memory_used`、`memory_total` |
| `.factory/dispatch-running.json` | 派工 | 鍵是任務編號；`skill`、`started`、`machine`、`remote_id` |

## 2. Goals / Non-Goals

**做：**
- 每一台的工人、CPU、記憶體、連不連得到
- 「進行中」卡片、產線圖的任務卡、頭像選單、頭像的點、設定的工人數、任務頁
- 輔機位子是 0（登記著、先不派）的畫法
- 不用第二台機器的初始資料

**不做：**
- 派工怎麼把工人起在輔機
- 控制台連輔機
- 用量頁分台
- 在控制台登記或移除輔機
- 手機版的設定頁

## 3. Boundary Commitments

| # | Boundary | 做完之後 | 深度 |
|---|---|---|---|
| 1 | 機器資料 | `GET /api/machines` 回得出每一台；預覽用網址參數造得出各種情況；前端有共用的讀法 | Full Block |
| 2 | 進行中卡片 | 電腦版大卡、手機版小卡、產線圖任務卡看得出每一台 | Summary Only |
| 3 | 頭像選單與頭像的點 | 選單一台一列、滿位藍色、橘點 | Summary Only |
| 4 | 每一台的工人數 | 設定頁一台一格，各自儲存 | Full Block |
| 5 | 任務頁 | 在輔機跑的那一筆寫得出在哪一台，照樣是正在跑 | Full Block |

順序：1 先做。2、3、4、5 都只等 1，彼此不等。

## 4. Architecture

```mermaid
flowchart LR
  A[A] --> D[D]
  B[B] --> D
  C[C] --> D
  D --> E[E]
  E --> F[F]
  E --> G[G]
  E --> H[H]
  C --> I[I]
  A --> J[J]
```

| 圖上 | 是什麼 |
|---|---|
| A | `factory.json`（本機那一份） |
| B | `dispatch-machines.json` |
| C | `dispatch-running.json` |
| D | `GET /api/machines` |
| E | `MachinesProvider`：整個前端共用一份，跟著即時資料的週期重讀 |
| F | 「進行中」卡片、產線圖任務卡 |
| G | 頭像選單、頭像的點 |
| H | 任務頁的「在輔機跑」標籤 |
| I | 一輪的合成紀錄那兩條路由：判「還在不在跑」 |
| J | 設定頁：讀寫的是預設分支上的 `factory.json`，不是本機那一份 |

**為什麼另開一條路由，不塞進現有的。** 頭像的點在每一頁、選單沒開時也要亮。`/api/usage` 只在選單開著時讀；`/api/standing/runs` 只有首頁與分辨、上線兩站讀。三個地方要同一份資料，放一處最省。

**安全的界線放在這一條路由。** 回應一個欄位一個欄位挑出來組，不展開任何原始物件。機器的名稱、`ssh`、`reason`、映像、容器名稱都不出去。`reason` 是 SSH 的錯誤原文，裡面可能有機器名稱與位址。控制台也不讀任何連輔機的金鑰。

## 5. File Structure Plan

### Boundary 1 機器資料

| 檔案 | 做什麼 |
|---|---|
| `src/shared/machines.ts` | 新增。型別與 `machineLabel` |
| `src/server/local/machines.ts` | 新增。讀三個檔案、組回應、回哪幾筆在輔機 |
| `src/server/routes/machines.ts` | 新增。`GET /api/machines` |
| `src/server/app.ts` | 註冊路由 |
| `src/server/main.ts` | 注入三個檔案的位置；seed 模式指到 `seed/` |
| `src/web/machines/api.ts` | 新增。讀取與 `seed-machines` 參數 |
| `src/web/machines/useMachines.ts` | 新增。tick 變了才重讀，不自己開計時器 |
| `src/web/machines/MachinesContext.tsx` | 新增 |
| `src/web/App.tsx` | 持有讀取、掛 Provider。tick 用跟版本檢查同一個 |
| `seed/machines/two.json`、`seed/machines/lost.json`、`seed/machines/three.json`、`seed/machines/three-lost.json` | 新增。預覽情境 |
| `seed/machines/loading.json`、`seed/machines/unreadable.json`、`seed/machines/stale.json`、`seed/machines/parked.json` | 新增。預覽情境 |
| `scripts/seed-verify.mjs` | 檢查上面八份齊全 |
| `scripts/showcase/allowlist.mjs` | 快照收 `/api/machines` |
| `scripts/showcase/snapshot.mjs` | 拿掉輔機的 CPU、記憶體 |
| `.factory/contract.json` | 登記 `preview.scenarios` |

### Boundary 2 進行中卡片

| 檔案 | 做什麼 |
|---|---|
| `src/web/standing/cells.ts` | `computeCards` 多收機器資料 |
| `src/web/standing/StatusRow.tsx` | 從 context 拿機器資料傳進去 |
| `src/web/standing/StatusCard.tsx` | 補充行寫每一台；可換行 |
| `src/web/standing/StatusCard.module.css` | 新增。換行與紅字 |
| `src/web/mobile/MobileStatusCards.tsx` | 小卡的紅字 |
| `src/web/mobile/MobileStatusCards.module.css` | 新增 |
| `src/web/map/MapCard.tsx` | 連不上那一台的任務卡多一行紅字 |
| `src/web/map/MapCard.module.css` | 新增或沿用 |
| `CONTEXT.md` | 「區塊說明」的「進行中」多一句上限怎麼算 |

### Boundary 3 頭像選單與頭像的點

| 檔案 | 做什麼 |
|---|---|
| `src/web/nav/MachinesTable.tsx` | 新增。「機器」那一區，電腦與手機共用 |
| `src/web/nav/MachinesTable.module.css` | 新增 |
| `src/web/nav/usageMenuModel.ts` | 有輔機時拆成「機器」與「共用」；工人滿位改藍色 |
| `src/web/nav/UsageMenuSection.tsx` | 有輔機時換版面 |
| `src/web/mobile/MobileUsageSection.tsx` | 同上 |
| `src/web/avatar/avatarDot.ts` | 新增。三個點的優先順序，只寫一處 |
| `src/web/avatar/avatarDot.module.css` | 新增。橘點的顏色 |
| `src/web/nav/RepoChip.tsx` | 用 `avatarDot` |
| `src/web/mobile/MobileAvatar.tsx` | 用 `avatarDot` |
| `scripts/showcase/snapshot.mjs` | 拿掉主機即時的 CPU、記憶體 |
| `src/server/routes/load.ts` | seed 模式認 `seed-credential=ok`，預覽才看得到橘點 |
| `src/web/load/useLoad.ts` | 把 `seed-credential=ok` 帶給 server |
| `.factory/contract.json` | 登記 `preview.scenarios` |

### Boundary 4 每一台的工人數

| 檔案 | 做什麼 |
|---|---|
| `src/shared/model.ts` | `GateSettings` 多 `helpers` |
| `src/server/settings/gates.ts` | 從 `factory.json` 算 `helpers` |
| `src/server/events/factoryJson.ts` | 多改一種欄位：某一台輔機的 `slots` |
| `src/server/events/writer.ts` | 驗值、commit |
| `src/server/routes/actions.ts` | `/api/settings` 收 `machine` |
| `src/web/settings/SettingsContent.tsx` | 一台一格 |
| `scripts/showcase/snapshot.mjs` | 設定的白名單多 `helpers` |
| `seed/factory/factory-helpers.json`、`seed/factory/factory-helpers-parked.json` | 新增。預覽情境 |
| `.factory/contract.json` | 登記 `preview.scenarios` |

### Boundary 5 任務頁

| 檔案 | 做什麼 |
|---|---|
| `src/server/routes/run-record.ts` | 在輔機跑的那一輪不問主機的 Docker |
| `src/server/app.ts` | 把 `dispatch-running.json` 的位置交給上面那一支 |
| `src/web/task/run/RunPlaceTag.tsx` | 新增。「在輔機跑」與連不上 |
| `src/web/task/run/RunPlaceTag.module.css` | 新增 |
| `src/web/task/stepper/Stepper.tsx` | 目前的「執行紀錄」那一步，標題旁放標籤 |
| `src/web/task/TaskPage.tsx` | 給標籤任務編號 |
| `src/web/mobile/MobileStepper.tsx` | 同上 |

## 6. Components & Interfaces

### Boundary 1 機器資料（Full Block）

```ts
export type MachineState = "ok" | "loading" | "unreadable" | "lost";

export interface MachineRow {
  key: string;             // "main"、"h0"、"h1"…，照登記順序。不用機器名稱
  label: string;           // "主機"、"輔機"、"輔機 A"
  state: MachineState;     // 主機一律 "ok"
  slots: number | null;    // 位子數。讀不到是 null
  running: number | null;  // 正在跑的工人數。讀不到派工紀錄是 null
  last_seen: string | null;
  stale: boolean;
  cpu: number | null;      // 0–100。主機一律 null，用 /api/usage 的 machine
  memory: number | null;   // 0–100。同上
}

export interface MachinesResponse {
  machines: MachineRow[];                      // 沒有輔機是 []
  tasks: { task: number; machine: string }[];  // 只列在輔機跑的
}

// 一台輔機回「輔機」；兩台以上回「輔機 A」「輔機 B」。
export function machineLabel(index: number, total: number): string;
```

**`machines` 是空的：** `factory.json` 讀不到、`dispatch.machines` 沒寫或是空的、寫錯（不是陣列、名稱重複或是 `main`、`slots` 不是 0 到 32 的整數）。寫錯的時候派工也是全在主機跑，畫面照單台是實話。

**每一台輔機的 `state`，由上往下第一個成立的：**

| 條件 | `state` |
|---|---|
| `dispatch-machines.json` 不存在 | `loading` |
| 檔案讀得到但不是 JSON，或 `machines` 不是陣列 | `unreadable` |
| 沒有這一台的那一列 | `loading` |
| 那一列的 `reachable` 不是布林 | `unreadable` |
| `reachable` 是 `false` | `lost` |
| 其他 | `ok` |

| 欄位 | 怎麼算 |
|---|---|
| `slots` | 主機是 `dispatch.parallel`（不是正整數就 `null`）；輔機是 `factory.json` 的 `slots`。不用狀況檔裡那一份，它慢一拍 |
| `running` | 照 `readRuns` 認得的紀錄數。`machine` 對得到登記的輔機算那一台，其他算主機。預覽的 `seed-tasks` 有挑任務時只數清單內的 |
| `last_seen` | 只有 `lost` 才填。從來沒連到過是 `null` |
| `stale` | 伺服器的現在比 `asked` 晚超過 5 分鐘。`asked` 讀不懂也算。seed 模式的現在用 `seed/now.txt`，不然每個情境都會過舊 |
| `cpu` | `cpu_percent`。不是 0 到 100 的數字就 `null` |
| `memory` | `memory_used / memory_total` 換成百分比。缺欄位或總量不大於 0 就 `null` |

**前端：** `useMachines(tick)` 讀一次，之後 tick 變了才重讀。讀失敗保留上一次的結果。從沒讀到過是 `null`。畫面把 `null` 與空的 `machines` 都當成單台。

**預覽：** 網址加 `?seed-machines=<名稱>`，只有 seed 模式讀，名稱只認小寫字母與連字號。它讀 `seed/machines/<名稱>.json`，內容是三個檔案的替身：

| 鍵 | 內容 |
|---|---|
| `factory` | 代替 `factory.json` 的 `dispatch` |
| `status` | 代替 `dispatch-machines.json`。`null` 是不存在；字串是壞掉的內容 |
| `remote` | 任務編號對到機器名稱。疊在 `seed/dispatch-running.json` 上 |

沒帶參數就是單台，現有的情境全部不變。

| 名稱 | 情況 |
|---|---|
| `two` | 兩台各 4 個位子，都正常 |
| `lost` | 兩台，輔機連不上，最後看到 20:15（預覽的時區） |
| `three` | 主機加兩台輔機，都正常 |
| `three-lost` | 三台，輔機 B 連不上 |
| `loading` | 輔機還沒問到第一次 |
| `unreadable` | 狀況檔是壞的 |
| `stale` | 狀況超過 5 分鐘沒更新 |
| `parked` | 輔機連得到，位子是 0，沒有工人 |

替身裡的機器名稱要是畫面上不會出現的字串，測試才抓得到外流。

情境要配 `seed-tasks` 挑六筆正在跑的：`/?seed-tasks=121,122,812,2393,9702,9704&seed-machines=<名稱>#/`。主機 4 筆、輔機 2 筆，其中一筆比平常久而且在主機，輔機那兩筆含 #2393（驗證站，有正在跑的紀錄）。要看冷卻中，再加現有的 `seed-usage=cooldown`。

登記這些情境的子任務，內文寫明「改 `contract.json` 的 `preview.scenarios`」。Boundary 4 那兩個設定的情境也一樣。

**展示版：** 快照收 `/api/machines`，寫出之前把每一列的 `cpu`、`memory` 改成 `null`。主機的那兩個數字在 Boundary 3 處理。

### Boundary 2 進行中卡片（Summary Only）

`computeCards` 多收一個 `MachinesResponse | null`。空的照現在。有輔機時：

- 連不上那幾台的任務，從筆數、清單、「比平常久」拿掉。
- 上限是沒有連不上那幾台的 `slots` 加總。任一台是 `null` 就不寫上限。
- 補充行是「比平常久 N」之後一台一段，用「・」分開。每一段不斷行，段與段之間可以換行。文字欄要能縮（`min-width: 0`），不蓋到右上角圖示。

每一台那一段寫什麼，由上往下第一個成立的：

| 情況 | 寫 | 顏色 | 進上限 |
|---|---|---|---|
| `lost` | 「輔機連不上」 | 紅 | 否 |
| `loading` | 「輔機讀取中」 | 灰 | 是 |
| `unreadable` | 「輔機讀取失敗」 | 灰 | 是 |
| 位子 0 而且沒有工人在跑 | 「輔機不派工」 | 灰 | 是（加 0） |
| 其他 | 「輔機 N」 | 灰 | 是 |

主機寫「主機 N」。兩台以上輔機時「輔機」換成 `label`。

手機小卡只寫筆數，用同一個 `computeCards`，所以筆數自然一致。有連不上的，一台一行紅字「<label>連不上」。

產線圖的任務卡：任務在連不上那一台時，照「合併中」那一行的做法多一行紅字「輔機連不上」。卡還在原來的框、還是進行中的圖示。這一條來自核准 requirements 那則留言。

「區塊說明」的「進行中」多一句：「有輔機時，上限是各台位子數加總；主機另有一個不占位子的工人，所以筆數可能超過上限。」

| 畫面上的欄位 | 從哪裡來 |
|---|---|
| 大數字、清單 | `Task.place.state` 為 `running` 的任務，扣掉 `MachinesResponse.tasks` 裡在 `lost` 那幾台的 |
| 上限 | `MachineRow.slots` |
| 比平常久 | 現有的 `StandingRuns`，只算留下來的清單 |
| 主機 N、輔機 N | 留下來的清單照 `MachinesResponse.tasks[].machine` 分；不在 `tasks` 的算主機 |
| 每一台的名稱與情況 | `MachineRow.label`、`state`、`slots`、`running` |
| 任務卡的紅字 | `MachinesResponse.tasks` 對到 `state` 是 `lost` 的那一列 |

### Boundary 3 頭像選單與頭像的點（Summary Only）

有輔機時，選單用「機器」表取代「即時用量」標題、「執行中」「閒置」、工人列、CPU 列、記憶體列。下面是「共用」：REST、GraphQL、Claude 今日，各自沿用電腦版與手機版現在的列。冷卻中與讀取失敗寫在「機器」標題右邊，文字沿用現在那一行的。

表固定欄寬，390 px 不左右捲。

| 情況 | 那一列 |
|---|---|
| `lost` | 三欄併一格，紅字「連不上，最後看到 時:分」。`last_seen` 是 `null` 只寫「連不上」 |
| `loading` | 三欄併一格「讀取中」 |
| `unreadable` | 三欄併一格「讀取失敗」 |
| 位子 0 而且沒有工人在跑 | 工人格寫「不派工」，不畫條。CPU、記憶體照常 |
| `stale` | CPU、記憶體寫「過舊」，不畫條 |
| `cpu` 或 `memory` 是 `null` | 那一格寫「讀取失敗」 |
| `running` 或 `slots` 是 `null` | 工人格寫「讀取失敗」 |

**展示版：** 快照的 `/api/usage` 拿掉 `machine`。展示版（`SHOWCASE`）的 CPU、記憶體格寫「不提供」，不寫「讀取失敗」，單台的那兩列也一樣。兩件事在同一筆子任務做。見第 11 節第 2 題。

工人滿位：`usageMenuModel` 的工人列不再給 `full` 色調，單台與多台都是藍色。其他列的顏色規則不動。

頭像的點：`avatarDot({ hasCredential, lost, newVersion })` 回紅、橘、藍、沒有其中一個。`lost` 是任一台 `state` 為 `lost`。橘點沿用現有點的位置與大小，只換顏色，標籤是「輔機連不上」。

**預覽造法（拆任務時補上）：** seed 模式永遠沒有憑證，所以頭像一律亮紅點，橘點與藍點看不到。`GET /api/load` 在 seed 模式多認一個 `seed-credential=ok`，把回應的 `has_credential` 改成 `true`。github 模式連看都不看。它只改畫面上的顯示：動作路由照舊問 server 手上有沒有憑證。登記成 `preview.scenarios` 的一條。

| 畫面上的欄位 | 從哪裡來 |
|---|---|
| 主機的工人「n / 位子」 | `MachineRow` 主機那一列的 `running`、`slots` |
| 主機的 CPU、記憶體 | `UsageResponse.machine` 的 `cpu.now`、`memory.percent`（跟現在一樣；`cpu.now` 是 `null` 寫「還在量」） |
| 輔機的每一格 | 那一台的 `MachineRow` |
| 共用三列 | `UsageResponse.quota`、`claude`（跟現在一樣） |
| 冷卻中、讀取失敗 | `usageMenuModel` 現有的 `status` |
| 產品名稱、帳號、版本 | 不動 |
| 橘點 | `MachineRow.state` |

### Boundary 4 每一台的工人數（Full Block）

```ts
// GateSettings 多一欄。登記順序。沒有輔機或 dispatch.machines 寫錯是 []。
helpers: { label: string; slots: number }[];

// POST /api/settings 的新形狀。
{ machine: { index: number; slots: number }, sha: string }
```

回應與請求都不帶機器名稱。`index` 是在 `dispatch.machines` 裡的第幾台。`sha` 是打開設定時 `factory.json` 的那一版，有人改過順序就對不上，不寫。

**寫入的界線：**

| 驗什麼 | 不過就 |
|---|---|
| `slots` 是 1 到 32 的整數 | 不送 |
| `index` 是整數，而且預設分支那一版的 `dispatch.machines` 有這一台 | 不送 |
| `sha` 跟預設分支一樣 | 回「別人先改了 factory.json」 |
| 改完重新解析，跟原檔只差那一台的 `slots` | 不寫 |

跟現在的工人數一樣，在原文上做文字替換，`name`、`ssh`、排版一個字都不動。路徑與分支照舊寫死。

**畫面：** 沒有輔機照現在一列「工人數」。有輔機時是「主機的工人數」加每一台「<label>的工人數」，各自一份草稿、各自一組儲存與還原，錯誤訊息、送出中、失敗沿用現在的。

**位子是 0 的輔機：** 格子顯示 0，旁邊灰字「不派工」，不畫錯誤。只有廠主改過那一格，才照 1 到 32 檢查。

| 畫面上的欄位 | 從哪裡來 |
|---|---|
| 主機的工人數 | `GateSettings.parallel` |
| 每一台輔機的標題與數字 | `GateSettings.helpers` |
| 「不派工」 | `helpers[].slots` 是 0 |

連不上的輔機一樣可以改：設定頁只看 `factory.json`，不看狀況。

### Boundary 5 任務頁（Full Block）

**還在不在跑。** 一輪的合成紀錄有兩條路由，判斷寫在同一支 `runStateOf`。在問 Docker 之前加一步：

| 條件（全部成立） | 結果 |
|---|---|
| `dispatch-running.json` 有這一筆任務，而且有 `machine` 與 `remote_id` | `alive` 是 `running`，不問 Docker |
| 紀錄的 `skill` 跟這一輪的一樣 | |
| 這一輪是那一站最新的一輪 | |

其他情況照現在。輔機連不上時紀錄還在，所以照樣是 `running`。派工等太久放棄後會拿掉那一筆，之後就照結果畫。

執行紀錄不用改。主機跟著輔機收輸出，寫進主機的 `.factory/runs/`。失敗的結果也由主機的派工寫，跟主機的工人同一條路。

**標籤。** `RunPlaceTag` 拿任務編號查 `MachinesResponse.tasks`：

| 情況 | 畫什麼 |
|---|---|
| 查不到（在主機、或沒有輔機） | 什麼都不畫 |
| 在輔機 | 「在<label>跑」 |
| 那一台 `lost` | 標籤加紅字「<label>連不上，最後看到 時:分」 |

它放在目前那一輪「執行紀錄」那一步的標題旁，做完的輪不放，所以只有正在跑的那一輪寫在哪一台。哪一站沒有 stepper、直接放正在跑的紀錄框，框上面也放它。

現在派到輔機的只有驗證站（`dispatch.py` 的 `REMOTE_OK`）。這裡不寫死站名，以後多一站不用改。

| 畫面上的欄位 | 從哪裡來 |
|---|---|
| 在哪一台 | `MachinesResponse.tasks[].machine` 對 `MachineRow.label` |
| 連不上與時間 | `MachineRow.state`、`last_seen` |
| 正在跑、跑了多久、動作 | 現有的 `RunRecord` |

**container 的狀態。** 任務頁上講 container 的有兩處。正在跑那一處就是上面的 `alive`。關卡上的「容器有狀況」只在任務停在關卡時出現，那時輔機的 container 已經用完丟掉，跟主機一樣寫「這一輪的容器已經不在」。它不用改。

## 7. Data Models

控制台不存資料。這次多的形狀是 `MachinesResponse` 與 `GateSettings.helpers`，見第 6 節。三個來源檔案只讀，唯一會寫的是 `factory.json` 的 `slots`，經 GitHub 寫到預設分支。

## 8. System Flows

```mermaid
sequenceDiagram
  participant A
  participant B
  participant C
  A->>B: 1
  B->>C: 2
  C-->>B: 3
  B-->>A: 4
```

| 圖上 | 是什麼 |
|---|---|
| A | 瀏覽器 |
| B | 控制台的 server |
| C | 主機上的三個檔案 |
| 1 | `GET /api/machines` |
| 2 | 讀三個檔案，走 `fs-cache` |
| 3 | 原始內容，含機器名稱與錯誤原文 |
| 4 | 只挑出第 6 節列的欄位 |

**多久一次 × 一次多貴：** 每個開著的分頁約 10 秒一次（跟著即時資料的週期，分頁隱藏就停）。一次讀三個小 JSON，檔案沒變只看時間戳。不打 GitHub，不叫 Docker，不連輔機。

合成紀錄那兩條路由每次多讀一次 `dispatch-running.json`（有快取），在輔機的那一輪反而少叫一次 Docker。

## 9. Testing Strategy

| Boundary | 怎麼驗 |
|---|---|
| 1 | `machines.ts` 的單元測試：第 6 節 `state` 表每一列、壞檔與缺欄位不丟錯、回應的 JSON 字串裡沒有替身的機器名稱、`ssh`、`reason`。請求預算：`useMachines` 在 tick 不變時不重讀，變一次讀一次 |
| 2 | `computeCards`：`two` 是「6 /8」與「主機 4・輔機 2」；`lost` 是「4 /4」；空的機器清單跟現在的輸出一樣 |
| 3 | `usageMenuModel` 與表的元件測試：每一種列、滿位是藍色。`avatarDot` 的優先順序四種 |
| 4 | `patch()`：只動指定那一台的 `slots`、`name` 與 `ssh` 原文不變、超出範圍與沒有那一台都不寫。設定頁：存一格只送那一台；存 0 的那一格打開時沒有錯誤 |
| 5 | 路由：在輔機的那一輪 `alive` 是 `running`，假的 Docker 一次都沒被叫；在主機的照舊。標籤三種情況 |

畫面寬度由驗證站量：390 px 不左右捲、三台時補充行不蓋到圖示。

預覽裡「還在不在跑」讀的是 `seed/run-records/docker.json`，#2393 本來就寫正在跑。所以預覽錄得到標籤；不問 Docker 那一段只有測試驗得到。

## 10. Integration & Migration Notes

- 先合併 Boundary 1。它合併後畫面沒有任何變化。
- 2 到 5 各自合併，沒有輔機的工廠都不受影響（除了工人滿位變藍色）。
- 這座工廠現在登記著一台位子 0 的輔機。所以 Boundary 2 上線後，卡片會立刻出現「主機 N・輔機不派工」，上限從 `parallel + 1` 變成 `parallel`（現在是 5 變 4）。這是照 requirements 2 第 2 條。
- 上線順序裡 3 比 2 晚的話，中間卡片分台而選單還沒分。可以接受。
- 沒有資料要搬。

## 11. Open Questions / Risks

| # | 事情 | 這份設計怎麼做 | 要改的話 |
|---|---|---|---|
| 1 | 位子是 0 的輔機如果連不上，算不算壞 | 照 requirements：任何一台連不上就寫紅字、亮橘點。位子 0 只在連得到時寫「不派工」 | 要「位子 0 就不管連不連得到」，退回 requirements 改 Requirement 2、3、4 |
| 2 | Requirement 9 第 5 條寫「沿用現在的規則」，但現在的展示版快照其實帶主機的 CPU、記憶體 | 照那一條的後半句做：快照裡每一台都拿掉，展示版的格子寫「不提供」 | 要保留主機的，改 Requirement 9 第 5 條 |
| 3 | 控制台改不回 0 | requirements 6 第 3 條定了範圍是 1 到 32。把輔機從 0 加上去可以，停用要在對話裡做 | 要在控制台停用，另開一筆任務 |

**風險：**
- 卡片讀的是本機的 `factory.json`。在設定頁改完，要等派工拉到新版才反映，跟現在的工人數一樣。
- 機器資料比任務清單晚到一點點時，剛派到輔機的那一筆會短暫算在主機。下一次重讀就對了。
- 第一次讀到之前，畫面是單台的樣子，之後才換成多台。
- 首頁多一條請求。數請求次數的現有測試可能要跟著改。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 | 2、3、4、5 |
| 1.2 | 1 |
| 2.1–2.9 | 2 |
| 3.1–3.12 | 3 |
| 4.1–4.3 | 3 |
| 5.1、5.2 | 3 |
| 6.1–6.4 | 4 |
| 7.1–7.7 | 5 |
| 8.1、8.4 | 3 |
| 8.2、8.3 | 2 |
| 8.5 | 5 |
| 8.6 | 2、3、5 |
| 9.1–9.3 | 1（9.3 的畫面稱呼也由 2 到 5 沿用 `label`） |
| 9.4 | 1 |
| 9.5 | 1、3 |
| 9.6 | 1 |

| Boundary | 對到的驗收條件 |
|---|---|
| 1 | 1.2、9.1–9.6 |
| 2 | 1.1、2.1–2.9、8.2、8.3、8.6 |
| 3 | 1.1、3.1–3.12、4.1–4.3、5.1、5.2、8.1、8.4、8.6、9.5 |
| 4 | 1.1、6.1–6.4 |
| 5 | 1.1、7.1–7.7、8.5、8.6 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案 | 不用等 |
| #3079 | 不是，只是改同一個檔案 | 不用等 |
| #3086 | 不是，只是改同一個檔案 | 不用等 |
| #3128 | 不是，只是改同一個檔案。`GateSettings` 兩邊加的欄位不同 | 不用等 |
| #3204 | 不是，只是改同一個檔案。`main.ts` 兩邊加的路徑不同 | 不用等 |
