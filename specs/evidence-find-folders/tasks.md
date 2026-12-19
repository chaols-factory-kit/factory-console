# 實作任務 — evidence-find-folders

- [x] 1. 放法規則與列表
- [x] 1.1 新增放法規則檔
  - 新增 `src/server/evidence/layout.ts` 與測試：`COMMIT_DIR`、`SKIP_DIRS`、`latestRound`、`isSkipped`、`isRecording`
  - 可觀察完成狀態：測試顯示 headSha 對得上時取該 commit 資料夾、對不上取檔案時間最新的；沒有 commit 資料夾時 `commit` 是 `null`；空清單回空；`run1/<子>/v.webm` 是錄影、`run2/` 底下被 `isSkipped` 擋掉
  - _Requirements: 1.3, 4.1, 4.2, 5.1_
  - _Boundary: 放法規則與列表_
- [x] 1.2 列表往 `run1/` 子資料夾再下一層
  - 改 `src/server/local/evidence-files.ts`，只多一層，不遞迴
  - 可觀察完成狀態：測試顯示 `<commit>/run1/<子>/video.webm` 與老放法 `run1/<子>/video.webm` 被列出；資料夾本身不在清單；指到證據資料夾外的 symlink 子資料夾與檔案都不列；`evidence-budget.test.ts` 的讀檔上限仍過
  - _Requirements: 1.2, 3.1, 5.1, 5.2, 5.3, 5.4_
  - _Boundary: 放法規則與列表_

- [x] 2. 驗證改用規則
- [x] 2.1 `toEvidenceIndex` 用規則挑檔
  - 改 `src/server/routes/read.ts` 與測試；參數多收 `mtime`；呼叫處把 `EvidenceFile` 整個傳進來
  - 可觀察完成狀態：測試顯示 `<commit>/shots/` 與子資料夾錄影都列出；多個 commit 資料夾只列最新一個；`plan-*.png` 列出；`-diff.png` 排最前；`-actual.png`、`-expected.png`、`run2/`、`script/` 不列；沒有可列的回空陣列；舊放法照樣列出
  - 驗證站證據：任務頁驗證區在新放法的證據上看得到截圖與錄影
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 5.1_
  - _Boundary: 驗證改用規則_

- [ ] 3. 更新日誌改用規則
- [ ] 3.1 `pickEvidence` 用規則並列出錄影
  - 改 `src/server/update-log/pick-evidence.ts` 與測試，拿掉自己的 commit 樣式、略過清單與選最新一輪的段落
  - 可觀察完成狀態：測試顯示 `<commit>/run1/<子>/video.webm` 列在一則裡；截圖照舊列；方案圖、比對圖、`run2/`、`script/` 照舊不列；既有的 `pick-evidence.test.ts` 案例全過
  - 驗證站證據：更新日誌有證據的一則看得到錄影
  - _Requirements: 3.1, 3.2, 3.3, 4.1, 4.2, 5.1_
  - _Boundary: 更新日誌改用規則_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2103 | 不是，只是改同一個檔案 `src/server/routes/read.ts`。對方改 `/api/relations`、`LineContext`、`toTask`；這一份只改 `toEvidenceIndex` | 不用等 |
