# 技術設計 — task-stepper-rail

## 1. Overview

把任務頁左欄（`StepRail`）從「一排文字加左側線」改成直的 stepper：每一步一個圓點，圓點之間用連接線連起來。只改 DOM 的外層結構與樣式。步驟、順序、狀態判定、點選、鍵盤、網址、`aria` 全部不動。畫面方案：`ui/stepper.html`。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 圓點加連接線加文字，直排 | 改步驟內容、順序、狀態判定（`steps.ts`） |
| 七種狀態用符號區分，文字照舊 | 改 `stepHref.ts`、`route.ts`、`TaskPage.tsx` |
| 規格底下四步縮小縮排 | 三欄區分樣式（#1928） |
| 選中用底色加粗體 | 手機版（`src/web/mobile/`） |
| | 新增請求、改 `/api/poll` |

## 3. Boundary Commitments

只有一塊。

| Boundary | 內容 |
|---|---|
| 左欄 stepper | `StepRail.tsx` 的結構與 `styles.css` 的 `.step-*` 樣式，加對應測試 |

## 4. Architecture

`StepRail` 仍是一個 `role="tablist"` 容器，裡面每一步仍是一個 `role="tab"` 的按鈕。圓點與連接線都是按鈕內的裝飾元素（`aria-hidden`），用 CSS 畫。連接線由每一步自己的偽元素畫在圓點下方，延伸到下一步的圓點；最後一步不畫。不加新依賴，不用 Mantine `Stepper`（它的語意不是 tablist，鍵盤與 `aria` 要重做，行為會變）。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/task/StepRail.tsx` | 改。按鈕內多一個圓點外框與 `data-last`、`data-linked` 屬性 |
| `src/web/styles.css` | 改。`.step-rail`、`.step-tab`、`.step-tab-doc` 的樣式，加圓點與連接線 |
| `src/web/task/TaskPage.test.tsx` | 改。補 stepper 結構的斷言 |

## 6. Components & Interfaces

### 左欄 stepper（Full Block）

介面不變：`StepRail({ steps, selected, onSelect, panelId })`。

畫的每一個欄位與來源：

| 欄位 | 從哪來 |
|---|---|
| 圓點符號 | 既有 `MARK[s.status]`（`StepStatus` 七種） |
| 步驟名稱 | 既有 `stepLabel(s.key)` |
| 狀態名稱與原因 | 既有 `s.note`、`STATUS_NAME[s.status]` |
| 是否選中 | 既有 `selected` |
| 是否可選 | 既有 `s.selectable` |
| 是否規格底下四步 | 既有 `isDoc`（`key` 以 `spec-` 開頭） |
| 是否最後一步 | 新算：`index === steps.length - 1`，同一個元件內，不需新欄位 |
| 連接線是否走過 | 新算：這一步 `status === "walked"` 時，它下方的連接線上色，其餘灰色。用 `s.status`，不需新欄位 |

沒有新的資料來源，不需改 `steps.ts`。

結構與規則：

- 按鈕內：圓點外框（`.step-dot`，`aria-hidden`）、文字區（名稱加原因）。連接線是 `.step-tab::after`，位置在圓點外框正下方，高度撐到按鈕底。
- 最後一步加 `data-last="true"`，CSS 不畫它的連接線。
- 走過：連接線用主色；其餘灰色。
- 規格四步：`.step-tab-doc` 圓點縮小、整體往右縮排；連接線與主線接續（同一條 x 位置的線）。
- 選中：整列底色加粗體，保留 `aria-selected`。
- 不可選：灰色、`cursor: not-allowed`，沿用 `.line-tab[aria-disabled]`。
- 文字區 `min-width: 0` 並 `overflow-wrap: anywhere`，長原因換行，不撐破 220px 的欄寬。
- 正在跑的圓點用 `StateRunning`，並加一圈外框，不論選中哪一步都看得到。顏色用 Mantine 色階，圖示用現有 `Icon`。

邊界條件：只有一步（只有內文）時，那一步同時是最後一步，不畫線。

## 7. Data Models

無新增。

## 8. System Flows

畫面渲染時一次算出，沒有計時器、沒有輪詢、沒有新請求。多久被叫一次：跟現在一樣，`steps` 變才重畫。一次做多少事：十來個步驟的 DOM，不讀檔、不打 API。成本沒有增加，所以不排請求預算測試。

## 9. Testing Strategy

在 `TaskPage.test.tsx`（或 `StepRail` 專屬測試）用 `renderToStaticMarkup`：

| 驗什麼 | 對到 |
|---|---|
| 每一步有 `.step-dot`，七種狀態各自渲染不同圖示 | R1.1、R2.1 |
| 最後一步帶 `data-last`，其餘沒有 | R1.4 |
| 規格四步帶 `step-tab-doc` | R1.3 |
| 文字區仍含名稱與原因 | R2.2 |
| `role="tablist"`、`aria-orientation="vertical"`、選中的 `aria-selected` 不變 | R3.5 |
| 既有的鍵盤與選取測試照舊全綠 | R3.2、R3.3、R3.4 |

連接線與選中底色是 CSS，測試看不到；由驗證站錄畫面當證據。

## 10. Integration & Migration Notes

單一 PR，直接上線。沒有資料遷移。可整塊回退。

## 11. Open Questions / Risks

- 連接線用偽元素畫，按鈕高度因換行變高時線要跟著長。方案 `ui/stepper.html` 已含長文字情境，驗證站要錄到。
- 深色模式下色碼要用 Mantine 變數，不寫死。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.5 | 6. 左欄 stepper（結構、規格四步、最後一步、換行） |
| R2.1–R2.5 | 6. 左欄 stepper（圓點符號、文字區、連接線上色、選中底色、正在跑外框） |
| R3.1–R3.6 | 6. 左欄 stepper（介面與資料來源不變、不新增請求） |
| R4.1–R4.3 | 6. 左欄 stepper（只動 `StepRail` 與樣式，不碰手機版、不加動作） |
