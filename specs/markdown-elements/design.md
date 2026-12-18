# 設計文件 — markdown-elements

來源任務：#1851。需求見 `requirements.md`（已核准）。畫面見 `ui/markdown-elements.html`。

## 1. Overview

`Text`（`src/web/Text.tsx`）是產品裡唯一畫 Markdown 的元件。它輸出的 DOM 在每一個用到它的地方都一樣，但樣式只有一部分：

- `src/web/styles.css` 的 `.text` 只管換行、`pre` 橫捲、圖片不超欄。
- 大標、清單、引用、程式碼、表格的外觀全掛在 `.three-col-mid .text` 底下（#1831、#1747 做的），別處是瀏覽器預設。
- 大標 5–6、分隔線、待辦清單、註腳沒有任何樣式。

做法：把「外觀」（顏色、邊線、底色、圓角）從 `.three-col-mid .text` 搬到 `.text`，中間欄只留「尺寸」（字寬 40em、字級 17px、行高、各元素的上下留白）。再補上沒有樣式的那幾種。待辦清單與註腳需要改 `Text.tsx` 的輸出，其他只改樣式。

不新增資料來源，不新增請求。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 每一種 Markdown 元件在每一個 `Text` 的地方有樣式 | 中間欄的字寬、字級（#1747 已定） |
| 待辦清單自畫勾選框，已勾選的變灰加刪除線 | 規格頁、更新日誌的字寬、字級、目錄位置、外框 |
| 大標 5–6、分隔線、註腳補上樣式 | 手機版自己的版面（它用 `Text` 會拿到元件樣式，版面不動） |
| 註腳的跳轉在頁面內、不開新分頁 | 原始 HTML（`Text` 不開） |
| 明暗兩種主題 | 把註腳標題「Footnotes」翻成中文（見第 11 節） |

## 3. Boundary Commitments

兩塊，各自可以獨立合併，合併後每一頁都能用。

| 塊 | 內容 | 有畫面 |
|---|---|---|
| 1. 共用元件樣式 | 外觀搬到 `.text`，補大標 5–6、分隔線、圖片、行內元素、註腳的樣式；註腳連結留在頁面內；同一頁多個 `Text` 的註腳不撞 id | 是 |
| 2. 待辦清單 | `Text` 的待辦項目輸出新結構，勾選框自畫、已勾選變灰加刪除線、巢狀縮排 | 是 |

順序：1 → 2。兩塊都改 `styles.css`；2 用到 1 搬過去的 `.text` 色階變數寫法，等 1 合併再做，避免同時改同一段。

## 4. Architecture

```mermaid
flowchart TB
  T[Text 畫 markdown] --> D[同一份 DOM]
  D --> B[".text 外觀：每一頁都有"]
  D --> M[".three-col-mid .text 尺寸：只有中間欄"]
  B --> P1[規格頁]
  B --> P2[更新日誌]
  B --> P3[留言、風險說明、證據說明、決定頁]
  B --> P4[任務頁中間欄]
  M --> P4
```

| 區 | 說明 |
|---|---|
| `.text` | 外觀：顏色、邊線、底色、圓角、勾選框。全部吃主題色階變數（`--mantine-color-*`），明暗自動跟 |
| `.three-col-mid .text` | 尺寸：`max-width: 40em`、17px、行高 1.9、各元素上下留白。維持現狀，不動值 |
| 規格頁、更新日誌 | 不寫任何新的字寬、字級、目錄樣式，所以排版不變（Requirement 4） |

R4.3 的做法：同一份外觀只寫一次，在 `.text`。中間欄原有的 `background`、`border`、`color`、`border-radius` 那幾行搬走，不複製。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/styles.css` | 改。塊 1：`.three-col-mid .text …` 裡的外觀行搬到 `.text …`；新增 `h5`、`h6`、`hr`、`img`、`a`、`del`、`section.footnotes` 等。塊 2：`ul.contains-task-list`、`li.task-list-item` |
| `src/web/Text.tsx` | 改。塊 1：`a` 的 `#` 連結不開新分頁、`remarkRehypeOptions.clobberPrefix` 每個 `Text` 一個。塊 2：新增 `li` 元件 |
| `src/web/Text.test.tsx` | 改。兩塊各加案例 |
| `src/web/markdownStyles.test.ts` | 新增。讀 `styles.css` 原文，檢查外觀選擇器在 `.text` 底下、不再只在 `.three-col-mid` 底下 |

## 6. Components & Interfaces

### 6.1 共用元件樣式（Summary Only）

改的是 CSS。值照 `ui/markdown-elements.html` 的右欄：

- 大標 5：16px 半粗；大標 6：14px 半粗、次要顏色（`--mantine-color-dimmed`）。
- 分隔線：一條 1px 細線（`--mantine-color-default-border`），上下 2em。
- 圖片：不超欄、圓角；連結：主色；刪除線、粗體、斜體照瀏覽器語意，但顏色吃主題。
- 註腳區：`section[data-footnotes]` 上方細線、字 0.86em、次要顏色；參照上標與返回符號不加底線、主色。
- 表格、程式碼、引用、行內程式碼、清單：外觀從 `.three-col-mid .text` 搬到 `.text`。表格外層 `.text-scroll` 的 `overflow-x: auto` 也搬到 `.text-scroll`（R1.3）。

搬的時候只動「外觀」那幾行。間距、字級留在 `.three-col-mid .text`，中間欄看起來不變。

### 6.2 Text：連結與註腳（Full Block）

碰多處共用，所以寫清楚。

```
Text props: 不變 { children: string; pull?: number; spec?: boolean; shortPaths?: boolean }
components.a:
  href 以 "#" 開頭 → <a href> 不加 target、不加 rel（頁面內跳轉）
  其他 → 照舊（target="_blank"、rel="noreferrer noopener"；/api/pulls/ 開頭不加 target）
Markdown remarkRehypeOptions: { clobberPrefix: `${useId()}-` }
```

- react-markdown 預設把註腳的 id 加前綴 `user-content-`。同一頁有好幾個 `Text`（留言、風險說明各一個）時，各自的 `fn-1` 會撞，點了跳到第一個。每個 `Text` 用 `useId()` 當前綴，id 就唯一。
- 現在的 `a` 對所有連結加 `target="_blank"`，註腳參照與返回符號會開新分頁，R3.4 做不到。所以 `#` 開頭的不加。
- 註腳區的外層 `<section data-footnotes>` 由 remark-gfm 產生，不用自己畫。

邊界：`href` 是 `#` 以外開頭的相對連結照舊。`href` 為空字串照舊（現狀是 `""`）。

### 6.3 Text：待辦清單（Full Block）

remark-gfm 輸出 `<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" disabled checked?> 文字<ul>…</ul></li></ul>`。要做到「已勾選的字變灰加刪除線，巢狀子項目不被一起劃掉」，樣式單靠 CSS 做不到（文字是 `li` 的直接文字，劃掉會連巢狀的 `ul` 一起劃），所以改輸出。

```
components.li: ({ className, children }) =>
  className 含 "task-list-item" 時：
    取出 children 裡的 <input>（第一個）與巢狀 <ul>/<ol>，其餘包進 <span className="task-text">
    <li className="task-list-item [task-done]"> input、<span className="task-text">…</span>、巢狀清單 </li>
    task-done：input 的 checked 為真
  其他 li 照舊
```

| 欄位 | 在畫面這一側從哪來 |
|---|---|
| 勾選狀態 | `<input>` 元素的 `checked` prop（react-markdown 從 `- [x]` 產生，既有） |
| 文字 | `li` 的 children，扣掉 `<input>` 與巢狀清單 |
| 巢狀子項目 | `li` children 裡的 `ul`／`ol`（既有，不改它自己的輸出） |

樣式（塊 2，CSS）：`ul.contains-task-list` 去掉 `list-style`；`li.task-list-item` 左側留勾選框的寬度，`input` 絕對定位在第一行旁（`appearance: none`，自畫方框；勾選時填色加白色勾，兩種形狀不同）；`.task-done > .task-text` 次要顏色加 `text-decoration: line-through`。巢狀的 `ul` 在 `.task-text` 外面，所以不被劃掉。

- 不能點：remark-gfm 已給 `disabled`，樣式再加 `pointer-events: none`。
- 勾選框顏色用 `--mantine-color-green-*` 與 `--mantine-color-dimmed`，明暗各自可辨（R5.2）。
- 不改 `<input>` 的 `disabled` 與 `checked`，也不加 `onChange`。

邊界：

- 鬆散清單（項目之間有空行）時，文字在 `<p>` 裡：`<p>` 照放進 `.task-text`，勾選框對齊第一行。
- 一項只有勾選框、沒有文字：畫出空勾選框，`.task-text` 為空，不報錯。
- `input` 找不到（非標準輸出）：不包，照舊畫 `li`。

## 7. Data Models

不新增資料模型。不改 `/api/*`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant S as Markdown 原文
  participant R as react-markdown
  participant X as Text 的 components
  participant C as styles.css
  S->>R: 解析（remark-gfm）
  R->>X: ul、li、a、table…
  X->>X: li 分出勾選框、文字、巢狀清單
  X->>C: class 與標籤
  C->>C: .text 外觀；中間欄再加尺寸
```

### 請求與成本

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `li` 元件重新畫 | `Text` 重新畫時（輪詢帶來新內容，現有頻率不變） | 每個待辦項目走一次 `Children.toArray`，一份長 `tasks.md` 約幾十到幾百項，純記憶體 |
| `useId` | 每個 `Text` 掛載時一次 | 一個字串 |
| 樣式 | 載入一次 | 靜態 CSS |
| 網路請求 | 不發 | 0 |

不讀時鐘，不排計時器。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 元件 | `Text` 畫 `- [ ] a` 與 `- [x] b`：兩個 `li.task-list-item`，已勾選的帶 `task-done`、`input` 保持 `disabled`、文字在 `.task-text` |
| 元件 | 巢狀待辦：子項目的 `ul` 在 `.task-text` 外面，也是 `li.task-list-item` |
| 元件 | 一般清單（沒有勾選框）的 `li` 輸出與現在一樣 |
| 元件 | 空待辦（`- [ ]` 後面沒字）不報錯 |
| 元件 | 註腳：`[^1]` 的參照連結 `href` 以 `#` 開頭、沒有 `target`；返回連結同；外部連結仍有 `target="_blank"` |
| 元件 | 同一個畫面畫兩個 `Text`，各有 `[^1]`：兩份註腳的 id 不重複 |
| 元件 | 大標 5、6、分隔線、刪除線、圖片仍畫出對應標籤（`h5`、`h6`、`hr`、`del`） |
| 靜態 | `markdownStyles.test.ts` 讀 `styles.css`：`.text h5`、`.text h6`、`.text hr`、`.text li.task-list-item`、`.text blockquote`、`.text-scroll table` 等選擇器存在，且不是只在 `.three-col-mid` 底下 |
| 既有 | 規格頁、更新日誌、手機版、任務頁預算測試（`taskPage.budget.test.tsx`）照樣綠 |
| 請求預算 | 不新增請求。沿用 `taskPage.budget.test.tsx` 的上限，它在 `commands.test` 裡，CI 擋得到 |

顏色、勾選框的形狀、明暗兩種主題、表格自己左右捲、規格頁字寬沒變，要真瀏覽器才看得到。由驗證站在亮暗兩種主題各錄一次：任務頁中間欄與規格頁，內容用含各種元件的任務內文與 `tasks.md`。不當實作站的完成狀態。

## 10. Integration & Migration Notes

- 先 1，後 2。1 合併後，每一頁的表格、引用、大標等已經一致，待辦清單還是原生勾選框；2 合併後勾選框換掉。
- #1747 已關（見派工查的表），中間欄樣式已在預設分支上。這一筆在它的基礎上搬外觀，不重做。
- 沒有資料遷移。網址不變。
- 合約：不新增預覽的造情境方法，不改 `.factory/contract.json`。預覽的初始資料需有一份含待辦清單與註腳的任務內文才錄得到；初始資料現有的任務內文若沒有，由塊 2 的實作站在驗證站證據裡用測試內容說明，不改初始資料（見第 11 節）。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1747 task-reading | 不是。它改同一個檔案（`styles.css`、`Text.tsx`），加的是 `shortPaths`、`.text-scroll`、中間欄閱讀排版與目錄。這一筆沒有新增它加的 prop、類別或函式；`.text-scroll` 沿用它的，只把外觀搬到 `.text-scroll` 的共用處 | 它已關、內容已在預設分支上，不用等 |
| #1831 | 不是。它做的中間欄元件樣式已在預設分支上 | 不用等 |

## 11. Open Questions / Risks

| 項目 | 說明 | 怎麼辦 |
|---|---|---|
| 初始資料可能沒有待辦與註腳 | 驗證站用初始資料起預覽，沒有就錄不到新元件 | 塊 2 的子任務內文寫明：驗證站若在預覽找不到待辦清單，照 `fac-verify` 把證據指向測試與靜態檢查，並在證據寫缺口。要不要加初始資料是另一筆任務 |
| 註腳標題是英文「Footnotes」 | remark-gfm 預設標籤。規格頁走 `remarkSpecDisplay`，別處不走 | 這一筆不翻（不在需求內）。畫面稿的註腳標題小而灰，影響小。要翻另開一筆 |
| 外觀搬動可能讓中間欄變樣 | 搬 CSS 時漏掉或優先序變了 | 中間欄尺寸規則保留原值；驗證站錄中間欄，與 #1747 的證據對照 |
| 其他頁的行內程式碼、表格變樣 | 規格頁、決定頁、更新日誌以前是瀏覽器預設，現在有底色與細線 | 這正是需求，不是風險。字寬字級沒動，版面不變 |
| 規格頁表格寬 | 規格文件常有寬表格 | `.text-scroll` 自己左右捲，R1.3 |
| `useId` 前綴含冒號 | `:r1:` 當 id 合法，`href="#:r1:-fn-1"` 在瀏覽器可跳 | 測試覆蓋點擊目標存在 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| R1.1 | 6.1（樣式）、6.3（待辦） |
| R1.2 | 第 4 節（外觀在 `.text`）、6.1 |
| R1.3 | 6.1（`.text-scroll` 的 `overflow-x`） |
| R2.1、R2.2、R2.5 | 6.3（樣式） |
| R2.3 | 6.3（勾選框絕對定位在第一行旁） |
| R2.4 | 6.3（`task-done` 與 `.task-text`） |
| R2.6 | 6.3（巢狀清單在 `.task-text` 外面） |
| R3.1、R3.2 | 6.1 |
| R3.3 | 6.1（註腳區樣式） |
| R3.4 | 6.2（`#` 連結不開新分頁、`clobberPrefix`） |
| R4.1、R4.2 | 第 4 節（尺寸只留在 `.three-col-mid .text`）、第 9 節既有測試 |
| R4.3 | 第 4 節（外觀只寫一次）、6.1 |
| R5.1、R5.2 | 6.1、6.3（主題色階變數） |

每一條驗收條件對得到一塊，每一塊對得到驗收條件。
