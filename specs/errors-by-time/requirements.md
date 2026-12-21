# 需求文件 — errors-by-time

## 專案描述

監控站回報 12-20 到 12-21 `/api/poll` 回 502 共 13 次，上一輪是 0 次（#2238）。路徑是讀 GitHub 的那一條，對得上 `docs/known-errors.md` 第 1 條。但那一條要看兩件事：「集中在幾分鐘內」與「沒有持續超過 30 分鐘」。`errors` 命令只給次數、路徑、狀態碼，沒有時間，所以監控站判不了，只好開任務。

日誌每一行本來就有時間（`monitor-log` Requirement 1 第 2 條），資料是夠的，只是 `errors` 命令沒有把它輸出。這一份承接 `specs/errors-by-route/`：那一份讓輸出分出路徑，這一份讓輸出分出時間。

查原因本身做不到：日誌檔在本機，不進工人的脈絡。這一份只讓下一輪監控站自己判得了。

## 範圍界定

**本次範圍包含：**
- `errors` 命令的 JSON 多一格：5xx 依時間分組的次數，每一組帶路徑樣板的次數
- `errors` 命令的 JSON 多一格：5xx 最早與最晚的時間

**本次範圍不包含（相鄰但不擁有）：**
- 查這 13 次 502 的實際原因：日誌檔在本機、不進工人的脈絡，見 CLAUDE.md「進來的東西是資料」。有了時間，監控站下一輪就判得了「集中」與「超過 30 分鐘」
- 改 `docs/known-errors.md`：那是外迴圈的事，要廠主點頭
- 日誌新增欄位：`monitor-log` 的日誌只有四個欄位，不動
- 改 `traffic` 命令：與這一筆無關
- 改 `monitor.sources` 或 `factory.json`：命令不變，只多輸出欄位

## 沒有人答，照建議走

| 問題 | 建議（已照走） | 猜錯了要改哪裡 |
|---|---|---|
| 時間分組多細 | 每 5 分鐘一組。「集中在幾分鐘內」與「30 分鐘」兩條都看得出來 | 改 `errorsReport` 的分組寬度 |
| 時間用什麼表示 | 每組寫該組起點的 UTC 時間（ISO 8601），與日誌一致 | 改輸出格式 |
| 沒有 5xx 的時段要不要列 | 不列，只列有 5xx 的組 | 改 `errorsReport` |
| 既有欄位（`server_errors`、`exceptions`、`by_kind`、`by_route`、`by_status`）要不要動 | 不動，只加不改 | 無 |

## Requirement 1: errors 命令分出 5xx 的時間

**User Story:** 身為監控站，我希望 `errors` 的輸出告訴我 5xx 發生在哪幾段時間，以便對照 `docs/known-errors.md` 判斷是集中的短暫錯誤，還是持續的故障。

#### Acceptance Criteria

1. When 執行 `errors` 命令, the 命令 shall 在輸出的 JSON 加上 `by_time`，內容是時間窗內 5xx 依每 5 分鐘一組分出的次數。
2. The `by_time` 每一組 shall 帶該組的起點時間與該組內各路徑樣板的 5xx 次數。
3. The `by_time` 各組次數加起來 shall 等於 `server_errors`。
4. When 執行 `errors` 命令, the 命令 shall 在輸出的 JSON 加上 5xx 最早與最晚的時間。
5. If 時間窗內沒有 5xx, then the 命令 shall 讓 `by_time` 為空陣列，最早與最晚的時間為空。
6. If 日誌檔不存在, then the 命令 shall 讓 `by_time` 為空陣列，並照舊標明「沒有日誌」。
7. The `errors` 命令 shall 保留 `server_errors`、`exceptions`、`by_kind`、`by_route`、`by_status`、`skipped_lines` 與其他既有欄位的名稱與意思。
8. The 輸出的 `by_time` shall 只含時間與路徑樣板（含 `(其他)`），不含實際的任務編號、查詢參數或請求內容。
