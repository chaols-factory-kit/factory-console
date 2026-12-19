# 需求文件 — errors-route-visible

## 專案描述

監控站回報 12-18 00:00Z 到 12-19 00:00Z 伺服器錯誤 2 筆、例外 0 筆，上一輪是 0 筆（#2019）。監控站說來源只給次數，沒有路徑與狀態碼，對不上 `docs/known-errors.md` 的任何一條。

這一份接著 `specs/errors-by-route/`（#1011，已 done）。那一份讓 `errors` 命令多輸出 `by_route`（5xx 依路徑樣板分組）與 `by_status`（5xx 依狀態碼分組）。

廠主已經答了（任務留言，2026-12-19，選項 1 選 A）：廠主原話「好」，回應「照 A 貼回任務、重建主 checkout 的 dist、長期修法另由廠主決定」。

| 查到的事實 | 內容 |
|---|---|
| 原因 | 監控站跑在主 checkout，用那裡的 `dist/`。那份是 2026-12-10 建的，早於 `by_route`、`by_status`。舊建置的輸出只有次數與 `by_kind` |
| 那 2 筆 | 2026-12-18 19:08:36.661Z，`/api/relations` 與 `/api/poll`，狀態碼都是 502，同一毫秒、只有這一波 |
| 對到哪一條 | `docs/known-errors.md` 第 1 條（GitHub 讀失敗回 502，只記帳本，不開任務） |
| 已做的 | 廠主已在主 checkout 重建 `dist/`，重跑後輸出有那兩格。下一輪監控站就拿得到 |

所以控制台沒有壞，`errors` 命令的程式碼也不用改。這一份只把「命令輸出路徑與狀態碼」釘成驗收條件，讓之後有人改壞它時測試會紅。

## 範圍界定

**本次範圍包含：**
- 把 `errors` 命令輸出 `by_route` 與 `by_status` 這件事釘成驗收條件，由測試守住

**本次範圍不包含（相鄰但不擁有）：**
- 修那 2 筆 502：它們屬於已知的錯誤第 1 條，那一條的處理是只記帳本，不開任務
- 讓主 checkout 的 `dist/` 保持新：廠主還沒決定在哪一層修（`factory.json` 的 `monitor` 指令、`run-worker.sh`，或腳手架共用層），所以這一筆不開任務也不開腳手架 issue，等廠主決定
- 改 `fac-monitor` 的寫法：它是共用層。選項 B（監控站沒挑）已查證不成立，沒有要改的
- 讀原始日誌：日誌檔在本機、不進工人的脈絡，也不放寬 `monitor-log` Requirement 2 第 5 條
- 日誌新增欄位：`monitor-log` 的日誌只有四個欄位，不動
- 改 `docs/known-errors.md`：只有外迴圈、廠主點頭才改

## 沒有人答，照建議走

| 問題 | 建議（已照走） | 猜錯了要改哪裡 |
|---|---|---|
| 要不要再改 `errors` 命令 | 不改。`by_route`、`by_status` 已經在，只加驗收條件把它釘住 | requirements 的範圍 |

## Requirement 1: 5xx 的路徑與狀態碼留在 `errors` 的輸出裡

**User Story:** 身為監控站，我希望 `errors` 命令每次都輸出 5xx 的路徑樣板與狀態碼，以便對得上已知的錯誤，不必只看次數。

#### Acceptance Criteria

1. When 執行 `errors` 命令, the 命令 shall 輸出 `by_route` 與 `by_status`，兩者各自的次數加起來等於 `server_errors`。
2. If 時間窗內有 5xx, then the 命令 shall 讓 `by_route` 的每一個鍵是路徑樣板，不含任務編號或查詢參數。
3. The 命令 shall 保留 `server_errors`、`exceptions`、`by_kind` 既有欄位的名稱與意思。
