# 設計文件 — update-log-levels

## 1. Overview

在更新日誌的時段列下面加一張等級圖，在篩選加一個「等級」下拉。資料全部來自現有的 `/api/update-log`：每一則已經帶 `severity`、`shipped_at`、`title`。server 不改，不打新請求。分格與統計寫成純函式，圖是一個新元件。另補預覽的初始資料，讓四個等級在預覽都看得到。

## 2. Goals / Non-Goals

**做：**
- 等級圖，電腦版與手機版，含展示版
- 格子的說明、點格子縮小範圍、「回到…」
- 「等級」篩選
- 預覽的初始資料與一個登記的情境

**不做：**
- 改 server、`/api/update-log` 的形狀、等級怎麼判
- 改已完成頁（它的圖、分格程式都不動）
- 改清單每一行、換頁、時段列本身
- 在圖上拖一段（原稿沒有）

## 3. Boundary Commitments

| Boundary | 內容 | 深度 |
|---|---|---|
| SeedData | 更新日誌在預覽的初始資料與情境登記 | Summary Only |
| LevelFilter | 「等級」篩選：篩選邏輯、網址、下拉 | Summary Only |
| LevelChart | 分格與統計、圖本身、左上那一句、時間軸、顏色、手機版面 | Full Block |
| ChartActions | 格子的說明、鍵盤、點格子、「回到…」 | Full Block |

順序：SeedData 先做。LevelFilter 與 LevelChart 都等 SeedData，兩者可以並行。ChartActions 等 LevelFilter 與 LevelChart。

## 4. Architecture

```mermaid
flowchart LR
  A[更新日誌的資料] --> B[搜尋與篩選]
  B --> C[時段]
  C --> D[按週換頁]
  D --> E[清單]
  C --> F[分格與統計]
  F --> G[等級圖]
  G --> B
  G --> C
```

| 方塊 | 是什麼 |
|---|---|
| 更新日誌的資料 | `useUpdateLogFeed()` 的 `items`，現有 |
| 搜尋與篩選 | `filterItems()`，多一個等級條件 |
| 時段 | `intervalOf()` 與 `inInterval()`，現有 |
| 按週換頁 | `weekPages()`，現有。只影響清單 |
| 分格與統計 | 新的純函式，吃換頁之前的那一批 |
| 等級圖 | 新元件。點格子時改篩選與時段（箭頭往回） |

圖與清單吃同一批資料（`UpdateLog.tsx` 的 `inRange`），所以兩邊一定對得起來。

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `seed/issues/9500.json` | 新增。從 9500 起的幾筆，已關、帶類型與等級標籤 | SeedData |
| `seed/specs/ulog-s1/spec.json` | 新增。`ulog-s1` 起，每一筆一個，`phase` 是 `done` | SeedData |
| `seed/specs/ulog-s1/update.json` | 新增。同上 | SeedData |
| `scripts/seed-verify.mjs` | 加這一筆要的初始資料檢查 | SeedData |
| `.factory/scenarios/3467-level-chart.json` | 新增。登記情境 | SeedData |
| `src/web/updatelog/model.ts` | `Filter` 多 `levels`，網址多 `sev` | LevelFilter |
| `src/web/updatelog/UpdateLog.tsx` | 「等級」下拉；畫圖；點格子與「回到…」 | LevelFilter、LevelChart、ChartActions |
| `src/web/updatelog/levelChart.ts` | 新增。分格與統計的純函式 | LevelChart |
| `src/web/updatelog/LevelChart.tsx` | 新增。圖；之後加說明與點擊 | LevelChart、ChartActions |
| `src/web/updatelog/LevelChart.module.css` | 新增。版面與說明框 | LevelChart、ChartActions |
| `src/web/updatelog/viewState.ts` | 多記 `beforeZoom` | ChartActions |

測試檔放在被測檔旁邊，檔名加 `.test`。`src/web/styles.css` 不改。

## 6. Components & Interfaces

### 6.1 SeedData（Summary Only）

在 seed 模式，更新日誌要看得到下面這些。時間以 `seed/now.txt` 為準。

| 要有 | 為了看什麼 |
|---|---|
| 最近 30 天裡，重大、重要、留意、一般各至少一則 | 四列都有格子 |
| 至少一則沒有等級 | 左上後半句。現在的資料已經有 |
| 某一天同一個等級至少 5 則 | 說明裡的「還有 N 則」 |
| 最近 24 小時裡至少兩個等級各一則 | 24 小時的圖 |
| 至少一則很長的標題 | 說明框的寬度 |

新增的則用有規格的形狀（`phase` 是 `done`，加 `update.json`），不用另造 PR。舊的初始資料不改。`npm run seed:verify` 加上表的檢查。

情境檔的內容：

| 欄位 | 值 |
|---|---|
| `name` | `更新日誌：等級圖` |
| `tasks` | `"all"` |
| `how` | seed 模式開 `#/update-log`，手機寬 390 開 `#/m/specs`。寫明哪一天有 5 則以上、按哪個時段看得到什麼 |
| `from` | `specs/update-log-levels/` |

### 6.2 LevelFilter（Summary Only）

`Filter` 多一個 `levels: SeverityLevel[]`。`filterItems()` 多一個條件：`levels` 是空的不篩；不是空的，只留 `severity` 在裡面的，`severity` 是 `null` 的不留。`isFilterActive()` 算進它。`parseFilter()` 與 `filterString()` 用 `sev` 參數，逗號分開，認不得的值丟掉。記住的方式跟類型一樣（網址加 `viewState.filter`），所以規格頁的返回連結自動帶著。

下拉放進現有的 `FilterBar`，在 `kind` 與 `evidence` 中間。選項順序是重大、重要、留意、一般，名字用 `SEVERITY[level].name`，數量照其他下拉，算全部的則。展示版有「類型」與「等級」兩個。

### 6.3 LevelChart（Full Block）

#### 分格與統計（`levelChart.ts`，純函式）

```ts
export interface LevelCell {
  from: number;   // 這一格的起，被時段起點切過
  to: number;     // 這一格的訖，被時段終點切過
  start: number;  // 對齊的起，寫時間軸與說明用
  items: Record<SeverityLevel, UpdateLogItem[]>; // 保持輸入順序：由新到舊
}

export interface LevelChartData {
  step: { minutes: number } | { days: number };
  cells: LevelCell[];
  totals: Record<SeverityLevel, number>;
  count: number;    // 這一批全部的則數
  unrated: number;  // severity 是 null 的則數
}

export function buildLevelChart(rows: UpdateLogItem[], interval: Interval, maxCells: number): LevelChartData;
```

| 規則 | 內容 |
|---|---|
| `rows` | 已經照搜尋、篩選、時段篩過（`inRange`）。不是換頁後的那一批 |
| 一格多長 | 依序試 5、10、15、30 分鐘，1、2、3、6、12 小時，1、2、3、7 天，再來 14、21…天。取第一個「實際格數不超過 `maxCells`」的 |
| 不到一天的對齊 | 本機時間，從當天 0:00 起算 |
| 一天以上的對齊 | 本機日曆日。最後一格停在時段訖那一刻之後最近的 0:00，往前每 N 天一格，直到蓋住時段的起 |
| 格數下限 | 至少一格，即使起訖相同 |
| 放進哪一格 | 最後一個 `from` 不晚於上線時間的那一格。比「現在」晚的算在最後一格 |
| 日光節約時間 | 用年月日組時間，不用固定的毫秒相加 |

原稿 `mock.html` 的程式在一天以上時用「起訖長度除以格長」算格數，起點附近的幾則可能漏掉。這裡改成往前補到蓋住起點。畫面的樣子不變。

`maxCells`：電腦版 32，手機版 10。

#### 元件（`LevelChart.tsx`）

```ts
interface Props {
  data: LevelChartData;
  interval: Interval;
  phrase: ReactNode;   // 時段的名字
  mobile: boolean;
}
```

版面照原稿的格線：第一欄是名字（電腦 96px，手機 52px），其餘每格等寬（`minmax(0, 1fr)`），格距 2px。外框是一張卡。`section` 帶 `aria-label="每段時間上線的等級"`，沒有標題、沒有問號。

| 部分 | 規則 |
|---|---|
| 左上 | `{phrase}上線 {count} 則`，`unrated` 大於 0 再接「，其中 N 則沒有等級」。`phrase`：時段是按鈕的用 `presetPhrase()`，自訂或點格子的用 `RangeText` |
| 列 | 重大、重要、留意、一般。名字後寫 `totals`，手機寫在名字下面 |
| 有則數的格 | 寫數字。電腦高 30px，手機 44px。`aria-label` 是「日期，等級 N 則」 |
| 空格 | 只畫一條底線，沒有文字，不能停 |
| 日期（`aria-label` 與說明用） | 不到一天：`M/D H:MM – H:MM`（對齊的起訖）。一天：`M/D`。多天：`M/D – M/D`（切過的起訖） |
| 時間軸 | 每 `ceil(格數 / 4)`（手機）或 `ceil(格數 / 10)`（電腦）格寫一個。不到一天寫 `start` 的時刻，一天以上寫日期 |

顏色：格子直接掛現有的 `sev` 加 `s3`、`s2`、`s1`、`s0`，底色與字色由 `styles.css` 既有規則給，跟等級標示同一份。`LevelChart.module.css` 只管大小、字級、圓角與 hover 外框，不寫任何色碼。模組裡的選擇器要蓋得過 `.update-log button` 的 `font: inherit` 與 `padding: 0`。深色由變數自己換。

什麼時候畫：`items` 讀到了而且至少一則。讀取中、讀不到、一則都沒有時不畫。篩完是 0 則照樣畫四列。

#### 畫面欄位從哪裡來

| 欄位 | 來源 |
|---|---|
| 每格的則數、列總數、沒有等級幾則 | `UpdateLogItem.severity`、`UpdateLogItem.shipped_at`（`src/shared/update-log.ts`），經 `buildLevelChart()` |
| 總則數 | `inRange` 的長度 |
| 時段的名字 | `TimeSelection` 與 `Interval`（`src/web/lists/time.ts` 的 `presetPhrase()`；`TimeBar.tsx` 的 `RangeText`） |
| 時間軸與日期 | `LevelCell.start`、`from`、`to` |
| 等級的名字 | `SEVERITY[level].name`（`src/shared/severity.ts`） |
| 顏色 | `src/web/styles.css` 的 `.sev.s3`、`.s2`、`.s1`、`.s0` 與 `--sev-*` |

全部都是現有的。沒有要新增的欄位或介面。

### 6.4 ChartActions（Full Block）

元件多三個 prop：

```ts
onPick: (level: SeverityLevel, cell: LevelCell, last: boolean) => void;
back: string | null;   // 「回到…」鈕的字；null 不畫
onBack: () => void;
```

有則數的格改成 `UnstyledButton`，空格不變。

#### 說明（只有電腦版）

用 Mantine `Tooltip`：滑過與鍵盤停住時開，手指不開；放在格子下面，放不下由它自己翻邊與平移，所以不超出畫面；最寬 360px，可換行。內容：第一行「日期　等級 N 則」，接著前 4 則標題（`items` 本來就由新到舊），超過 4 則加「還有 N 則」。點下去就關。外觀照原稿（頁面底色、框線、陰影），寫在模組樣式檔。手機版不掛 `Tooltip`。

Enter 由原生按鈕處理，等於點擊。

#### 點格子

| 步驟 | 內容 |
|---|---|
| 1 | 圖上超過一格，而且現在沒有 `zoom`：把目前勾的 `levels` 記進 `viewState.beforeZoom` |
| 2 | `levels` 改成只有那一級。搜尋、類型、證據不動 |
| 3 | 圖上超過一格：時段的 `zoom` 設成那一格的 `from`、`to`；時段是「到現在」而且點的是最後一格時，`to` 是 `null` |
| 4 | 圖上只有一格：只做第 2 步 |

`zoom` 是 `TimeSelection` 現有的欄位。`TimeBar` 看到它就讓時段按鈕全部不亮、起訖那一顆亮，不用改。`preset` 與 `custom` 保留原值。

元件的 key 帶格子的起點，換時段之後格子重新建立，焦點與說明框一起收掉。

#### 回到

| 事件 | 結果 |
|---|---|
| 有 `zoom` | 左上右側畫鈕：`custom` 不是空的寫「回到自訂的時段」，否則寫「回到」加 `presetPhrase()` |
| 按「回到…」 | `zoom` 清掉；`levels` 設回 `beforeZoom`；`beforeZoom` 清掉 |
| 再點一格 | 已經有 `zoom`，不覆寫 `beforeZoom` |
| 按時段按鈕、套用自訂、按「看全部」 | `zoom` 本來就清掉，`beforeZoom` 一起清 |
| 離開更新日誌 | `viewState` 現有的重設多清一個 `beforeZoom` |

`beforeZoom` 放 `viewState`，不放元件 state：看規格再返回時，元件重新掛載，「回到…」仍然回得去。型別是 `SeverityLevel[] | null`。不寫瀏覽器儲存。

手機版的鈕高 44px。

## 7. Data Models

沒有新的儲存，沒有 server 端的型別改變。前端多兩個記憶體欄位：

| 欄位 | 在哪 | 型別 |
|---|---|---|
| `Filter.levels` | `model.ts` | `SeverityLevel[]` |
| `ViewState.beforeZoom` | `viewState.ts` | `SeverityLevel[] \| null` |

## 8. System Flows

```mermaid
sequenceDiagram
  participant O as 廠主
  participant C as 等級圖
  participant P as 更新日誌頁
  O->>C: 點一格
  C->>P: 等級與那一格
  P->>P: 記下原本的等級，改篩選與時段
  P->>C: 重新分格
  P->>O: 清單只剩那幾則
  O->>C: 按回到
  C->>P: 回到
  P->>C: 原本的時段與等級
```

| 名稱 | 是什麼 |
|---|---|
| 等級圖 | `LevelChart` |
| 更新日誌頁 | `UpdateLog` |

**重算多久一次：** 資料、篩選、時段改變時，加上「現在」每分鐘走一次。一次是把這一批則走一遍（幾百則、最多 32 格），在記憶體裡。不打請求、不讀檔、不新增計時器。

## 9. Testing Strategy

| 對象 | 測什麼 |
|---|---|
| `levelChart.ts` | 各時段的格長與格數（電腦與手機的上限）；超過 7 天的整數倍；起點附近的則不漏；比「現在」晚的在最後一格；各列總數加起來等於有等級的則數 |
| `model.ts` | 等級多選、跟其他條件一起、沒有等級的不列、`sev` 網址來回 |
| 元件 | 四列、空格、左上那一句、時間軸；換時段、搜尋、篩選跟著變，換頁不變；讀取中與沒有資料不畫 |
| 操作 | 點格子後的時段、等級、清單；「回到…」的三種字與還原；再點一次仍回到原本；只有一格時不換時段；說明的 4 則與「還有 N 則」；手機沒有說明 |
| 展示版 | 有圖、有「等級」下拉 |
| 樣式 | 模組樣式檔裡沒有色碼 |

版面寬度、深色、說明框不超出畫面，測試看不到，由驗證站錄。

## 10. Integration & Migration Notes

順序照第 3 節。每一塊合併後畫面都完整可用：只有 LevelFilter 時多一個下拉；只有 LevelChart 時圖只能看。沒有資料搬移。`sev` 是新的網址參數，舊網址照常。

## 11. Open Questions / Risks

| 風險 | 處理 |
|---|---|
| 點格子勾上的「等級」，離開更新日誌再回來仍勾著，但時段回到「全部」、「回到…」不見 | 照已核准的 7.7：跟類型一樣記住。按「清除全部」清掉 |
| 手機點一格後，時間軸可能只寫「0:00」好幾次 | 照原稿。requirements「畫面」那一節已寫明 |
| 新的初始資料讓別的測試的筆數變了 | 測試照慣例從 `seed/` 讀；寫死的那幾支由 SeedData 那一塊一起改 |

沒有要廠主回答的。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5、1.6、1.7 | LevelChart |
| 1.8、1.9、1.10、1.11、1.12、1.13、1.14 | LevelChart |
| 2.1、2.2、2.3、2.4、2.5、2.6 | LevelChart |
| 3.1、3.2、3.3、3.4、3.5、3.6、3.7、3.8、3.9、3.10 | LevelChart |
| 4.1、4.2、4.3、4.4、4.5、4.6、4.7、4.8 | LevelChart |
| 5.1、5.2、5.3、5.4、5.5、5.6、5.7、5.8、5.9 | ChartActions（5.8 的 `aria-label` 由 LevelChart 先放） |
| 6.1、6.2、6.3、6.4、6.5、6.6、6.7、6.8、6.9、6.10 | ChartActions |
| 7.1、7.2、7.3、7.4、7.5、7.6、7.7 | LevelFilter |
| 8.1、8.2、8.3、8.4 | LevelChart |
| 8.5、8.6、8.7 | ChartActions |

SeedData 不對到單一條驗收條件：它讓 1.2、1.10、5.3 與 3.5 在預覽看得到。
