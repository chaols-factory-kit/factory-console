# 實作任務 — remove-ui-branch-box

- [x] 1. 控制台程式碼與測試
- [x] 1.1 拿掉 `Box` 的畫面稿與歸框、版面、圖示
  - `src/shared/model.ts`：`Box` 拿掉 `"畫面稿"`
  - `src/server/line/place.ts`：拿掉 `UI_BRANCH`、`boxOf` 那一行、`GATE_BOXES` 的成員；`sinceOf` 的 `base` 在 `label` 沒有值時是 `null`
  - `src/web/map/layout.ts`：`CELLS` 拿掉畫面稿那一列，其餘三關卡的 `col` 不改
  - `src/web/icons/index.ts`：拿掉 `畫面稿` 那一列，`IconLayoutDashboard` 的 import 留著（`TabLine` 在用）
  - 可觀察完成狀態：`Box` 型別與 `CELLS` 都不含「畫面稿」；`place()` 對 `labels: ["ui-branch", "fac-ready"]` 回 `實作`，對 `["ui-branch"]` 回 `入口`、`state` 不是 `waiting`、`since` 是 `null`；規格關卡、審查關卡、驗證關卡的欄位仍是 3、5、6
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5_
  - _Boundary: 控制台程式碼與測試_
- [x] 1.2 同步這一塊旁邊的測試
  - `place.test.ts`、`routes.place.test.ts`、`layout.test.ts`、`detail.test.tsx`：拿掉畫面稿的列舉與案例
  - 保留兩個驗 R2.2、R2.3 的案例，它們必須帶 `ui-branch` 字串當輸入；其餘測試不提 `ui-branch`
  - 可觀察完成狀態：`commands.test` 全綠；grep `畫面稿` 在 `src/` 底下沒有結果；grep `ui-branch` 在 `src/` 底下只剩上述兩個案例
  - _Requirements: 3.4_
  - _Boundary: 控制台程式碼與測試_

- [x] 2. 種子資料、種子檢查、名詞表
- [x] 2.1 拿掉種子資料與種子檢查裡的畫面分支
  - `seed/issues.json`：拿掉 #124、#170、#171、#172
  - `scripts/seed-verify.mjs`：拿掉框名判斷、`gateBox` 列表、上排欄位表、框名對照表裡的畫面分支，`since` 不取 `ui-branch` 的時間
  - `scripts/seed-verify.test.mjs`：拿掉 `ADDED_UI`、`ui-branch` 的篩選與「沒有畫面分支等廠主的任務」案例
  - 可觀察完成狀態：`seed/issues.json` 與 `scripts/` 底下 grep `ui-branch`、`畫面分支`、`畫面稿` 都沒有結果；種子檢查的測試全綠
  - _Requirements: 3.2, 3.3, 3.4_
  - _Boundary: 種子資料、種子檢查、名詞表_
- [x] 2.2 拿掉名詞表那一節
  - `CONTEXT.md`：拿掉「待核准：控制台多算的那一種」整節
  - 可觀察完成狀態：`CONTEXT.md` grep `ui-branch` 沒有結果，也沒有那個標題
  - _Requirements: 3.1_
  - _Boundary: 種子資料、種子檢查、名詞表_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1305 merge-queue-visible | 不是，只是改同一個檔案 `src/shared/model.ts`、`seed/issues.json`。它加 `PullRequest.queue`，這一筆只拿掉東西 | 不用等 |
