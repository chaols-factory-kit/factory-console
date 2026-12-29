# 設計文件 — outer-loop-page

## 1. Overview

控制台加一頁「工廠外迴圈」。廠主在上面啟動、看六站、決定建議。

核准這一道，等於同意下面這幾件。

- 控制台讀派工寫的外迴圈狀態檔（`.factory/outer/`）與 GitHub。它不自己存狀態。
- 啟動與決定只落成 GitHub 事件。改檔案與合併都由派工做。
- 外迴圈任務只在「要你決定」時出現在任務清單。其他時候只在這一頁看得到。

派工現在交出的資料，撐不起需求與原稿的每一處。有 8 處照現在做得到的寫，題目在任務 #3081 的「要廠主決定」。下面每一處標「問題 N」。

## 2. Goals / Non-Goals

**做：**

- 「工廠外迴圈」頁，電腦與手機。
- 啟動、核准、不改、退回、改的不一樣時的三個選擇。
- 來源清單與「看紀錄」。
- 待決定的卡、選單與更多頁的入口、紀錄頁的路徑。
- 預覽資料與情境。
- `SPEC.md`「不做的事」那一條改寫。

**不做：**

- 不改派工、不改 `fac-outer` 與 `fac-outer-apply`。那是腳手架的事。
- 不替腳手架補資料。畫面不假設之後會有。
- 不做升級（#3082）。
- 不加「收掉這一次」之類原稿沒有的按鈕。
- 不另算一套問題的挑法與排法。

## 3. Boundary Commitments

| Boundary | 做什麼 | 深度 | 等誰 |
|---|---|---|---|
| 讀取與預覽資料 | 讀狀態檔，組成一份畫面資料。預覽能造出每一種狀態 | Full Block | 無 |
| 外迴圈頁 | 路由、六站、各站內容、各種狀態畫面、以前改過的 | Summary Only | 讀取與預覽資料 |
| 任務清單與卡片 | 外迴圈任務不走產線，待決定有卡 | Full Block | 外迴圈頁 |
| 送出動作 | 啟動與決定的伺服器端 | Full Block | 讀取與預覽資料 |
| 決定與選擇 | 建議卡、改的不一樣的卡 | Summary Only | 外迴圈頁、送出動作 |
| 來源與看紀錄 | 查來源、來源清單、抽屜開著時頁面讓開 | Full Block | 外迴圈頁、決定與選擇 |
| 入口與紀錄頁 | 選單、更多頁、紀錄頁路徑、拿掉更新日誌的入口 | Summary Only | 外迴圈頁、送出動作 |

順序照「等誰」那一欄。「任務清單與卡片」排在頁面後面，因為卡片要有地方可以開。

## 4. Architecture

```mermaid
flowchart LR
  D[D] --> S[S]
  D --> G[G]
  S --> R[R]
  G --> R
  R --> W[W]
  W --> P[P]
  P --> G
  G --> D
```

| 代號 | 是什麼 |
|---|---|
| D | 派工（現有，不改） |
| S | 本機的外迴圈狀態檔 |
| G | GitHub：`fac-outer` 任務與它的標籤、留言、PR |
| R | 控制台伺服器的外迴圈讀取 |
| W | 網頁的外迴圈頁 |
| P | 控制台伺服器的外迴圈動作 |

幾個做法：

| 做法 | 理由 | 沒選的做法 |
|---|---|---|
| 畫面資料由一個純函式組成，伺服器與任務清單共用 | 兩邊判「要不要你決定」不會不一樣 | 各判各的 |
| 狀態檔當成本機的工廠檔案讀，跟動作紀錄一樣 | 找到的問題與原因只在這裡。不變量 4 的「從 GitHub 與 repo 讀」在本機工廠成立 | 從任務內文解析：內文沒有原因與來源 |
| 來源另開一支路由，點開才查 | 輪詢那一支不讀執行紀錄 | 一次全查：每 10 秒讀一堆大檔 |
| 外迴圈任務給一個自己的 `Box` 值「工廠外迴圈」 | 產線圖自然沒有它。型別會逼每個用到的地方處理 | 沿用「待裁決」：會出現回答與退回按鈕 |

## 5. File Structure Plan

| 檔案 | 做什麼 | Boundary |
|---|---|---|
| `src/shared/outer-loop.ts`（新） | 型別、組畫面資料、判要不要決定 | 讀取與預覽資料 |
| `src/server/outer/state.ts`（新） | 讀狀態檔 | 讀取與預覽資料 |
| `src/server/routes/outer.ts`（新） | `GET /api/outer-loop` 與來源路由 | 讀取與預覽資料、來源與看紀錄 |
| `src/server/app.ts` | 掛路由、POST 清單加三條 | 讀取與預覽資料、送出動作 |
| `src/server/main.ts` | 給狀態檔目錄。預覽模式指到 `seed/outer/` | 讀取與預覽資料 |
| `src/server/scoped-app.ts` | 預覽 `?seed-outer=` 一種一個 app | 讀取與預覽資料 |
| `src/server/source/seed-outer.ts`（新） | 把那一種的任務加進預覽清單 | 讀取與預覽資料 |
| `src/web/seedTasks.ts` | 把 `seed-outer` 帶到每個 `/api/` 請求 | 讀取與預覽資料 |
| `seed/outer/`（新） | 每一種狀態一個資料夾 | 讀取與預覽資料 |
| `.factory/scenarios/3081-outer-loop-states.json`（新） | 登記情境「外迴圈頁：各種狀態」 | 讀取與預覽資料 |
| `.factory/scenarios/3081-outer-loop-decide.json`（新） | 登記情境「外迴圈頁：決定」 | 決定與選擇 |
| `.factory/scenarios/3081-outer-loop-sources.json`（新） | 登記情境「外迴圈頁：看紀錄」 | 來源與看紀錄 |
| `docs/tech-spec.md` | 記新路由與狀態檔的讀法 | 讀取與預覽資料 |
| `src/web/outer/OuterLoopPage.tsx`（新） | 整頁 | 外迴圈頁 |
| `src/web/outer/OuterLoopPage.module.css`（新） | 版面、手機、深色 | 外迴圈頁 |
| `src/web/outer/useOuterLoop.ts`（新） | 讀取與輪詢 | 外迴圈頁 |
| `src/web/outer/Stations.tsx`（新） | 六站 | 外迴圈頁 |
| `src/web/outer/StationPanels.tsx`（新） | 各站內容 | 外迴圈頁 |
| `src/web/outer/OuterHistory.tsx`（新） | 以前改過的 | 外迴圈頁 |
| `src/web/route.ts` | `#/outer-loop` 與 `#/m/outer-loop` | 外迴圈頁 |
| `src/web/App.tsx` | 掛頁面、展示版轉開、外迴圈任務網址轉開 | 外迴圈頁、任務清單與卡片 |
| `src/web/load/pageNeeds.ts` | 這一頁要先載什麼 | 外迴圈頁 |
| `src/web/nav/navModel.ts` | 路徑「產線 / 工廠外迴圈」 | 外迴圈頁 |
| `src/web/mobile/MobileShell.tsx` | 手機外殼認這一頁 | 外迴圈頁 |
| `src/shared/page-opens.ts` | 開頁次數的清單加「工廠外迴圈」 | 外迴圈頁 |
| `src/web/page-opens/record.ts` | 兩條新路由歸到那一項 | 外迴圈頁 |
| `src/shared/model.ts` | `Box` 加「工廠外迴圈」、`Task.outer` | 任務清單與卡片 |
| `src/shared/handling.ts` | 外迴圈任務算親自決定 | 任務清單與卡片 |
| `src/server/routes/read.ts` | 組任務時放 `outer` 與 `place` | 任務清單與卡片 |
| `src/server/poll/light-read.ts` | 外迴圈任務不用暫存 | 任務清單與卡片 |
| `src/server/routes/history.ts` | 歷史排掉外迴圈任務 | 任務清單與卡片 |
| `src/server/update-log/update-log.ts` | 更新日誌排掉外迴圈任務 | 任務清單與卡片 |
| `src/web/standing/WaitingList.tsx` | 卡片的字 | 任務清單與卡片 |
| `src/web/standing/cells.ts` | 不在待決定的不算數 | 任務清單與卡片 |
| `src/web/mobile/MobileHome.tsx` | 手機卡片的字 | 任務清單與卡片 |
| `src/web/mobile/MobileDone.tsx` | 完成清單排掉 | 任務清單與卡片 |
| `src/web/relations/graph.ts` | 關係圖排掉 | 任務清單與卡片 |
| `src/web/map/taskHref.ts` | 卡片連到外迴圈頁 | 任務清單與卡片 |
| `src/web/task/TaskRoute.tsx` | 任務網址轉到外迴圈頁 | 任務清單與卡片 |
| `src/web/taskDrawer/DrawerTask.tsx` | 抽屜裡只給一條連到這一頁 | 任務清單與卡片 |
| `src/web/icons/index.ts` | 新 `Box` 的圖示 | 任務清單與卡片 |
| `src/web/task/chipKind.ts` | 新 `Box` 的顏色 | 任務清單與卡片 |
| `scripts/showcase/snapshot.mjs` | 快照拿掉外迴圈任務 | 任務清單與卡片 |
| `src/server/events/writer.ts` | 開任務、貼決定標籤、留言 | 送出動作 |
| `src/server/routes/outer-actions.ts`（新） | 三條 POST | 送出動作 |
| `src/server/routes/actions.ts` | 原有動作拒絕外迴圈任務 | 送出動作 |
| `SPEC.md` | 「不做的事」改寫 | 送出動作 |
| `src/web/outer/SuggestionCard.tsx`（新） | 建議卡 | 決定與選擇 |
| `src/web/outer/ChoiceCard.tsx`（新） | 改的不一樣 | 決定與選擇 |
| `src/server/outer/sources.ts`（新） | 找那一輪、算位置與倍數 | 來源與看紀錄 |
| `src/web/outer/SourceList.tsx`（新） | 來源清單 | 來源與看紀錄 |
| `src/web/nav/ActionMenu.tsx` | 「啟動外迴圈」「工廠外迴圈」 | 入口與紀錄頁 |
| `src/web/mobile/MobileMore.tsx` | 同上兩項 | 入口與紀錄頁 |
| `src/web/factorylog/FactoryLogPage.tsx` | 路徑中間一段 | 入口與紀錄頁 |
| `src/web/factorylog/FactoryLogDoor.tsx` | 刪掉 | 入口與紀錄頁 |
| `src/web/updatelog/UpdateLog.tsx` | 拿掉上方入口 | 入口與紀錄頁 |

各檔的測試放在旁邊，不另外列。

## 6. Components & Interfaces

### Boundary：讀取與預覽資料（Full Block）

**讀哪裡。** 本機工廠是 `<local_path>/.factory/outer/`。預覽是 `seed/outer/<種類>/`。瀏覽器不能指定路徑。

**介面：**

```ts
// GET /api/outer-loop
type OuterLoopResponse = { ok: true; view: OuterView } | { ok: false; reason: string };
```

**哪一次算最近一次：**

1. 有開著的 `fac-outer` 任務：編號最大的那一筆。
2. 沒有：狀態檔裡 `started` 最晚的那一份。
3. 兩個都沒有：還沒跑過。

**狀態怎麼判：**

| `phase` | 條件 | 停在哪一站 | 能不能再啟動 |
|---|---|---|---|
| `never` | 沒有任務、沒有狀態檔 | 無 | 能 |
| `waiting` | 任務開著、沒有狀態檔 | 無 | 不能 |
| `finding` | `stage` 是 `find`，沒有 `rewrite` | 前三站 | 不能 |
| `deciding` | `decide`，或 `find` 帶 `rewrite` | 決定 | 不能 |
| `applying` | `apply` | 進行 | 不能 |
| `different` | `different` | 進行 | 不能 |
| `merging` | `merging` | 進行 | 任務開著就不能 |
| `done` | `done` 或 `dropped` | 六站打勾 | 能 |
| `nothing` | `nothing` | 開任務 | 能 |
| `failed` | `failed` | `stopped_at` | 能 |
| `closed` | 任務關了，`stage` 不是結束的那幾種 | 停在原處 | 能 |

- `closed` 是有人在 GitHub 上手動關掉。標題寫「這一次收掉了」，不寫「改好了」（不變量 9）。
- 「能不能再啟動」只看有沒有開著的 `fac-outer` 任務。
- 任務清單讀不到、狀態檔壞掉：回 `ok: false` 與原因。目錄不存在不算壞。

**要不要決定。** 同一個純函式給這一頁與任務清單：

| 情況 | 結果 |
|---|---|
| `deciding`：建議沒有 `decision`、任務上沒有它的決定標籤、也不是正在重寫的那一個 | 算一個，`count` 加一 |
| `different`：任務上沒有三個選擇標籤之一 | 要決定 |
| 其他 | 不用 |

決定已送出、派工還沒處理時，從標籤看得出來。所以關掉控制台再打開，看到的一樣。

**遮憑證。** 工人寫的每一個字（標題、改前改後、原因、動作、引句、停下原因）送出前過 `maskSecrets`。網頁一律當純文字畫。

**PR 連結。** 只有 `apply.step` 到了合併之後，才用 `listPullsForTask` 找一次。找到就記在記憶體。

**預覽。** 網址帶 `?seed-outer=<種類>` 才有外迴圈任務。沒帶就是「還沒跑過」。這樣現有情境的待決定數量不會變。

| 種類 | 造出什麼 |
|---|---|
| `waiting` | 有任務、沒有狀態檔 |
| `running` | `finding` |
| `decide` | 兩個建議待決定，一個標不確定 |
| `rewriting` | 一個正在重寫 |
| `applying`、`merging` | 進行中 |
| `different` | 多改了檔案 |
| `done`、`nothing`、`failed`、`closed` | 各一種 |
| `unreadable` | 讀取回失敗 |

按鈕的成功與失敗沿用 `?seed-action=ok` 與 `fail`。

### Boundary：外迴圈頁（Summary Only）

由上到下：路徑、標題、六站、那一站的內容、以前改過的。走過的站可以點。這一頁跟其他頁一樣算進開頁次數。手機是同一套元件，寬 390 時表格改成直排。顏色一律用主題變數。展示版打開這個網址會轉回首頁。

`useOuterLoop` 進頁讀一次，之後每 10 秒一次。分頁藏起來就停。

**畫面上的字與來源：**

| 畫面上的字 | 從哪裡來 |
|---|---|
| 標題 | `phase` 與 `count`。見下表 |
| 六站打勾、現在站 | `OuterView.station`、`reached` |
| 幾點開始、已經多久 | `OuterView.started` 與畫面的現在時間 |
| 找到幾個、挑幾個 | `problems.length`、`investigate` 為真的個數 |
| 讀了哪些紀錄 | 固定的字加 `find.since` |
| 問題、哪一站 | `problems[].title`、`station` |
| 遇到幾次 | `count`。錯誤寫「N 次」，太久與 token 寫「N 輪」 |
| 要不要查 | `investigate`：「查」或「不查」 |
| 為什麼會、結果 | `cause`。有就是「查到了」，沒有就是「—」與「還在查」 |
| 原因、層級 | `cause`、`level` |
| 怎麼看 | 照 `level` 的固定一句（問題 8） |
| 開任務那一表 | `issue`、`suggestions[].title` 與 `unsure`、`phase` |
| 沒開任務的原因 | 沒有原因寫「原因還在查」；腳手架層級寫「腳手架層級」；其他寫「這次沒有提建議」 |
| 進行那一表 | `suggestions[]` 的 `files`、`after`、`decision`，與 `phase` |
| 看改動 | `apply.pull` |
| 五步做完幾步 | `applying` 0、`different` 1、`merging` 2、`done` 5 |
| 讀了幾天、下次什麼時候 | `since` 到 `started`、`next_due` |
| 停在哪一站、原因 | `stopped_at`、`reason` |
| 幾點關任務、已生效或你選不改 | `ended`、`suggestions[].decision` |
| 以前改過的：日期、哪一站、改了什麼 | 現有 `GET /api/factory-log` 的 `LedgerEntry` 前 4 條：`date`、`stations`、`title`。升級那種寫「腳手架更新 N 項」 |
| 以前改過的：狀態 | 固定寫「已生效」 |

`dropped` 的結束畫面，每一條寫「你選不改」。沒有 `apply` 的 `done`（全部不改）不畫五步。

**標題：**

| `phase` | 標題 |
|---|---|
| `never` | 還沒跑過 |
| `waiting` | 已經送出，等派工 |
| `finding` | 正在找問題、查原因、分層級（問題 2） |
| `deciding` | 還有 N 個建議等你決定；沒有剩的寫「都決定完了，工人正在改」 |
| `applying`、`merging` | 都決定完了，工人正在改 |
| `different` | 工人改的跟建議不一樣，等你看 |
| `done` | 這次改好了 |
| `nothing` | 這次沒有要改的 |
| `failed` | 停在「<站>」 |
| `closed` | 這一次收掉了 |

`waiting` 另外寫三件：已經等多久、「派工手上有別的工人時，要等它做完」、任務的 GitHub 連結。任務關掉之後才能再啟動。

`nothing.png` 上那句解釋（常見的失敗都是什麼）是示意文字，資料裡沒有，不畫。

進行那一站表上面那句改成：「只改了核准的檔案就自動合併，不會比對內容。改了別的檔案，會停下來等你。」「看改動」在合併前後都點得到。（問題 4）

### Boundary：任務清單與卡片（Full Block）

```ts
// Task 多一格。帶 fac-outer 標籤才有。
outer?: { waiting: "decide" | "different" | null; count: number };
```

| 任務 | `place` |
|---|---|
| `outer.waiting` 不是 null | `box`「工廠外迴圈」、`state: "waiting"`、`since` 是最後一次貼 `fac-needs-decision` 的時間 |
| 其他（含已關） | `null` |

伺服器照樣把它放進清單，因為輪詢只會蓋掉有回的那幾筆。要列任務的地方用同一個判斷排掉：

```ts
listable(task) = !task.outer || task.place?.state === "waiting"
```

| 邊界 | 做法 |
|---|---|
| 暫存 | 狀態檔變了、任務沒變，也要重算。外迴圈任務不走暫存 |
| 正在重寫、另一個還沒決定 | 派工會暫時撕掉 `fac-needs-decision`。`waiting` 照狀態檔算，卡片不消失 |
| 誰處理 | 一律親自決定 |
| 任何指向 `#/task/<編號>` 或 `#/m/task/<編號>` 的入口 | 換成外迴圈頁，用 replace，返回鍵不會卡住 |
| 抽屜開到這一筆 | 不畫任務內容與動作，只給「打開工廠外迴圈」 |
| 通知 | 只通知等你決定的 |
| 展示版快照 | `outer` 有值的任務從清單、load、poll 拿掉 |

**卡片的字：**

| 欄位 | 從哪裡來 | 決定 | 不一樣 |
|---|---|---|---|
| 卡頭 | `place.box` | 工廠外迴圈 | 同左 |
| 編號、已等多久 | `number`、`place.since` | 現有 | 現有 |
| 主句 | `outer.count` | N 個建議，讓工人少走冤枉路 | 工人改的跟建議不一樣 |
| 動作句 | `outer.waiting` | 看建議，一條一條決定 | 看改了什麼，決定留哪些 |

### Boundary：送出動作（Full Block）

三條路由。授權沿用現有動作那一套（憑證、來源檢查、區網配對）。瀏覽器拿不到憑證。

```ts
// POST /api/outer-loop/start
// 沒有內容

// POST /api/outer-loop/:issue/decision
{ k: 1 | 2; version: string; decision: "approve" | "decline" | "return"; note?: string }

// POST /api/outer-loop/:issue/choice
{ head: string; choice: "keep-approved" | "keep-all" | "drop" }
```

| 動作 | GitHub 事件 |
|---|---|
| 啟動 | 開一筆任務：標題「外迴圈 <日期>」、標籤 `fac-outer`。內文寫「控制台啟動外迴圈。」 |
| 核准、不改 | 貼 `fac-outer-approve-<k>`、`fac-outer-decline-<k>` |
| 退回 | 先留言「建議 <k> 退回：<哪裡不對>」，再貼 `fac-outer-return-<k>` |
| 三個選擇 | 貼 `fac-outer-keep-approved`、`fac-outer-keep-all`、`fac-outer-drop` 之一 |

退回是一個決定，送出兩個事件，因為派工要那則留言才知道怎麼改。留言不加站名註記。

**送之前都重讀一次任務與狀態檔。** 不符就不送：

| 情況 | 回什麼 |
|---|---|
| 任務不是開著的 `fac-outer` | 拒絕 |
| 啟動時已經有開著的 `fac-outer` 任務 | 「已經在跑」。同一時間只處理一個啟動 |
| 建議已經有決定或標籤 | 不送第二個，回現在的決定 |
| `version` 跟狀態檔不同 | 「建議改過了，看過新的再決定」 |
| 另一個建議正在退回，又按退回 | 「建議 N 正在重寫，回來再退回」 |
| `head` 跟狀態檔不同 | 「分支又動了，重新看一次」 |
| `note` 是空的 | 拒絕 |

同時退回兩個，派工只會重寫一個，另一個的退回會不見。所以擋。核准與不改不擋。

原有的任務動作（回答、換狀態、重跑、關閉、改模式）碰到 `fac-outer` 任務一律拒絕。

`SPEC.md`「不做的事」那一條照需求 12.5 的原文改。

### Boundary：決定與選擇（Summary Only）

一個建議一張卡，卡底核准、不改、退回。送出中三顆都不能按。成功後寫需求 7 的那三句。失敗寫原因，按鈕照舊在。

剛送出而伺服器還沒讀到時，網頁先記著。伺服器的資料有了決定、或 `version` 變了，就丟掉那筆記憶。

| 卡上的字 | 從哪裡來 |
|---|---|
| 建議 N | `suggestions[].k` |
| 哪一站 | `problems[problem].station` |
| 標題 | `problems[problem].title` |
| 發生什麼 | 「<since> 之後遇到 N 次。建議：<suggestion.title>」 |
| 改前、改後 | `before`、`after` |
| 為什麼會 | `problems[problem].cause` |
| 改哪個檔案 | `files` |
| 可能是腳手架層級 | `unsure` |
| 來源 | 見「來源與看紀錄」 |
| 現在的決定 | `decision` |

沒有「不改會怎樣」那一列（問題 1）。

改的不一樣是**整次一張卡**（問題 3）：

| 卡上的字 | 從哪裡來 |
|---|---|
| 你核准的 | 核准那幾個建議的 `files` |
| 多出來的 | `apply.extra`。含「沒有記帳」那一項 |
| 看改了什麼 | 展開後一條連到 GitHub 比較頁，用 `apply.head` |
| 三顆按鈕 | 旁邊寫「這三個選擇管這一次全部核准的建議」 |

停在失敗的情況（含工人改到一半發現是腳手架層級）只寫站與原因，沒有按鈕（問題 5）。

### Boundary：來源與看紀錄（Full Block）

```ts
// GET /api/outer-loop/sources?issue=&problem=&from=&take=
type ResolvedSource = {
  task: number;
  station: string;
  at: string | null;            // 那一輪開始的時間
  kind: "error" | "slow" | "tokens";
  action: string;               // 動作的種類
  quote: string | null;
  link: RunAt | null;           // null 是紀錄已經不在
  numbers: {
    duration_ms: number | null; typical_duration_ms: number | null;
    tokens: number | null; typical_tokens: number | null;
  } | null;                     // 只有 slow 與 tokens
};
```

**找那一輪。** `run` 可能是整個檔名，也可能只有時間。在那一筆任務的執行紀錄裡找檔名相同、或以它開頭的那一輪。找不到就是紀錄已經不在。`run` 只拿來比對，不拼路徑。

**停哪裡：**

| 情況 | 位置 |
|---|---|
| 有 `quote`，而且那一輪工人說的話裡有這一行 | 那一句 |
| 錯誤 | 第一個同類而且失敗的動作。沒有就第一個同類的（問題 7） |
| 太久、太花 token | 那一輪的總數 |
| 都對不到 | 那一輪的總數 |

「同類」是工具名相同，`action` 其餘的詞依序出現在指令裡。

**倍數。** 用 #3079 抽屜同一套算法與快取，所以清單與抽屜的數字一樣。平常算不出來就寫「平常不知道」，不寫倍數。

**清單。** 每一筆寫任務編號、哪一站、時間、「失敗」或「異常」、動作。有 `quote` 才多一行「」（問題 6）。錯誤先列 3 筆，太久與 token 先列 2 筆，其餘按「再看 N 筆」或「再看 N 輪」。N 是清單裡還沒列的筆數。排法照資料給的順序。

**看紀錄。** 是一條一般的位置連結。現有抽屜會攔下來開，底下的頁不換。`useTaskDrawer()` 的 `current` 與 `currentAt` 對得上的那一筆，框起來寫「正在看」。寬 701 以上而抽屜開著，這一頁右邊讓出抽屜的寬度。手機蓋滿與返回鍵沿用現有抽屜。

### Boundary：入口與紀錄頁（Summary Only）

選單與更多頁各多兩項：「啟動外迴圈」與「工廠外迴圈」。展示版都不畫。紀錄頁路徑中間一段改成「工廠外迴圈」。更新日誌上方的入口拿掉，元件一起刪。

| 畫面上的字 | 從哪裡來 |
|---|---|
| 上次 MM-DD，到期會自動跑 | `OuterView.last_started` |
| 還沒跑過 | `last_started` 是 null |
| 能不能按 | `OuterView.can_start` |

選單打開時讀一次。讀不到就寫原因，「啟動外迴圈」不能按。送出成功後打開外迴圈頁。失敗寫原因。

## 7. Data Models

控制台不寫任何狀態。狀態檔由派工寫，控制台只讀。

```ts
// 派工寫的，只列用得到的
type OuterState = {
  issue: number;
  stage: "find" | "decide" | "apply" | "different" | "merging" | "done" | "nothing" | "dropped" | "failed";
  since: string; next_due: string; started: string; ended?: string;
  rewrite?: number; stopped_at?: string; reason?: string;
  find?: { since: string; problems: OuterProblem[] };
  suggestions?: OuterSuggestion[];
  apply?: { step: string; branch?: string; head?: string; files?: string[]; extra?: string[] };
};
type OuterProblem = {
  title: string; station: string; kind: "error" | "slow" | "tokens"; count: number; investigate: boolean;
  sources: { task: number; run: string; action: string; quote: string | null }[];
  cause: string | null; level: "factory" | "scaffold" | "unsure";
};
type OuterSuggestion = {
  title: string; files: string[]; before: string; after: string; problem: number;
  unsure_scaffold: boolean; version: string; decision: "approved" | "declined" | "returned" | null;
};
```

`OuterView` 是上面這些加上 `phase`、`station`、`reached`、`count`、`last_started`、`can_start`、`issue`、`opened_at`、`apply.pull`。欄位缺了或型別不對，那一格畫「—」，不讓整頁壞掉。`stage` 認不得就回 `ok: false`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant W as W
  participant P as P
  participant G as G
  participant D as D
  W->>P: 1
  P->>G: 2
  P->>G: 3
  P-->>W: 4
  D->>G: 5
  W->>P: 6
  P-->>W: 7
```

| 代號 | 是什麼 |
|---|---|
| W、P、G、D | 網頁、控制台伺服器、GitHub、派工 |
| 1 | 送決定，帶 `version` |
| 2 | 重讀任務與狀態檔，比對 |
| 3 | 貼決定標籤 |
| 4 | 回成功或原因 |
| 5 | 派工下一次讀到標籤，往下做 |
| 6 | 每 10 秒讀一次畫面資料 |
| 7 | 回新的狀態 |

**成本。**

| 什麼 | 多久一次 | 一次做什麼 |
|---|---|---|
| `GET /api/outer-loop` | 頁面開著每 10 秒。選單每打開一次 | 一次開著任務清單（有條件請求）、列一次目錄、讀沒讀過或變了的狀態檔（一週約多一個） |
| 找 PR | 每一筆合併只到找到為止 | 一到兩次 PR 讀取 |
| 任務清單組外迴圈任務 | 跟現有輪詢一起 | 只讀開著那幾筆的狀態檔 |
| 來源路由 | 只有點開時 | 讀列出那幾筆的執行紀錄檔 |

## 9. Testing Strategy

| Boundary | 驗什麼 |
|---|---|
| 讀取與預覽資料 | 每一種 `phase`；最近一次挑哪一份；壞檔回失敗、沒有目錄回「還沒跑過」；憑證有遮 |
| 外迴圈頁 | 每一種 `phase` 的標題、六站能不能點、字沒有自己換 |
| 任務清單與卡片 | 不在產線圖、不在歷史與更新日誌；卡片連到這一頁；任務網址轉開；快照裡沒有 |
| 送出動作 | 每一個事件剛好一次；第 6 節每一種拒絕都不送事件；原有動作拒絕外迴圈任務 |
| 決定與選擇 | 失敗不寫已決定；空的退回不能送；沒有一次決定兩個的按鈕 |
| 來源與看紀錄 | 找不到的輪、兩種位置、平常算不出來、「再看」的筆數 |
| 入口與紀錄頁 | 不能按的兩種情況；展示版沒有入口 |

**請求預算。** 頁面開 60 秒，`/api/outer-loop` 最多 7 次，來源路由 0 次。分頁藏起來 0 次。伺服器一次讀取：任務清單 1 次、全部 PR 0 次、執行紀錄 0 次。超過就紅。

畫面證據用第 6 節登記的三個情境，電腦與 390 寬手機，含深色。

## 10. Integration & Migration Notes

- 照第 3 節的順序合併。每一步合併後 CI 是綠的。
- 「任務清單與卡片」合併前，外迴圈任務照現在的樣子出現。
- `?seed-outer=` 只有預覽認。沒帶就跟現在一樣。
- 不用搬資料。升級前在對話裡跑的那幾次沒有狀態檔，這一頁看不到。它們在「以前改過的」。
- 派工第一次跑外迴圈時才建那幾個決定標籤。控制台不建標籤。

## 11. Open Questions / Risks

**要廠主答的 8 題**，全文在任務 #3081：

| # | 題目 | 這份設計照哪個做 |
|---|---|---|
| 1 | 沒有「不改會怎樣」的資料 | 不畫那一列 |
| 2 | 還在跑時分不出是哪一站 | 三站一起標進行中 |
| 3 | 三個選擇管整次，不是一個建議 | 整次一張卡 |
| 4 | 查不出「檔案一樣、內容不同」 | 不做，照實寫只比檔案 |
| 5 | 改到一半發現是腳手架層級，沒有「都不改」 | 只寫原因 |
| 6 | 來源沒有工人的話 | 有引句才顯示 |
| 7 | 來源沒有是第幾個動作 | 停第一個同類失敗的 |
| 8 | 分層級沒有「怎麼看」 | 照層級寫固定一句 |

問題 4 與 5 改到需求 8.5、8.6。問題 3 改到 8.7。

**沒有保障的：**

| 風險 | 說明 |
|---|---|
| 改的內容沒有人比對 | 只比檔案。只動核准的檔案就自動合併，內容寫歪了要事後看 |
| 控制台啟動後可能緊接著又跑一次 | 帳本滿 7 天沒有新的一列，而這次沒有建議或全部不改時，派工可能自己再開一次。「下次」那個日期就不準。是派工的事 |
| 兩台裝置同時按 | 兩個決定標籤都貼上時，派工取核准優先 |
| 重寫出一模一樣的建議 | `version` 不變。重新整理就好 |
| 只缺記帳的那種停下 | 選「只留核准的」或「都留下」，CI 會擋下合併，這一次停在失敗 |
| 第二次退回帶到第一次的留言 | 派工抄的是最後一則派工留言之後的全部 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3204 | 不是。它做開頁次數與手機次數頁；這一份只多一頁，在它的清單加一列 | 不用等。清單已經在 code 裡，照它現在的形狀加 |
| #3255 | 不是。它改機器用量的型別與檔案路徑；這一份加 `Box` 的值、`Task.outer` 與外迴圈目錄 | 不用等 |

## 12. Requirements Traceability

| 條 | Boundary |
|---|---|
| 1.1、1.2 | 入口與紀錄頁 |
| 1.3 | 送出動作 |
| 1.4、1.6 | 入口與紀錄頁 |
| 1.5 | 讀取與預覽資料、入口與紀錄頁、送出動作 |
| 1.7 | 外迴圈頁 |
| 2.1 | 外迴圈頁 |
| 2.2 | 入口與紀錄頁 |
| 2.3、2.4、2.5、2.6 | 任務清單與卡片 |
| 2.7 | 任務清單與卡片、送出動作 |
| 2.8、2.9 | 外迴圈頁 |
| 3.1、3.2、3.3、3.4 | 外迴圈頁 |
| 3.5 | 外迴圈頁（寫不出哪一站與目前交出什麼，問題 2） |
| 3.6、3.8、3.9、3.10、3.12 | 外迴圈頁 |
| 3.7、3.11、3.13、3.14 | 讀取與預覽資料 |
| 4.1、4.2、4.3、4.4、4.5、4.7、4.8、4.9、4.10 | 外迴圈頁 |
| 4.6 | 外迴圈頁（問題 8） |
| 5.1、5.3、5.4、5.6、5.8、5.9、5.10、5.11 | 來源與看紀錄 |
| 5.2 | 來源與看紀錄 |
| 5.5 | 來源與看紀錄（問題 6） |
| 5.7 | 來源與看紀錄（問題 7） |
| 5.12 | 讀取與預覽資料、來源與看紀錄 |
| 6.1、6.2、6.4、6.5、6.6 | 決定與選擇 |
| 6.3 | 決定與選擇（問題 1） |
| 7.1、7.3、7.4、7.5、7.6、7.7、7.8、7.9、7.10 | 決定與選擇 |
| 7.2、7.11 | 送出動作 |
| 8.1、8.2、8.3 | 外迴圈頁 |
| 8.4、8.9 | 決定與選擇 |
| 8.5 | 這一版不做（問題 4） |
| 8.6 | 外迴圈頁寫原因；「都不改」這一版不做（問題 5） |
| 8.7 | 決定與選擇（問題 3） |
| 8.8 | 送出動作 |
| 9.1、9.2 | 外迴圈頁 |
| 10.1、10.2 | 外迴圈頁 |
| 10.3、10.4 | 入口與紀錄頁 |
| 10.5 | 不適用：紀錄頁已經上線，2 到 4 由這一筆做 |
| 11.1 | 入口與紀錄頁、外迴圈頁 |
| 11.2 | 任務清單與卡片 |
| 12.1 | 入口與紀錄頁 |
| 12.2、12.4 | 外迴圈頁、決定與選擇 |
| 12.3 | 來源與看紀錄 |
| 12.5 | 送出動作 |
