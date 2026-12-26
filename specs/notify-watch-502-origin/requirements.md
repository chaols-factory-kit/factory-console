# 需求文件 — notify-watch-502-origin

## 專案描述

監控站回報 12-25 到 12-26 有 7 筆 502：`/api/poll` 5 筆、`/api/relations` 1 筆、`/api/notify-watch` 1 筆。開了 #2866。

這一筆跟 #2531（`specs/relations-502-origin/`）是同一種情況。那一份查過 `/api/relations`，這一份補上沒查過的 `/api/notify-watch`。舊的那一份一個字都不改。

規格站查過 code，查因的結果如下：

| 問題 | 查到的 | 依據 |
|---|---|---|
| `/api/relations` 的 502 是不是讀 GitHub 失敗 | **是。** 已由 #2531 查清楚，也已有測試鎖住 | `specs/relations-502-origin/requirements.md`、`src/server/routes.relations.test.ts` |
| `/api/notify-watch` 的 502 是不是讀 GitHub 失敗 | **是。** 非預覽模式下，這條路由只有一個 `catch` 回 502：讀開著的任務、開著的 PR、時間線（`readOpenForNotify`）丟例外。那是跟 `/api/poll` 同一個來源的讀取。查詢字串太長回 414、沒有讀取來源回 404，都不是 502 | `src/server/routes/notify-watch.ts` |
| 這 7 筆是不是同一段時間 | **查不到。** 監控來源只給次數，沒給時間；工人也讀不到本機的日誌。這不是 code 能回答的 | 任務內文「需求理解」 |

所以結論是：**`/api/relations` 與 `/api/notify-watch` 的 502 跟第 1 條同一種原因，code 沒有壞。** 缺的是兩件東西：已知錯誤第 1 條的路徑清單沒有這兩條，以及監控來源沒有時間。這一份只把 `/api/notify-watch` 的行為鎖在測試裡，其他兩件事推出去。

## 範圍界定

**本次範圍包含：**
- 用測試鎖住「`/api/notify-watch` 在非預覽模式下，502 只來自讀 GitHub 失敗」。

**本次範圍不包含（相鄰但不擁有）：**
- 改 `docs/known-errors.md` 第 1 條，把 `/api/relations`、`/api/notify-watch` 加進路徑：那份檔案只有外迴圈改，要廠主點頭，跟 `docs/factory-log.md` 同一個 commit。原因這兩筆都查清楚了，外迴圈可以提。
- 讓監控來源帶出 502 的時間：沒有時間來源可以查，改監控來源會改量測的形狀，要廠主先決定。
- 改 `/api/relations`、`/api/notify-watch`、`/api/poll` 的錯誤行為：查到的行為是對的，沒有壞的東西要修。
- 判斷這 7 筆是不是集中在幾分鐘內：沒有時間資料，查不出來。

## 採用建議之事項

| 問題 | 建議 | 修改範圍 |
|---|---|---|
| 這 7 筆是不是同一段時間、同一個原因 | 原因：這三條路徑的 502 都來自讀 GitHub 失敗，這一點 code 查得到。時間：查不到，不排進這一筆 | 若廠主要補時間，需求加一組監控來源的驗收條件 |
| `/api/relations`、`/api/notify-watch` 要不要算進第 1 條的路徑 | 要，但那是外迴圈的事，這一筆只提供查清楚的事實 | 外迴圈提案改 `docs/known-errors.md` |

## Requirement 1: `/api/notify-watch` 的 502 來源固定

**User Story:** 身為廠主，我希望 `/api/notify-watch` 的 502 只代表讀 GitHub 失敗，以便監控站把它跟 `/api/poll` 的 502 當同一種處理。

#### Acceptance Criteria

1. If 讀開著的任務、開著的 PR 或時間線失敗, then the `/api/notify-watch` route shall 回 502，內文不含路徑。
2. If 讀取失敗而暫存裡有舊的一份, then the `/api/notify-watch` route shall 回舊的那一份，不回 502。
3. The `/api/notify-watch` route shall 在非預覽模式下，不因為上面第 1 條以外的原因回 502。
