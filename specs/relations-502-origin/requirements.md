# 需求文件 — relations-502-origin

## 專案描述

監控站回報 12-22 到 12-23 有 6 筆 502：`/api/poll` 4 筆、`/api/relations` 2 筆。`/api/relations` 不在 `docs/known-errors.md` 第 1 條列的路徑裡，所以整批對不上，開了 #2531。

規格站查過 code，查因的結果如下：

| 問題 | 查到的 | 依據 |
|---|---|---|
| `/api/relations` 的 502 是不是也來自讀 GitHub 失敗 | **是。** 非預覽模式下，這條路由只有一個地方回 502：讀開著的任務清單（`reader.listOpenTasks()`）丟例外。那是跟 `/api/poll` 同一個來源的讀取。每一筆任務各自讀關係失敗，只標那一筆，回 200 | `src/server/routes/read.ts` 的 `/api/relations`、`readRelations` |
| 4 筆 `/api/poll` 有沒有集中在幾分鐘內 | **查不到。** 監控來源只給次數，沒給時間；工人也讀不到本機的日誌。這一題不是 code 能回答的 | 任務內文「需求理解」 |

所以這一筆的結論是：**`/api/relations` 的 502 與第 1 條同一種原因，code 沒有壞。** 缺的是兩件東西：第 1 條的路徑清單沒有 `/api/relations`，以及監控來源沒有時間。這一份規格只把前者鎖在測試裡，其他兩件事推出去。

## 範圍界定

**本次範圍包含：**
- 用測試鎖住「`/api/relations` 在非預覽模式下，502 只來自讀 GitHub 的任務清單失敗」。

**本次範圍不包含（相鄰但不擁有）：**
- 改 `docs/known-errors.md` 第 1 條，把 `/api/relations` 加進路徑：那份檔案只有外迴圈改，要廠主點頭，跟 `docs/factory-log.md` 同一個 commit。這一筆查清楚了原因，外迴圈可以提。
- 讓監控來源帶出 502 的時間：這一筆沒有時間來源可以查，改監控來源是另一件事，也會改量測的形狀，要廠主先決定。
- 改 `/api/relations` 或 `/api/poll` 的錯誤行為：查到的行為是對的，沒有壞的東西要修。
- 判斷 12-22 到 12-23 那 6 筆是不是集中在幾分鐘內：沒有時間資料，查不出來。

## 採用建議之事項

| 問題 | 建議 | 修改範圍 |
|---|---|---|
| 是否把「帶出 502 時間」排進這一筆 | 不排。只鎖現有行為，時間的事請廠主另開一筆 | 若廠主要，需求加一組監控來源的驗收條件 |
| `/api/relations` 的 502 是不是讀 GitHub 失敗 | 是，照 code 查到的寫 | 只查原因，不改範圍 |

## Requirement 1: `/api/relations` 的 502 來源固定

**User Story:** 身為廠主，我希望 `/api/relations` 的 502 只代表讀 GitHub 失敗，以便監控站把它跟 `/api/poll` 的 502 當同一種處理。

#### Acceptance Criteria

1. If 讀開著的任務清單失敗, then the `/api/relations` route shall 回 502。
2. When 任務清單讀成功而其中一筆的關係讀失敗, the `/api/relations` route shall 回 200，並只標那一筆失敗。
3. The `/api/relations` route shall 在非預覽模式下，不因為上面第 1 條以外的原因回 502。
