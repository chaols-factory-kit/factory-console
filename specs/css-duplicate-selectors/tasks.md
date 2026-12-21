# 實作任務 — css-duplicate-selectors

- [x] 1. A. 檢查機制
- [x] 1.1 加 stylelint 與只開一條規則的設定
  - `devDependencies` 加 `stylelint`，lockfile 跟著變
  - 新增 `.stylelintrc.json`，只有 `no-duplicate-selectors`，沒有 `extends`
  - `package.json` 加 `check:css-dup`，掃 `src/web/**/*.css`
  - 不改 `.factory/checks.json`
  - 可觀察完成狀態：`.stylelintrc.json` 的 `rules` 只有一個鍵；`npm run check:css-dup` 可執行；`stylelint` 只出現在 `devDependencies`；`npm audit --audit-level=high` 過；`checks.json` 沒有變
  - _Requirements: 1.1, 1.2, 3.1, 3.2, 3.3_
  - _Boundary: A. 檢查機制_
- [x] 1.2 檢查的測試
  - 新增三個 fixture：重複、乾淨、同選擇器在不同 `@media`
  - 新增 `scripts/check-css-dup.test.mjs`，用 stylelint 的 Node API 跑
  - 可觀察完成狀態：`npm test` 含這個測試；重複的 fixture 回報的警告含 `no-duplicate-selectors` 且有行號；乾淨與 `@media` 的 fixture 警告數為零
  - _Requirements: 1.4, 1.5_
  - _Boundary: A. 檢查機制_

- [x] 2. B. 清重複並登記
- [x] 2.1 合併現有重複
  - 用 `npm run check:css-dup` 列出 `src/web/` 底下的重複並逐處合併
  - 同屬性保留最後生效的值；移動規則時不改變最後生效的樣式
  - PR 內文寫出每一處合併前後的對照，以及怎麼確認最終樣式沒變
  - 可觀察完成狀態：`npm run check:css-dup` 零警告；`npm test`、`npm run build` 過；PR 內文列出每一處重複，沒有重複就寫明「現有檔案沒有重複」
  - 驗證站證據：合併過的畫面（更新日誌、首頁、手機版）與合併前一致
  - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - _偏離原計畫：`banner.test.ts` 靠「`:root {` 後面緊接 `--banner-`」找橫幅色碼，合併後那一組併進檔頭的 `:root`，找不到。把它改成找 `:root {` 區塊本身，其餘不動。_
  - _Boundary: B. 清重複並登記_
- [x] 2.2 登記進 CI
  - `.factory/checks.json` 的 `ci` 加一列：`command` 為 `npm run check:css-dup`，`red_blocks_merge: true`，`blocks` 寫「同一份 CSS 裡重複的選擇器」
  - 可觀察完成狀態：`checks.json` 的 `ci` 有這一列且 `red_blocks_merge` 為 `true`；該指令在本分支零警告
  - _Requirements: 1.3_
  - _Boundary: B. 清重複並登記_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2176 mobile-diff-gate | 不是，只是改同一個檔案 | 不用等 |
| #2199 media-annotate | 不是，只是改同一個檔案 | 不用等 |

塊 B 動手時以當時預設分支上的 CSS 為準；對方新加的選擇器也要過檢查。
