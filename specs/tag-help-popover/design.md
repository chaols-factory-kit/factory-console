# 設計文件 — tag-help-popover

## 1. Overview

把任務頁右欄「這筆任務」的問號拿掉，改成點標籤開說明視窗。改的是 `src/web/task/InfoRail.tsx` 的 `FactRow`，加一個元件（標籤按鈕加視窗）與一份新的說明文字，樣式加在 `src/web/styles.css`。不新增資料來源、不發新請求：現在的值（等級、類型、誰處理、PR 狀態、CI）`InfoRail` 本來就算得出來。

畫面照 `docs/design/triage-tags/`（必須遵循）的「第二筆：說明視窗」，不重畫。標籤本身（`SeverityTag`、`KindTag`）是 #2742 做的，已經在預設分支上，這一筆直接包它。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 五個標籤能點，右邊有小箭頭，滑過有外框 | 中欄的標籤（沒有箭頭、不能點） |
| 視窗浮在標籤下方，左右對齊右欄內容的邊界 | 手機版任務頁、其他頁的問號 |
| 樣式用原稿「視窗的樣式」那張表的變數 | 動畫 |
| 一次一個、三種關法、鍵盤、往上開 | 標籤的圖示、顏色、中欄換字（#2742） |
| 舊的問號元件與舊的說明文字整批拿掉 | 新請求、新資料欄位 |

## 3. Boundary Commitments

| Boundary | 內容 | 完成之後 |
|---|---|---|
| A. 說明內容與視窗元件 | 新增 `tagHelp.ts`（五組新文字）與 `TagHelp.tsx`（標籤按鈕、視窗、開關、鍵盤、往上開）、各自的測試與樣式 | 元件單獨可測。還沒接進 `InfoRail`，舊的問號照舊在 |
| B. 右欄接上並拿掉問號 | `InfoRail` 的五列改用 `TagHelp`；刪掉 `HelpPop.tsx`、`railHelp.ts` 與它們的測試與舊樣式；改 `InfoRail.test.tsx` | 畫面上沒有問號，五個標籤能點開視窗 |

順序 A → B。B 用到 A 新增的檔案，所以 B 等 A。A 只新增、不動舊檔，所以 A 合併之後 CI 照樣綠；舊檔在 B 才刪。

## 4. Architecture

純前端。開哪一個視窗是 `InfoRail` 裡一個 `useState<TagHelpKey | null>`（沿用現在問號那一個的形狀），一次只開一個。`TagHelp` 吃 `helpKey`、`open`、`onToggle`、`onClose`、`current` 與標籤本身（children），不自己讀資料。

視窗用 CSS 的 `position: absolute` 掛在 `.info-row`（加 `position: relative`），`left: 0; right: 0`：對齊的是列的兩邊，也就是右欄內容的邊界，不是標籤的邊，所以任何寬度都不會超出右欄。它不佔版面，下面的列不動。抽屜（`position: fixed`、`overflow-y: auto`）裡同一套 CSS 照用，視窗在抽屜的捲動範圍裡，不會蓋到中欄。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/tagHelp.ts` | 新增 | A |
| `src/web/task/tagHelp.test.ts` | 新增 | A |
| `src/web/task/TagHelp.tsx` | 新增 | A |
| `src/web/task/TagHelp.test.tsx` | 新增 | A |
| `src/web/styles.css` | 改：A 加 `.tag-trigger`、`.tag-help-pop` 的規則；B 刪 `.rail-q`、`.rail-pop` 的規則 | A、B |
| `src/web/task/tagHelpStyle.test.ts` | 新增：讀 `styles.css` 檢查樣式表上的值 | A |
| `src/web/task/InfoRail.tsx` | 改：`FactRow` 與五列 | B |
| `src/web/task/InfoRail.test.tsx` | 改：問號的斷言換成點標籤 | B |
| `src/web/task/HelpPop.tsx` | 刪 | B |
| `src/web/task/HelpPop.test.tsx` | 刪 | B |
| `src/web/task/railHelp.ts` | 刪 | B |
| `src/web/task/railHelp.test.ts` | 刪 | B |
| `src/web/task/railChipsStyle.test.ts` | 改：拿掉「說明框不用 absolute」那一條 | B |
| `.factory/contract.json` | 改：`preview.scenarios` 加一條，見第 9 節 | B |

## 6. Components & Interfaces

### A. 說明內容與視窗元件（Full Block）

`tagHelp.ts`：

- `type TagHelpKey = "sev" | "kind" | "who" | "pr" | "ci"`
- `TAG_HELP: Record<TagHelpKey, { lead: string[]; v: { name: string; side?: string; means: string }[] }>`
- `lead` 是開頭的句子，一句一行（等級兩句、類型兩句、誰處理一句、PR 兩句、CI 兩句）。`side` 只有等級有，是標籤右邊那段淡色字。文字逐字抄原稿 README「內容」（驗收 4.3）。
- `v[].name` 要與現在的值的文字一致，才比對得到：等級用 `SEVERITY[level].name`，類型用 `kindName`，誰處理用 `HANDLING_NAME`，PR 與 CI 用 `InfoRail` 裡的 `PR_STATE_NAME`、`CI_NAME`。

`TagHelp.tsx`：

| props | 型別 | 說明 |
|---|---|---|
| `helpKey` | `TagHelpKey` | 開哪一組 |
| `open` | `boolean` | `InfoRail` 的狀態 |
| `onToggle` | `(key) => void` | 點標籤 |
| `onClose` | `() => void` | 點外面、按 Esc |
| `current` | `readonly string[]` | 現在的值。空或對不上，一項都不標 |
| `children` | `ReactNode` | 標籤本身（`SeverityTag`、`KindTag`、`Tag`） |

行為（每條對到第 12 節的驗收條件）：

| 行為 | 做法 |
|---|---|
| 標籤按鈕 | `<button type="button" class="tag-trigger">` 包住 children 與一個 `Expanded`（向下箭頭）圖示。`aria-expanded`、`aria-haspopup="true"`、`aria-controls` 指到視窗。原生 button，Enter 與空白鍵不用另外接 |
| 外框與游標 | `.tag-trigger` 平常 1px `transparent` 外框（不動版面），`:hover` 與 `:focus-visible` 換成 `--mantine-color-default-border`，`cursor: pointer` |
| 視窗 | `open` 才畫。`<div class="tag-help-pop" role="group" aria-label=…>`：每一句 `lead` 一個 `<p>`，每一個值兩行（標籤一行，加 `side`；說明一行） |
| 現在的值 | `v[].name` 在 `current` 裡的那一項加 `data-now="true"`：底色 `--mantine-color-default-hover`、說明的字加粗 |
| 往上開 | `open` 之後用 `useLayoutEffect` 量一次：視窗高度加 4px 比下方可用的空間大，而上方放得下，就在視窗上設 `data-flip="up"`（CSS 改成 `bottom: calc(100% + 4px)`）。下方可用的空間 = 畫面底與最近的捲動祖先底兩者較小的那個，減去列底。兩邊都放不下，選較大的一邊 |
| Esc | 開著時在 `document` 掛 `keydown`：Esc 就 `onClose()`，並把焦點還給標籤按鈕 |
| 點外面 | 開著時在 `document` 掛 `mousedown` 與 `touchstart`：目標不在按鈕與視窗裡就 `onClose()`，不搶焦點（跟 `SettingsMenu` 同一套）。點另一個標籤：先關舊的，那個標籤的 click 再開新的 |
| 再點同一個 | click 呼叫 `onToggle`，`InfoRail` 把同一個 key 切回 `null` |
| 不用動畫 | CSS 不寫 `transition`、`animation` |

邊界條件：

- `current` 是空陣列時，沒有任何一項有 `data-now`。
- 視窗不接收焦點、裡面沒有可聚焦的東西，所以 Tab 照原順序往下。
- 元件卸載時，兩個 `document` 的監聽都要拆掉。

視窗樣式（`.tag-help-pop`，全部是原稿表上的值）：

| 樣式 | CSS |
|---|---|
| 陰影 | `box-shadow: var(--mantine-shadow-md)` |
| 底色 | `background: var(--mantine-color-body)` |
| 外框 | `border: 1px solid var(--mantine-color-default-border)` |
| 圓角 | `border-radius: 8px` |
| 離標籤那一列 | `top: calc(100% + 4px)`；往上開 `bottom: calc(100% + 4px)` |
| 內距、字大小、行高 | `padding: 14px; font-size: 14px; line-height: 1.6` |
| 位置 | `position: absolute; left: 0; right: 0; z-index: 300`（跟現有浮動選單同一層） |
| 不折行 | 說明與標籤 `white-space: nowrap`；`box-sizing: border-box` |

畫面上每一個欄位從哪來：

| 視窗裡的欄位 | 來源 |
|---|---|
| 開頭的句子 | `TAG_HELP[helpKey].lead`（新增） |
| 值的標籤、淡色字、說明 | `TAG_HELP[helpKey].v`（新增） |
| 現在的值 | `InfoRail` 現有的 `sevText`、`kindText`、`HANDLING_NAME[handling]`、`PR_STATE_NAME[pull.state]`、`CI_NAME[pull.ci]`，經 `current` 傳入 |
| 標籤右邊的箭頭 | 既有圖示 `Expanded`（`src/web/icons/index.ts`） |

### B. 右欄接上並拿掉問號（Full Block）

| 列 | 怎麼接 |
|---|---|
| 等級 | `TagHelp` 包 `SeverityTag`。`level` 是 `null`（還沒分級、標籤互相矛盾）也包，`current` 傳 `[]` |
| 類型 | `TagHelp` 包全部的 `KindTag`（多個類型共用一個按鈕）。沒有類型時包「還沒分類」，`current` 傳 `[]` |
| 誰處理 | `TagHelp` 只包第一個 `Tag`。後面的停下原因 `Tag` 放在 `TagHelp` 外面，不能點 |
| PR | PR 編號的連結放在 `TagHelp` 外面，照舊開 GitHub，沒有箭頭。狀態 `Tag` 才被 `TagHelp` 包。沒有 PR 時只畫「還沒有」，沒有按鈕 |
| CI | `TagHelp` 包 CI 的 `Tag`。沒有 PR 時這一列本來就不畫 |
| commit | 不變，沒有 `helpKey` |

`FactRow` 不再有 `helpKey` 與問號，改成 `rowKey`、`label`、`children`；`TagHelp` 由呼叫的地方放進 `children` 裡。視窗的 DOM 位置在 `.info-row` 底下（`TagHelp` 回傳按鈕加視窗兩個節點，視窗是絕對定位，不影響 grid）。

`InfoRail` 的 `useState<RailHelpKey | null>` 改成 `TagHelpKey`；`toggleHelp` 不變。中欄與手機版沒有用 `InfoRail`，不受影響；中欄的 `SeverityTag`、`KindTag` 本身沒有改。

## 7. Data Models

沒有新的資料。唯一新增的是 `TAG_HELP` 這份寫死的文字。

## 8. System Flows

點標籤到關：

1. 廠主點標籤按鈕（或聚焦後按 Enter／空白鍵）→ `onToggle(key)` → `InfoRail` 設 `helpOpen`。
2. `TagHelp` 的 `open` 變 `true` → 畫視窗 → layout effect 量一次，需要就設 `data-flip="up"` → 掛上 Esc 與點外面的監聽。
3. 關：再點同一個（`onToggle` 切回 `null`）、Esc（`onClose`，焦點回按鈕）、點外面（`onClose`，不搶焦點）。開另一個 = 舊的收、新的開。

多久被叫一次 × 一次多貴：

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 量位置的 layout effect | 視窗每開一次一次，不輪詢、不跟著視窗大小重算 | 讀一次視窗的高度與兩個 `getBoundingClientRect` |
| `document` 的監聽 | 只在開著時存在，關了拆掉；事件每次一個判斷 | 一次 `contains` 比對 |
| 請求與讀檔 | 零 | 零 |

第 9 節排一條測試鎖住「不發請求」與「關了監聽拆掉」。

## 9. Testing Strategy

| 測試 | 檢查什麼 |
|---|---|
| `tagHelp.test.ts` | 五組的每一句文字與原稿 README 逐字相同（把原稿的文字寫成預期值）；沒有小標欄位；值名與 `SEVERITY`、`HANDLING_NAME`、`kindName` 的名字一致；每一句不超過 15 個全形字（說明不折行的預算：320 寬抽屜視窗內寬約 236px，字 14px） |
| `TagHelp.test.tsx` | 沒有問號按鈕；點標籤開、再點關、Esc 關並把焦點還給按鈕、點外面關；一次只開一個（在 `InfoRail` 層級）；Enter 與空白鍵能開；`current` 對上的項目有 `data-now`，空的一項都沒有；往上開（mock `getBoundingClientRect` 讓下方放不下）設 `data-flip="up"`；關掉之後 `document` 的監聽拆乾淨；整個過程沒有 `fetch` |
| `tagHelpStyle.test.ts` | 讀 `styles.css`：`.tag-help-pop` 的陰影、底色、外框、圓角、`top` 4px、內距、字大小、行高、`position: absolute`、`left: 0`、`right: 0`、沒有 `transition` 與 `animation`；`.tag-trigger:hover` 有外框；說明的字有 `white-space: nowrap` |
| `InfoRail.test.tsx` | 沒有問號；五個標籤有按鈕；PR 編號是連結且不在按鈕裡；沒有 PR 時那一列沒有按鈕；沒分級、沒分類的標籤也有按鈕；誰處理的停下原因不在按鈕裡 |

量出來的數字（亮色與深色的實際陰影、底色、外框、圓角、距離、字大小，三種寬度不超出、沒有橫向捲軸）jsdom 量不到，是驗證站的證據項目（驗收 2.4、4.1、4.7）。

預覽情境：`preview.scenarios` 現在沒有「任務頁右欄說明視窗」。五個視窗是點標籤就開，不依賴特定資料，造得出來；等級與類型用 seed 的 #9730 到 #9734（`triage-tags` 登記的那幾筆，等級、類型各種值都有），PR 與 CI 用 seed 裡 `seed/pulls/` 有 PR 的任務。B 這一筆把它登記進 `.factory/contract.json` 的 `preview.scenarios`：`name` 寫「任務頁右欄：點標籤開說明視窗」，`how` 寫開哪一筆、點哪幾個標籤、1280、抽屜寬度（800 寬，見「手機與窄視窗」那一條）怎麼量，`from` 寫 `specs/tag-help-popover/`。

## 10. Integration & Migration Notes

順序 A → B。A 合併時畫面不變。B 合併時問號消失、視窗換成新的。沒有資料遷移、沒有設定檔、沒有環境變數。

舊的 `docs/design/task-right-column/` 裡問號的位置與文字被原稿取代；那份文件不動，取代關係寫在原稿 README。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 往上開的量法 | 用「最近的捲動祖先」判斷抽屜底。右欄在電腦版是頁面的一部分，捲動祖先是視窗本身；抽屜是 `position: fixed` 的 `overflow-y: auto`。兩種都要在證據裡拍到。放不下兩邊時選較大的一邊，仍可能被切一點，這是極端情況，驗證站遇到再回報 |
| 絕對定位的視窗讓抽屜多出捲動範圍 | 視窗往下開、超出抽屜底時，抽屜的捲動高度會變大，但別的列不動。flip 規則就是為了避開它 |
| 不要用 Mantine `Popover` | 它會把視窗掛到 `body` 的 portal，位置要靠 JS 算，對不齊「右欄內容的邊界」。CSS 絕對定位掛在列上最單純。這是設計選擇，不是範圍變動 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| Requirement 1 第 1 條（不畫問號） | B |
| Requirement 1 第 2 條（箭頭） | A（按鈕樣式）、B（接上五列） |
| Requirement 1 第 3 條（外框與游標） | A |
| Requirement 1 第 4、5 條（PR 編號、沒有 PR） | B |
| Requirement 1 第 6 條（沒有值也能點） | B |
| Requirement 1 第 7 條（停下原因不能點） | B |
| Requirement 1 第 8、9 條（中欄、手機版不動） | B（不碰那些檔案，測試鎖住中欄沒有按鈕） |
| Requirement 2 第 1、2、3、6 條（位置、不推擠） | A |
| Requirement 2 第 4 條（三種寬度不超出、不折行） | A（樣式與字數預算）、驗證站證據 |
| Requirement 2 第 5 條（往上開） | A |
| Requirement 3 第 1 條（一次一個） | B（`InfoRail` 的狀態） |
| Requirement 3 第 2、3、4 條（關法、鍵盤、焦點） | A |
| Requirement 4 第 1、2 條（樣式、沒有動畫） | A |
| Requirement 4 第 3、4 條（文字、排列） | A |
| Requirement 4 第 5、6 條（現在的值） | A（`current` 比對）、B（傳入的值） |
| Requirement 4 第 7 條（證據） | B（登記情境）、驗證站 |

反過來：Boundary A 與 B 的每一項都對得到上面的某一條。

## 跟別的規格重疊

重疊的只有 `.factory/contract.json` 與 `src/web/styles.css` 兩個檔案。`contract.json` 各自加的是不同名字的 `preview.scenarios` 一條，`styles.css` 各自加或拿掉的是不同的選擇器（這一筆只動 `.tag-trigger`、`.tag-help-pop`、`.rail-q`、`.rail-pop`）。沒有人加同一個型別、值或函式。

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json` | 不用等 |
| #2670 article-lightbox | 不是，只是改同一個檔案 `src/web/styles.css`、`.factory/contract.json` | 不用等 |
| #2737 task-run-log-2 | 不是，只是改同一個檔案 `src/web/styles.css`、`.factory/contract.json` | 不用等 |
| #2774 return-bar | 不是，只是改同一個檔案 `src/web/styles.css`、`.factory/contract.json` | 不用等 |
