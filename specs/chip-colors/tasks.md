# 實作任務 — chip-colors

- [x] 1. 共用顏色與任務頁標籤
- [x] 1.1 色碼變數與種類對照表
  - 在 `src/web/styles.css` 加五種種類的 `--chip-<種類>-bg`、`--chip-<種類>-line`、`--chip-<種類>-fg`，亮色放 `:root`，深色放 `:root[data-mantine-color-scheme="dark"]`，值照 `docs/design/chip-colors/README.md` 色碼表
  - 新增 `src/web/task/chipKind.ts`：種類型別與 `Record<Box, ChipKind>` 對照表
  - 可觀察完成狀態：測試讀 `styles.css`，亮暗各五種種類的底、框、字等於色碼表，不處理的底是透明、框是虛線；對照表測試涵蓋 `Box` 的十四個框名，每一個對到設計 6.1 那一張表寫的種類
  - _Requirements: 1.3, 1.4, 1.5_
  - _Boundary: 共用顏色與任務頁標籤_
- [x] 1.2 任務頁的標籤收種類
  - `Chip` 多收必填的 `kind`，輸出 `data-kind`；`.chip` 照種類取色，沒有 `data-kind` 時退回現在的灰；圖示用 `currentColor`
  - `Triage.tsx` 四處、`DecisionRow.tsx` 一處指定種類，照設計 6.2 的表；兩個以上狀態標籤那一句裡的標籤全部是異常
  - 可觀察完成狀態：渲染分辨站「先放著」那一句，待開工與待裁決的 `data-kind` 是 wait，分辨站是 station；渲染兩個以上狀態標籤那一句，每個標籤是 error，狀態標籤是空的時候那一句沒有標籤；待派工是 queue；站名標籤是 station；圖示的顏色是 `currentColor`
  - _Requirements: 1.1, 1.2, 1.3, 1.6, 1.7_
  - _Boundary: 共用顏色與任務頁標籤_
  - 驗證站證據：預覽的既有情境「分辨：等你選，有選項」（`#/task/9111`）看任務頁標籤，亮色與深色各一次。預覽裡沒有待開工的分辨站任務就只錄這一個，並在證據裡寫明

- [ ] 2. 鈴鐺清單標籤
- [ ] 2.1 鈴鐺清單的標籤照種類上色
  - `BellRow.tsx` 的標籤：框名用 `chipKind` 查出 `data-kind`；出問題那一格固定 error；完成不輸出 `data-kind`
  - `styles.css` 加 `.bell-chip[data-kind]` 的規則，用 1.1 的變數；保留 `.bell-to` 的粗體與已處理那一列的調淡
  - 可觀察完成狀態：渲染鈴鐺清單，站名標籤的 `data-kind` 是 station、待決定那一類是 wait、出問題那一格是 error、完成沒有 `data-kind` 而且樣式與改之前相同；同一個框名在任務頁與鈴鐺清單的 `data-kind` 一樣
  - _Requirements: 2.1, 2.2, 2.3_
  - _Boundary: 鈴鐺清單標籤_
  - 驗證站證據：預覽的既有情境「提示：新到一筆」（網址加 `?seed-poll-ms=2000&seed-poll-script=change:single`）開鈴鐺看清單，亮色與深色各一次

## 跟別的規格重疊

`src/web/styles.css` 其他規格也改，這一份只加 `--chip-*` 變數與 `.chip`、`.bell-chip` 的規則，加的不是同一個東西，不用等。
