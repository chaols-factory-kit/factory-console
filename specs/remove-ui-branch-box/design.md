# 設計文件 — remove-ui-branch-box

## 1. Overview

把產線頁的「畫面稿」那一框，以及控制台裡所有 `ui-branch` 的處理拿掉。這是純刪除：沒有新介面、沒有新欄位、沒有新行為。刪完之後，帶 `ui-branch` 的任務當成沒有這個標籤。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | `Box` 型別、歸框、等待起點、版面、圖示、名詞表、種子資料、種子檢查、測試，全部不再有畫面稿 |
| Non-Goals | 規格站的 `ui/` 方案流程不動。其他框的名稱、順序、歸屬判斷不動。舊 GitHub 任務上的標籤不處理（標籤已刪） |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立合併的理由 |
|---|---|---|
| 1. 控制台程式碼與測試 | `Box` 型別、`place.ts`、`layout.ts`、圖示表，以及這些檔案旁邊的測試 | 一次拿掉型別成員，編譯器會逼出所有漏的地方。這一塊做完 `commands.test` 要全綠。種子資料裡還有 `ui-branch` 的任務沒關係：它們照 R2.3 放進入口 |
| 2. 種子資料、種子檢查、名詞表 | `seed/issues.json`、`scripts/seed-verify.mjs` 與它的測試、`CONTEXT.md` | 與第 1 塊沒有編譯上的依賴。種子的測試只讀 JSON 與腳本 |

兩塊互不點名對方新增的東西，不用 `--blocked-by`。

## 4. Architecture

沒有架構改動。歸框仍然是 `place.ts` 的 `boxOf`，版面仍然是 `layout.ts` 的 `CELLS`。

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/shared/model.ts` | `Box` 拿掉 `"畫面稿"` | 1 |
| `src/server/line/place.ts` | 拿掉 `UI_BRANCH`、`boxOf` 那一行、`GATE_BOXES` 的成員，`sinceOf` 改寫 | 1 |
| `src/web/map/layout.ts` | `CELLS` 拿掉畫面稿那一列 | 1 |
| `src/web/icons/index.ts` | 拿掉 `畫面稿` 那一列。`IconLayoutDashboard` 還被 `TabLine` 用，import 留著 | 1 |
| `src/server/line/place.test.ts` | 拿掉或改寫提到 `ui-branch` 的案例 | 1 |
| `src/server/routes.place.test.ts` | 兩處列舉拿掉「畫面稿」 | 1 |
| `src/web/map/layout.test.ts` | `ALL` 與 `want` 拿掉畫面稿 | 1 |
| `src/web/detail/detail.test.tsx` | 拿掉「畫面稿」那一個案例 | 1 |
| `seed/issues.json` | 拿掉 #124、#170、#171、#172 | 2 |
| `scripts/seed-verify.mjs` | 拿掉畫面分支那幾處判斷與框名 | 2 |
| `scripts/seed-verify.test.mjs` | 拿掉 `ADDED_UI`、`ui-branch` 的篩選與「沒有畫面分支」那個案例 | 2 |
| `CONTEXT.md` | 拿掉「待核准：控制台多算的那一種」整節 | 2 |

## 6. Components & Interfaces

這次沒有畫面上的新欄位，所以 4.4 沒有要列的。

### 6.1 歸框與等待起點（`place.ts`）— Full Block

碰歸屬判斷，行為有改，所以寫清楚。

| 項目 | 改成 |
|---|---|
| `boxOf` | 異常之後直接看 `label`。`label` 沒有就是入口。不看 `ui-branch` |
| `sinceOf` 的 `base` | `label` 有值取 `lastLabeled(timeline, label)`，沒有值就是 `null` |
| `GATE_BOXES` | 剩 `規格關卡`、`審查關卡`、`驗證關卡` |

邊界條件：

| 任務 | 結果 |
|---|---|
| 帶 `ui-branch` 加一個狀態標籤 | 照那個狀態標籤歸框（R2.2） |
| 只帶 `ui-branch` | 入口，`since` 是 `null`（R2.3、R2.4） |
| 帶 `ui-branch` 加兩個狀態標籤 | 異常，與原本一樣 |

`label` 是怎麼從任務標籤取出狀態標籤的，這次不動。它本來就不把 `ui-branch` 當狀態標籤。實作時讀一次確認，若它其實會把 `ui-branch` 算進去，在 PR 寫明並照 R2.2 修。

### 6.2 `Box` 型別與版面 — Summary Only

拿掉 `"畫面稿"` 成員與 `CELLS` 的那一列。其餘三個關卡框的 `col` 不改（3、5、6），第 1、2 欄在待核准帶是空的。這是 requirements「沒有人答，照建議走」的第一題。

### 6.3 圖示 — Summary Only

拿掉 `畫面稿` 那一列。

### 6.4 種子資料與種子檢查 — Summary Only

`seed-verify.mjs` 的框名判斷、`gateBox` 列表、上排欄位表、補資訊那張框名對照表，各拿掉畫面分支。`since` 的計算同 6.1。種子裡拿掉的任務沒有別的任務引用（實作時用 grep 確認編號沒有出現在其他任務的內文或關聯裡）。

### 6.5 名詞表 — Summary Only

整節刪除。`CONTEXT.md` 不留 `ui-branch` 這個詞。

## 7. Data Models

沒有改動。

## 8. System Flows

沒有新流程。這次沒有新增或改動輪詢、計時器或每次請求都跑的路由。`sinceOf` 少一次 `lastLabeled` 掃描，只會更省。

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `place.test.ts` | 「`ui-branch` 加 `fac-ready`」歸實作。「`ui-branch` 加 `fac-needs-spec`」歸規格（無開著的關卡時）。「只有 `ui-branch`」歸入口，`state` 不是 waiting，`since` 是 `null` |
| `layout.test.ts` | 不含畫面稿，其餘三關卡的欄位與原本一樣 |
| `seed-verify.test.mjs` | 種子檢查在拿掉畫面分支之後仍然通過 |
| 整體 | `commands.test` 全綠，而且沒有任何檔案提到「畫面稿」或 `ui-branch`，除了上面刻意測「帶 `ui-branch` 當沒有標籤」的那幾個案例 |

最後一條與 R3.4 有一處要對齊：R3.4 寫「沒有任何測試提到 `ui-branch`」，而 R2.2、R2.3 要驗「帶 `ui-branch` 照其餘標籤歸框」，不寫 `ui-branch` 就驗不了。設計的取捨：**這兩個案例保留 `ui-branch` 字串**，其餘測試一律拿掉。這是 R3.4 的字面與 R2 的衝突，列進第 11 節。

這次沒有新增被反覆叫的東西，不需要請求預算的測試。

## 10. Integration & Migration Notes

兩塊順序不拘。GitHub 上的 `ui-branch` 標籤已經刪了，沒有資料要搬。

## 11. Open Questions / Risks

| | 內容 | 建議 |
|---|---|---|
| 1 | R3.4 說測試完全不提 `ui-branch`，與 R2.2、R2.3 需要它當輸入衝突 | 照第 9 節：驗 R2 的兩個案例保留字串，其餘拿掉。不改 requirements，在 PR 寫明 |
| 2 | 待核准帶第 1、2 欄變空，版面左邊會空一塊 | 照 requirements 已定的建議不左移。猜錯改 `CELLS` 三個欄位 |
| 3 | `label` 的取法是否真的不把 `ui-branch` 當狀態標籤 | 實作時先讀確認 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1305 merge-queue-visible | 不是，只是改同一個檔案 `src/shared/model.ts`、`seed/issues.json`。它在 `PullRequest` 加 `queue`，這一筆從 `Box` 拿掉 `"畫面稿"`、從 `seed/issues.json` 拿掉 #124、#170、#171、#172，改的是不同的行 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 產線圖不含畫面稿 | 6.2 |
| R1.2 不畫圖示 | 6.3 |
| R1.3 沒有框名 | 6.2（`Box` 型別） |
| R1.4 三關卡欄位不變 | 6.2 |
| R2.1 歸框不看 `ui-branch` | 6.1 |
| R2.2 帶別的狀態標籤照它歸框 | 6.1 |
| R2.3 只帶 `ui-branch` 放入口 | 6.1 |
| R2.4 等待起點不取 `ui-branch` 時間 | 6.1 |
| R2.5 待核准計數只算三框 | 6.1（`GATE_BOXES`） |
| R3.1 `CONTEXT.md` | 6.5 |
| R3.2 種子資料 | 6.4 |
| R3.3 種子檢查 | 6.4 |
| R3.4 測試全綠 | 第 9 節 |
