# 實作任務 — errors-route-visible

- [x] 1. errors 輸出測試
- [x] 1.1 在 `cli.test.ts` 補 `errors` 命令的路徑與狀態碼測試
  - 日誌放數筆 5xx（不同路徑、不同狀態碼）與一筆 200
  - 解析 `runCli(["errors"])` 的輸出，檢查 `by_route`、`by_status` 都在，各自加總等於 `server_errors`
  - 檢查 `by_route` 的鍵不含任務編號或查詢參數
  - 檢查 `server_errors`、`exceptions`、`by_kind` 仍在
  - 不改 `summarize.ts`、`cli.ts`
  - 可觀察完成狀態：`npm test` 綠，`cli.test.ts` 多一個 `errors` 的測試；把 `by_status` 從輸出拿掉時它會紅
  - 驗證：沒有可操作的畫面
  - _Requirements: 1.1, 1.2, 1.3_
  - _Boundary: errors 輸出測試_
