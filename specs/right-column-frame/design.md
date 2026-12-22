# 技術設計 — right-column-frame

## 1. Overview

改任務頁右欄的外框與文字層次：區塊標題縮小且不帶問號、區塊之間用細線、右欄在三欄版面下不再 sticky、沒有最大高度與自己的捲軸、共通的寬度與換行規則。改的是 `src/web/task/InfoRail.tsx` 的 `Block` 與 `PullRow` 周邊、`src/web/styles.css` 的右欄規則。不新增資料來源，不發新請求。

畫面照 `docs/design/task-right-column/task-right-column.html`（必須遵循），不重畫。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `Block` 標題 12 px、600、淡色，不畫問號 | 「這筆任務」的 chip 與問號說明（#2378） |
| 區塊之間一條細線，不一區一個框 | 拿掉子任務與執行紀錄（#2379）。拿掉之前照樣套外框 |
| 三欄版面右欄：無 sticky、無 max-height、無捲軸 | 「決定」一區的樣式與跳轉（#2380） |
| 抽屜 320 px（或 90%），內容太高就捲 | 完整歷史連結與歷史頁（#2381） |
| 三層文字與換行規則 | 左欄的 sticky 與捲軸 |

## 3. Boundary Commitments

| Boundary | 內容 | 完成之後 |
|---|---|---|
| A. 外框與捲動 | `Block` 改用自己的標題元素、區塊之間細線；`styles.css` 把右欄從左右欄共用規則拆出來：不 sticky、不限高、不捲；抽屜保留捲動 | 右欄跟頁面捲；標題 12 px 無問號；抽屜可捲；左欄不變 |
| B. 文字三層與換行 | `.info-rail` 底下的文字層次與換行規則；`PullRow`、決定、標籤經過、子任務等現有內容套上；卡住與被擋住用粗體層 | 沒有該處理的事時沒有粗體（標題除外）；最長值不橫向溢出 |

順序 A → B。B 的規則寫在 A 建好的 `.info-rail` 結構上，所以 B 等 A。

## 4. Architecture

純前端 CSS 與一個小元件的改動。`Block` 不再用 `Heading`（它一定帶 `HelpButton`，而且別處還在用，不動它），改成自己的 `<h3 className="info-title">`。

右欄現在跟左欄共用 `.three-col-left, .three-col-right` 一條規則（sticky、`max-height: 100vh`、`overflow-y: auto`）。拆法：共用規則只留底色、邊框、圓角、padding；`position: sticky; top: 0; max-height; overflow-y` 只留給 `.three-col-left`。右欄的抽屜規則（`@container` 內）本來就自己寫 `position: fixed`，補上 `overflow-y: auto`。`TaskLinkDrawer.module.css` 的單欄規則把右欄設成 `position: static; max-height: none`，拆完仍然有效，不用改。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/InfoRail.tsx` | 改：`Block` 的標題；不動 `prStuck`、`task` 區的內容（#2378 改它） | A |
| `src/web/task/InfoRail.test.tsx` | 改：標題沒有問號、標題元素；粗體只在卡住與被擋住 | A、B |
| `src/web/styles.css` | 改：拆開左右欄共用規則；`.info-rail`、`.info-title`、區塊細線、三層文字、換行規則 | A、B |
| `src/web/task/columnsStyle.test.ts` | 改：右欄不再斷言 sticky 以外的舊規則；加右欄無 sticky、無 max-height | A |
| `src/web/task/railFrameStyle.test.ts` | 新增：斷言 `styles.css` 的右欄規則（見第 9 節） | A、B |

## 6. Components & Interfaces

### A. 外框與捲動（Full Block）

畫面上的每一個欄位從哪來：

| 畫面上的欄位 | 來源 |
|---|---|
| 區塊標題文字 | `Block` 現有的 `title` prop（「這筆任務」「子任務」等），不新增 |
| 區塊之間的線 | 純 CSS：`.info-rail > section + section` 的 `border-top` |

`Block` 的介面：`{ name: string; title: string; children: ReactNode }` 不變。輸出改成 `<section data-info aria-label><h3 className="info-title">{title}</h3>{children}</section>`。**不再有 `HelpButton`。** `data-info` 屬性保留（現有測試與 #2379、#2380、#2381 靠它找區塊）。

樣式規則：

- `.info-title`：`font-size: 12px; font-weight: 600; color: var(--mantine-color-dimmed)`；`margin: 0 0 6px`。
- `.info-rail > section + section`：`border-top: 1px solid var(--mantine-color-default-border); padding-top: 10px; margin-top: 10px`。沒有 `border` 四邊，沒有底色。
- `.three-col-left`：保留 `position: sticky; top: 0; max-height: 100vh; overflow-y: auto`。
- `.three-col-right`：沒有 `position`、`max-height`、`overflow`。
- 三欄版面的欄寬 300 px 已在 `.three-col-body` 的 `grid-template-columns`；抽屜 `width: min(320px, 90vw)` 已在 `@container`，不改值，只在抽屜規則加 `overflow-y: auto`。

邊界條件：窄視窗抽屜關著時 `display: none`，不受影響。`TaskLinkDrawer` 的單欄模式右欄是 `position: static`，同樣不長捲軸。

### B. 文字三層與換行（Full Block）

三層以三個 class 表達，掛在 `.info-rail` 底下：

| class | 規則 | 用在 |
|---|---|---|
| `.info-muted` | 12–13 px、`color: var(--mantine-color-dimmed)` | 欄位名、時間、空狀態、備註 |
| 預設（無 class） | 13–14 px、一般色 | 值、內文 |
| `.info-bold` | 14 px、600 | 只給 PR 卡住的原因、被擋住的那一行 |

畫面上的每一個欄位從哪來：

| 欄位 | 來源 |
|---|---|
| 是否粗體：PR 卡住 | `prStuck(task, pull)`（已有，`InfoRail.tsx`） |
| 是否粗體：被擋住 | `blockedBy.length > 0`（`relation.blocked_by`，已有） |
| 空狀態文字 | 既有的字串（「沒有決定」「沒有標籤紀錄」「還沒有 PR」） |
| 時間 | `formatTime(e.at)`（已有） |

換行規則（寫在 `.info-rail` 底下）：

- `.info-one`：`white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0`，元素同時帶 `title` 屬性放完整文字。用在任務標題、歷史最新一行這類標題型。
- `.info-two`：`display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden`。用在長內文。
- `.info-rail` 本身：`overflow-wrap: anywhere; min-width: 0`；`overflow-x` 不設捲動。
- `.info-nowrap`：`white-space: nowrap; font-variant-numeric: tabular-nums`。用在時間、編號、commit。

現有內容套法：`PullRow` 的 `PR #N CI x commit y` 整行改成編號與 commit 用 `.info-nowrap`，其餘可換行；子任務、決定、標籤經過的每一列，標題型文字用 `.info-one` 並補 `title`；時間用 `.info-nowrap`。空狀態用 `.info-muted`。

**與 #2378 的分工：** 「這筆任務」區的 `PullRow` 與 `.info-facts` 內容由 #2378 改成 chip。這一塊只提供上面這幾個 class，並套在 #2378 不碰的區（子任務、執行紀錄、決定、標籤經過）與卡住、被擋住的粗體；#2378 先合併就沿用它的 DOM，只補 class。

## 7. Data Models

沒有。

## 8. System Flows

沒有新流程。右欄跟著任務頁重畫，這一筆只多幾個 class 與一個標題元素。

被呼叫的頻率：右欄隨任務頁每次重畫一次（輪詢帶來新資料時），一次做的事是掛 5 個 `Block` 與既有內容，沒有新增讀檔、請求、計時器。移除 `Heading` 反而少 5 個 `HelpButton`。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 樣式 | 新增 `railFrameStyle.test.ts`，沿用 `columnsStyle.test.ts` 的 `bodyOf` 做法：`.three-col-right` 的規則沒有 `position: sticky`、沒有 `max-height`、沒有 `overflow`；`.three-col-left` 仍有 `position: sticky` 與 `overflow-y: auto`；`.info-title` 是 12px、600；`.info-rail > section + section` 有 `border-top`；`.info-one` 有 `text-overflow: ellipsis`、`.info-two` 有 `-webkit-line-clamp: 2`；抽屜規則有 `overflow-y: auto`；不含 `#xxxxxx` 色碼 |
| 元件 | `InfoRail.test.tsx`：每個 `[data-info]` 區塊有 `.info-title`，區塊內沒有問號按鈕（`aria-label="說明"`）；沒有該處理的事時 `.info-bold` 數量為 0；PR 卡住時有；被擋住時有 |
| 請求預算 | `InfoRail.test.tsx` 加一條：渲染右欄 `fetch` 次數為 0（沿用 `pullDetailBudget.test.tsx` 的做法）。這一筆沒有新增輪詢，上限寫 0 |
| 證據（驗證站） | 300 px 右欄與 320 px 抽屜的截圖，值最長的情況也要截。實作站完成狀態寫成上面測試看得到的那一半 |

## 10. Integration & Migration Notes

兩塊依序合併。`InfoRail.tsx` 與 `styles.css` 同時被 #2378、#2379、#2380、#2381 改，改的位置不同。這一筆只動 `Block`、右欄外框規則與新的 class，不動各區的內容。合併前看對方改了什麼。沒有資料遷移。

## 11. Open Questions / Risks

- `Heading` 拿掉之後，`CONTEXT.md` 的「區塊說明」那幾個右欄標題（這筆任務、子任務等）不再有問號入口。有沒有測試或文件要求每個區塊都有說明入口，實作時先 grep `help=` 與 `block-help`，若有守則會紅，就停下來回報，不繞過。
- 「這筆任務」的問號說明由 #2378 以另一種方式提供；兩筆合併順序不同，中間可能短暫沒有說明入口。可接受。

## 跟別的規格重疊

`push-spec.sh` 會比對檔案清單；`InfoRail.tsx`、`styles.css` 與 #2378、#2379、#2380、#2381 重疊。

| 對方 | 怎麼辦 |
|---|---|
| #2378 | 加的不是同一個東西：它加 chip 與問號說明的樣式，這一筆加標題、細線、三層與換行的 class。不用等，不掛 blocked-by |
| #2379 | 它拿掉子任務與執行紀錄兩區，不加東西。不用等 |
| #2380 | 它改決定一區的樣式。不用等 |
| #2381 | 它改標籤經過一區。不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.2、1.3 | A |
| 2.1 | B |
| 2.2、2.3 | B |
| 3.1 | A |
| 4.1、4.2、4.3 | A |
| 5.1 | A |
| 5.2、5.3、5.4、5.5 | B |
| 6.1 | 驗證站證據 |
