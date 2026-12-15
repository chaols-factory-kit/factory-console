# 實作任務 — evidence-local-files

- [ ] 1. A. 本機證據讀取
- [ ] 1.1 本機證據讀取模組
  - 新增 `src/server/local/evidence-files.ts`，提供 `list`、`read`，含 symlink 與資料夾外防護
  - 可觀察完成狀態：單元測試通過：讀得到正常檔；證據資料夾不存在回空；指到資料夾外的 symlink、上層 symlink、目錄都回 `undefined`；錯誤訊息不含本機絕對路徑
  - _Requirements: 1.1, 1.4, 2.2, 2.3, 2.4_
  - _Boundary: A. 本機證據讀取_
- [ ] 1.2 接進 github 來源與 `buildReader`
  - `createGithubSource` 收 `localPath`，`listEvidence`、`readEvidence` 改讀本機；`buildReader` 傳 `config.local_path`；seed 不接
  - 可觀察完成狀態：測試顯示 github 來源在本機有檔案時回內容、沒有時回 `undefined`，而且不呼叫 GitHub contents；seed 來源的證據測試照舊通過
  - _Requirements: 1.1, 1.2, 1.3, 5.1_
  - _Boundary: A. 本機證據讀取_
- [ ] 2. B. 證據檔畫面
- [ ] 2.1 `evidence-index` 路由與型別
  - `src/shared/model.ts` 新增 `EvidenceIndexResponse`；`src/server/routes/read.ts` 新增路由，排序與過濾照 design 第 6 節
  - 可觀察完成狀態：路由測試顯示 `-diff.png` 排最前、`shots/` 與 `run1/` 以外的檔案不出現、編號不合法 400、讀取失敗 502 且訊息不含路徑、沒有檔案回空的 `files`
  - _Requirements: 3.1, 3.2, 3.3, 2.4_
  - _Boundary: B. 證據檔畫面_
- [ ] 2.2 證據區畫出檔案
  - 新增 `src/web/line/EvidenceFiles.tsx`，`Notes` 的證據區在文字說明後畫出；單檔失敗與整份失敗各自處理
  - 可觀察完成狀態：元件測試顯示有檔案時畫圖與錄影、沒檔案時寫「檔案沒有留下來」、取列表失敗時只有文字說明且沒有圖、單一檔案載入失敗只那一格寫「檔案沒有留下來」；證據區仍是展開的；`evidence_valid` 的顯示不變
  - _Requirements: 3.1, 3.4, 3.5, 3.6, 4.1, 4.2, 4.3_
  - _Boundary: B. 證據檔畫面_
- [ ] 2.3 請求預算測試
  - 測試：證據區重畫多次，`evidence-index` 只打一次；列表一次最多讀兩個目錄；上限寫死
  - 可觀察完成狀態：超過上限測試會紅，且它在 `.factory/checks.json` 的 `commands.test` 裡跑
  - _Requirements: 3.1_
  - _Boundary: B. 證據檔畫面_
- 驗證站證據：驗證關卡上看得到截圖與錄影，差異圖在最前；證據檔不在時寫「檔案沒有留下來」

## 跟別的規格重疊

檔案清單已對照其他還沒做完的規格，沒有印出重疊，不用等。

## 順序

B 的 2.1 要用 A 的 1.2 接好的 `listEvidence`，開子任務時 B 的各塊 `--blocked-by` A。A 與 B 合併後 CI 都綠：A 只動讀取來源，既有路由行為不變；B 只加路由與畫面。5.3 第三關：A 沒有畫面，內文寫「驗證：沒有可操作的畫面」；B 的畫面要有證據檔可錄，驗證站用預覽的初始資料，初始資料沒有證據檔時畫面照 3.5 寫「檔案沒有留下來」，錄得到。
