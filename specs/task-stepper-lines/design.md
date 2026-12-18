# 技術設計 — task-stepper-lines

## 1. Overview

修左欄 stepper 的連接線。現在每一格只在自己上方畫一段線，從上一格圓點接到這一格圓點，長度用固定的數字算。格子的高度會變（有原因文字、換行），固定的數字蓋不住上一格圓點下面到格底的那一段，所以線缺一截。規格底下四步又把線畫在縮排後的位置，主線到規格就斷了。

改成每一格自己畫兩半：圓點上方一半、圓點下方一半，兩半都用「圓點的中心」當基準，不管格子多高都接得上。規格底下的四步主線位置不變，另用一小段橫線接到縮小的圓點。畫面方案：`ui/stepper-lines.html`。

只改樣式與一個屬性。步驟、順序、狀態判定、點擊、鍵盤、`aria` 不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 圓點上下兩半的線，不論格高都接上 | 改 `steps.ts`、`stepHref.ts`、`TaskPage.tsx` |
| 主線固定一條穿過規格底下四步 | 改圓點符號與顏色 |
| 橫線接子步驟圓點 | hover 與手指游標（#1979） |
| 選中只改底色與粗體 | 標題列拿掉 `#編號`（#1980）、手機版 |

## 3. Boundary Commitments

只有一塊。

| Boundary | 內容 |
|---|---|
| 左欄連接線 | `StepRail.tsx` 多一個屬性、`styles.css` 的 `.step-tab` 連接線規則、對應測試 |

## 4. Architecture

仍是 `role="tablist"` 加 `role="tab"` 按鈕。線全是 CSS 偽元素，不加 DOM 節點，不加依賴。

| 偽元素 | 畫什麼 | 範圍 |
|---|---|---|
| `.step-tab::before` | 上半：從這一格上方（含格間距）到圓點上緣 | 第一格不畫 |
| `.step-tab::after` | 下半：從圓點下緣到這一格下方（含格間距） | 最後一格不畫 |
| `.step-dot::before` | 橫線：從主線到子步驟圓點左緣 | 只有規格底下四步 |

上下兩半都以格高的一半（`50%`）加減圓點半徑定位，所以格子變高變矮都接得上。兩半一上一下剛好蓋住格子內部加上格間距，沒有縫。主線 `left` 固定在大圓點的中心，規格底下四步也一樣，不隨縮排移動。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/task/StepRail.tsx` | 改。每一格多 `data-out`：這一格走過且不是要重走，值 `"done"` |
| `src/web/styles.css` | 改。`.step-tab` 的連接線規則（約 2060–2170 行）：上半、下半、橫線、顏色 |
| `src/web/task/TaskPage.test.tsx` | 改。補屬性斷言 |

## 6. Components & Interfaces

### 左欄連接線（Full Block）

介面不變：`StepRail({ steps, selected, onSelect, panelId })`。

畫的每一條線與來源：

| 線 | 顏色看什麼 | 從哪來 |
|---|---|---|
| 上半 | 上一格是否走過 | 既有 `data-link="done"`（`prev.status === "walked" && !prev.redo`） |
| 下半 | 這一格是否走過 | 新增 `data-out="done"`，條件跟 `data-link` 同一個：`s.status === "walked" && !s.redo`，用既有的 `s`，不需新欄位 |
| 橫線 | 同下半 | 同上，用 `data-out` |
| 是否第一格、最後一格 | 不畫上半、不畫下半 | 既有 `data-first`、`data-last` |
| 是否規格底下 | 才畫橫線、圓點縮排 | 既有 `isDoc`（`step-tab-doc`） |

規則：

- 走過的線用綠色（`--mantine-color-green-filled`），其餘灰色（`--mantine-color-gray-5`）。兩個都用 Mantine 變數，深色模式自己跟。
- 選中（`.line-tab-selected`）只改底色與粗體，不碰任何線的規則，也不改線的 `top`、`bottom`、顏色。
- 上下兩半往格間距延伸的長度等於格間距（目前 6px），兩半才在格與格之間碰在一起。格間距改了，兩半一起改。
- 規格底下四步：上下兩半的 `left` 與大圓點相同，主線不彎。橫線從主線畫到子步驟圓點左緣，長度是兩者中心差減圓點半徑。
- 規格底下最後一步：下半照畫，主線接到下一個站。第 6 條：沒有規格的任務沒有規格底下的格子，不畫橫線。
- 現有 `.step-tab::after { display: none }` 與 `.line-tab.step-tab::before` 那組覆蓋規則（#1957 加的）整組換掉，不留兩套。

邊界條件：只有一步時，既是第一格又是最後一格，兩半都不畫。步驟的文字換行變高，線照樣接上。

## 7. Data Models

無新增。多一個 `data-out` 屬性，是畫面屬性，不是資料。

## 8. System Flows

畫面渲染時一次算出。沒有計時器、沒有輪詢、沒有新請求。多久被叫一次：`steps` 變才重畫，跟現在一樣。一次做多少事：十來格的 DOM 加幾條偽元素，不讀檔、不打 API。成本沒有增加，不排請求預算測試。

## 9. Testing Strategy

在 `TaskPage.test.tsx` 用 `renderToStaticMarkup`：

| 驗什麼 | 對到 |
|---|---|
| 走過且不是要重走的格帶 `data-out="done"`，其餘沒有 | R2.4 |
| 第一格帶 `data-first`、最後一格帶 `data-last`，只有一步時兩個都帶 | R2.5、R1.1 |
| 選中內文與選中別格，`data-out`、`data-link` 都一樣（選中不影響線的屬性） | R1.2、R1.3 |
| 規格底下四步帶 `step-tab-doc`；沒有規格時沒有任何 `step-tab-doc` | R2.3、R2.6 |
| 步驟、順序、名稱、`role="tablist"`、`aria-selected` 不變，既有鍵盤測試照舊綠 | R3.1、R3.2 |

連接線是 CSS，測試看不到。由驗證站錄畫面當證據：

- 驗證站證據：選中內文，內文與分辨之間綠線完整。
- 驗證站證據：有規格的任務，主線穿過四步接到實作，橫線接到縮排圓點；有一格原因文字很長（換行變高），線仍接上。

## 10. Integration & Migration Notes

單一 PR，直接上線。沒有資料遷移。可整塊回退。

## 11. Open Questions / Risks

- 瀏覽器小數像素：`50%` 加減圓點半徑，格高是奇數時可能差半個像素，露出一條髮絲縫。驗證站放大錄一次，真的有縫就把兩半各多蓋 1px。
- 深色模式色碼用 Mantine 變數，不寫死。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.3 | 6. 左欄連接線（上下兩半、選中不碰線） |
| R2.1–R2.2 | 6. 左欄連接線（主線固定、橫線） |
| R2.3 | 6. 左欄連接線（`step-tab-doc` 縮排） |
| R2.4 | 6. 左欄連接線（`data-out`、橫線顏色） |
| R2.5–R2.6 | 6. 左欄連接線（最後一步、沒有規格） |
| R3.1–R3.5 | 6. 左欄連接線（介面不變、只加一個屬性、不新增請求） |
