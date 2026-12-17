# 設計文件 — task-reading

來源任務：#1747。需求見 `requirements.md`（已核准）。畫面照廠主原稿，不重畫：`docs/design/task-three-columns/`。

## 1. Overview

#1746 已把任務頁換成三欄，中間欄（`.three-col-mid`）只換了外框，裡面的字還是原來的樣式。這一筆調中間欄的閱讀排版，並把目錄放到右欄最上面。

- 中間欄的文字（`Text` 畫的 markdown，與任務內文）套上閱讀樣式：行寬、字級、行高、不加框、各種元素。
- 目錄從中間欄實際畫出來的標題算，放在右欄最上面，捲動時標出讀到哪。
- 證據先放圖與錄影，再放說明。說明表格的路徑只顯示檔名。
- 沒有資料的區塊不畫。

資料不新增來源，不新增請求。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 中間欄閱讀排版（只在任務頁中間欄生效） | 三欄外框、header、左欄、右欄其他資訊（#1746 已做） |
| 目錄放右欄最上面，標出讀到哪 | 規格頁與更新日誌的排版與目錄位置 |
| 流程圖暗色版本 | 手機版（`src/web/mobile/`） |
| 證據圖在說明上面、路徑只顯示檔名 | 決定按鈕位置（#1749）、執行紀錄畫法（#1748） |
| 沒有資料的區塊不畫 | 改 `Text` 在別處（留言、風險說明在別的頁）的樣子 |

## 3. Boundary Commitments

三塊，各自可以獨立合併，合併後頁面都能用。

| 塊 | 內容 | 有畫面 |
|---|---|---|
| 1. 閱讀排版 | 中間欄的閱讀樣式、任務內文改用 `Text` 畫、表格自己捲、流程圖暗色版 | 是 |
| 2. 目錄 | 右欄最上面的目錄、捲動標示、任務頁的規格文件不再畫自己的目錄 | 是 |
| 3. 證據與空區塊 | 證據圖放說明上面、路徑只顯示檔名、空的區塊不畫 | 是 |

順序：1 → 2、1 → 3。2 與 3 互不依賴，但都改 `src/web/task/TaskPage.tsx` 附近或 `Text.tsx`，各自等 1 合併再做，避免兩塊同時改同一處。

## 4. Architecture

```mermaid
flowchart TB
  B[TaskPageBody] --> M[中間 three-col-mid]
  B --> R[InfoRail 右欄]
  M --> T[Text 畫 markdown]
  M --> RD[ReadingScope 閱讀範圍]
  RD --> H[useReadingToc 讀標題]
  H --> TC[ReadingToc 目錄]
  TC --> R
```

| 區 | 說明 |
|---|---|
| 閱讀樣式 | 全部掛在 `.three-col-mid` 底下的選擇器。`Text`（`.text`）在別處（規格頁、更新日誌、手機版、決定頁）不受影響 |
| `ReadingScope` | 包住中間欄內容的容器，提供一個 ref 與「現在是哪份內容」的 key。目錄靠它找標題與捲動容器 |
| `useReadingToc` | 掛在 `TaskPageBody`。在中間欄容器裡找 `h1` 到 `h4`，標題變動時（內容換了、非同步讀到、流程圖畫好）重算。`MutationObserver` 看子樹 |
| 目錄 | `ReadingToc` 放在 `InfoRail` 最上面。右欄其他區不依賴它 |

目錄不從 markdown 原文算，是從畫出來的 DOM 算。原因：任務頁中間欄有好幾個來源（任務內文、規格、PR 說明、風險、證據），每個來源的標題規則不同，DOM 是唯一共同點。標題沒有 `id` 的，目錄在讀到時補一個，格式 `reading-<序號>`，不覆蓋已有的 `id`（規格文件的 `doc-…`）。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/styles.css` | 改。`.three-col-mid` 底下的閱讀樣式與目錄樣式。明暗吃主題色階 |
| `src/web/Text.tsx` | 改。表格包一層可左右捲的容器；加 `shortPaths` 參數（塊 3） |
| `src/web/docs/MermaidBlock.tsx` | 改。依主題選暗色或亮色的流程圖主題 |
| `src/web/docs/SpecDocs.tsx` | 改。加 `toc` 參數，預設照舊畫目錄；任務頁傳 `false` |
| `src/web/task/stations/Spec.tsx` | 改。傳 `toc={false}` 給 `SpecDocs` |
| `src/web/task/TaskPage.tsx` | 改。任務內文改用 `Text`；中間欄包 `ReadingScope`；呼叫 `useReadingToc` |
| `src/web/task/ReadingScope.tsx` | 新增。容器與 context |
| `src/web/task/useReadingToc.ts` | 新增。找標題、標出讀到哪 |
| `src/web/task/ReadingToc.tsx` | 新增。目錄元件 |
| `src/web/task/InfoRail.tsx` | 改。最上面放 `ReadingToc` |
| `src/web/task/stations/Verify.tsx` | 改。證據圖放說明上面；說明傳 `shortPaths` |
| `src/web/task/StationFoot.tsx` | 改。標籤紀錄是空的就不畫那一區 |
| `src/web/task/taskPage.budget.test.tsx` | 改。加目錄不發請求的預算案例 |

## 6. Components & Interfaces

### 6.1 閱讀樣式（Summary Only）

只改外觀，值照畫面稿：內文欄 `max-width` 約 40 個中文字（以 `ch` 或 `em` 算，不用像素寫死），字級 17px，行高 1.9，內文不加框、不加底色。大標、引用、清單、表格、程式碼照畫面稿 `.read` 底下的樣式。顏色一律用主題變數，不寫死色碼。表格與程式碼區塊 `overflow-x: auto`，`min-width: 0`，頁面不被撐寬。

任務內文現在是 `<pre className="task-head-body">`，改成 `<Text>{task.body}</Text>`，空內文不畫。

### 6.2 Text 與表格（Full Block）

碰多處共用，所以寫清楚。

```
Text props: { children: string; pull?: number; spec?: boolean; shortPaths?: boolean }
components.table: 回傳 <div className="text-scroll"><table>…</table></div>
```

- `table` 包一層 `.text-scroll`，`overflow-x: auto`。包的 DOM 在所有用 `Text` 的地方都會有，但樣式只在 `.three-col-mid` 底下有外觀，別處這個容器沒有樣式，看起來不變。
- 流程圖已經有自己的左右捲（`MermaidBlock` 的 `.mermaid-diagram`），不再包一層。
- `shortPaths`（塊 3）：為真時，表格儲存格裡的行內程式碼若像路徑（含 `/`、沒有空白），顯示最後一段檔名，完整路徑放在 `title`。表格以外的文字不動。預設 `false`，別處不受影響。

邊界：路徑只有一段（沒有 `/`）照原樣。`title` 的字是原文，不當 HTML。

### 6.3 流程圖暗色（Summary Only）

`MermaidBlock` 讀 Mantine 的目前主題（`useComputedColorScheme`），暗色用 mermaid 的 `dark` 主題，亮色用 `default`。主題變了重畫。`securityLevel: "strict"` 不動。

### 6.4 ReadingScope 與 useReadingToc（Full Block）

碰兩處共用（中間欄與右欄），所以寫清楚。

```
interface TocItem { id: string; text: string; depth: 1 | 2 | 3 | 4 }
function useReadingToc(scope: RefObject<HTMLElement>, key: string): { items: TocItem[]; activeId: string | null; jump(id: string): void }
```

| 欄位 | 從哪來 |
|---|---|
| `items` | 容器內 `h1` 到 `h4` 的 `textContent` 與 `id`。沒有 `id` 的補 `reading-<序號>` |
| `activeId` | `IntersectionObserver`，root 是中間欄容器（它是唯一會捲的），取最上面一個已進入視窗上緣的標題。還沒捲時是第一個 |
| `jump(id)` | `scrollIntoView` 到那個標題。測試環境沒有這個方法時略過 |
| `key` | 現在選中的步驟。換步驟時清空重算，右欄其他區不重掛 |

邊界：

- 標題少於三個，`ReadingToc` 回 `null`（Requirement 3 第 2 條）。
- 內容非同步到達（規格、PR 說明）：`MutationObserver` 在子樹變動時重算。以 `requestAnimationFrame` 合併，一個畫面最多重算一次。
- 重算只讀 DOM，不發請求。

### 6.5 ReadingToc 目錄（Full Block）

每個欄位從哪來：

| 欄位 | 來源 |
|---|---|
| 項目文字 | `TocItem.text` |
| 縮排 | `TocItem.depth` |
| 現在讀到 | `activeId`，用 `aria-current="location"` 加粗體與左側線標出，不只靠顏色 |
| 點了跳過去 | `jump(id)` |

目錄放 `InfoRail` 最上面，`max-height` 約三分之一視窗，超過自己捲。區塊標題沿用右欄其他區的 `Heading`。

### 6.6 證據區（Summary Only）

`Verify` 每一輪裡，`EvidenceFiles` 移到說明 `Text` 上面。舊輪沒有檔案時照舊寫「檔案沒有留下來」，位置也在說明上面。`Text` 加 `shortPaths`。

### 6.7 空區塊（Summary Only）

審視中間欄各站，沒有資料的區塊整區不畫（標題與框都不畫）。讀取失敗的區塊照舊寫出失敗與原因，不歸入這一條。目前確認的有 `StationFoot` 的標籤紀錄（空的時候寫「沒有標籤紀錄」）。實作時逐站看一遍，只拿掉「標題加一行沒有」的那種，不拿掉「寫明沒有 PR」這類讓人知道為什麼空白的單行說明。

## 7. Data Models

不新增資料模型。`TocItem` 只在前端，不進 `/api/poll`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant M as 中間欄
  participant H as useReadingToc
  participant T as 右欄目錄
  U->>M: 換步驟或內容讀到
  M->>H: 子樹變動
  H->>H: 重算標題與 id
  H->>T: items、activeId
  U->>M: 捲動
  M->>H: 標題進入視窗
  H->>T: activeId 變
  U->>T: 點一項
  T->>M: 捲到那個標題
```

### 請求與成本（Requirement 3）

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 重算標題 | 內容子樹變動時，一個畫面最多一次 | 在中間欄容器內查 `h1` 到 `h4`，一份長文約幾十個節點，純記憶體 |
| `activeId` | 廠主捲動時，由瀏覽器在標題進出視窗時通知，不是每個捲動事件 | 比較幾十個標題，純記憶體 |
| 輪詢帶來新任務資料 | 現有輪詢頻率，不變 | 內容沒變就不重算（`MutationObserver` 沒有觸發） |
| 網路請求 | 目錄不發任何請求 | 0 |

「現在」（每秒變）不進目錄。目錄不讀時鐘。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元 | `useReadingToc`：三個以上標題才有、兩個沒有；補 `id` 不覆蓋已有的；內容換了重算；標題空字串略過 |
| 單元 | `Text` 的 `shortPaths`：表格裡的路徑變檔名、`title` 是完整路徑；表格外的路徑不變；沒有 `/` 的不變；預設不改 |
| 元件 | 任務內文用 `Text` 畫（標題、清單出現）；內文空的不畫 |
| 元件 | 目錄：點一項呼叫 `scrollIntoView`；`aria-current` 跟著 `activeId`；換步驟目錄換、右欄其他區不重掛 |
| 元件 | `Verify`：每一輪 `EvidenceFiles` 在說明前面；舊輪「檔案沒有留下來」也在前面 |
| 元件 | `StationFoot`：沒有標籤紀錄時不畫標題 |
| 元件 | 規格頁（`SpecDocs` 不傳 `toc`）仍畫自己的目錄；更新日誌的測試照樣綠 |
| 元件 | `MermaidBlock`：暗色主題時 `mermaid.initialize` 收到 `dark` |
| 請求預算 | 一個測試：掛載任務頁，換七次步驟、捲動 50 次，數 `fetch` 次數，超過現有預算的上限就紅（延伸 `taskPage.budget.test.tsx`）。目錄不得多發請求（跑在 `commands.test`，CI 擋得到） |
| 手機版 | `src/web/mobile/` 既有測試照樣綠，不改 |

字寬、行高、主題下的顏色、捲動時目錄跟著標示、表格自己左右捲，要真瀏覽器才看得到，由驗證站在亮暗兩種主題各錄一次，不當實作站的完成狀態。

## 10. Integration & Migration Notes

- 先 1，後 2 與 3。每一塊合併後頁面能用：1 之後文字已經好讀，只是目錄還在規格文件旁邊；2 把它移到右欄；3 調證據。
- #1746 已關（見派工查的表），三欄外框與 `InfoRail` 已在預設分支上。
- 沒有資料遷移。網址不變。
- 合約：這一筆不新增預覽的造情境方法，不改 `.factory/contract.json`。
- 跟別的規格重疊：見下。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1746 task-three-columns | 不是，只是改同一個檔案（`TaskPage.tsx`、`InfoRail.tsx`、`Spec.tsx`、`styles.css`）。它已關，外框已在預設分支上。這一筆加的是閱讀樣式與目錄，不是它加的型別、欄位或函式 | 不用等 |

預期 #1748（執行紀錄）與 #1749（決定按鈕）也會改 `TaskPage.tsx` 與樣式檔：加的不是同一個東西，不用等。

## 11. Open Questions / Risks

| 項目 | 說明 | 怎麼辦 |
|---|---|---|
| 目錄靠 DOM | 流程圖是非同步畫的，它不是標題，不影響目錄；但標題文字由 `Text` 畫完才有，第一次畫面可能晚一拍 | `MutationObserver` 重算，測試覆蓋「內容晚到」 |
| 中間欄有多份內容疊在一起 | 例如實作站有好幾個 PR 說明，各有 `## 說明` 之類相同標題，目錄會有重複字 | 補的 `id` 用序號，不會撞。重複的字照列，不去重 |
| 40 字寬 | 英文與程式碼比中文窄，用 `ch` 算會偏短或偏長 | 以 `em` 為單位約 40 個全形字；表格與程式碼不受這個寬度限制，自己捲 |
| 暗色流程圖 | mermaid 的 `dark` 主題底色不一定與主題底色相同 | 流程圖外面放一層與主題一致的底，驗證站看亮暗兩種 |
| 規格頁共用 `Text` | 表格多了一層容器 | 樣式只掛在 `.three-col-mid` 下；規格頁與更新日誌的既有測試要綠（Requirement 6） |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| R1.1、R1.2 | 6.1 閱讀樣式 |
| R1.3 | 第 4 節（沿用 `TaskPageBody` 一次只掛一個 `Panel`） |
| R2.1 | 6.1 閱讀樣式 |
| R2.2 | 6.1、6.2 Text 與表格（流程圖沿用 `MermaidBlock`） |
| R3.1、R3.2 | 6.4 useReadingToc、6.5 ReadingToc |
| R3.3 | 6.4（`activeId`）、6.5 |
| R3.4 | 6.4（`jump`）、6.5 |
| R3.5 | 6.4（`key`）、第 8 節 |
| R4.1 | 6.7 空區塊 |
| R4.2 | 6.7（讀取失敗照舊寫出，不歸入） |
| R5.1 | 6.6 證據區 |
| R5.2 | 6.2（`shortPaths`）、6.6 |
| R5.3 | 6.6（沿用現有「檔案沒有留下來」） |
| R6.1、R6.2 | 第 4 節（樣式只掛 `.three-col-mid`）、6.2、第 9 節 |
| R7.1 | 6.1（主題變數）、6.5 |
| R7.2 | 6.3 流程圖暗色 |

每一塊對得到驗收條件。
