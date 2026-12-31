# 設計文件 — list-loading

## 1. Overview

更新日誌與已完成兩頁，讀取中改畫占位塊。條件列一直在，下面的圖卡、換頁、清單在讀超過 0.3 秒後畫占位塊。已完成頁改用開站讀到的關聯，只補讀缺的或上次沒讀到的。另在預覽加造讀取中與讀不到的方法。

## 2. Goals / Non-Goals

**做：**
- 兩頁的占位塊，電腦版與手機版，照 `docs/design/list-loading/`
- 0.3 秒內讀完不畫占位塊
- 已完成頁不重讀開站讀過的關聯
- 拿掉更新日誌進頁後那個不動的進度條
- 預覽造讀取中與讀不到，並登記情境

**不做：**
- 開站的讀取畫面、開站讀取帶回的內容
- 兩頁讀完之後的版面
- 更新日誌內頁、看規格、抽屜
- 改 `Skel` 的樣子
- 更新日誌記住上一次讀到的清單

## 3. Boundary Commitments

| Boundary | 內容 | 深度 |
|---|---|---|
| PreviewStates | 預覽造讀取中與讀不到，登記情境 | Summary Only |
| SharedLists | 兩頁共用：0.3 秒、下拉不寫數量、起點占位、換頁占位 | Summary Only |
| DoneReuse | 已完成頁不重讀開站讀過的關聯 | Full Block |
| DoneSkeleton | 已完成頁的占位塊 | Full Block |
| LogSkeleton | 更新日誌的占位塊 | Full Block |

順序：PreviewStates 與 SharedLists 先做，可以並行。DoneReuse 等 PreviewStates。DoneSkeleton 與 LogSkeleton 等 PreviewStates 與 SharedLists。最後三個可以並行。

## 4. Architecture

```mermaid
flowchart LR
  A[開站讀取] --> B[開站的關聯]
  B --> C[缺的或沒讀到的]
  C --> D[補讀]
  B --> E[已完成頁]
  D --> E
  F[更新日誌的讀取] --> G[更新日誌頁]
  H[共用的條件列與占位] --> E
  H --> G
```

| 方塊 | 是什麼 |
|---|---|
| 開站讀取 | `useLoad()` 讀 `/api/load`，現有 |
| 開站的關聯 | `load.relations`，經輪詢合併後的 `polledRelations`，現有 |
| 缺的或沒讀到的 | 已關任務裡，手上沒有關聯，或狀態不是 `ok` 的編號 |
| 補讀 | `useClosedRelations()` 讀 `/api/relations?numbers=`，現有 |
| 已完成頁 | `DonePage` |
| 更新日誌的讀取 | `useUpdateLogFeed()`，現有 |
| 更新日誌頁 | `UpdateLog` |
| 共用的條件列與占位 | `src/web/lists/` |

server 給產品用的介面不改。改到 server 的只有預覽專用的參數。

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/server/routes/load.ts` | 預覽參數：開站的關聯不帶已關任務 | PreviewStates |
| `src/server/routes/read.ts` | 預覽參數：補讀失敗；更新日誌讀得慢與讀失敗 | PreviewStates |
| `src/web/load/useLoad.ts` | 把預覽參數帶到 `/api/load` | PreviewStates |
| `src/web/relations/useRelations.ts` | 預覽參數帶到補讀；之後加「用手上的」 | PreviewStates、DoneReuse |
| `src/web/updatelog/useUpdateLogFeed.ts` | 預覽參數帶到 `/api/update-log` | PreviewStates |
| `.factory/scenarios/3524-done-loading.json` | 新增。登記情境 | PreviewStates |
| `.factory/scenarios/3524-log-loading.json` | 新增。登記情境 | PreviewStates |
| `src/web/lists/useLate.ts` | 新增。等超過 0.3 秒才回真 | SharedLists |
| `src/web/lists/FilterBar.tsx` | 數量可以沒有 | SharedLists |
| `src/web/lists/TimeBar.tsx` | 起點可以還不知道 | SharedLists |
| `src/web/lists/PagerSkel.tsx` | 新增。換頁的占位塊 | SharedLists |
| `src/web/lists/lists.module.css` | 換頁占位塊、先留白 | SharedLists |
| `src/web/App.tsx` | 已完成頁用手上的關聯；讀完沒的判法 | DoneReuse |
| `src/web/done/DonePage.tsx` | 讀取中改畫占位塊 | DoneSkeleton |
| `src/web/done/DoneSkeleton.tsx` | 新增。圖卡與清單的占位塊 | DoneSkeleton |
| `src/web/done/DonePage.module.css` | 占位塊要的幾條樣式 | DoneSkeleton |
| `src/web/updatelog/UpdateLog.tsx` | 讀取中改畫占位塊，拿掉 `Loading` | LogSkeleton |
| `src/web/updatelog/UpdateLogSkeleton.tsx` | 新增。等級圖與清單的占位塊 | LogSkeleton |
| `src/web/updatelog/UpdateLogSkeleton.module.css` | 新增。占位塊要的幾條樣式 | LogSkeleton |
| `src/web/load/pageNeeds.ts` | 拿掉 `UPDATE_LOG_LOAD_KEYS` | LogSkeleton |

測試檔放在被測檔旁邊，檔名加 `.test`。`UPDATE_LOG_LOAD_KEYS` 現在只有 `UpdateLog.tsx` 與 `pageNeeds.test.ts` 引用，兩處一起改。`LoadingScreen` 別的頁還在用，不刪。

## 6. Components & Interfaces

### 6.1 PreviewStates（Summary Only）

全部只有 seed 模式讀。github 模式連看都不看。沒帶參數時網址與行為都不變。

| 網址參數 | 造出什麼 | 誰讀 |
|---|---|---|
| `seed-closed-relations=missing` | 開站的關聯不帶已關任務。已完成頁要補讀 | `/api/load` |
| `seed-closed-relations=fail` | 同上，而且補讀回 502，原因「預覽模擬的讀取失敗」 | `/api/load`、`/api/relations?numbers=` |
| `seed-relations-slow=<毫秒>` | 補讀慢。server 端現有，上限 5000。這一筆讓前端帶到補讀 | `/api/relations?numbers=` |
| `seed-update-log-slow=<毫秒>` | 更新日誌的讀取慢，整數，上限 60000 | `/api/update-log` |
| `seed-update-log=fail` | 更新日誌讀不到，回 502。跟上一列一起帶時，先慢再失敗 | `/api/update-log` |

前端只放行上表的值，其餘丟掉。`/api/relations` 不帶編號的那一條（輪詢）不改。`seed-fail=relations` 的行為不改。

情境兩個檔案，`tasks` 都是 `"all"`，`from` 是 `specs/list-loading/`：

| `name` | `how` 要寫的 |
|---|---|
| `已完成頁：讀取中與讀不到` | 電腦 `#/done`，手機寬 390 `#/m/done`。占位塊：`/?seed-closed-relations=missing&seed-relations-slow=5000`。快到不出現占位塊：只帶 `seed-closed-relations=missing`。讀不到：`seed-closed-relations=fail`。不重讀：只帶 `seed-relations-slow=5000`，進頁直接是內容。占位塊出現時頁面還沒就緒，不要等就緒標記 |
| `更新日誌：讀取中與讀不到` | 電腦 `#/update-log`，手機寬 390 `#/m/specs`。占位塊：`/?seed-update-log-slow=8000`。快到不出現占位塊：不帶參數。讀不到：`/?seed-update-log-slow=3000&seed-update-log=fail`。占位塊出現時頁面還沒就緒，不要等就緒標記 |

### 6.2 SharedLists（Summary Only）

| 東西 | 介面 | 行為 |
|---|---|---|
| `useLate` | `useLate(waiting: boolean, ms = 300): boolean` | `waiting` 連續為真超過 `ms` 才回真。變假馬上回假。一個 `setTimeout`，卸載時清掉 |
| `FilterBar` | `count: number \| null` | `null` 不畫數量那一格。選項照樣列、照樣能勾 |
| `TimeBar` | 多一個 `unknownFrom?: boolean` | 起訖鈕的起點畫 `Skel`。`aria-label` 的起點寫「讀取中」。打開自訂時開始欄留空，廠主填了才能套用 |
| `PagerSkel` | 無參數 | 用 `lists.module.css` 的 `.pager` 外框。電腦寬 408 高 36，寬 700 以下寬 100% 高 44 |
| 先留白 | `lists.module.css` 的一個 class | `visibility: hidden`。位置留著，畫面沒有東西 |

`useLate`、`PagerSkel` 在這一塊合併時還沒有頁面用它們。兩頁的畫面不變。

### 6.3 DoneReuse（Full Block）

#### 現在的樣子

`useClosedRelations()` 對已完成頁的每一個已關編號都發 `/api/relations?numbers=`，不看手上有沒有。開站的 `/api/load` 已經帶回同一批。

#### 介面

`useClosedRelations()` 多第五個參數 `reuseHeld?: boolean`，預設假。只有 `key` 是 `"done"` 時 `App` 傳真。任務頁、決定頁、抽屜、手機規格頁不傳，行為不變，任務頁照舊帶 `fresh=1`。

另匯出一個純函式：

```ts
// 手上沒有，或狀態不是 ok 的編號
export function unheld(base: RelationsState, numbers: number[]): number[];
```

#### `reuseHeld` 為真時，要讀哪些

| `base` 的樣子 | 要讀的編號 | `settled` |
|---|---|---|
| `loading`（開站的關聯還在讀） | 沒有。不發請求 | 假 |
| `loaded`、`no-credential` | 沒有 | 真 |
| `loaded`、`ok` | `unheld(base, numbers)`，再扣掉這個 hook 已經讀到且是 `ok` 的 | 沒有要讀的就是真；有就等讀完 |
| `failed`（開站整份讀失敗） | 全部，扣掉已經讀到且是 `ok` 的。跟現在一樣 | 等讀完 |

規則：

1. 「要讀的編號」取代原本的 `numbers`，餵給讀取、重試、「編號多了」三處。
2. 組回傳的 `relations` 時仍照原本的全部 `numbers` 看 `fetched`，補讀到的才不會消失。
3. 這個 `key` 一旦 `settled` 過就一直是真。一開始沒有要讀的也算。之後多出編號是背景補讀，畫面留著內容。
4. 手機離開已完成頁再回來，`key` 重來。手上已經是 `ok` 的不再讀。上次沒讀到的會再讀。
5. 失敗、退避、暫停照現有的做法，不改。

#### `App` 的「讀完沒」

現在 `doneSettled` 在不是已完成頁時一律是假（只要有已關任務），手機隔壁窗格因此是讀取中。改成：

| 情況 | `doneSettled` |
|---|---|
| `key` 是 `"done"` | hook 的 `settled` |
| 不是，而且開站的關聯已讀到、`unheld()` 是空的 | 真 |
| 其他 | 假 |

`closedToRead()` 不改。

#### 邊界

| 情況 | 結果 |
|---|---|
| 開著頁面時任務關掉，之前輪詢拿過它的關聯 | 用手上的，不讀 |
| 開著頁面時任務開了又關，手上沒有 | 背景讀那一筆。讀到前清單不列它，其他內容留著 |
| 開站之後有人改了已關任務的關聯 | 看不到，重開控制台才看得到。requirements 已寫明 |
| 某一筆上次沒讀到，補讀又沒讀到 | 照現在的寫法：「讀不到任務的關聯，分不出主任務與子任務」加原因 |

### 6.4 DoneSkeleton（Full Block）

`DonePage` 的 `source.status === "loading"` 那一支改畫 `<DoneSkeleton>`。條件列三個元件的位置不動，讀完時不重掛，打的字與開著的下拉都還在。

讀取中：下拉的 `count` 給 `null`。`TimeBar` 在「按的是全部、沒有自訂也沒有拖出來的」時帶 `unknownFrom`。

```ts
interface Props {
  late: boolean;           // useLate(loading)
  lead: ReactNode;         // 時段的那一句，跟讀完用同一段
  mode: Mode;
  onMode: (mode: Mode) => void;
  pager: boolean;          // 起點不知道，或時段超過 7 天
  narrow: boolean;
}
```

最外層先放一個只給報讀軟體的 `role="status"`「讀取中」，一進讀取就在。下面的東西 `late` 為假時整塊先留白。

| 位置 | 畫什麼 |
|---|---|
| 圖卡第一行 | 時段的那一句加「完成」，跟現在同一個元素 |
| 兩個筆數按鈕 | 真的按鈕，能按。「主任務」「子任務」照寫，數字的位置在 `<b>` 裡放寬 36 的 `Skel`，後面「筆」 |
| 長條圖 | 高 132 的框裡一整塊 `Skel`，寬 100%、高 126 |
| 圖下的提示 | 同一段字，`visibility: hidden`，高度留著 |
| 換頁 | `pager` 為真才放 `PagerSkel`，只在清單上方 |
| 日期列 | 同一個 `h2` 樣式，裡面寬 150 的 `Skel` |
| 清單 | 八筆，用同一套 `.row` 格線，子元素個數與順序跟 `DoneList` 的一行一樣 |

清單一筆：

| 版面 | 占位塊 |
|---|---|
| 電腦 | 時間 38、編號 50、標題（依序 46、62、38、54、70、42、58、50%）、類型 32、子任務筆數 68、更新日誌連結 56。箭頭、退回、PR 那幾格空著 |
| 手機 | 標題一條 85%（那一格高 44），下面三個小的：時間 40、編號 50、類型 60。其他格空著 |

占位的那幾筆不能按、滑過不變色。清單下面不放換頁。

畫面的每一個欄位從哪裡來：

| 欄位 | 來源 |
|---|---|
| 時段的那一句 | `presetPhrase()` 或 `RangeText`，吃 `buildView()` 的 `interval` |
| 哪一種被按著 | `Query.mode` |
| 要不要換頁占位 | `view.interval` 的長度（跟 `weekPages()` 同一個 7 天）與 `unknownFrom` |
| 手機或電腦 | `DonePage` 的 `useNarrow()` |
| 其他字 | 寫死的字 |

全部都是現有的。

### 6.5 LogSkeleton（Full Block）

`UpdateLog` 現在在資料沒到時整頁換成 `<Loading />`。改成：讀不到照舊（標題加 `role="alert"` 的原因）。其他情況標題、`Status`、搜尋、篩選、時段一律畫；時段下面，資料沒到畫 `<UpdateLogSkeleton>`，到了畫現在那幾塊。前面幾個元件在兩種情況下位置一樣，讀完時不重掛。

讀取中：

| 東西 | 怎麼給 |
|---|---|
| 下拉 | 類型、等級、證據照列，`count` 給 `null`。展示版沒有「證據」 |
| 時段的起點 | 按的是全部、沒有自訂也沒有拖出來的，帶 `unknownFrom` |
| 時段的 `interval` | `intervalOf(time, nowMs, null)` |
| `nowMs` | 照現在的來源。讀取中拿不到時用瀏覽器時鐘到分鐘，只給時段列用 |

讀取中改的條件走現有的 `setFilter`、`setTime`，讀完就套用。

```ts
interface Props {
  late: boolean;       // useLate(讀取中)
  phrase: ReactNode;   // 時段的名字，跟 LevelChart 收的同一個
  pager: boolean;      // 起點不知道，或時段超過 7 天
  mobile: boolean;
}
```

最外層同樣先放只給報讀軟體的「讀取中」。下面的東西 `late` 為假時整塊先留白。

| 位置 | 畫什麼 |
|---|---|
| 等級圖左上 | 時段的名字、「上線」、寬 36 的 `Skel`、「則」 |
| 等級圖四列 | 用 `LevelChart.module.css` 的格線，`--cells` 是 1。每列：等級名、寬 20 的 `Skel`、一條長 `Skel`。那一格高跟真的格子一樣（電腦 30，手機 44） |
| 時間軸那一列 | 留高度，沒有字 |
| 換頁 | `pager` 為真才放 `PagerSkel`，只在清單上方 |
| 清單 | 用 `.ul-card`、`.ul-day h2`、`.ul-row` 同一套樣式。一條日期列（寬 150），八筆 |

清單一筆：

| 版面 | 占位塊 |
|---|---|
| 電腦 | 類型膠囊 46×22、標題（依序 46、62、38、54、70、42、58、50%）、三個縮圖 72×45、右邊按鈕 84×36 |
| 手機 | 第一行類型膠囊與右上按鈕 84×44，第二行標題 85%，第三行三個縮圖 72×45 |
| 展示版 | 沒有縮圖與按鈕，只有類型與標題 |

占位的那幾筆不能按、滑過不變色。

背景更新：`feed.items` 不是空值時永遠畫內容，所以重讀不會回到占位塊。桌面離開再回來是重新掛上，照舊重讀一次。

畫面的每一個欄位從哪裡來：

| 欄位 | 來源 |
|---|---|
| 時段的名字 | `presetPhrase()` 或 `RangeText` |
| 四個等級的名字 | `SEVERITY[level].name` 與 `SEVERITY_LEVELS` |
| 下拉的名字與選項 | `KINDS`、`TIER_LABEL`、`LEVEL_FILTERS`、`EVIDENCE_FILTERS` |
| 展示版 | `SHOWCASE` |
| 手機或電腦 | `UpdateLog` 的 `mobile` |

全部都是現有的。

## 7. Data Models

沒有新的儲存。server 與前端共用的型別不改。前端改兩個元件的參數型別：`FilterMenu` 的 `count`、`TimeBar` 的 `unknownFrom`。

## 8. System Flows

進已完成頁：

```mermaid
sequenceDiagram
  participant O as 廠主
  participant P as 已完成頁
  participant A as 開站的關聯
  participant S as server
  O->>P: 進頁
  P->>A: 手上有哪些
  A-->>P: 已關任務的關聯
  alt 都有
    P->>O: 直接畫內容
  else 有缺的
    P->>S: 只讀缺的
    Note over P,O: 超過 0.3 秒畫占位塊
    S-->>P: 那幾筆
    P->>O: 畫內容
  end
```

| 名稱 | 是什麼 |
|---|---|
| 已完成頁 | `DonePage` |
| 開站的關聯 | `polledRelations` |
| server | `/api/relations?numbers=` |

多久一次、一次多貴：

| 東西 | 多久一次 | 一次做多少 |
|---|---|---|
| 補讀 | 進頁一次，之後只有多出手上沒有的編號時 | 每 200 個編號一個請求。全部都有時是零個。現在是 8 個 |
| `unheld()` | `App` 每一次重畫，畫面開著約每秒一次 | 掃一遍已關編號（約 1550 個），在記憶體 |
| 0.3 秒計時 | 每一次讀取一個 | 一個 `setTimeout` |
| 更新日誌的讀取 | 不變 | 不變 |

## 9. Testing Strategy

| 對象 | 測什麼 |
|---|---|
| 預覽參數 | 前端只放行列出的值；github 模式不看；沒帶時網址不變 |
| `useLate` | 299 毫秒是假、300 是真；變假馬上回假 |
| `FilterBar`、`TimeBar` | `count` 是 `null` 不寫數字；`unknownFrom` 起點是占位塊、自訂的開始欄是空的 |
| 請求預算 | 開站帶回全部已關關聯時，進已完成頁、再過幾輪輪詢，`/api/relations?numbers=` 是 0 次。缺兩筆時只讀那兩個編號一次 |
| `useClosedRelations` | 6.3 那兩張表的每一列；手機離開再回來不重讀；`reuseHeld` 是假時行為不變 |
| 占位塊（兩頁） | 0.3 秒前看不到、之後看得到；八筆；沒有「0 筆」「0 則」與「沒有符合的」；下拉沒有數量；讀取中改的條件讀完套用；超過 7 天有換頁占位、不超過沒有；下方沒有 |
| 已有內容 | 背景更新不回到占位塊 |
| 讀不到 | 寫出原因，沒有占位塊 |
| 展示版 | 更新日誌的占位塊沒有證據篩選、縮圖、按鈕 |
| 舊的測試 | 更新日誌「讀取中用首頁同一套進度條」那一條改成驗占位塊 |

高度有沒有跳、位置對不對、深色，測試看不到，由驗證站錄。

## 10. Integration & Migration Notes

順序照第 3 節。每一塊合併後畫面都完整可用。只有 DoneReuse 時，已完成頁多半直接出內容，讀取中還是「讀取中」一行。沒有資料搬移。

## 11. Open Questions / Risks

| 風險 | 處理 |
|---|---|
| #3522（標題不用粗體）改了字重，占位位置對不上 | 後做的那一筆檢查兩頁的字重與高度 |
| 一則已上線的都沒有時，讀完沒有等級圖，清單往上移 | 只有剛建的工廠會遇到。讀取中無從知道，照畫 |
| 手機清單的真的那一行比占位高（PR 連結撐到 44） | 只影響清單內每一行，不影響清單開始的位置 |
| 同一個 `key` 一開始沒有要讀的，之後才多出編號 | 6.3 規則 3。有測試 |

沒有要廠主回答的。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2 | DoneSkeleton、LogSkeleton |
| 1.3 | SharedLists |
| 1.4、1.5、1.6、1.7、1.8、1.9 | DoneSkeleton、LogSkeleton |
| 1.10、1.11、1.12 | DoneSkeleton、LogSkeleton（占位塊本身在 SharedLists） |
| 1.13 | DoneSkeleton、LogSkeleton |
| 1.14 | SharedLists、DoneSkeleton、LogSkeleton |
| 2.1、2.2、2.3 | SharedLists、DoneSkeleton、LogSkeleton |
| 2.4、2.5 | DoneSkeleton、LogSkeleton |
| 3.1、3.2、3.3、3.4、3.5、3.6 | DoneSkeleton |
| 4.1、4.2、4.3、4.4、4.5、4.6、4.7、4.8 | LogSkeleton |
| 5.1、5.2、5.3、5.4、5.5、5.6 | DoneReuse |

PreviewStates 不對到單一條驗收條件。它對到範圍界定的「預覽裡造得出讀取中與讀不到的情境」。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3467 | 不是，只是改同一個檔案。它加的等級下拉與等級圖已經在 code 裡 | 不用等 |
