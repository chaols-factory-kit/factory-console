# 實作任務 — monitor-errors-current

- [x] 1. 監控來源指令
  - _Depends: none_
- [x] 1.1 換掉兩條來源指令與允許指令
  - `.factory/factory.json` 的 `monitor.sources` 兩個 `command` 照 `design.md` 6.1 的表換掉，其他欄位不動
  - `.factory/run-worker.sh` 監控站那一段的兩條允許指令照同一張表換掉，舊的兩條拿掉
  - 那一段上面的註解改成現在的情況：直接跑原始碼，跑不起來時監控站記「沒有來源」
  - 可觀察完成狀態：兩支檔案裡都找不到 `dist/`。`factory.json` 的兩個 `command` 跟允許清單上的兩條一字不差
  - _Requirements: 1.1, 2.1, 2.2_
  - _Boundary: 監控來源指令_
- [x] 1.2 加來源指令的測試
  - 新增 `scripts/monitor-sources.test.mjs`，測 `design.md` 第 9 節表裡的每一列
  - 來源指令用子程序跑，不在測試裡 `import`
  - 直接跑不起來時，改匯入鏈上的寫法，並記成偏離原計畫
  - 可觀察完成狀態：`npm test` 通過。兩條指令在沒有 `dist/` 與 `node_modules` 的暫存目錄跑得起來。`errors` 的輸出帶 `by_time`、`first_5xx_at`、`last_5xx_at`，兩條的 `skipped_lines` 都是 0。監控站的 `--allowedTools` 等於 `tools.json` 的清單加這兩條，不多不少
  - _Requirements: 1.2, 1.3, 1.4, 2.1, 2.2, 3.1_
  - _Boundary: 監控來源指令_
- 驗證站證據：`scripts/monitor-sources.test.mjs` 通過的結果。沒有畫面，不用預覽情境
