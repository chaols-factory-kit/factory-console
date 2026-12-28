# 設計文件 — task-split-order

## Overview

拆單改成畫 `tasks.md` 全文。拆單與子任務共用一個分批圖元件。「對應需求」那一行改成連結，點了在原地換到需求、標亮、可以回來。

只改前端與初始資料。不加路由，不加請求，不改 server。

## Goals / Non-Goals

**做：**

- 拆單全文、目錄、選字加標註
- 拆單與子任務的分批圖
- 「對應需求」連結、標亮、回到拆單
- 手機與深色
- 預覽的初始資料

**不做：**

- 更新日誌裡的拆單列表。`TasksList` 與 `parseTasks` 的行為照舊
- `tasks.md` 的寫法。那是腳手架 #349
- 新的 API。需要的資料前端手上都有
- 分批圖畫連線。原稿是分批，不是流程圖

## Boundary Commitments

| Boundary | 名稱 | 做什麼 | 深度 | 先等 |
|---|---|---|---|---|
| B1 | 預覽內容 | 初始資料與預覽情境 | Summary Only | 無 |
| B2 | 子任務分批圖 | 分批算法、分批圖元件、換掉子任務清單 | Full Block | B1 |
| B3 | 拆單全文 | 全文、目錄、標註、舊的輪次、手機核准頁 | Summary Only | B1 |
| B4 | 拆單分批圖 | 從哪裡讀順序，把圖放進拆單 | Full Block | B2、B3 |
| B5 | 對應需求 | 連結、換過去、標亮、回來 | Full Block | B3 |

## Architecture

```mermaid
flowchart TD
  A[初始讀取與輪詢] --> B[任務與關係]
  C[規格檔案] --> D[TasksDoc]
  C --> E[需求全文]
  B --> F[子任務清單]
  B --> D
  F --> G[WaveGraph]
  D --> G
  D --> H[reqJump]
  H --> E
```

| 零件 | 做什麼 |
|---|---|
| 任務與關係 | 現有的 `tasks` 與 `RelationsState`。第一次讀取含已關任務的關係，輪詢只換開著的，已關的留在手上 |
| `WaveGraph` | 只畫圖。不讀資料，不發請求 |
| `TasksDoc` | 拆單的內容。上面是分批圖，下面是全文 |
| `reqJump` | 記住「從哪一項點過來」。只活在記憶體 |

## File Structure Plan

| 檔案 | Boundary | 做什麼 |
|---|---|---|
| `seed/issues/9901.json`、`seed/issues/9902.json`、`seed/issues/9910.json`、`seed/issues/9911.json`、`seed/issues/9912.json`、`seed/issues/9913.json`、`seed/issues/9914.json`、`seed/issues/9915.json`、`seed/issues/9916.json`、`seed/issues/9917.json`、`seed/issues/9920.json`、`seed/issues/9921.json`、`seed/issues/9922.json`、`seed/issues/9930.json`、`seed/issues/9931.json` | B1 | 新增任務 |
| `seed/specs/split-wait/`、`seed/specs/split-plain/`、`seed/specs/split-open/`、`seed/specs/split-unreadable/`、`seed/specs/split-single/` | B1 | 新增規格 |
| `seed/spec-versions/split-wait/` | B1 | 新增拆單退回過一次的歷史 |
| `.factory/contract.json` | B1 | 登記 `preview.scenarios` |
| `scripts/seed-verify.mjs` | B1 | 檢查新的初始資料還在 |
| `src/web/task/waves/waves.ts` | B2 | 新增：分批算法 |
| `src/web/task/waves/subtaskWaves.ts` | B2 | 新增：子任務那一邊的資料 |
| `src/web/task/waves/WaveGraph.tsx`、`src/web/task/waves/WaveGraph.module.css` | B2 | 新增：分批圖 |
| `src/web/task/SubtaskList.tsx` | B2 | 圖取代清單，清單留作退路 |
| `src/web/docs/TasksDoc.tsx` | B3、B4、B5 | B3 新增，B4 加圖，B5 加連結 |
| `src/web/docs/remarkTasksDoc.ts` | B3、B5 | B3 新增，B5 加連結 |
| `src/web/docs/titles.ts` | B3 | 拆單的目錄、「要等」 |
| `src/web/Text.tsx` | B3 | 新的 `tasksDoc` 選項 |
| `src/web/article-annotate/AnnotatableText.tsx` | B3 | 把 `tasksDoc` 傳下去 |
| `src/web/article-annotate/locate.ts` | B3 | 標註的位置寫到項目 |
| `src/web/docs/SpecDocs.tsx` | B3、B5 | 拆單目錄、需求外面包標亮 |
| `src/web/task/ReadingToc.tsx` | B3 | `TOC_STEPS` 加 `spec-tasks` |
| `src/web/task/stations/Spec.tsx` | B3、B4、B5 | 換用 `TasksDoc`，打開要看的那一步 |
| `src/web/mobile/MobileSpec.tsx` | B3、B4、B5 | 手機核准頁 |
| `src/web/task/stations/taskRows.ts`、`src/web/task/stations/taskRows.test.ts` | B3 | 刪掉，沒有人用了 |
| `src/web/task/gatePanels.test.tsx`、`src/web/task/stations/Spec.test.tsx` | B3 | 舊清單的斷言改掉 |
| `src/web/task/waves/tasksWaves.ts` | B4 | 新增：拆單那一邊的資料 |
| `src/web/task/TaskPage.tsx` | B4、B5 | 傳 `relations` 給規格站，接 `reqJump` |
| `src/web/docs/reqJump.ts` | B5 | 新增：跳過去與回來的狀態 |
| `src/web/docs/ReqHits.tsx`、`src/web/docs/ReqHits.module.css` | B5 | 新增：標亮與最上面那一行 |
| `src/web/docs/remarkSpecDisplay.ts` | B5 | 驗收條件帶 `data-req` |

測試檔放在被測檔旁邊。

## Components & Interfaces

### B1 預覽內容（Summary Only）

新增五組任務與規格。全部是合成的。

| 規格 | 任務 | 長什麼樣 | 給誰錄 |
|---|---|---|---|
| `split-wait` | #9901 | 拆任務那一道等核准。四個頂層項目，每個有 `_Depends:`：兩筆並排、有先後、一筆等 `#9917`。第一項前有表格，最後一項後有一節。一行「對應需求」有 9 條，一行夾一條找不到的，一行全部找不到。需求夠長，要捲。歷史裡拆單退回過一次 | 全文、核准前的圖、舊的輪次、對應需求 |
| `split-plain` | #9902 | 同上，沒有 `_Depends:`，有一句順序說明 | 沒有固定格式 |
| `split-open` | #9910，子任務 #9911 到 #9916，外面的 #9917 | 照 #2806：三批。#9911 到 #9913 已關，#9914 在跑，#9915 等廠主，#9916 等 #9914、#9915、#9917 | 並排、先後、四種外框、核准後的圖 |
| `split-unreadable` | #9920，子任務 #9921、#9922 | #9922 帶 `relations_fail` | 關係讀不到 |
| `split-single` | #9930，子任務 #9931 | 只有一筆 | 不畫圖 |

子任務的標題寫 `<feature> 子任務 K：<名稱>`，前面不加「範例：」。前面有字就認不出 K。

五組都登記進 `preview.scenarios`，`from` 是 `specs/task-split-order/`。情境名稱見第 9 節。

### B2 子任務分批圖（Full Block）

**分批算法** `waves.ts`：

```ts
export interface WaveNode {
  key: string;            // 穩定的鍵：任務編號或項目編號
  order: number | null;   // K。沒有是 null
  name: string;
  after: string[];        // 同一個主任務裡要等的 key
  external: number[];     // 別的功能的任務編號
}
export type Waves =
  | { kind: "waves"; waves: { n: number; nodes: (WaveNode & { wait: string })[] }[] }
  | { kind: "cycle" };
export function buildWaves(nodes: WaveNode[]): Waves;
```

| 邊界條件 | 結果 |
|---|---|
| `after` 是空的 | 第 1 批，只有 `external` 也一樣 |
| `after` 不是空的 | 那幾筆裡最大的批次加 1 |
| 互相等、自己等自己 | `cycle` |
| 同一批的順序 | `order` 由小到大，`null` 在最後，再依 `key` |
| `wait` 的字 | 「等 2、3、#2897」。同一個主任務的寫 `order`，沒有 `order` 寫 `#編號`。什麼都不等是空字串 |

**圖** `WaveGraph`：

```ts
export function WaveGraph(props: {
  waves: Extract<Waves, { kind: "waves" }>["waves"];
  extra?: (key: string) => { line: string; tone: "shipped" | "running" | "waiting" | "blocked" | "plain"; href: string };
}): ReactNode;
```

- 標題「先後順序」。一批一列，左邊「第 N 批」。兩筆以上多寫「可以同時做」。
- 框裡第一行是「K. 名稱」，`order` 是 `null` 就只寫名稱。名稱裡的反引號與 `**` 拿掉。
- 沒有 `extra`：框是純文字，不能點。
- 有 `extra`：整個框是一個連結，多一行 `line`，再一行 `wait`。
- 手機用 `useIsMobile()`：批次字在上，框一個一列。
- 框 `min-width: 0`，長字可以在任何地方斷。

| `tone` | 外框 | 什麼時候 |
|---|---|---|
| `shipped` | 主題的 green | `where.kind` 是 `shipped` |
| `running` | 主題的 blue | `status` 是 `running` |
| `waiting` | 主題的 violet | `status` 是 `waiting` |
| `blocked` | 虛線 | `where.kind` 是 `waiting-prev` |
| `plain` | 一般外框 | 其他 |

顏色用色階變數，不寫色碼。亮色與深色各挑一階。

**子任務這一邊** `subtaskWaves.ts`：輸入是 `subtaskRows()` 的結果與 `RelationsState`，輸出是圖，或「畫清單，外加一句話」。照順序判，先中先贏：

| 情況 | 畫什麼 |
|---|---|
| `subtaskRows` 不是 `rows` | 照現在：還在讀、讀取失敗、還沒有子任務 |
| 只有一筆 | 清單 |
| 任何一筆子任務的關係是 `loading` | 清單，不寫字 |
| 任何一筆子任務的關係不是 `ok` | 清單，加「讀不到子任務的先後關係」 |
| `buildWaves` 回 `cycle` | 清單，加「有幾筆互相等，排不出先後順序」 |
| 其他 | 圖。「已上線 N／M」照舊在標題旁 |

- 關係用 `relationOf(relations, n)` 取。
- 一筆要等的是 `blocked_by` 加 `blocked_by_unlisted`。在子任務名單裡的進 `after`，其他進 `external`。已關的照算。
- 框的連結：電腦 `#/task/<編號>`，手機 `#/m/task/<編號>`。抽屜裡現有的點擊委派接得到前者。
- 讀不到的那一筆任務（`missing`）也畫一框，寫「#N 讀不到」。

`SubtaskList` 的參數不變，所以電腦、手機、主任務的實作、審查、驗證三站一起換。

**框上每一個欄位從哪裡來：**

| 欄位 | 來源 |
|---|---|
| K、名稱 | `splitBlockTitle(task.title)`，經 `SubtaskRow.block`、`name` |
| 任務編號 | `SubtaskRow.number`，原本是 `Relations.children` |
| 在哪一站 | `SubtaskRow.where`，原本是 `task.place.box` 或 `task.line.current` |
| 狀態 | `SubtaskRow.status`，原本是 `task.place.state` |
| 上線到哪 | `where.ship`，原本是 `shipText(task.place)` |
| 幾分鐘前 | `sinceText(SubtaskRow.since, now)` |
| 等誰 | `Relations.blocked_by`、`blocked_by_unlisted` |
| 已上線 N／M | `SubtaskRows.shipped`、`total` |

第二行寫「#2835　實作，在跑　12 分鐘前」。`blocked` 的只寫編號，它的狀態字就是「等 …」那一行。

### B3 拆單全文（Summary Only）

`TasksDoc` 放在 `SpecDocs` 現有的 `tasksView` 插槽。它畫 `tasks.md` 全文。要核准時包 `AnnotatableText`，跟需求、設計同一條路。

```ts
export function TasksDoc(props: { feature: SpecFeature; annotate: boolean; mobile: boolean }): ReactNode;
```

`remarkTasksDoc` 只改語法樹，不改原文字串。行號因此不變，標註照舊對得到。它排在 `remarkSpecDisplay` 前面。

| 原文 | 畫成 |
|---|---|
| 第一行的 `#` 大標題 | 拿掉 |
| `- [ ] 1. 標題` | 二級標題「1. 標題」 |
| `- [ ] 1.1 標題` | 三級標題「1.1 標題」 |
| 項目底下的內容 | 照原樣接在標題後面。縮排、不縮排兩種寫法都要認 |
| 沒有編號的勾選項目 | 一般清單，沒有勾選方塊 |
| `_Requirements: 1.1, 2.3_` | 「對應需求：1.1、2.3」 |
| `_Boundary: …_` | 「屬於哪一部分：…」，照現在 |
| `_Depends: 1, 2_` | 「要等：1、2」 |
| `_Depends: none_` | 「要等：無」 |

其他事：

- 標題的 `data-src` 是項目那一行。`id` 由外掛算好交給 `Text`，標題裡有行內程式碼也對得到。
- 目錄：`titles.ts` 加 `tocOfTasks`，手機的「目錄」用它。電腦的浮動目錄讀畫面上的標題，只要把 `spec-tasks` 加進 `TOC_STEPS`。
- 標註卡片的位置文字，拆單的項目行當標題看。例如「拆單 › 1.2 補初始資料」。
- 舊的輪次：`annotate` 是 `false`，不傳任何跟圖、連結有關的東西。
- 更新日誌繼續用 `TasksList`。
- 原本每一列的「#N 開著」拿掉。進度在子任務看。

### B4 拆單分批圖（Full Block）

`TasksDoc` 多一個參數。不傳就不畫圖，舊的輪次就是不傳。

```ts
graph?: { tasks: Task[]; relations: RelationsState };
```

```ts
export type TasksGraph =
  | { kind: "waves"; waves: /* 同 buildWaves */ }
  | { kind: "none" }                  // 不畫，也不寫字
  | { kind: "note"; text: string };   // 不畫，寫一句
export function tasksGraph(input: {
  rows: TaskRow[];        // parseTasks(tasks.md)
  phase: string | null;   // spec.json 的 phase
  issue: number | null;
  tasks: Task[];
  relations: RelationsState;
}): TasksGraph;
```

照順序判：

| # | 情況 | 結果 |
|---|---|---|
| 1 | 頂層項目少於兩個 | `none` |
| 2 | 主任務的關係是 `loading` | `none` |
| 3 | 主任務的關係不是 `ok`，`phase` 是 `implementing` 或 `done` | `note`：讀不到 |
| 4 | 每一個頂層項目都對到子任務 | 走「讀 blocked-by」 |
| 5 | 沒對齊，有子任務編號在 `tasks` 裡找不到，`phase` 是 `implementing` 或 `done` | `note`：讀不到 |
| 6 | 其他 | 走「讀 `_Depends:`」 |

「對到」：子任務標題的 K 等於項目編號。K 用 `splitBlockTitle`。

**讀 blocked-by：** 任何一筆子任務的關係是 `loading` 回 `none`，不是 `ok` 回 `note`。邊的算法同 B2。節點的編號與名稱來自 `tasks.md`。主任務自己的 blocked-by 不畫進來。

**讀 `_Depends:`：**

- 一個頂層項目的範圍：它那一行到下一個頂層項目或下一個標題。子項目的行算在內。
- 格式只認 `_Depends: none_`，或用半形逗號分開的項目編號與 `#編號`。
- 任何一個頂層項目沒有認得的那一行：`none`。
- 指到不存在的項目編號，包括 `1.1` 這種子項目編號：`none`。
- 同一個範圍有兩行就合起來。

兩條路都交給 `buildWaves`。`cycle` 回 `note`：排不出來。兩句話的字同 B2。

圖畫在全文上面，沒有 `extra`，框不能點。圖不在標註的範圍裡。

`Spec` 現在只收主任務的 `relation`。`TaskPage` 要多傳 `relations`。`MobileSpec` 用它手上的 `closedRel.state`，`tasks` 還是 `null` 時不傳 `graph`。

**框上每一個欄位從哪裡來：**

| 欄位 | 來源 |
|---|---|
| 編號、名稱 | `parseTasks()` 的 `TaskRow.id`、`title` |
| 等誰（核准前） | `TaskRow.notes` 與 `children[].notes` 裡的 `_Depends:` 行 |
| 等誰（開了之後） | `Relations.blocked_by`、`blocked_by_unlisted` |
| 哪幾筆是子任務 | `relations` 裡主任務的 `children`，主任務是 `feature.issue` |
| 子任務的 K | `tasks` 裡那一筆的 `title` |
| `phase` | `feature.spec_json.content` 解析出來的 `phase`。解析不了是 `null` |

### B5 對應需求（Full Block）

**連結。** `remarkTasksDoc` 加選項。開了之後，`_Requirements:_` 那一行整行是一個連結。

```ts
links?: { href: string };   // 電腦 #/task/<n>/spec/requirements，手機 #/m/spec/<name>
```

- 條號用 `數字.數字` 抓，去掉重複，照原順序。一條都沒有就是一般文字。
- 連結帶 `data-req-ids`、`data-req-from`、`data-req-line`。`from` 是包住它的那一項的「編號 名稱」。
- 點了之後 `TasksDoc` 擋掉預設行為，呼叫 `open`。已經被別人擋掉的點擊不理，例如手機選句中。
- 有修飾鍵的點擊放行，開 `href`。
- 沒有來源任務的規格，以及舊的輪次，不開這個選項。

**狀態。** `reqJump.ts`：

```ts
export interface ReqJump { from: string; ids: string[]; line: number; top: number }  // top 是點的那一刻連結離視窗上緣多遠
export interface ReqJumpState {
  active: ReqJump | null;    // 正在看需求
  restore: ReqJump | null;   // 剛回來，拆單要捲回去
  open(j: ReqJump): void;
  back(): void;              // 按「回到拆單」：active 搬到 restore
  drop(): void;              // 換到別的地方：兩個都清掉
  restored(): void;
}
export function useReqJumpState(): ReqJumpState;
export const ReqJumpContext: Context<ReqJumpState | null>;
```

`useReqJumpState` 用現成的 `useBackCloses(active !== null, back, true)`。開的時候多記一筆瀏覽紀錄，網址不變。上一頁就是 `back`。電腦整頁、抽屜、手機走同一條。

**誰接：**

| 哪裡 | `active` 不是 `null` 時 | 換走時 |
|---|---|---|
| `TaskPage` | `selected` 改成 `spec-requirements`。網址不動 | 點左欄、按跟隨：`drop()` 之後照原本走 |
| `MobileSpec` | 分頁改成需求 | 點分頁、按「看這一道的全文」：`drop()` |
| `Spec` | 用 `Stepper` 的 `reveal` 打開最後一輪的需求那一步 | `restore` 不是 `null` 時，打開最後一輪的拆單那一步 |

`restored()` 之後 `reveal` 變回 `null`，打開過的步驟照樣開著。

換任務時整頁重掛，狀態跟著丟。重新整理回到拆單。上一頁回來之後再按下一頁，不重新標亮。

**捲回去。** `TasksDoc` 畫好後，找 `data-req-line` 相同的連結，把它捲到 `top` 那個高度。捲的是包住它、真的會捲的那一層，沒有就是整頁。排在下一個畫格，蓋過瀏覽器自己的還原。記連結的位置而不記捲軸的數字，上面的步驟收合了也對得到。

**標亮。** `remarkSpecDisplay` 給每一條驗收條件加 `data-req="2.7"`。`ReqHits` 包在需求全文外面，只包最後一輪。

```ts
export function ReqHits(props: { jump: ReqJump; content: string; onBack(): void; children: ReactNode }): ReactNode;
```

- `ids` 裡找得到 `data-req` 的，那個 `li` 加 `data-req-hit`。
- 先清掉舊的再加。`content` 或 `ids` 變了重做一次。
- 加完捲到 `ids` 裡第一條找得到的。要扣掉固定那一行與頂端列的高度。
- 最上面固定一行：「「1.2 補初始資料」對應的 9 條」與「回到拆單」。條數是列出的條數。
- 有找不到的，同一行下面寫「找不到：3.9、3.10」。
- 一條都找不到：不標，捲到最上面那一行。
- 底色用 yellow 色階。深色另挑一階，字要看得清楚。樣式寫在 `ReqHits.module.css`。

**畫面上的欄位從哪裡來：**

| 欄位 | 來源 |
|---|---|
| 從哪一項來 | `ReqJump.from`，外掛從語法樹取 |
| 幾條 | `ReqJump.ids.length` |
| 找不到哪幾條 | `ids` 減掉畫面上有的 `data-req` |
| 回到拆單 | `back()` |

抽屜裡沒有另外的做法。同一個 `TaskPage`，同一個狀態。

## Data Models

不加、不改 `src/shared/model.ts`。不改 `spec.json`。

| 型別 | 在哪 | 存多久 |
|---|---|---|
| `WaveNode`、`Waves` | `waves.ts` | 每次畫面重算 |
| `TasksGraph` | `tasksWaves.ts` | 同上 |
| `ReqJump` | `reqJump.ts` | 記憶體。重新整理就沒了 |

`_Depends:` 是 `tasks.md` 的新寫法。舊的規格沒有，核准前就沒有圖。

## System Flows

拆單的圖讀哪裡：

```mermaid
flowchart TD
  A{子任務開齊了} -->|是| B{關係讀得到}
  A -->|否| C{每一項都有 Depends}
  B -->|是| W[畫圖]
  B -->|否| N[寫明讀不到]
  C -->|是| W
  C -->|否| Z[不畫]
```

| 框 | 意思 |
|---|---|
| 子任務開齊了 | 每一個頂層項目都對到一筆子任務 |
| 每一項都有 Depends | 認得的格式，而且指到的項目都存在 |

點「對應需求」再回來：

```mermaid
sequenceDiagram
  participant O as 廠主
  participant T as TasksDoc
  participant J as reqJump
  participant R as ReqHits
  O->>T: 點那一行
  T->>J: open
  J->>J: 多記一筆瀏覽紀錄
  J->>R: 換到需求
  R->>O: 標亮並捲過去
  O->>J: 上一頁或回到拆單
  J->>T: restore
  T->>O: 捲回原本的位置
```

| 名字 | 是什麼 |
|---|---|
| `TasksDoc` | 拆單 |
| `reqJump` | 跳過去與回來的狀態 |
| `ReqHits` | 需求外面那一層 |

## Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 分批 | `buildWaves` 的表列邊界，加 #2806 的形狀 |
| 子任務 | B2 的六種情況各一條。四種外框用 `data-tone` 找 |
| 全文 | 用一份像 #3068 的 `tasks.md`：沒有 checkbox，前後的節都在，標題層級對，行號沒跑掉。縮排與不縮排各一份 |
| 標註 | 選標題與內文各一次，`quote` 是原文那一行 |
| 拆單的圖 | B4 那張表一列一條。`_Depends:` 的壞格式各一條 |
| 跳轉 | 點、上一頁、按鈕、換走四條。找不到一部分、全部找不到。`Stepper` 那一步有打開 |
| 手機 | `MobileSpec` 與 `MobileStepper` 各跑一次。`testViewport` 設窄 |

**請求預算。** B2 與 B4 各加一條：畫出有已關子任務的圖，時鐘走 60 秒，`fetch` 是 0 次。現有的 `parentStations.budget.test.tsx` 照樣要過。

jsdom 量不到高度與捲動。捲動、360 寬、深色由驗證站看。

預覽情境（B1 登記）：

| 情境名稱 | 開哪裡 |
|---|---|
| 拆單：有 `_Depends:` | `#/task/9901/spec/tasks`，手機 `#/m/spec/split-wait` |
| 拆單：沒有固定格式 | `#/task/9902/spec/tasks` |
| 拆單：舊的輪次 | `#/task/9901/spec/tasks`，展開第 1 輪 |
| 子任務：並排與先後 | `#/task/9910/subtasks`、`#/task/9910/spec/tasks`，手機 `#/m/task/9910` |
| 子任務：關係讀不到 | `#/task/9920/subtasks`、`#/task/9920/spec/tasks` |
| 子任務：只有一筆 | `#/task/9930/subtasks` |
| 對應需求 | `#/task/9901/spec/tasks` 點三行，手機 `#/m/spec/split-wait` |

## Integration & Migration Notes

```mermaid
flowchart LR
  B1 --> B2
  B1 --> B3
  B2 --> B4
  B3 --> B4
  B3 --> B5
```

| 代號 | 名稱 |
|---|---|
| B1 | 預覽內容 |
| B2 | 子任務分批圖 |
| B3 | 拆單全文 |
| B4 | 拆單分批圖 |
| B5 | 對應需求 |

- 每一筆合併後 CI 都要綠。B3 合併後拆單有全文，還沒有圖與連結，這樣可以上線。
- B4 與 B5 改到同幾個檔案。後合併的那一筆自己併。
- 沒有資料要搬。
- B1 加任務會動到首頁與已完成頁的筆數。`npm run seed:verify` 與全部測試要一起過。

## Open Questions / Risks

| 事情 | 影響 | 怎麼辦 |
|---|---|---|
| 腳手架 #349 最後的格式這一輪沒有查到 | 格式不同的話，核准前不畫圖，其他照常 | 照需求寫的 `_Depends:`。B4 開工時確認，不同就只改解析那一支 |
| `useBackCloses` 原本只給蓋滿畫面的視窗用 | 電腦版是第一次用在換內容 | 測試蓋四條路。驗證站實際按上一頁 |
| 一筆子任務在兩次輪詢之間開了又關 | 手上沒有它的關係，停在清單，重新整理就好 | 接受。不為它多發請求 |
| 分批圖的標題會進浮動目錄 | 目錄多一條「先後順序」 | 接受。原稿那是一個標題 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。`contract.json` 的情境名稱不同 | 不用等 |
| #3061 | 不是，只是改同一個檔案。`contract.json` 的情境名稱不同 | 不用等 |
| #3068 | 不是，只是改同一個檔案。它加圖片段落的屬性、卡片位置、中間欄的 class | 不用等 |
| #3072 | 不是，只是改同一個檔案。它改送出成功之後的重讀 | 不用等 |
| #3079 | 不是，只是改同一個檔案。它停在某一輪的某個動作，用網址帶位置。這一筆標亮驗收條件，不加網址 | 不用等 |

後做的那一筆照需求「相關的任務」那張表再看一次畫面。

## Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5、1.6 | B3 |
| 1.7、1.8、1.9 | B3 |
| 2.1 | B2（子任務）、B4（拆單） |
| 2.2、2.3、2.4、2.5、2.6、2.7、2.8 | B2 |
| 2.9、2.10 | B2（子任務）、B4（拆單） |
| 2.11 | B4 |
| 3.1、3.2、3.3、3.4、3.7 | B4 |
| 3.5、3.6 | B3 |
| 4.1、4.2、4.3、4.4、4.5、4.6、4.7、4.8、4.9、4.10 | B2 |
| 5.1、5.2、5.3、5.4、5.5、5.6、5.7 | B5 |
| 6.1、6.2、6.3、6.4、6.5 | B5 |
| 7.1 | B2、B3、B4、B5 |
| 7.2 | B2、B3、B5 |
| 7.3、7.4 | B2 |
| 7.5 | B5 |
| 範圍界定「預覽的初始資料」 | B1 |
