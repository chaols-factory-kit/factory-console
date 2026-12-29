# 設計文件 — machine-history

來源任務：#3255。需求見 `requirements.md`（已核准，展示版照放輔機的過去）。版面照 `docs/design/machine-history/`，效力是必須遵循。改的是 `specs/usage-timeline/` 的機器卡，那一份不動。

## 1. Overview

用量頁的「機器有沒有比較擠」多畫輔機。server 端多讀一個檔案 `.factory/dispatch-machines.jsonl`，算出每一台輔機的線與連不上的時段，放進既有的 `GET /api/usage/timeline`。前端在有登記輔機時換成原稿的版面。沒有登記輔機時，卡片照現在。

| 要做的 | 現況 |
|---|---|
| 讀輔機的紀錄 | 沒有人讀。`machines.ts` 讀的是只有最新狀況的 `dispatch-machines.json` |
| 增量讀一行一筆的紀錄 | `timeline-rounds.ts` 已經會，但只認派工紀錄的欄位。要能換「一行轉一列」的函式 |
| 路由回輔機的過去 | `machine` 只有主機的點 |
| 圖例、紅底、清單 | `MachineLine.tsx` 是兩條線加不能點的圖例 |
| 改動標線不帶機器名稱與位址 | `factory-changes.ts` 會把多行寫法的 `name`、`ssh` 的值放進標線 |
| 預覽造得出各種情況 | `seed/factory.json` 沒有登記輔機，也沒有輔機紀錄 |

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 同一條路由回主機與輔機，切換時間範圍一起換 | 記錄輔機的狀態（腳手架已經做完） |
| 回應只有稱呼、時間與數字 | 通知、門檻、說明停掉的原因 |
| 沒有登記輔機時，回應與畫面都跟現在一樣 | 用量頁其他的圖分成每台一條 |
| 預覽用網址參數造情況，不改 `seed/factory.json` | 在手機外殼新增用量頁（見第 11 節） |
| 390 px 寬看得完，不左右捲 | 升級這座工廠的腳手架 |

不改 `seed/factory.json` 的理由：`/api/machines` 與設定也讀它。改了，其他頁的既有情境都會多出一台輔機。

## 3. Boundary Commitments

| # | Boundary | 做什麼 | 可以獨立完成的理由 |
|---|---|---|---|
| 1 | 紀錄與統計 | 讀輔機紀錄、算線與連不上的時段、新型別、改動標線不帶名稱與位址 | 沒有路由、沒有畫面，單元測試就驗得到 |
| 2 | 路由與預覽資料 | 路由回 `machine.helpers`、接上檔案路徑、預覽的紀錄與情境、登記情境 | 只依賴 Boundary 1。畫面還沒讀新欄位，照舊 |
| 3 | 畫面 | 四條線的圖、圖例、紅底、清單、手機排版 | 讀 Boundary 2 的回應。要有預覽資料才錄得到，排最後 |

順序：1 → 2 → 3。

## 4. Architecture

```mermaid
flowchart LR
  F[F] --> W
  L[L] --> R --> S --> W
  M[M] --> S
  G[G] --> C --> W
  W --> H --> P
  X[X] -.-> W
```

| 代號 | 是什麼 |
|---|---|
| F | `factory.json`：登記的輔機 |
| L | `dispatch-machines.jsonl` |
| R | 增量讀取 |
| M | 主機的派工紀錄（既有） |
| S | 統計純函式 |
| G | `factory.json` 的 git 歷史 |
| C | 改動讀取（既有，多擋名稱與位址） |
| W | `GET /api/usage/timeline` |
| H | `useTimeline`（既有） |
| P | 機器卡 |
| X | 預覽情境的初始資料，只有 seed 模式讀 |

| 規則 | 理由 |
|---|---|
| 機器名稱只在 server 端拿來對紀錄的 `name`，回應只放 `key` 與 `label` | Req 6.1 |
| 只算 `registered()` 認得的輔機，順序照登記 | 跟頭像選單、派工同一套判法 |
| 沒有登記輔機就不開輔機紀錄 | 沒有用到，也保證跟現在一樣 |
| 不新增路由、不打 GitHub、不寫檔 | 展示版本來就讀這一條，不用另外接 |

## 5. File Structure Plan

| 檔案 | 改或新增 | Boundary |
|---|---|---|
| `src/server/local/timeline-rounds.ts` | 改：增量讀取吃「一行轉一列」的函式。`readDispatchRows` 行為不變 | 1 |
| `src/server/local/machine-log.ts` | 新增：讀輔機紀錄 | 1 |
| `src/server/local/machine-history.ts` | 新增：純函式，線與連不上的時段 | 1 |
| `src/server/local/factory-changes.ts` | 改：不放機器的名稱與位址 | 1 |
| `src/shared/model.ts` | 改：`TimelineMachine` 多 `helpers` | 1 |
| `src/server/routes/usage-timeline.ts` | 改：讀登記與紀錄、seed 情境 | 2 |
| `src/server/routes/usage.ts` | 改：`UsageDirs` 多 `machinesFile` | 2 |
| `src/server/app.ts` | 改：把 `machinesFile` 傳給路由 | 2 |
| `src/server/main.ts` | 改：github 模式指到 `.factory/dispatch-machines.jsonl` | 2 |
| `src/web/usage/timeline/api.ts` | 改：放行新的 `seed-timeline` 值 | 2 |
| `scripts/seed-timeline.mjs` | 改：多產生輔機紀錄與登記 | 2 |
| `scripts/seed-verify.mjs` | 改：檢查輔機紀錄與情境 | 2 |
| `scripts/showcase/snapshot.test.mjs` | 改：加一條，展示版留著輔機的過去 | 2 |
| `seed/timeline/machines.jsonl` | 新增：一台，兩次連不上 | 2 |
| `seed/timeline/machines-two.jsonl` | 新增：兩台，其中一次跨過主機停止詢問 | 2 |
| `seed/timeline/machines-ongoing.jsonl` | 新增：現在還連不上 | 2 |
| `seed/timeline/machines-clean.jsonl` | 新增：沒有斷過 | 2 |
| `seed/timeline/machines-many.jsonl` | 新增：斷 30 次 | 2 |
| `seed/timeline/factory-helpers.json` | 新增：登記一台，名稱用 `zz-` 開頭的合成字 | 2 |
| `seed/timeline/factory-helpers-two.json` | 新增：登記兩台 | 2 |
| `.factory/contract.json` | 改：`preview.scenarios` 加第 9 節那幾條 | 2 |
| `src/web/usage/timeline/MachineLine.tsx` | 改：有輔機時交給新元件，沒有時照舊 | 3 |
| `src/web/usage/timeline/MachineHistory.tsx` | 新增：圖與圖例 | 3 |
| `src/web/usage/timeline/OutageList.tsx` | 新增：清單 | 3 |
| `src/web/usage/timeline/MachineHistory.module.css` | 新增：樣式 | 3 |
| `src/web/usage/timeline/TimelineSection.tsx` | 改：`domainOf` 把輔機算進「全部」的起點 | 3 |
| `src/web/usage/timeline/format.ts` | 改：清單一列的字 | 3 |

測試放在被測檔旁邊，檔名加 `.test`。

## 6. Components & Interfaces

### Boundary 1：紀錄與統計（Full Block）

**讀取 `machine-log.ts`**

```ts
interface MachineLogRow {
  at: number;                 // 毫秒
  name: string;               // 只在 server 端用
  reachable: boolean | null;  // 缺或不是布林是 null
  cpu: number | null;         // cpu_percent，夾在 0 到 100
  mem: number | null;         // memory_used / memory_total * 100
}
type MachineLogRead =
  | { state: "ok"; rows: MachineLogRow[] }
  | { state: "none" }    // 沒有這個檔
  | { state: "failed" }; // 讀不到、太大、整份不是 JSON 行
```

沿用派工紀錄的做法：只讀新增的位元組、64 MB 上限、不跟 symlink。壞行、缺 `at`、缺 `name` 的行略過。`reachable` 是 `false` 的那一行，`cpu` 與 `mem` 一律當沒有。

**統計 `machine-history.ts`**

```ts
buildHelpers(
  read: MachineLogRead,
  helpers: { name: string }[],          // 登記順序
  opts: { range: TimelineRange; nowMs: number },
): TimelineHelper[]
```

連不上的時段，一台一台算，照時間由舊到新：

| 遇到 | 做什麼 |
|---|---|
| `reachable` 是 `false`，而目前沒有時段 | 開一段，起點是這一行 |
| `reachable` 是 `true`，而有時段 | 收掉，終點是這一行，`end` 是 `recovered` |
| 跟上一行差超過 `GAP_MS`（10 分鐘），而有時段 | 先收掉，終點是上一行，`end` 是 `unasked`，再看這一行 |
| 讀完還開著，最後一行距現在不超過 `GAP_MS` | `end` 是 `ongoing`，`to` 是 `null` |
| 讀完還開著，超過 `GAP_MS` | 終點是最後一行，`end` 是 `unasked` |

時段跟所選範圍有重疊就列。起點早於範圍時，照實寫真的起點與整段多久。紅底由前端裁到圖的範圍。

線的點：

| 規則 | 對到 |
|---|---|
| 範圍切成 240 格，每格取最高值 | Req 1.8 |
| 同一格裡，有數字與沒數字的行不併成一點。`cpu`、`mem` 分開看 | Req 1.9。斷開不會被取最高值蓋掉 |
| 相鄰兩行差超過 `GAP_MS`，中間放一個 `null` | Req 3.12 |
| 沒數字的段最多留 240 段，超過留最長的 | 點數有上限。丟掉的都是圖上看不出的短段 |

`GAP_MS` 用 `src/shared/timeline.ts` 既有的那一個，跟主機的線同一個標準。主機的線算法不變。

每一台的 `log`：檔案讀失敗是 `failed`。沒有這個檔，或所選範圍內沒有這一台的任何一行、也沒有重疊的時段，是 `empty`。其他是 `ok`。

**改動標線 `factory-changes.ts`**

| 規則 | 理由 |
|---|---|
| `name`、`ssh` 兩個 key 不進 `items` | 輔機寫成多行時，它們的值現在會上標線 |
| 那個 commit 的 diff 有 `name`、`ssh`、`machines` 任何一個，`title` 留空 | commit 標題可能寫了機器名稱 |

留空時標線照畫，字是「設定有改動」。`factory.json` 的監控來源也用 `name`，改它的那一次一樣只寫「設定有改動」，可以接受。

### Boundary 2：路由與預覽資料（Summary Only）

路由從同一份 `factory.json` 取登記的輔機（`registered()`）。有登記才讀紀錄，結果放進 `body.machine.helpers`。沒登記就沒有這個欄位。輔機的讀取與主機的各自接住錯誤，一邊壞不影響另一邊（Req 4.5）。

seed 模式下，只有帶了下表的值才有輔機。可以跟既有的值一起用，例如 `helpers,fail-dispatch`。

| `seed-timeline` 的值 | 登記 | 紀錄 |
|---|---|---|
| `helpers` | 一台 | `machines.jsonl` |
| `helpers-two` | 兩台 | `machines-two.jsonl` |
| `helpers-ongoing` | 一台 | `machines-ongoing.jsonl` |
| `helpers-clean` | 一台 | `machines-clean.jsonl` |
| `helpers-many` | 一台 | `machines-many.jsonl` |
| `helpers-no-log` | 一台 | 當成沒有這個檔 |
| `helpers-fail` | 一台 | 當成讀失敗 |

初始資料由 `seed-timeline.mjs` 產生，時間相對 `seed/now.txt`。一般每 5 分鐘一行，連不上的前後用每分鐘一行。主機紀錄斷開的那一段，輔機紀錄也不放行。名稱與 `ssh` 用合成字，測試拿它們確認回應裡沒有。

### Boundary 3：畫面（Full Block）

`MachineLine` 看 `machine.helpers`：沒有或是空的，走現在那一段程式，一個字不改（Req 2.9）。有，就畫 `MachineHistory`。標題與說明兩邊一樣。

**由上到下**

| 順序 | 內容 |
|---|---|
| 1 | 主機紀錄的訊息（有問題才有），輔機沒紀錄或讀失敗的訊息 |
| 2 | 圖：`viewBox` 440 × 220。紅底、格線、線、改動標線 |
| 3 | 圖例：一台一組 |
| 4 | 紅色色塊「輔機連不上」 |
| 5 | 清單 |

**畫面上每一個欄位從哪裡來**

| 欄位 | 來源 |
|---|---|
| 主機的 CPU、記憶體線 | `TimelineMachine.points`（既有） |
| 輔機的 CPU、記憶體線 | 新增 `TimelineHelper.points` |
| 稱呼 | 「主機」是固定字。輔機是 `TimelineHelper.label`，由 `machineLabel()` 給 |
| 顏色 | 依 `TimelineHelper.key` 的順位 |
| 紅底 | `TimelineHelper.outages` 的 `from`、`to`。`to` 是 `null` 畫到 `TimelineResponse.now` |
| 清單的次數 | 所有輔機的 `TimelineHelper.outage_count` 加總 |
| 清單的每一列 | 所有輔機的 `outages` 合起來，`from` 新的在上面 |
| 多久 | `to` 減 `from`。`to` 是 `null` 用 `now` 減 `from` |
| 沒有紀錄、讀失敗 | `TimelineHelper.log` |
| 主機的狀況 | `sources.dispatch`、`machine.state`（既有） |
| 改動標線 | `changes.marks`（既有） |
| 橫軸 | `range`、`now`（既有） |

**顏色與線型**

| 機器 | 顏色（Mantine 色階） |
|---|---|
| 主機 | `blue.6` |
| 第一台輔機 | `teal.7` |
| 第二台起 | 依序 `grape.6`、`orange.7`、`pink.6`、`cyan.7`，用完從頭。不用紅色，紅色是連不上 |

CPU 實線，記憶體虛線。線寬照原稿 1.5。紅底用 `red.6`、透明度 0.25，寬度最少 2 個單位，短的斷線才看得到。

**圖例**

| 行為 | 做法 |
|---|---|
| 按鈕 | `UnstyledButton`，`aria-pressed`，高至少 36 px。`aria-label` 帶機器，例如「主機 CPU」 |
| 預設 | 每一台只開 CPU |
| 關著的 | 變灰、加刪除線、色樣變淡 |
| 記住 | 只放在元件的狀態。切時間範圍元件不卸掉，開關不變。離開用量頁或重新整理回到預設 |
| 全部關掉 | 圖照畫格線，中間寫「點下面的圖例選要看的」 |
| 紅底 | 那一台兩條都關，它的紅底不畫。清單不受影響 |

**清單**

| 情況 | 寫什麼 |
|---|---|
| 有時段 | 標題「輔機連不上 N 次」。左邊時間，右邊多久，等寬數字 |
| `recovered` | 「12-29 14:41 到 19:38」。跨日時後面也寫日期 |
| `ongoing` | 「12-29 14:41 起，還沒恢復」 |
| `unasked` | 「12-29 14:41 到 19:38，之後主機沒有在問」 |
| 兩台以上 | 每一列前面寫稱呼 |
| 超過 6 筆 | 先列最新 6 筆與「展開全部」，展開後可以收起 |
| 沒有時段，每一台的 `log` 都是 `ok` | 「這段時間沒有連不上」 |
| 沒有時段，有一台不是 `ok` | 不寫上一句。只留第 1 段的訊息 |

**訊息**

| 情況 | 字 |
|---|---|
| 輔機 `empty` | 「這段時間沒有輔機的紀錄」（兩台以上寫是哪一台） |
| 輔機 `failed` | 紅字「輔機的紀錄讀取失敗，這不是沒有紀錄」 |
| 主機紀錄有問題 | 沿用 `dispatchMsg` 的字，前面加「主機：」 |

圖什麼時候畫：主機有點，或任何一台輔機有點或時段。都沒有就只寫訊息，不畫圖與圖例。

**手機排版**：寬度小於 640 px 時，圖例每一組占一整行。清單一列放不下時，時間那一邊換行，不撐寬卡片。

原稿的時間是一般文字加等寬數字，照原稿，不套 Code。

## 7. Data Models

`src/shared/model.ts`：

```ts
interface TimelineOutage {
  from: string;                               // ISO
  to: string | null;                          // ongoing 是 null
  end: "recovered" | "ongoing" | "unasked";
}
interface TimelineHelper {
  key: string;                                // "h0"、"h1"
  label: string;                              // "輔機"、"輔機 A"
  log: "ok" | "empty" | "failed";
  points: ({ at: string; cpu: number | null; mem: number | null } | null)[];
  outages: TimelineOutage[];                  // 舊到新
  outage_count: number;                       // 範圍內總共幾次
}
interface TimelineMachine {
  state: TimelineBlockState;                  // 仍然只講主機
  points: ...;                                // 仍然只有主機
  helpers?: TimelineHelper[];                 // 沒登記輔機就沒有
}
```

`outages` 每一台最多回最新的 300 筆。紅底與「展開全部」只有這些。清單標題的次數照 `outage_count` 加總。

紀錄的欄位照任務內文「輔機的紀錄長什麼樣」那張表，這裡不抄。用到的是 `at`、`name`、`reachable`、`cpu_percent`、`memory_used`、`memory_total`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant P as P
  participant W as W
  participant D as D
  P->>W: 1
  W->>D: 2
  W->>D: 3
  W-->>P: 4
```

| 代號 | 是什麼 |
|---|---|
| P | 用量頁 |
| W | 路由 |
| D | 主機上的檔案 |
| 1 | 帶 `range`，既有的重讀 |
| 2 | 讀 `factory.json`、派工紀錄（既有） |
| 3 | 有登記輔機才讀它的紀錄，只讀新增的部分 |
| 4 | 主機的點、輔機的點與時段 |

**成本**

| 多久一次 | 一次做多少事 |
|---|---|
| 用量頁開著時，跟即時資料同一個節奏，約每 10 秒 | 一次 `lstat`。檔案沒變就用記憶體的列。有變只讀新的行 |
| 同上 | 掃一遍記憶體的列算點與時段。保留 30 天時，每一台約 43,000 列 |
| 檔案開頭被派工清掉舊行之後的第一次 | 整份重讀，上限 64 MB |

不加新的計時器。

## 9. Testing Strategy

| Boundary | 怎麼驗 |
|---|---|
| 1 | 單元測試：上面每一張表的每一列。邊界：只有一行、單次問不到（線斷、沒有紅底）、剛好差 10 分鐘、起點早於範圍、兩台交錯的行、壞行。`factory-changes`：多行寫法的 `name`、`ssh` 不出現在任何欄位 |
| 1 | 讀取預算：檔案沒變時第二次讀 0 個位元組。多一行時只讀開頭那一行與新的部分 |
| 2 | 路由測試：沒登記時沒有 `helpers`，而且紀錄沒有被打開。回應全文不含 `zz-` 名稱與 `ssh`。每一個 `seed-timeline` 值回得出它要的狀況。github 模式不理 seed 參數 |
| 2 | `seed-verify`：每一份紀錄有它要的情況。展示版快照留著 `helpers`，`/api/usage` 的即時數字照舊拿掉 |
| 3 | 元件測試：預設開關、按下切換與 `aria-pressed`、全部關掉的字、紅底跟著收、清單各種列、6 筆與展開、沒有輔機時的內容跟現在一樣、切範圍開關不變 |

**驗證站用的情境**，登記進 `preview.scenarios`，`from` 是 `specs/machine-history/`，`tasks` 寫 `"all"`：

| `name` | `how` |
|---|---|
| 機器的過去：一台輔機 | seed 模式，開 `/?seed-timeline=helpers#/usage`，看「機器有沒有比較擠」。點圖例開全部、關全部 |
| 機器的過去：兩台輔機 | 同上，值換 `helpers-two` |
| 機器的過去：還沒恢復 | 值換 `helpers-ongoing` |
| 機器的過去：沒有斷過 | 值換 `helpers-clean` |
| 機器的過去：斷 30 次 | 值換 `helpers-many`，按「展開全部」 |
| 機器的過去：沒有紀錄與讀取失敗 | 值換 `helpers-no-log` 與 `helpers-fail`，各看一次 |
| 機器的過去：只有主機 | seed 模式，開 `#/usage`，不加參數 |
| 機器的過去：手機 | 視窗寬 390，開 `/?seed-timeline=helpers#/m/more`，點「電腦版」，再到 `#/usage`（網址的參數留著） |

## 10. Integration & Migration Notes

| 順序 | 上線後看得到什麼 |
|---|---|
| Boundary 1 | 畫面不變 |
| Boundary 2 | 回應多一個欄位，畫面不變 |
| Boundary 3 | 有登記輔機的工廠換成新版面 |

這座工廠的 `factory.json` 登記了一台位子是 0 的輔機，但腳手架還沒升級，沒有紀錄檔。Boundary 3 上線後、升級之前，卡片會是新版面：主機的線照畫，輔機寫沒有紀錄。升級之後自己出現，不用改 code。

不用搬資料。要退回就把 PR 還原。

## 11. Open Questions / Risks

| 事情 | 說明 | 怎麼辦 |
|---|---|---|
| 手機外殼沒有用量頁 | `specs/usage-page/` 定的：手機不加用量。手機上要經「更多 → 電腦版」才看得到。#3204 的手機版是在「更多」另開一頁 | 需求的「手機版」照這個窄版面做。要在手機外殼直接看，是另一筆任務 |
| 390 px 整頁不左右捲 | 寫設計時沒有實際量過窄版面的電腦版外框 | Boundary 3 量整頁。超出的地方在用量頁裡就一起修。在共用外框就寫進 PR 的偏離原計畫 |
| 紀錄格式沒有真的樣本 | 照任務內文的表寫 | 欄位對不上時會是沒有數字或沒有紅底。升級後廠主看一次真的畫面 |
| 很短的斷線在 7 天的圖上很細 | 紅底最少 2 個單位 | 清單寫得出準確時間 |
| 展示版公開輔機的作息 | 廠主已在需求那一道答「放」 | 名稱與位址不放，有測試守 |

## 12. Requirements Traceability

| 驗收條件 | 內容 | Boundary |
|---|---|---|
| 1.1、1.2、1.3、1.4 | 同一張圖、顏色、線型、每台一色 | 3 |
| 1.5 | 稱呼 | 1（`label`）、3 |
| 1.6、1.7 | 高寬比、標題與說明 | 3 |
| 1.8、1.9 | 每格最高值、沒數字斷開 | 1 |
| 1.10 | 切換範圍一起換 | 2、3 |
| 1.11 | 改動標線 | 3 |
| 2.1、2.2、2.3、2.4 | 圖例、切換、預設、不記住 | 3 |
| 2.5、2.6、2.7 | 關著的樣子、鍵盤、讀螢幕 | 3 |
| 2.8、2.9 | 全部關掉、沒有輔機 | 3 |
| 3.1、3.3、3.4、3.5 | 紅底、收起、色塊、次數 | 3 |
| 3.2 | 斷線時兩條線斷開 | 1、3 |
| 3.6、3.7、3.8、3.9 | 清單的列、順序、不受圖例影響、哪一台 | 3 |
| 3.10、3.11 | 還沒恢復、主機停止詢問 | 1（`end`）、3（字） |
| 3.12、3.13 | 主機沒問的那段空白、不算連不上 | 1 |
| 3.14、3.15 | 沒有斷過、超過 6 筆 | 3 |
| 4.1、4.2 | 分開沒有紀錄與讀取失敗 | 1（`log`）、3（字） |
| 4.3、4.4 | 照樣畫主機、不寫沒有連不上 | 3 |
| 4.5 | 主機壞了照畫輔機 | 2、3 |
| 5.1、5.2、5.3 | 手機內容、圖例一台一行、不左右捲 | 3 |
| 6.1 | 不含名稱與位址 | 1（標線）、2（回應） |
| 6.2、6.3 | 展示版放過去、不放即時 | 2 |
| 7.1、7.2、7.3 | 初始資料與情境 | 2 |
| 7.4 | 驗證站證據 | 3 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。它加展示版的情境 | 不用等 |
| #3204 | 不是，只是改同一個檔案。它的 `UsageDirs` 欄位是開頁次數用的，路由與情境也不同 | 不用等 |
