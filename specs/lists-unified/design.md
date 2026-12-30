# 設計文件 — lists-unified

## 1. Overview

已完成頁與更新日誌的上半部換成同一套：搜尋、多選篩選、時段、按週換頁。

做一組共用的元件與計算，兩頁各自接上。只改前端。不加路由，不改 server，不改資料格式。

畫面照 `docs/design/lists-unified/` 的「篩選與換頁」那一節，時段照 `docs/design/done-time-range/`。

## 2. Goals / Non-Goals

**做：**
- 搜尋、篩選、時段、換頁做成一份，兩頁共用。
- 時段改成從現在往回推，可以自訂起訖。
- 清單按週換頁，一週全部列出。
- 兩頁拿掉看得到的標題。

**不做：**
- `requirements.md`「本次範圍不包含」那幾條。
- 改 `specs/done-page/`、`specs/update-log-redesign/` 兩份舊規格。

## 3. Boundary Commitments

| Boundary | 內容 | 深度 |
|---|---|---|
| 共用的條件列與換頁 | 時段與週的計算，搜尋、篩選、時段、換頁四個元件 | Full Block |
| 已完成頁 | 已完成頁接上共用元件，多選條件，時段跟著走，拿掉標題 | Summary Only |
| 更新日誌 | 更新日誌接上共用元件，依時段列出與換頁，拿掉標題 | Summary Only |

先做「共用的條件列與換頁」。另外兩個等它，彼此不用等。

## 4. Architecture

```mermaid
flowchart LR
  L[共用的計算] --> C[共用的元件]
  C --> D[已完成頁]
  C --> U[更新日誌]
  N[現在，到分鐘] --> D
  N --> U
```

| 圖上的字 | 是什麼 |
|---|---|
| 共用的計算 | `src/web/lists/` 的純函式。不讀時鐘，不讀狀態 |
| 共用的元件 | 同一個資料夾的四個元件。不存時段、篩選、週，那些在各頁 |
| 現在，到分鐘 | `App` 從 server 給的時間往下算，秒數歸零再交給兩頁 |

**為什麼狀態放在各頁：** 已完成頁離開就回到預設，更新日誌從規格頁回來要還原。兩邊的記法不同。

**為什麼「現在」只到分鐘：** 畫面上的時間只寫到分鐘。每秒換一次的話，三百多行的清單每秒重畫。

## 5. File Structure Plan

| 檔案 | 做什麼 | 哪一個 Boundary |
|---|---|---|
| `src/web/lists/time.ts` | 新增。時段的型別與計算 | 共用的條件列與換頁 |
| `src/web/lists/weeks.ts` | 新增。按週分頁 | 共用的條件列與換頁 |
| `src/web/lists/SearchBox.tsx` | 新增。搜尋列 | 共用的條件列與換頁 |
| `src/web/lists/FilterBar.tsx` | 新增。多選下拉與「清除全部」 | 共用的條件列與換頁 |
| `src/web/lists/TimeBar.tsx` | 新增。八顆按鈕、起訖鈕、自訂 | 共用的條件列與換頁 |
| `src/web/lists/WeekPager.tsx` | 新增。換頁 | 共用的條件列與換頁 |
| `src/web/lists/lists.module.css` | 新增。四個元件的樣式，含手機 | 共用的條件列與換頁 |
| `src/web/lists/time.test.ts` | 新增 | 共用的條件列與換頁 |
| `src/web/lists/weeks.test.ts` | 新增 | 共用的條件列與換頁 |
| `src/web/lists/lists.test.tsx` | 新增。四個元件與樣式 | 共用的條件列與換頁 |
| `src/web/icons/index.ts` | 多一個日曆圖示 | 共用的條件列與換頁 |
| `src/web/done/DonePage.tsx` | 接共用元件，拿掉標題、問號、「再列 100 筆」 | 已完成頁 |
| `src/web/done/model.ts` | 時段改用共用的，三個條件改成多選 | 已完成頁 |
| `src/web/done/DoneList.tsx` | 不再收「列到第幾筆」 | 已完成頁 |
| `src/web/done/DonePage.module.css` | 拿掉舊的條件列樣式 | 已完成頁 |
| `src/web/App.tsx` | 把到分鐘的「現在」交給兩頁 | 已完成頁、更新日誌 |
| `CONTEXT.md` | 拿掉「已完成」的區塊說明 | 已完成頁 |
| `src/web/done/DonePage.test.tsx` | 改成新的條件、時段、換頁 | 已完成頁 |
| `src/web/done/model.test.ts` | 改成新的時段與多選 | 已完成頁 |
| `src/web/done/DonePageCss.test.ts` | 改成新的樣式 | 已完成頁 |
| `src/web/updatelog/UpdateLog.tsx` | 接共用元件，依時段列出，拿掉選週的下拉 | 更新日誌 |
| `src/web/updatelog/model.ts` | 拿掉只給舊換頁用的分週 | 更新日誌 |
| `src/web/updatelog/viewState.ts` | 記時段與週，離開更新日誌就回到預設 | 更新日誌 |
| `src/web/updatelog/updatelog.css` | 拿掉舊的條件列與換頁樣式 | 更新日誌 |
| `src/web/mobile/MobileSpecs.tsx` | 把「現在」傳給清單 | 更新日誌 |
| `src/web/poll/clock.ts` | 可以指定幾毫秒換一次 | 更新日誌 |
| `src/web/updatelog/UpdateLog.test.tsx` | 改成新的條件列、時段、換頁 | 更新日誌 |
| `src/web/updatelog/UpdateLog.showcase.test.tsx` | 展示版沒有「證據」，「現在」是快照時間 | 更新日誌 |
| `src/web/updatelog/model.test.ts` | 跟著 `model.ts` 改 | 更新日誌 |
| `src/web/mobile/MobileSpecs.test.tsx` | 跟著新的條件列改 | 更新日誌 |

## 6. Components & Interfaces

### 共用的條件列與換頁（Full Block）

#### 6.1 時段

`time.ts`：

```ts
type Preset = "1h" | "3h" | "8h" | "24h" | "48h" | "7d" | "30d" | "all";
interface Span { from: number; to: number | null }   // to 是 null：到現在
interface TimeSelection { preset: Preset; custom: Span | null; zoom: Span | null }
interface Interval { from: number; to: number; live: boolean }

function intervalOf(sel: TimeSelection, now: number, earliest: number | null): Interval;
function inInterval(at: number, i: Interval): boolean;
function rangeText(i: Interval): string;
function presetPhrase(p: Preset): string;
function toMinute(iso: string): string;
```

| 規則 | 內容 |
|---|---|
| 哪一段生效 | `zoom`，沒有就 `custom`，再沒有就 `preset` |
| 按鈕的起點 | 現在減 1、3、8、24、48、168、720 小時 |
| `all` 的起點 | `earliest` 那天的 0:00。沒有資料是今天 0:00。結束是現在 |
| `live` | 按鈕永遠是真。`custom` 與 `zoom` 是 `to === null` |
| `live` 時的 `to` | `now` |
| `inInterval` | `at >= from`，而且 `live` 或 `at < to`。`live` 沒有上限 |
| `rangeText` | `12/29 21:47 → 現在`。固定而同一天：`12/30 8:00 → 15:00`。跨天：`12/29 8:00 → 12/30 15:00` |
| `presetPhrase` | 「最近 1 小時」到「最近 30 天」，`all` 是「全部時間」 |
| `toMinute` | 秒與毫秒歸零。讀不懂的字串回空字串 |

**拖出來的一段要在選的當下記住 `to` 是不是 `null`。** 事後拿 `to` 跟現在比的話，過一分鐘就變成固定的一段。

#### 6.2 按週分頁

`weeks.ts`：

```ts
interface Pager { week: number; from: number; to: number; count: number; newer: number | null; older: number | null }

function weekPages<T>(rows: T[], at: (row: T) => number, interval: Interval, week: number | null):
  { rows: T[]; pager: Pager | null };
```

`rows` 已經照時段篩過、由新到舊。`week` 是那一週週一 0:00 的毫秒，`null` 是最新一週。

| 情況 | 結果 |
|---|---|
| `to - from` 不超過 7 天 | 全部列出，`pager` 是 `null` |
| 有符合的週少於兩個 | 全部列出，`pager` 是 `null` |
| 其他 | 只回那一週的，`pager` 有值。週一開始，本機時間 |
| 整週沒有 | 不出現在週的清單裡，`newer` 與 `older` 直接跳過 |
| 記住的 `week` 不在清單裡 | 用比它舊的最近一週，沒有就最舊的 |
| `newer` 或 `older` 沒有 | `null`，那一顆不能按 |

`from` 與 `to` 是換頁上寫的起訖：週一與週日，裁到時段裡。結束取時段的結束與那一週最晚一筆兩者較晚的，再跟週日取較早的。

**各頁記週一，不記第幾頁。** 資料自己更新時，多出一週也停在原本那一週。`week` 是 `null` 而畫出了換頁時，各頁把 `pager.week` 記下來。

#### 6.3 搜尋與篩選

```ts
interface FilterMenu {
  key: string;
  name: string;
  options: { key: string; label: string; count: number }[];
  selected: string[];
}

SearchBox: { value: string; placeholder: string; onChange(text: string): void }
FilterBar: {
  menus: FilterMenu[];
  active: boolean;                        // 有搜尋字或任何勾選
  onToggle(menu: string, option: string): void;
  onClear(menu: string): void;
  onClearAll(): void;
}
```

| 規則 | 內容 |
|---|---|
| 搜尋框 | 自己占一整列。`placeholder` 同時是 `aria-label` |
| 下拉 | 一次只開一個。按下拉與它的按鈕以外的地方就關 |
| 按鈕上的字 | 名稱，加勾的名稱用「、」分開，照選項的順序 |
| 「清除全部」 | `active` 為真才出現 |
| 選項 | Mantine `Checkbox`，右邊寫 `count`，等寬數字 |

四個下拉排成一組，邊框合一，照 `UpdateLog` 現在的樣子。

#### 6.4 時段列與自訂

```ts
TimeBar: {
  selection: TimeSelection;
  interval: Interval;
  now: number;
  onPreset(p: Preset): void;    // 各頁清掉 custom 與 zoom
  onCustom(span: Span): void;   // 各頁清掉 zoom
}
```

| 東西 | 行為 |
|---|---|
| 八顆按鈕 | `custom` 或 `zoom` 有值時全部 `aria-pressed="false"` |
| 起訖鈕 | 日曆圖示加 `rangeText`。`custom` 或 `zoom` 有值時是亮的 |
| 打開自訂 | 開始、結束填 `interval` 的起訖，「到現在」照 `interval.live`，焦點到開始欄 |
| 兩個欄位 | Mantine `TextInput type="datetime-local"`，本機時間，到分鐘。`max` 是現在 |
| 「到現在」打勾 | 結束欄不能改，套用的 `to` 是 `null` |
| 快速填入 | 今天：今天 0:00 到現在。昨天：昨天 0:00 到今天 0:00。只填欄位 |
| 套用 | 呼叫 `onCustom`，關掉，焦點回起訖鈕 |
| 取消、Esc | 關掉，不呼叫，焦點回起訖鈕。Esc 不再往外傳 |

「套用」不能按時，左邊寫原因，照這個順序取第一個：

| 條件 | 字 |
|---|---|
| 有一欄是空的 | 日期時間沒填完 |
| 開始不早於結束 | 開始要早於結束 |
| 結束晚於現在 | 結束不能晚於現在 |

填的內容只活在元件裡，每次打開重填。

#### 6.5 換頁

```ts
WeekPager: { pager: Pager; unit: "筆" | "筆子任務" | "則"; onPick(week: number): void }
```

依序：`‹ 較新一週`、`12/21 – 12/27　115 筆`、`較舊一週 ›`。中間是文字，不是按鈕。

各頁在清單上下各放一個。下面那一個的 `onPick` 另外捲到清單開頭。

#### 6.6 樣式

顏色用 Mantine 變數，亮暗自動跟。

`.update-log button` 與手機外殼的 `.m-shell button` 會蓋掉單一類別的樣式。這一份的按鈕樣式用兩個類別寫。

700px 以下，照 `mock.html`：

| 東西 | 手機 |
|---|---|
| 下拉的那一組 | 占滿一列，每一顆等分。「清除全部」自己一列 |
| 按鈕上勾的名稱 | 寫不下就截斷加「…」 |
| 下拉選單 | 占滿寬度，每一個選項至少 44px |
| 時段按鈕 | 4 顆一列共兩列 |
| 起訖鈕 | 自己占滿一列 |
| 自訂 | 接在起訖鈕下面，不浮在上面 |
| 搜尋框與全部按鈕 | 至少 44px |
| 換頁 | 三樣在同一列 |

#### 6.7 畫面上的欄位

| 欄位 | 從哪裡來 |
|---|---|
| 下拉的名稱、選項、數量、勾選 | 各頁組的 `FilterMenu` |
| 搜尋字 | 各頁的狀態 |
| 起訖 | `intervalOf` 的結果 |
| 哪一顆按鈕亮 | `TimeSelection` |
| 換頁的起訖、筆數、能不能按 | `Pager` |

### 已完成頁（Summary Only）

由上到下：搜尋、篩選、時段、圖、換頁、清單、換頁。拿掉 `h1` 那一列與 `HelpButton`，留一個看不到的 `h1`「已完成」（Mantine `VisuallyHidden`）。`CONTEXT.md` 的「#### 已完成」一起拿掉，不然區塊說明的測試會紅。

`Query` 改成：`time: TimeSelection`、`mode`、`text`、`kinds: string[]`、`levels: SeverityLevel[]`、`results: ("back" | "wont")[]`。同一組符合一個就算，組跟組之間都要符合。`model.ts` 舊的時段型別與 `intervalOf` 拿掉。

| 事 | 做法 |
|---|---|
| 打開時 | `preset: "24h"`，`custom`、`zoom` 是 `null` |
| 下拉的數量 | 目前主任務或子任務全部已結束的任務，不看時段與條件 |
| `earliest` | 全部已結束任務最早的結束時間，照現在的算法 |
| 圖的上方 | 按鈕：`presetPhrase` 加「完成」。自訂或拖的：`rangeText` 加「完成」 |
| 在圖上拖 | 設 `zoom`。右端碰到現在時 `to` 是 `null` |
| 「回到…」 | 清掉 `zoom`。之前有 `custom` 寫「回到自訂的時段」，沒有寫「回到」加 `presetPhrase` |
| 清單 | `buildView` 的 `rows` 再過 `weekPages`。圖與兩個數字用整個時段 |
| 回到最新一週 | 改搜尋、篩選、時段、主任務子任務時 |
| 看全部 | 「全部時間有 N 筆，看全部」換成 `preset: "all"` |

| 畫面上的欄位 | 從哪裡來 |
|---|---|
| 類型、等級、退回過、不做的數量 | `DoneTask.kind`、`severity.level`、`back`、`wontDo` |
| 起訖、長條 | `DoneTask.closedAt` 與傳進來的 `now` |
| 清單每一行 | 照現在，不改 |

**現在。** `App` 把 `toMinute(clockNow)` 傳給 `DonePage`，空字串時照舊用 `poll.lastOk` 或打開時的時間。電腦與手機都是。`DonePage` 用 `memo` 包起來，`App` 每秒重畫時它不重畫。

### 更新日誌（Summary Only）

由上到下：搜尋、篩選、時段、換頁、清單、換頁。多一個看不到的 `h1`「更新日誌」。篩選是「類型」「證據」，展示版沒有「證據」。網址的查詢參數照舊，不加時段。

清單的順序：`filterItems`，再用 `inInterval` 篩 `shipped_at`，再 `weekPages`，再 `dayGroups`。有搜尋字或勾選時，小事照舊全部攤開。拿掉「共 N 則」與選週的下拉。

| 情況 | 畫什麼 |
|---|---|
| 一則都沒有 | 「還沒有更新」 |
| 目前時段沒有 | 「這段時間沒有符合的更新」 |
| 目前時段沒有而全部時間有 | 多一顆「全部時間有 N 則，看全部」，按了換成 `all`。N 是過了搜尋與篩選的則數 |

**狀態。** `viewState` 多 `time`，`week` 改記週一的毫秒。打開時是 `all` 與 `null`。網址換到不是 `#/update-log` 或 `#/m/specs` 開頭的地方，兩個回到預設。手機的分頁窗格不卸載，掛著的清單也要一起回到預設。篩選照舊留著。

**現在。** 照這個順序取第一個有的：

| 版本 | 來源 |
|---|---|
| 展示版 | `getSnapshotTime()`，沒有就 `feed.built_at` |
| 其他 | `now`，沒有就 `feed.built_at` |

兩個都沒有時畫讀取畫面。`now` 由 `App` 傳進 `UpdateLog` 與 `MobileSpecs`，是 `useClock(ready?.info.now, 在更新日誌那幾頁, speed, 60000)`。

| 畫面上的欄位 | 從哪裡來 |
|---|---|
| 類型的數量 | `tierOf(item)`，讀 `UpdateLogItem.tier` 與 `kind` |
| 證據的數量 | `UpdateLogItem.evidence` |
| 搜尋 | `title`、`summary`、`issue` |
| 時段、分週、分天 | `shipped_at` |
| 「還有 N 則」 | `minor` |

## 7. Data Models

不改。時段、篩選、週只在記憶體。不寫 `localStorage`，時段不寫進網址。

## 8. System Flows

按「30 天」：

1. 該頁把 `preset` 換成 `30d`，清掉 `custom`、`zoom`、記住的週。
2. `intervalOf` 算起訖。
3. 清單照時段篩，`weekPages` 回最新一週。
4. 已完成頁的圖與數字用整個時段。

多久算一次、一次多貴：

| 東西 | 多久一次 | 一次做什麼 |
|---|---|---|
| 已完成頁的清單與圖 | 畫面開著每分鐘一次。資料進來、條件改了各一次 | 走過全部已結束的任務 |
| 更新日誌的清單 | 同上 | 走過全部的則 |
| 畫清單 | 同上 | 一週全部的行。量到最多的一週 329 筆 |
| 網路請求 | 不增加 | 更新日誌照舊打開時讀一次 |

沒有新的請求。更新日誌多一個每秒檢查的計時器，只有分鐘換了才重畫。

## 9. Testing Strategy

**CI 跑得到的：**

| 測什麼 | 怎麼測 |
|---|---|
| 起訖、往回推、`live` | `time.test.ts`，傳固定的 `now` |
| 按週分頁、跳過空的週、記住的週不見了 | `weeks.test.ts` |
| 下拉、自訂的填值與三種錯、換頁 | `lists.test.tsx` |
| 兩頁接上之後的行為 | `DonePage.test.tsx`、`UpdateLog.test.tsx` |
| 請求與重算預算：已完成頁同一分鐘內放 30 秒，清單與圖不重算 | `DonePage.test.tsx` 數 `buildView` 的次數，上限是資料進來的次數加 1 |
| 請求預算：更新日誌放 60 秒，`/api/update-log` 只打 1 次 | `UpdateLog.test.tsx` |
| 手機的高度、4 欄、不浮起來 | 讀樣式檔比對 |

**預覽裡看的。** 版面、截斷、左右捲動要在預覽看。情境用已經登記的，不用新增，初始資料不用改：

| 要看什麼 | 情境的名字 |
|---|---|
| 已完成頁的條件、時段、換頁、手機 | 「已完成頁：預設」 |
| 已完成頁的時間跟著走 | 「等了多久加速往前走」，開 `#/done` |
| 更新日誌的條件、時段、換頁、手機 | 「光箱：很多張的縮圖列，沒有標註」的 `#/update-log` |
| 展示版沒有「證據」 | 「展示版」 |

預覽的「現在」固定在 2026-12-04 12:00 UTC。展示版的「現在」是快照時間，24 小時內沒有資料，只看「全部」。

## 10. Integration & Migration Notes

三個 PR。「共用的條件列與換頁」先。沒有資料要搬。

#3463 改同兩頁的清單。後做的那一筆，照任務內文一起檢查清單的每一列與手機的排法。

## 11. Open Questions / Risks

沒有要廠主回答的題目。

| 風險 | 說明 | 怎麼看 |
|---|---|---|
| 更新日誌的「現在」可能慢 | 它是打開控制台時 server 給的時間加上經過的時間。電腦睡眠過就可能慢，重新整理就準 | 不處理 |
| 一週三百多行一次畫出來 | 手機可能卡一下 | 預覽資料沒有這麼多。合併後在正式的控制台看 |
| 中間某一筆合併後兩頁不一樣 | 已完成頁與更新日誌各自合併 | 兩筆都上線就一樣 |

## 12. Requirements Traceability

| 驗收條件 | Boundary | 哪一節 |
|---|---|---|
| 1.1 | 已完成頁 | 已完成頁 |
| 1.2 | 更新日誌 | 更新日誌 |
| 1.3、1.4 | 共用的條件列與換頁 | 4、6.3 |
| 1.5 | 已完成頁 | 已完成頁。元件收 `placeholder`（6.3） |
| 1.6 | 更新日誌 | 更新日誌 |
| 1.7 | 已完成頁 | 已完成頁 |
| 1.8 | 更新日誌 | 更新日誌 |
| 1.9 | 已完成頁、更新日誌 | 兩節 |
| 1.10 | 共用的條件列與換頁 | 6.6 |
| 2.1、2.3、2.4、2.5 | 已完成頁 | 已完成頁 |
| 2.2、2.6、2.7 | 更新日誌 | 更新日誌 |
| 2.8、2.9、2.14、2.15、2.16 | 共用的條件列與換頁 | 6.3 |
| 2.10、2.11 | 已完成頁、更新日誌 | 兩節 |
| 2.12 | 已完成頁、更新日誌 | 兩節。元件畫 `count`（6.3） |
| 2.13 | 已完成頁 | 已完成頁 |
| 2.17、2.18 | 已完成頁、更新日誌 | 6.3 的 `onClearAll`。各頁清條件、留時段 |
| 2.19 | 已完成頁 | 已完成頁 |
| 2.20、2.21 | 更新日誌 | 更新日誌 |
| 3.1、3.2、3.10、3.11 | 共用的條件列與換頁 | 6.1、6.4 |
| 3.3、3.8、3.12、3.13 | 已完成頁 | 已完成頁 |
| 3.4、3.9 | 更新日誌 | 更新日誌 |
| 3.5、3.6、3.14 | 共用的條件列與換頁 | 6.1 |
| 3.7 | 已完成頁、更新日誌 | 6.4 的 `onPreset` |
| 4.1、4.2、4.3、4.4、4.5、4.6、4.7、4.9、4.10 | 共用的條件列與換頁 | 6.4 |
| 4.11、4.12、4.13、4.14、4.15、4.17 | 共用的條件列與換頁 | 6.4 |
| 4.8、4.16 | 已完成頁、更新日誌 | 6.4 的 `onCustom`、`onPreset` |
| 5.1、5.2、5.3、5.4、5.5、5.6 | 已完成頁 | 已完成頁、6.1 |
| 6.1、6.2、6.4、6.7 | 共用的條件列與換頁 | 6.1 |
| 6.3、6.5 | 已完成頁 | 已完成頁、6.2 |
| 6.6 | 更新日誌 | 更新日誌 |
| 7.1、7.2、7.8、7.9、7.10 | 共用的條件列與換頁 | 6.2 |
| 7.3、7.7、7.14、7.15 | 共用的條件列與換頁 | 6.5 |
| 7.4、7.5、7.6、7.11、7.16、7.17 | 已完成頁、更新日誌 | 兩節、6.5 |
| 7.12、7.13 | 已完成頁 | 已完成頁 |
| 7.18 | 更新日誌 | 更新日誌 |
| 8.1、8.2、8.3、8.4、8.5、8.6、8.7 | 更新日誌 | 更新日誌 |
| 9.1、9.2、9.3、9.4、9.5、9.6、9.7、9.8 | 共用的條件列與換頁 | 6.6 |
| 9.9 | 已完成頁、更新日誌 | 6.6，兩頁在預覽看 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3435 | 是：`intervalOf`，它已經在 code 裡 | 用同一個名字 `intervalOf`。搬到 `src/web/lists/time.ts`，參數換成 `TimeSelection`。不用等 |
| #3463 | 不是，只是改同一個檔案。它改清單的連結、抽屜、手機每一行的排法，這一筆改清單上面的條件與換頁 | 不用等 |
| #3470 | 不是，只是改同一個檔案。它在 `App.tsx` 接外迴圈的狀況，這一筆接兩頁的「現在」 | 不用等 |
