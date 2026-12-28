# 設計文件 — station-drawer-card

來源任務：#3061。

## Overview

產線圖的卡與抽屜的卡，改成從同一份「卡片資料」取內容。版面各畫各的。抽屜的卡照原稿 B+C 重做外框與版面，順序改照產線圖。再用型別與測試守著：產線圖的卡多了資訊而抽屜沒有，`npm test` 就紅。預覽補三組初始資料，讓每一種說明都走得到。

## Goals / Non-Goals

**Goals：**

- 抽屜的卡提供的資訊不少於產線圖的卡。
- 說明那幾行的字只寫一份。
- 以後產線圖的卡加資訊，漏掉抽屜會讓測試紅。

**Non-Goals：**

- 不改產線圖的卡的樣子與內容。
- 不改任務頁與待決定任務列表。它們自己的「等待」字樣照舊。
- 不加對 server 的請求，不改 server 組任務的程式。
- 不加按鈕。抽屜裡只有原本的「關閉」。

## Boundary Commitments

| # | Boundary | 做什麼 | 深度 |
|---|---|---|---|
| 1 | 抽屜情境的初始資料 | 補預覽造不出來的幾種卡，登記情境 | Summary Only |
| 2 | 兩張卡同一份資料 | 卡片資料、抽屜的新卡、順序、守著的測試 | Full Block |

順序是 1 再 2。Boundary 2 的驗證站要錄到 Boundary 1 的資料。

不把 Boundary 2 再拆成兩筆。共用的字要抽出來，兩張卡都用到，「不少於」的測試也要兩張卡都在才跑得起來。

## Architecture

```mermaid
flowchart LR
  A[已經讀到的任務與關聯] --> B[卡片資料]
  B --> C[產線圖的卡]
  B --> D[抽屜的卡]
  E[型別與測試] -.-> C
  E -.-> D
```

| 方塊 | 說明 |
|---|---|
| 已經讀到的任務與關聯 | `Task[]` 與 `RelationsState`。首頁與手機產線頁手上本來就有 |
| 卡片資料 | 新的純函式 `cardFacts`。一筆任務在卡上要講的每一件事，各一個欄位 |
| 產線圖的卡 | `MapCard`。版面不變，內容改從卡片資料拿 |
| 抽屜的卡 | `StationCard`。照原稿重做版面 |
| 型別與測試 | 卡片資料多一種，抽屜沒接就型別錯。見 Boundary 2 的「守著的三道」 |

## File Structure Plan

| 檔案 | Boundary | 改什麼 |
|---|---|---|
| `seed/issues/9880.json` | 1 | 新增。子任務只開了一部分的主任務 |
| `seed/issues/9881.json` | 1 | 新增。`9880` 的子任務 |
| `seed/issues/9882.json` | 1 | 新增。`9880` 的子任務 |
| `seed/issues/9883.json` | 1 | 新增。子任務都關了、在等合併的主任務 |
| `seed/issues/9884.json` | 1 | 新增。`9883` 的子任務，已關掉 |
| `seed/issues/9885.json` | 1 | 新增。有四筆開著的子任務的主任務 |
| `seed/issues/9886.json` | 1 | 新增。`9885` 的子任務 |
| `seed/issues/9887.json` | 1 | 新增。`9885` 的子任務 |
| `seed/issues/9888.json` | 1 | 新增。`9885` 的子任務 |
| `seed/issues/9889.json` | 1 | 新增。`9885` 的子任務 |
| `seed/pulls/9890.json` | 1 | 新增。分支 `task/9884`，還開著 |
| `seed/specs/drawer-spawning/spec.json` | 1 | 新增。`issue` 9880，`phase` 是 `implementing` |
| `seed/specs/drawer-spawning/tasks.md` | 1 | 新增。五個頂層項目 |
| `seed/specs/drawer-merging/spec.json` | 1 | 新增。`issue` 9883，`phase` 是 `implementing` |
| `seed/specs/drawer-merging/tasks.md` | 1 | 新增。一個頂層項目 |
| `seed/specs/drawer-children/spec.json` | 1 | 新增。`issue` 9885，`phase` 是 `implementing` |
| `seed/specs/drawer-children/tasks.md` | 1 | 新增。四個頂層項目 |
| `.factory/contract.json` | 1 | 改 `preview.scenarios`，加一條 |
| `src/web/map/cardFacts.ts` | 2 | 新增。卡片資料 |
| `src/web/map/cardFacts.test.ts` | 2 | 新增 |
| `src/web/map/cardParity.test.tsx` | 2 | 新增。守著兩張卡 |
| `src/web/map/MapCard.tsx` | 2 | 內容改從卡片資料拿，資訊元素掛 `data-fact` |
| `src/web/map/StationDrawer.tsx` | 2 | 抽屜的卡重做，清單照產線圖的順序 |
| `src/web/map/StationDrawer.test.tsx` | 2 | 照新版面改 |
| `src/web/map/PipelineMap.tsx` | 2 | 「自動」的算法改用共用的那一個 |
| `src/web/state/useHandlingCtx.ts` | 2 | 新增 `useAutoNumbers` |
| `src/shared/waiting-on.ts` | 2 | 等子任務帶全部子任務；匯出單筆關聯的讀取狀態 |
| `src/shared/waiting-on.test.ts` | 2 | 照新欄位改 |
| `src/web/Home.tsx` | 2 | 傳給抽屜的參數 |
| `src/web/mobile/MobileLine.tsx` | 2 | 傳給抽屜的參數 |
| `src/web/styles.css` | 2 | 抽屜卡片的外框、第一行、說明 |
| `src/web/home-subtask.test.tsx` | 2 | 抽屜不再寫「of #N」 |
| `src/web/ship-screens.test.tsx` | 2 | 上線沒成功改寫在「原因」 |
| `src/web/mobile/MobileLineDrawer.test.tsx` | 2 | 手機抽屜的卡與連結 |
| `CONTEXT.md` | 2 | 「子任務的 of #N」加一句抽屜的寫法 |

`seed/` 的編號是寫這份文件時沒人用的。實作時被用掉了就換沒用過的，`.factory/contract.json` 那一條跟著改。

## Components & Interfaces

### Boundary 1：抽屜情境的初始資料（Summary Only）

查過現有的初始資料，大部分的說明都造得出來。缺三種：

| 缺的 | 為什麼現在造不出來 | 加什麼 |
|---|---|---|
| 「規格站補開子任務 2/5」 | 現有的主任務，掛上的子任務都跟 `tasks.md` 的項目一樣多 | `9880`：五個項目，只掛兩筆 |
| 「子任務都關了，等合併」 | 沒有一筆關掉的子任務還帶著開著的 PR | `9883`：子任務 `9884` 已關，它的 PR 開著 |
| 超過三筆開著的子任務 | 進實作中的主任務最多三筆開著 | `9885`：四筆開著，狀態各不同 |

做法照 `seed/specs/parent-demo/` 與 `seed/issues/811.json`。只加資料，不改預覽專用的程式。

`preview.scenarios` 加一條「站的抽屜：每一種說明」，`from` 是 `specs/station-drawer-card/`。`how` 照下表寫：

| 要看的 | 開哪一站、看哪一筆 |
|---|---|
| 原因、自動 | 「審查關卡」看 #109。停下來的另一種看「實作」的 #9200 |
| 規格 | 「規格」看 #1303 |
| 來源：分辨站、待開工、不明 | 「待裁決」看 #263、#262、#310 |
| 等待：五個擋住者 | 「實作」看 #9714 |
| 主任務掛的擋住者 | 「實作」看 #302 |
| 等待：補開子任務 | 「規格」看 #9880 |
| 等待：等合併 | 「規格」看 #9883 |
| 等待子任務、子任務筆數 | 「規格」看 #9885 與 #811 |
| 主任務 | 「實作」看 #812 |
| 關聯：讀取失敗 | 網址加 `?seed-fail=relations` |
| 關聯：占位塊 | 網址加 `?seed-relations-slow=4000` |
| 合併中 | 「驗證」看 #108 |
| 確認是否在合併中 | 網址在 `#` 前面加 `?seed-queue-slow=30000&seed-poll-ms=60000`，開「驗證關卡」 |
| 異常的「待決定」 | 「異常」看 #260 |

#108、#109、#260、#302、#9200 落在哪一站，是照標籤與組任務的規則推的。實作時在預覽開一次確認，不對就改 `how`。

### Boundary 2：兩張卡同一份資料（Full Block）

#### 卡片資料 `cardFacts`

純函式，放 `src/web/map/cardFacts.ts`。不讀時鐘、不發請求。

```ts
export type NoteKind =
  | "reason" | "stage" | "source" | "progress"
  | "blockers" | "children" | "relations" | "parent" | "subtasks";

export type CardFactKind =
  | NoteKind
  | "severity" | "state" | "age" | "auto" | "title" | "merging" | "checking";

export interface CardRef { number: number; state: BlockerState; title: string }

export function cardFacts(
  task: Task,
  ctx: {
    view: BlockView | undefined;
    relations: RelationsInput;
    auto: boolean;
    sub: SubtaskView;
    titles: TitleIndex;
  },
): CardFacts;
```

`CardFacts` 的欄位與來源：

| 欄位 | 從哪裡來 | 抽屜畫在哪 | 產線圖畫在哪 |
|---|---|---|---|
| 編號 | `Task.number` | 第一行 | 第一行 |
| 等級 | `Task.severity` | 第一行的文字標籤與色條 | 色條 |
| 狀態圖示 | `cardState(task, view)` | 第一行右邊與外框 | 左上角 |
| 上線的字 | `shipText(task.place)` | 第一行右邊或「原因」 | 圖示的字與第三行 |
| 等多久 | `Task.place.since`，加上外面給的 `now` | 待決定的第一行右邊 | 第一行 |
| 在不在異常框 | `Task.place.box` | 寫「待決定」 | 不寫等多久 |
| 自動 | `useAutoNumbers` 給的 `auto` | 等級後面 | 第一行 |
| 標題 | `SubtaskView.shown` 與 `.full` | 標題與提示 | 標題與提示 |
| 合併中 | `Task.pulls`（`isMerging`） | 標題下面 | 標題下面 |
| 確認是否在合併中 | `Task.queue_check`（`isQueueChecking`） | 標題下面 | 標題下面 |
| 原因 | `waitingLine(...)`，沒有就用上線的字；完整理由是 `waitingTitle(...)` | 「原因」 | 第三行 |
| 規格 | `Task.place.spec_stage`，只在規格框 | 「規格」 | 最下面一行 |
| 來源 | `sourceWord(task)`，只在待裁決框 | 「來源」 | 最下面一行 |
| 補開、等合併 | `BlockView` 的 `spawning`、`merging` | 「等待」 | 關聯那一行 |
| 擋住者 | `BlockView` 的 `waiting.blockers` | 「等待」，全部 | 「等待」，前三筆加「＋N」 |
| 等子任務 | `BlockView` 的 `children.all`（新欄位） | 「等待子任務」，全部 | 前三筆加「另 N 筆」 |
| 關聯 | `BlockView` 的 `unknown`、`pending`，或 `readRelations(task, relations)` | 「關聯」 | 關聯那一行，只看 `BlockView` |
| 主任務 | `Relations.parent`，標題查 `titles` | 「主任務」 | 「of #N」 |
| 子任務筆數 | `Relations.children` 的長度 | 「子任務」 | 不畫 |

規則：

- 固定的字只寫在這個檔。欄位名、「規格站補開子任務 N/M」、「子任務都關了，等合併」、「讀取失敗」、「主任務掛的」都在內。
- 產線圖要的整句與抽屜要的內容，從同一筆資料出。例：來源同時給「來源：分辨站」與「分辨站」。「來源不明」給抽屜的是「不明」。
- 規格那一行寫 `spec_stage` 原字：需求、設計、拆任務。

#### `src/shared/waiting-on.ts`

| 改什麼 | 說明 |
|---|---|
| `BlockView` 的 `children` 加 `all: ChildItem[]` | 全部還開著的子任務。`open` 與 `more` 照舊，任務頁不用改。狀態本來就全部算過，只是不再丟掉 |
| 匯出 `readRelations(task, relations)` | 回 `ok`、`failed`、`pending`。就是現在 `readMine` 的判法，不另寫一套 |

#### 「自動」

`PipelineMap` 現在自己算哪幾筆是自動。搬成 `useAutoNumbers(tasks, relations)`，放 `useHandlingCtx.ts`。產線圖與抽屜用同一個。要傳全部任務，因為要查主任務的模式。

#### 抽屜 `StationDrawer`

| 參數 | 改法 |
|---|---|
| `tasks` | 改傳全部任務。抽屜自己取這一站，並用 `orderInBox` 排 |
| `relations` | 新增。跟給 `PipelineMap` 的同一份 |
| `kinds` | 拿掉。抽屜用 `classifyQueued` 自己算 |

`Home` 與 `MobileLine` 只改這幾個參數。順序的邏輯因此只在一個地方。

#### 抽屜的卡 `StationCard`

結構由上到下：

| 元素 | 內容 |
|---|---|
| `div.station-card` | 外框。class 帶色條、`waiting`、`holding` |
| `a.sc-main` | 第一行、標題、「合併中」、「確認是否在合併中」。點了去這一筆 |
| `div.sc-notes` | 有說明才畫。一行一個 `div.sc-note`，左欄位名、右內容 |

第一行右邊：

| 情況 | 畫什麼 |
|---|---|
| 待決定，不在異常框 | 小圖示的人像，加 `ageOf` 的字。字照舊掛 `age-badge`，證據比對才會跳過它 |
| 待決定，在異常框 | 人像圖示加「待決定」 |
| 其他 | `StateIcon`，有上線的字就用上線的字 |

說明的順序固定：原因、規格、來源、等待、等待子任務、關聯、主任務、子任務。「原因」的字如果第一行右邊已經寫了（等上線、上線中），就不重寫一行。

整張可以點，同時又有別的連結，做法如下：

| 事 | 做法 |
|---|---|
| 點空白處去這一筆 | `a.sc-main` 用 `::after` 鋪滿整張卡。仍是原生連結，中鍵與 Ctrl 點照常 |
| 點別的任務 | 那個連結疊在鋪滿的那層上面 |
| 「主任務」那一行 | 只有編號是連結。標題是一般的字，點了去這一筆 |
| 狀態圖示加編號 | 整組是一個連結。圖示的狀態字停上去看得到 |
| 「原因」停上去看完整理由 | 有完整理由時，整行是一個指到這一筆的連結，帶 `title`，`tabIndex` 是 -1 |
| 鍵盤 | Tab 走得到卡本身與每一個別的任務。聚焦框畫在整張卡 |

別的任務的連結寫 `#/task/<編號>`。手機版的 `GithubLinks` 本來就把它改去手機任務頁，抽屜不用另外處理。上一頁回到同一站與同一個捲動位置，沿用 `useStationDrawer` 現有的做法。

外框的樣式，改現有的 `.station-card` 規則，不另寫第二份：

| 順序 | 規則 |
|---|---|
| 1 | 灰框，左邊 4px，顏色照等級 |
| 2 | `waiting`：上、右、下紫框，用 `--map-waiting-border` |
| 3 | `holding`：整圈虛線，左邊改回實線 |
| 4 | `bar-unrated`：左邊虛線。要排在 3 後面 |

說明區照原稿：分隔線 1px，欄位名欄寬 68px，字 12px。右欄用 `minmax(0, 1fr)`，擋住者可以換行。第一行可以換行。360 寬因此不會左右捲。顏色全部用現有變數，深色跟著換。

#### 守著的三道

| 道 | 做法 | 擋到什麼 |
|---|---|---|
| 型別 | 抽屜畫說明的表是 `Record<NoteKind, …>`。測試的情境表是 `Record<CardFactKind, …>`。`MapCard` 的每一個參數也要在測試裡列一次 | 多一種資料、多一個參數而沒接，`tsc` 就錯 |
| 畫出來的內容 | 每一個情境把兩張卡都畫出來。產線圖卡上的每一段字與提示都要在某個 `data-fact` 裡，它的種類抽屜那張也要有。說明的字與任務編號要對得上。家族按鈕與父、子、兄的標記除外 | 直接在產線圖卡上寫一段新字 |
| 原始碼 | 掃 `MapCard.tsx`：任務的欄位只能讀編號，其他經過 `cardFacts`、`useSubtask`、`taskHref` | 繞過卡片資料直接讀任務 |

`npm test` 先跑 `tsc --noEmit` 再跑 `vitest`，CI 紅了不能合併。

## Data Models

不改 `Task`、`Place`、`Relations`，server 不動。唯一的型別變動是 `BlockView` 的 `children` 多一個 `all`。`CardFacts` 只活在畫面上，不存。

## System Flows

```mermaid
sequenceDiagram
  participant O as 廠主
  participant M as 產線圖
  participant D as 抽屜
  participant T as 任務頁
  O->>M: 點一站
  M->>D: 任務與關聯
  O->>D: 點卡片上的編號
  D->>T: 開那一筆
  O->>T: 按上一頁
  T->>M: 回首頁
  M->>D: 同一站、同一個捲動位置
```

| 步 | 說明 |
|---|---|
| 任務與關聯 | 首頁已經讀到的。開抽屜不發請求 |
| 開那一筆 | 卡本身去這一筆，別的編號去那一筆。手機版去手機任務頁 |
| 同一站、同一個捲動位置 | 記在瀏覽紀錄上，現有做法 |

抽屜多算的東西（分類、順序、自動）只在抽屜開著、首頁重畫時算，用記憶體裡的資料。沒有新的計時器，沒有新的請求。

## Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 卡片資料每一欄 | `cardFacts.test.ts`，含關聯讀不到、主任務不在清單、超過三筆子任務 |
| 抽屜卡片的每一種第一行與說明 | `StationDrawer.test.tsx` |
| 順序 | 同一組任務，抽屜的順序等於 `orderInBox` |
| 不少於產線圖 | `cardParity.test.tsx` |
| 產線圖的卡沒變 | `MapCard.test.tsx`、`blocked.test.tsx`、`waiting-line.test.tsx` 原樣通過 |
| 外框與說明的樣式 | 讀 `styles.css` 比對規則與順序 |
| 手機連結與上一頁 | `MobileLineDrawer.test.tsx` |
| 不加請求 | `StationDrawer.test.tsx` 現有的「請求預算」，任務換成帶說明的 |
| 360 寬、深色、跟產線圖並排 | 驗證站。jsdom 量不到寬度 |

## Integration & Migration Notes

1. 先合併 Boundary 1。只有資料與情境。合併後預覽多九筆開著、一筆已關的範例任務。
2. 再合併 Boundary 2。

沒有資料要搬，沒有設定要改。出事就退回那一個 PR。

展示版的抽屜是同一個元件，跟著換。

## Open Questions / Risks

沒有要廠主回答的題目。下面是設計裡定的事，與要知道的限制。

| # | 事 | 說明 |
|---|---|---|
| 1 | 停在規格關卡的卡沒有「規格」那一行 | 需求寫「在規格框」才寫。產線圖在規格關卡也不寫。原稿假資料的 #3104 寫「技術設計」，實際寫產線圖的字「設計」 |
| 2 | 只要這一筆的關聯沒讀到，抽屜就寫「關聯」 | 產線圖只有排隊的任務寫。抽屜的「主任務」「子任務」靠關聯，不寫的話看起來像沒有 |
| 3 | 點擋住者的狀態圖示，也是去那一筆 | 圖示與編號是一組。原稿：「狀態圖示加編號，點得進去」 |
| 4 | 還沒分級又在等待中，兩張卡的左邊不一樣 | 抽屜照需求畫虛線色條。產線圖現在畫實線，這一筆不改它 |
| 5 | 守著的測試有一個漏洞 | 有人把新字塞進原本就有的 `data-fact` 元素裡，而且不經過卡片資料，測試抓不到。原始碼那一道讓它很難拿到任務的欄位 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。兩邊在 `preview.scenarios` 各加自己的一條 | 不用等 |
| #3068 | 不是，只是改同一個檔案。`preview.scenarios` 各加各的；`styles.css` 它改 `.three-col-mid .text`，這一筆改抽屜卡片；`seed/` 的編號也不重疊 | 不用等 |

## Requirements Traceability

| 驗收條件 | Boundary | 落在哪 |
|---|---|---|
| 1.1 | 2 | 抽屜的卡：色條 |
| 1.2 | 2 | 抽屜的卡：`bar-unrated` |
| 1.3 | 2 | 抽屜的卡：`waiting` |
| 1.4 | 2 | 抽屜的卡：`holding` |
| 1.5 | 2 | 抽屜的卡：灰框 |
| 2.1、2.2 | 2 | 第一行左邊；`useAutoNumbers` |
| 2.3、2.4、2.5、2.6 | 2 | 第一行右邊 |
| 2.7、2.8 | 2 | `a.sc-main` |
| 2.9、2.10 | 2 | 抽屜的卡；`SubtaskView` |
| 3.1、3.2 | 2 | `div.sc-notes` |
| 3.3、3.4 | 2 | 「原因」 |
| 3.5、3.6 | 2 | `cardFacts` 的規格與來源 |
| 3.7、3.8 | 2 | `cardFacts` 的補開與等合併 |
| 3.9、3.10 | 2 | `cardFacts` 的關聯；`readRelations` |
| 3.11 | 2 | 說明的順序 |
| 4.1、4.4 | 2 | 擋住者的連結 |
| 4.2、4.5 | 2 | 鋪滿的連結與上面的連結 |
| 4.3 | 2 | `children.all` |
| 4.6、4.7、4.8 | 2 | `cardFacts` 的主任務與子任務筆數 |
| 4.9 | 2 | `useStationDrawer` 現有做法，補測試 |
| 5.1、5.2 | 2 | 守著的三道 |
| 5.3 | 2 | `cardFacts` |
| 5.4 | 2 | `MapCard` 版面不變，現有測試原樣通過 |
| 6.1 | 2 | `StationDrawer` 的 `orderInBox` |
| 7.1 | 2 | `MobileLine` 用同一個抽屜 |
| 7.2、7.3 | 2 | 樣式 |
| 7.4 | 2 | 抽屜的卡只有連結 |
| 7.5、7.6 | 2 | 只用前端已有的資料 |
| 7.7 | 1、2 | 兩筆都跑四個指令 |
| 8.1 | 1 | 初始資料與 `preview.scenarios` |
| 8.2 | 2 | 驗證站的證據項目 |
