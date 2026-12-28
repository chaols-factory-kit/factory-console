# 設計文件 — drawer-run-position

## 1. Overview

網址多一段，指到某一輪的某一個位置。server 多一支讀取，照檔名找那一輪，不照第幾輪。前端多一個定位畫面，任務抽屜、電腦版整頁、手機版整頁共用它。抽屜的堆疊多記位置，控制台裡帶位置的連結一律開抽屜。

## 2. Goals / Non-Goals

**做：**

- 帶位置的網址：動作、工人最後說的一句、整輪。
- 一支只讀路由，回那一輪的完整內容與那一站的平常。
- 定位畫面：抽屜、電腦版整頁、手機版整頁，淺色與深色。
- 抽屜堆疊記位置，攔下帶位置的任務連結。
- 預覽的初始資料與造情境的寫法。

**不做：**

- 不改不帶位置的任務抽屜與 `#/task/<n>/run`。
- 不做「工廠外迴圈」那一頁與它的按鈕（#3081）。
- 不改派工、動作紀錄與執行紀錄怎麼寫、怎麼清。
- 不改現有三支 `runs` 路由回的東西。

## 3. Boundary Commitments

| Boundary | 做什麼 | 深度 | 等誰 |
|---|---|---|---|
| 預覽初始資料 | 一筆帶位置連結的任務、它的執行紀錄與動作紀錄、情境登記 | Summary Only | 讀指定的一輪 |
| 讀指定的一輪 | 位置的型別與純函式、只讀路由、各站平常的 token | Full Block | 無 |
| 定位畫面與整頁 | 網址、定位畫面元件、電腦版與手機版整頁 | Full Block | 預覽初始資料、讀指定的一輪 |
| 抽屜與連結 | 抽屜堆疊記位置、攔下帶位置的連結、開整頁 | Summary Only | 定位畫面與整頁 |

## 4. Architecture

```mermaid
flowchart LR
  L[A] --> R[B]
  R --> D[C]
  R --> P[D]
  D --> V[E]
  P --> V
  V --> H[F]
  H --> S[G]
  S --> F1[H]
  S --> F2[I]
```

| 代號 | 是什麼 |
|---|---|
| A | 帶位置的網址或連結 |
| B | `parseRoute` |
| C | 任務抽屜 |
| D | 任務整頁（電腦版中欄、手機版任務頁） |
| E | `PositionView` |
| F | `useRoundAt` |
| G | `GET /api/tasks/:number/rounds/:key` |
| H | `.factory/runs/`（`.jsonl`、`.log`） |
| I | `.factory/traces/` |

三個決定：

| 決定 | 為什麼 | 沒選的做法 |
|---|---|---|
| 一輪用檔名認（時間加 skill），不用第幾輪 | 舊檔刪掉，第幾輪會往前移（需求 1.9） | 沿用 `run/<k>` |
| 一個動作用「那一輪的第幾個 `tool_use`」認 | 檔案只會往後加，序號不變。動作紀錄的工具清單同一個順序，#3081 從動作紀錄也算得出同一個號碼 | `tool_use.id`：動作紀錄沒有存。開始時間：兩邊取整方式不同 |
| 一句話用那一行字的雜湊認 | #3081 手上只有那一句的原文，沒有行號 | 行號 |

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `seed/issues/9796.json` | 新增。內文放帶位置的連結 | 預覽初始資料 |
| `seed/run-logs/index.json` | 加 `9796` 的輪 | 預覽初始資料 |
| `seed/run-records/20261204-090000-fac-verify-9796.jsonl` | 新增。很多動作、有失敗、有很長的最後輸出 | 預覽初始資料 |
| `seed/run-records/20261204-090000-fac-verify-9796.log` | 新增。失敗訊息 | 預覽初始資料 |
| `seed/traces/20261204-090000-fac-verify-9796.json` | 新增。跑很久、token 很多的那一輪 | 預覽初始資料 |
| `seed/traces/t9796-verify-usual.json` | 新增。三輪平常的驗證，讓「平常」算得出來 | 預覽初始資料 |
| `.factory/contract.json` | `preview.scenarios` 加一條 | 預覽初始資料 |
| `src/shared/run-position.ts` | 新增。型別與純函式 | 讀指定的一輪 |
| `src/server/runs/round-at.ts` | 新增。照 key 找一輪、合成 | 讀指定的一輪 |
| `src/server/runs/run-record.ts` | `composeRun` 多收上限，多回「讀檔失敗」 | 讀指定的一輪 |
| `src/server/runs/run-record-seed.ts` | 照 key 找初始資料的輪 | 讀指定的一輪 |
| `src/server/routes/run-record.ts` | 加 `rounds/:key`，判斷還在不在跑的那一段抽成一個函式共用 | 讀指定的一輪 |
| `src/server/local/typical-cache.ts` | 多算各站平常的 token | 讀指定的一輪 |
| `src/server/local/traces.ts` | `TraceLite` 的根多帶 token。加一個讀單一輪耗時的函式 | 讀指定的一輪 |
| `src/server/app.ts` | 把現有的平常快取也傳給這支路由 | 讀指定的一輪 |
| `src/web/route.ts` | 認 `at` 段 | 定位畫面與整頁 |
| `src/web/App.tsx` | 帶位置的路由照螢幕寬度換成電腦版或手機版，`at` 傳給任務頁 | 定位畫面與整頁 |
| `src/web/api.ts` | 加 `fetchRoundAt` | 定位畫面與整頁 |
| `src/web/task/position/PositionView.tsx` | 新增。定位畫面 | 定位畫面與整頁 |
| `src/web/task/position/PositionCalls.tsx` | 新增。動作清單 | 定位畫面與整頁 |
| `src/web/task/position/PositionSaid.tsx` | 新增。工人最後說與工廠回饋 | 定位畫面與整頁 |
| `src/web/task/position/PositionTotal.tsx` | 新增。整輪 | 定位畫面與整頁 |
| `src/web/task/position/useRoundAt.ts` | 新增。讀與重讀 | 定位畫面與整頁 |
| `src/web/task/position/useLandOnce.ts` | 新增。讀完捲一次 | 定位畫面與整頁 |
| `src/web/task/position/position.module.css` | 新增 | 定位畫面與整頁 |
| `src/web/task/run/RunCalls.tsx` | 把「動作與說的話合併」那一段匯出共用，行為不變 | 定位畫面與整頁 |
| `src/web/task/TaskPage.tsx` | 中欄有 `at` 就畫定位畫面 | 定位畫面與整頁 |
| `src/web/task/TaskRoute.tsx` | 傳 `at` | 定位畫面與整頁 |
| `src/web/task/useFollow.ts` | 有 `at` 不算跟隨中 | 定位畫面與整頁 |
| `src/web/mobile/MobileTask.tsx` | 有 `at` 就畫定位畫面與回任務頁的路 | 定位畫面與整頁 |
| `src/web/taskDrawer/TaskDrawerContext.tsx` | 堆疊記位置，文件層級攔連結 | 抽屜與連結 |
| `src/web/taskDrawer/TaskLinkDrawer.tsx` | 有位置就畫定位畫面，開整頁帶位置 | 抽屜與連結 |
| `src/web/taskDrawer/DrawerTask.tsx` | 抽屜裡的導覽遇到帶位置的網址交給抽屜 | 抽屜與連結 |
| `src/web/taskDrawer/taskLink.ts` | 認出連結帶的位置 | 抽屜與連結 |
| `src/web/Text.tsx` | 內文的任務連結把位置傳給抽屜 | 抽屜與連結 |

## 6. Components & Interfaces

### Boundary：預覽初始資料（Summary Only）

加一筆開著的任務 `#9796`。它有一輪驗證站的執行紀錄：超過 60 個動作、至少 4 個失敗、中途說一次話、最後的輸出超過 4000 字，而且「## 工廠回饋」排在最後面。同一輪的動作紀錄寫跑很久、token 很多。任務內文放三個帶位置的連結（動作、一句話、整輪）、一個指到不存在的輪、一個指到不存在的動作。情境登記在 `.factory/contract.json`。

動作紀錄多四個檔，會進用量頁與各站平常的計算。加完要跑整套測試與 `npm run seed:verify`。

### Boundary：讀指定的一輪（Full Block）

**`src/shared/run-position.ts`**

```ts
export type Position =
  | { kind: "action"; index: number }   // 那一輪第幾個 tool_use，從 1 起
  | { kind: "said"; id: string }        // 那一行的雜湊，8 個十六進位字
  | { kind: "total" };

export interface RunAt { key: string; pos: Position }

export const RUN_KEY_RE = /^\d{8}-\d{6}-fac-[a-z0-9-]+$/;
export function runKeyOf(stem: string, task: number): string | null;
export function positionSegment(pos: Position): string;          // "a12"、"s-1f2e3d4c"、"total"
export function parsePosition(seg: string): Position | null;     // 認不得回 null
export function positionHref(task: number, at: RunAt, mobile?: boolean): string;
export function sentenceIdOf(line: string): string;              // 去掉清單記號與前後空白後做 FNV-1a
```

網址：`#/task/<n>/at/<key>/<位置>`，手機是 `#/m/task/<n>/at/<key>/<位置>`。

**路由 `GET /api/tasks/:number/rounds/:key`**

```ts
export type RoundAtResult = { station: Station; started_at: string | null } & (
  | { status: "ok"; record: RunRecord; cut: boolean; duration_ms: number | null;
      typical: { duration_ms: number | null; tokens: number | null } }
  | { status: "gone" }
  | { status: "unreadable"; reason: string }
);
```

| 邊界條件 | 回什麼 |
|---|---|
| 任務編號或 key 不合 `RUN_KEY_RE` | 400 |
| key 的 skill 對不到站 | 400 |
| 清單裡沒有 `<key>-<task>` 這個檔名，含整個目錄不在 | `gone` |
| 兩個檔都沒有內容，沒有讀檔錯誤，而且沒在跑 | `gone` |
| 兩個檔都沒有內容，而且還在跑 | `ok`，`steps` 是空的 |
| 目錄或檔案讀失敗 | `unreadable`，帶原因 |

規則：

- key 只拿來跟 `scanRuns` 列出的檔名比對，不拿它拼路徑。
- 不走 Docker 退路的行。存下來的檔沒有內容就是沒有紀錄。
- 讀取上限比現有的大，只給這一支用：檔案 16 MiB、指令 20000 字、最後的輸出 200000 字。現有三支路由的上限不變。超過 16 MiB 時 `cut: true`，序號對不上了。
- 指令與輸出照現在的順序先遮憑證、拿掉路徑，再截斷。
- 「還在不在跑」照現有 record 路由的判法，抽成同一個函式。
- seed 模式照 `seed/run-logs/index.json` 找，不叫 Docker。

**平常**

| 值 | 從哪裡來 |
|---|---|
| `typical.duration_ms` | 平常快取。同一站所有任務、所有輪的根 span 耗時，取中位數 |
| `typical.tokens` | 同一個快取多算一份。取根 span 的 `llm.token_count.total` |
| `duration_ms`（這一輪） | 同名動作紀錄 `<stem>.json` 的根 span 耗時，跟平常同一個量法。沒有那個檔才用 `record.total.duration_ms` |

少於 3 輪算不出平常，回 `null`，沿用 `typicalOf`。`get()` 回的東西不變，多一個 `stats()` 回兩份，站內時間那一支不受影響。

### Boundary：定位畫面與整頁（Full Block）

**網址**

- `Route` 的 `task` 與 `m-task` 各多一個選填的 `at?: RunAt`。沒有 `at` 段的網址，解析結果不變。
- `at` 段認不得（key 或位置寫法不對、段數不對）：電腦版回 `station: "unknown"`，照現在換成任務頁；手機版回 `m-home`。
- `App.tsx` 解析完先轉一次：帶 `at` 的 `task` 在手機當 `m-task`，帶 `at` 的 `m-task` 在電腦當 `task`。網址不改寫。

**元件**

```ts
PositionView({ number, at }: { number: number; at: RunAt }): ReactNode
useRoundAt(number: number, key: string): { phase: "loading" } | { phase: "failed"; reason: string } | { phase: "loaded"; result: RoundAtResult }
useLandOnce(ref: RefObject<HTMLElement | null>, ready: boolean, id: string): void
```

`PositionView` 最上面一行：`StationName`、開始的月日時分、「那一輪的執行紀錄」。下面一張卡。讀取中用現有的 `RunLogSkeleton`。

卡片照位置分三種：

| 位置 | 卡片由上而下 | 框誰 |
|---|---|---|
| 動作 | 「N 個動作・M 個失敗」、全部動作 | 第 index 個動作 |
| 一句話 | 「展開動作」、「工人最後說」、「工廠回饋」 | 雜湊對上的那一行 |
| 整輪 | 兩個大數字、動作數那一行、花最久的 5 個、「展開全部動作」 | 兩個大數字 |

**動作清單（`PositionCalls`）**

- 一列：開始時間、工具名、花多久；下面一行寫指令或目標，最多三行。
- 指令或目標：Bash 寫整條指令；Read、Edit、Write 寫路徑；Glob、Grep 寫樣式；其他寫輸入原文。不改動詞、不去掉字頭。
- 失敗與被擋：底色加「失敗」或「被擋」。「M 個失敗」只算失敗，跟現有總覽行同一個算法。
- 全部收著。點一列顯示全部輸入與錯誤訊息，再點收起。
- 中途說的話照 `after_calls` 插，沿用 `SaidRow`。

**工人最後說（`PositionSaid`）**

- 內容是 `splitFeedback(summary)`，下面另一節「工廠回饋」放同一份 `summary` 裡被拿掉的那一段。
- 框一行：在那一行前後切開成三段分別排版，中間那一段加框。那一行在程式碼區塊或表格裡時，框整個區塊。

**整輪（`PositionTotal`）**

| 情況 | 大數字 | 下面那一行 |
|---|---|---|
| 有值、有平常、比值 2 以上 | 值 | 「平常 X，約 N 倍」，N 是比值四捨五入 |
| 有值、有平常、比值不到 2 | 值 | 「平常 X」 |
| 沒有平常 | 值 | 不寫 |
| 沒有值 | 「沒有紀錄」 | 不寫 |
| 還在跑 | 「還在算」 | 有平常就寫「平常 X」 |

花最久的 5 個：只挑有花多久的，依花多久取前 5，再依開始時間由早到晚排。花多久用提醒色。一個都沒有寫「沒有動作時間」。

**指不到的時候**

| 情況 | 畫什麼 |
|---|---|
| `gone` | 「紀錄已經不在」 |
| 第 index 個動作不存在，或 `cut` | 「紀錄已經不在」加其餘內容，不框 |
| 一句話、還在跑 | 「工人還沒說完」 |
| 一句話、沒在跑、沒有輸出或對不到那一行 | 「紀錄已經不在」加其餘內容，不框 |
| `unreadable` 或請求失敗 | 讀不到的原因，不寫「紀錄已經不在」 |

**捲動（`useLandOnce`）**

- 第一次拿到 `ok`、要框的元素畫出來之後捲一次。元素比畫面高就 `block: "start"`，否則 `"center"`。
- 同一個 `id`（任務、key、位置）只捲一次。重讀不再捲。換位置才重算。
- 整頁的元素留上方邊距，不被頂端那一條蓋住。

**畫面欄位從哪裡來**

| 畫面欄位 | 型別與欄位 |
|---|---|
| 站名 | `RoundAtResult.station` |
| 開始日期時間 | `RoundAtResult.started_at` |
| 動作開始時間 | `RunCall.started_at_ms` |
| 工具名 | `RunCall.name` |
| 花多久 | `RunCall.duration_ms` |
| 指令或目標、全文 | `RunCall.input` |
| 失敗、被擋 | `RunCall.status` |
| 錯誤訊息 | `RunCall.error` |
| 中途說的話 | `RunRecord.said` |
| 工人最後說、工廠回饋 | `RunRecord.summary` |
| 還在不在跑 | `RunRecord.alive` |
| 這一輪跑多久 | `RoundAtResult.duration_ms` |
| 這一輪 token | `tokenTotal(RunRecord.total.tokens)` |
| 平常 | `RoundAtResult.typical` |
| 紀錄有沒有被截掉 | `RoundAtResult.cut` |

全部在 `RunRecord` 與 `RoundAtResult` 裡，沒有要另外打的請求。

**整頁**

- 電腦版：`TaskPage` 中欄有 `at` 就畫 `PositionView`，排在歷史與執行紀錄之前。左欄右欄不動。
- 手機版：`MobileTask` 有 `at` 就畫「‹ 回任務頁」（`#/m/task/<n>`）與 `PositionView`，不畫步驟列與清單。
- `PositionView` 只有展開與收起，沒有任何會送出動作的按鈕。
- 深色：框線、失敗底色、提醒色一律用 Mantine 主題變數，不寫死色碼。

### Boundary：抽屜與連結（Summary Only）

抽屜堆疊每一格從編號改成編號加位置，對外的 `current`、`stack` 不變，多一個 `currentAt`。

```ts
open(n: number, opener?: HTMLElement | null, at?: RunAt): void
```

| 抽屜現在 | 點了什麼 | 結果 |
|---|---|---|
| 關著 | 任何任務連結 | 開，帶著它的位置 |
| 同一筆 | 另一個位置 | 換掉最上面那一格的位置 |
| 同一筆 | 不帶位置 | 照現在：不變 |
| 別筆 | 任何任務連結 | 疊一格。「上一筆」回到原本的那一格與位置 |

- 有位置時抽屜內容是 `PositionView`，沒有步驟列與資訊欄。寬度與標頭不動。
- 「開整頁」有位置時用 `positionHref`。
- 攔連結三處：`Text` 的任務連結、抽屜裡的導覽、文件層級的一個監聽（給一般的 `<a href>`，#3081 只要畫連結就行）。修飾鍵、非左鍵、`target="_blank"`、已經處理過的，一律放行。
- 手機返回鍵沿用 `useBackCloses`，不改。

## 7. Data Models

不存任何東西。新的形狀只有 `Position`、`RunAt`、`RoundAtResult`，見第 6 節。`TraceLite.roots` 多一個 `tokens: number | null`。`RunRecord` 不改。

## 8. System Flows

```mermaid
sequenceDiagram
  participant A as A
  participant B as B
  participant C as C
  participant D as D
  A->>B: 1
  B->>C: 2
  C->>D: 3
  D-->>C: 4
  C-->>B: 5
  B->>B: 6
```

| 代號 | 是什麼 |
|---|---|
| A | 廠主 |
| B | `PositionView` |
| C | `rounds/:key` 路由 |
| D | `.factory/runs/` 與 `.factory/traces/` |
| 1 | 點帶位置的連結，或貼上網址 |
| 2 | 要這一輪 |
| 3 | 列檔名、讀那一輪、查平常 |
| 4 | 檔案內容 |
| 5 | `RoundAtResult` |
| 6 | 畫出來，捲一次 |

**多久叫一次 × 一次多貴：**

| 情況 | 多久叫一次 | 一次做多少事 |
|---|---|---|
| 做完的輪 | 打開定位畫面時一次 | 列一次目錄（有快取）、讀 `.jsonl` 與 `.log` 各一次（各最多 16 MiB，多半幾百 KB）、讀一個平常快取（檔案沒變就不重讀） |
| 跑著的輪 | 定位畫面開著、分頁看得到時每 5 秒一次 | 同上，加現有的 Docker `ps`、`inspect` |

跑著的輪變成 `alive: "gone"` 或有 `outcome` 就停止重讀。分頁藏起來就停。

## 9. Testing Strategy

| 測什麼 | 怎麼驗 |
|---|---|
| 網址與位置 | 純函式：三種位置來回轉換、認不得回 null、同一行字不同清單記號得到同一個雜湊 |
| 一輪的識別 | 目錄裡刪掉較舊的檔、加新的檔，同一個 key 仍讀到同一輪 |
| 路由 | 邊界條件那張表一列一個測試。超過 4000 字的輸出完整回來 |
| 請求預算 | 做完的輪 60 秒內打 `rounds` 恰 1 次；跑著的輪 60 秒內不超過 13 次；分頁藏起來不打 |
| 讀檔預算 | 一次請求 `.jsonl`、`.log` 各開一次；平常快取沒變時讀 0 個動作紀錄檔 |
| 定位畫面 | 三種位置、指不到那張表、倍數那張表、花最久的 5 個、重讀不再捲（數 `scrollIntoView` 次數） |
| 抽屜 | 堆疊那張表一列一個測試；修飾鍵點擊放行 |
| 現有行為 | 現有的抽屜、執行紀錄、路由測試不改而通過 |

全站守門：`noDefaultControls`、`colorGuard`、`icons/guard`、`station-name-scan`、`coverage`。開 PR 前要跑。

## 10. Integration & Migration Notes

順序：讀指定的一輪 → 預覽初始資料 → 定位畫面與整頁 → 抽屜與連結。

每一筆合併後都能單獨上線。讀指定的一輪合併後沒有畫面用它。定位畫面合併後網址開得到整頁，點連結還是換頁。抽屜合併後點連結才開抽屜。

舊網址不變，沒有資料要搬。

## 11. Open Questions / Risks

沒有要廠主回答的事。

| 風險 | 影響 | 處理 |
|---|---|---|
| 紀錄檔超過 16 MiB | 序號對不上，寫「紀錄已經不在」 | 現在的紀錄遠小於這個數 |
| 錯誤訊息在寫檔時就截過 | 「全文」是存下來的全文，不是工具原本印的全部 | 改寫檔是工廠的共用零件，不在這一筆 |
| 遮憑證的規則以後改了 | 舊網址的一句話雜湊可能對不上，寫「紀錄已經不在」 | 接受 |
| 兩行一模一樣的字 | 框第一行 | 接受 |
| 那一句在程式碼區塊或表格裡 | 框整個區塊，不是只框一行 | 接受。工廠回饋一條一行，不會遇到 |
| 這一輪沒有動作紀錄時改用執行紀錄自報的耗時 | 量法跟平常不完全一樣 | 只在沒有檔案時發生 |
| 預覽多四個動作紀錄檔 | 用量頁與站內時間的預覽數字會變 | 預覽初始資料那一筆子任務跑整套測試確認 |

## 12. Requirements Traceability

| 驗收條件 | Boundary | 在哪裡 |
|---|---|---|
| 1.1 | 讀指定的一輪 | `run-position.ts` |
| 1.2 | 抽屜與連結 | 開整頁帶位置 |
| 1.3、1.4 | 定位畫面與整頁 | 路由與轉換 |
| 1.5、1.6、1.7、1.8 | 抽屜與連結 | 堆疊那張表、攔連結 |
| 1.9 | 讀指定的一輪 | key、序號、雜湊 |
| 2.1、2.3 | 抽屜與連結 | 抽屜內容 |
| 2.2、2.6 | 定位畫面與整頁 | `PositionView` |
| 2.4、2.5 | 定位畫面與整頁 | 整頁 |
| 3.1、3.2 | 定位畫面與整頁 | 動作清單、捲動 |
| 3.3、3.4、3.5、3.6、3.7、3.8、3.9 | 定位畫面與整頁 | `PositionCalls` |
| 4.1、4.2、4.3、4.5 | 定位畫面與整頁 | `PositionSaid` |
| 4.4 | 讀指定的一輪 | 最後輸出的上限 |
| 5.1、5.2、5.5、5.6、5.7、5.8 | 定位畫面與整頁 | `PositionTotal` |
| 5.3 | 讀指定的一輪 | 平常 |
| 5.4 | 定位畫面與整頁 | `tokenTotal` |
| 5.9、5.10、5.11、5.12、5.13 | 定位畫面與整頁 | `PositionTotal` |
| 6.1、6.2、6.3 | 定位畫面與整頁 | 讀取占位、`useLandOnce` |
| 6.4 | 讀指定的一輪 | 讀整個檔 |
| 6.5、6.6 | 定位畫面與整頁 | 倍數與指不到兩張表 |
| 7.1 | 讀指定的一輪 | `gone` |
| 7.2、7.3 | 定位畫面與整頁 | 指不到那張表 |
| 7.4 | 定位畫面與整頁 | 路由 |
| 8.1、8.2 | 抽屜與連結 | 蓋滿、`useBackCloses` |
| 8.3、8.4 | 定位畫面與整頁 | 樣式 |

預覽初始資料對到任務的驗收 1、2、3（讓它們錄得到），不對到單一條文。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`contract.json` 各加各的情境） | 不用等 |
| #3061 | 不是，只是改同一個檔案（`contract.json` 各加各的情境） | 不用等 |
| #3068 | 不是，只是改同一個檔案（它在中欄掛 class、改有圖的段落、加自己的情境；這一筆在中欄畫定位畫面、改任務連結） | 不用等 |
