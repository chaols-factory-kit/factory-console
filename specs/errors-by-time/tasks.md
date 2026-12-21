# 實作任務 — errors-by-time

- [x] 1. B1: errors 時間分組
- [x] 1.1 `errorsReport` 加 `by_time`、`first_5xx_at`、`last_5xx_at`
  - 在 `src/server/monitor-log/summarize.ts` 的 `errorsReport` 裡，5xx 行依 `t` 往下取整到 5 分鐘分組，每組記 `start`、`count`、`by_route`
  - 取 5xx 行 `t` 的最小與最大值當 `first_5xx_at`、`last_5xx_at`
  - 既有欄位不動
  - 可觀察完成狀態：對一份有 5xx 的日誌執行 `errors` 命令，JSON 裡 `by_time` 依 `start` 由早到晚，各組 `count` 加起來等於 `server_errors`；沒有 5xx 或日誌不存在時，`by_time` 是 `[]`，兩個時間是 `null`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_
  - _Boundary: B1: errors 時間分組_
- [x] 1.2 在 `summarize.test.ts` 補測試
  - 同一組與跨兩組、剛好在 5 分鐘整點、4xx 與只有 `kind` 的行不進 `by_time`、最早與最晚時間、沒有 5xx、日誌不存在
  - 既有斷言不改
  - 可觀察完成狀態：`commands.test` 全綠，且上述每一種情況各有一個測試案例
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_
  - _Boundary: B1: errors 時間分組_

## 跟別的規格重疊

沒有。`push-spec.sh` 若印出重疊的編號，照 5.5 補寫。
