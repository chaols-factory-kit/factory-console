# 設計文件 — chip-colors

## 1. Overview

任務頁的標籤元件（`src/web/task/Chip.tsx`）現在一律用灰底。改成多收一個「種類」，樣式用 CSS 變數照種類換色。鈴鐺清單的標籤（`src/web/notify/BellRow.tsx` 裡自己的 `Chip`）用同一組變數與同一張框名對種類的表。色碼照 `docs/design/chip-colors/README.md`，不新增色系。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 五種種類：等你處理、站、排隊、異常、不處理 | GitHub 標籤自己的顏色 |
| 亮色與深色兩組色碼 | 改圖示本身，圖示照 `BoxIcon` 與現有的狀態圖示 |
| 任務頁與鈴鐺清單同一種標籤同一個顏色 | 歷史頁篩選標籤、儲存庫標籤 |
| 鈴鐺清單的「完成」維持現在的樣子 | 新增或改現有的色系 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 共用顏色與任務頁標籤 | 色碼變數、種類對照表、`Chip` 收種類、任務頁四處呼叫端指定種類 |
| 鈴鐺清單標籤 | `BellRow` 的標籤用同一張對照表與同一組變數 |

第二塊用到第一塊新增的變數與對照表，所以等第一塊。

## 4. Architecture

```mermaid
flowchart LR
  A["色碼變數<br/>styles.css"] --> B["任務頁 Chip"]
  A --> C["鈴鐺清單 Chip"]
  D["框名對種類<br/>chipKind.ts"] --> B
  D --> C
```

| 部分 | 說明 |
|---|---|
| 色碼變數 | `:root` 放亮色，`:root[data-mantine-color-scheme="dark"]` 放深色。這是現有的深色切換方式 |
| 框名對種類 | 一個純函式，輸入框名，輸出種類 |
| 兩個標籤 | 都讀 `data-kind`，由 CSS 取底、框、字顏色 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於哪一塊 |
|---|---|---|
| `src/web/task/chipKind.ts` | 新增：種類型別與框名對種類 | 共用顏色與任務頁標籤 |
| `src/web/task/Chip.tsx` | 改：多收 `kind`，輸出 `data-kind` | 共用顏色與任務頁標籤 |
| `src/web/task/Chip.test.tsx` | 改：測種類 | 共用顏色與任務頁標籤 |
| `src/web/task/stations/Triage.tsx` | 改：四處呼叫端指定種類 | 共用顏色與任務頁標籤 |
| `src/web/task/DecisionRow.tsx` | 改：站名標籤指定種類 | 共用顏色與任務頁標籤 |
| `src/web/styles.css` | 改：色碼變數與 `.chip[data-kind]`、`.bell-chip[data-kind]` 規則 | 共用顏色先加變數與 `.chip`，鈴鐺的規則由第二塊加 |
| `src/web/notify/BellRow.tsx` | 改：標籤輸出 `data-kind` | 鈴鐺清單標籤 |
| `src/web/notify/Bell.test.tsx` | 改：測種類 | 鈴鐺清單標籤 |

## 6. Components & Interfaces

### 6.1 chipKind（Full Block）

種類：`wait`（等你處理）、`station`（站）、`queue`（排隊）、`error`（異常）、`off`（不處理）。

框名對種類，依原稿顏色表：

| 框名 | 種類 |
|---|---|
| 待補充、待裁決、規格關卡、審查關卡、驗證關卡 | wait |
| 分辨、規格、實作、審查、驗證、上線、監控 | station |
| 異常 | error |
| 不處理 | off |

「待開工」與「待派工」不是框名，由呼叫端直接指定：待開工 wait，待派工 queue。

框名之外的輸入沒有：型別是 `Box`，對照表用 `Record<Box, ChipKind>`，少一個框名編譯就紅。

### 6.2 Chip（任務頁，Full Block）

介面：`icon`、`kind`（必填）、`children`。輸出 `<span class="chip" data-kind="…">`。圖示用 `currentColor`，所以跟字同色。

畫面欄位從哪來：

| 欄位 | 來源 |
|---|---|
| 圖示 | 呼叫端傳的 `IconComponent`，不變 |
| 文字 | 呼叫端傳的 `children`，不變 |
| 種類 | 呼叫端傳，或用 `chipKind.ts` 從框名查。新增 |

呼叫端：

| 地方 | 種類 |
|---|---|
| `Triage.tsx` 待開工 | wait |
| `Triage.tsx` 待裁決 | 從框名「待裁決」查，wait |
| `Triage.tsx` 分辨站 | 從框名「分辨」查，station |
| `Triage.tsx` 待派工 | queue |
| `Triage.tsx` 身上有兩個以上狀態標籤那一句裡的標籤 | error，不管那個標籤本來是哪一種 |
| `DecisionRow.tsx` 站名 | 從那一站的框名查，station |

### 6.3 CSS（Full Block）

| 項目 | 規則 |
|---|---|
| 變數名 | `--chip-<種類>-bg`、`--chip-<種類>-line`、`--chip-<種類>-fg`，五種種類各三個，亮暗各一組，值照原稿色碼表 |
| 不處理 | 底是 `transparent`，框是虛線（`1px dashed`）。其他種類是實線 |
| 取代 | `.chip` 的底、框、字不再用 `--bell-chip`、`--bell-line`、`--bell-fg` |
| 舊的 `.chip` | 沒有 `data-kind` 時退回現在的灰，避免漏指定時整個沒有樣式 |

### 6.4 鈴鐺清單標籤（Full Block）

| 欄位 | 來源 |
|---|---|
| 種類 | `Where`：`type: "box"` 用 `chipKind` 查框名；`type: "closed"`（完成）不輸出 `data-kind`，維持現在的樣子 |
| 出問題那一格 | 標籤寫的是原因、圖示是 `Warn`，種類固定 error |
| 圖示 | `whereIcon`，不變 |

`.bell-chip[data-kind]` 用同一組變數。`.bell-to` 的粗體保留。已處理那一列（`is-past`）原本調淡的規則照舊蓋在上面。

## 7. Data Models

沒有新資料。種類只存在畫面這一側。

## 8. System Flows

畫面載入時，呼叫端查框名得種類，輸出 `data-kind`，CSS 選色。沒有輪詢、計時器或新請求，所以沒有「多久一次 × 一次多貴」要寫。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 框名對種類，十四個框名每一個 | `chipKind` 的單元測試，並確認對照表涵蓋 `Box` 全部 |
| `Chip` 輸出 `data-kind` | `Chip.test.tsx` |
| 分辨站「先放著」那一句：待開工、待裁決是 wait，分辨站是 station | `Triage` 的畫面測試 |
| 兩個以上狀態標籤那一句：全部是 error | 同上 |
| 色碼 | 讀 `styles.css`，亮色與深色各五種種類的底、框、字都等於原稿色碼表；不處理是虛線框、底透明 |
| 鈴鐺清單：站名標籤是 station，完成沒有 `data-kind`，出問題是 error | `Bell.test.tsx` |
| 同一種標籤兩處同一個種類 | 用同一個框名分別渲染兩處，比對 `data-kind` |
| 沒有可用的初始資料也能做 | 測試用元件直接渲染，不靠預覽 |

驗證站證據用預覽的既有情境：`seed 模式，開 #/task/9111`（分辨站等你選）看任務頁的標籤，開鈴鐺看清單的標籤，亮色與深色各一次。`preview.scenarios` 沒有專門造「待開工」的那一條；初始資料裡有沒有待開工的分辨站任務，由第一塊的實作站查，查不到就列進偏離原計畫，不自己改預覽專用的程式。

## 10. Integration & Migration Notes

| 順序 | 內容 |
|---|---|
| 1 | 共用顏色與任務頁標籤 |
| 2 | 鈴鐺清單標籤，等 1 |

不改 `contract.json`，沒有新的造情境方法。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 鈴鐺清單的「完成」 | 原稿沒有這一種，照採用建議維持現在的樣子 |
| 鈴鐺的出問題標籤 | 原稿沒有明講鈴鐺裡的異常，照「異常」種類（紅）。是這一份設計補的，好撤銷 |
| 待開工的初始資料 | 見第 9 節，不確定預覽裡有沒有一筆待開工的分辨站任務 |
| 跟別的規格重疊 | 見下面 |

## 跟別的規格重疊

`src/web/styles.css` 幾乎每一份規格都改，這一份只新增 `--chip-*` 變數與 `.chip`、`.bell-chip` 的規則，加的不是同一個東西。不用等。

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| Requirement 1 第 1 條 | 6.2 呼叫端（待開工、待裁決） |
| Requirement 1 第 2 條 | 6.2 呼叫端（分辨站） |
| Requirement 1 第 3 條 | 6.1 對照表、6.2 |
| Requirement 1 第 4 條 | 6.3 不處理 |
| Requirement 1 第 5 條 | 6.3 變數 |
| Requirement 1 第 6 條 | 6.2 圖示用 `currentColor` |
| Requirement 1 第 7 條 | 6.2 呼叫端（異常那一句） |
| Requirement 2 第 1 條 | 6.4 站名標籤 |
| Requirement 2 第 2 條 | 6.1 同一張對照表、6.3 同一組變數 |
| Requirement 2 第 3 條 | 6.4 完成 |
