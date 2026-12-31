# 設計文件 — read-502-cause

## Overview

唯讀路由自己接住讀取失敗、回 502，日誌那一行的錯誤種類是空的。改成：接住的時候把失敗分成固定六種之一，交給日誌中介層寫進原本的 `kind` 欄位。監控站用的 `errors` 指令多一欄列出它們。回給畫面的狀態碼與內文不變。

## Goals / Non-Goals

**Goals**
- 唯讀路由讀取失敗的 502，日誌看得出是哪一種
- `errors` 指令依路徑與種類列出筆數
- `/api/specs` 失敗一次之後自己恢復，有測試鎖住

**Non-Goals**
- 不改讀取失敗時回什麼，不加重試，不多存資料
- 不加日誌欄位
- 送出類的路由不記
- 不改 `docs/known-errors.md`、`fac-monitor`

## Boundary Commitments

| Boundary | 做完是什麼 |
|---|---|
| 讀取失敗的種類 | 記得下、列得出，`/api/specs` 的恢復有測試 |

只切一個。記下與列出要一起合併：只合併記下那一半，`errors` 指令會把讀取失敗算成例外。

## Architecture

```mermaid
flowchart LR
  A[唯讀路由] --> B[分類]
  B --> C[日誌中介層]
  C --> D[本機日誌]
  D --> E[errors 指令]
```

| 形狀 | 是什麼 |
|---|---|
| 唯讀路由 | 接住讀取失敗、回 502 的地方 |
| 分類 | 新的 `read-failure.ts`，一個不讀任何東西的函式 |
| 日誌中介層 | 既有的 `middleware.ts`，多讀路由留下的種類 |
| 本機日誌 | 欄位不變 |
| errors 指令 | 多一欄 `read_failures` |

## File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/server/monitor-log/read-failure.ts` | 新增。六種的清單、分類、路由用的標記函式 |
| `src/server/monitor-log/read-failure.test.ts` | 新增。分類的測試 |
| `src/server/monitor-log/middleware.ts` | 502 時把路由留下的種類寫進 `kind` |
| `src/server/monitor-log/middleware.test.ts` | 補中介層的測試 |
| `src/server/monitor-log/summarize.ts` | `errorsReport` 多 `read_failures`，例外不算它們 |
| `src/server/monitor-log/summarize.test.ts` | 補報表的測試 |
| `src/server/routes/read.ts` | 接住失敗的地方加標記 |
| `src/server/routes/poll.ts` | 同上 |
| `src/server/routes/notifications.ts` | 同上 |
| `src/server/routes/notify-watch.ts` | 同上 |
| `src/server/routes/ci-log.ts` | 同上 |
| `src/server/routes/read-failure.test.ts` | 新增。逐條路由的測試，加 `/api/specs` 恢復 |
| `src/server/source/github.ts` | GraphQL 丟的錯帶上回應標頭，或標明回應不完整 |
| `src/server/source/conditional.ts` | 回應不完整的錯多一個記號 |
| `docs/tech-spec.md` | `src/server/monitor-log/` 那一列加上讀取失敗的種類 |

## Components & Interfaces

### Boundary：讀取失敗的種類（Full Block）

**`src/server/monitor-log/read-failure.ts`**

```ts
export const READ_FAILURE_KINDS = [
  "GitHub 額度用完",
  "GitHub 伺服器出錯",
  "GitHub 拒絕請求",
  "連不上或逾時",
  "GitHub 回應不完整",
  "其他",
] as const;
export type ReadFailureKind = (typeof READ_FAILURE_KINDS)[number];
export function isReadFailureKind(v: string): v is ReadFailureKind;
export function classifyReadFailure(e: unknown): ReadFailureKind;
export function markReadFailure(c: Context, e: unknown): void; // c.set("readFailure", classifyReadFailure(e))
```

- 只對 `hono` 做型別匯入。`cli.ts` 經 `summarize.ts` 匯入這支，匯入路徑寫 `.ts`。
- `classifyReadFailure` 只看錯誤物件的屬性，不看錯誤原文，不丟例外。不是物件的值回「其他」。

分類照下表由上往下，第一個符合的算數：

| 順序 | 條件 | 種類 |
|---|---|---|
| 1 | `incomplete === true` | GitHub 回應不完整 |
| 2 | `status` 是 429；或 `status` 是 403 或沒有，而且 `response.headers` 的 `x-ratelimit-remaining` 是 `"0"` | GitHub 額度用完 |
| 3 | `name` 是 `AbortError` 或 `TimeoutError`；或 `name` 是 `HttpError` 而且沒有 `response` | 連不上或逾時 |
| 4 | `status` 是 500 以上 | GitHub 伺服器出錯 |
| 5 | `status` 是 400 到 499 | GitHub 拒絕請求 |
| 6 | 其他 | 其他 |

第 2 條跟 `src/shared/pull-detail.ts` 的 `classifyPullError` 同一個判法。

第 3 條的前提：Octokit 連不上時丟的錯，`status` 是 500、沒有 `response`。這一點要用測試確認：用 `octokit` 套件的 `Octokit`，換一個會失敗的 `fetch`，把丟出來的錯交給 `classifyReadFailure`。重試外掛在測試裡關掉。實際形狀不同的話，照實際的改第 3 條，結果仍要是「連不上或逾時」，而真的 5xx 回應仍要是「GitHub 伺服器出錯」。

**來源那一側的記號**

| 哪裡 | 現在丟什麼 | 加什麼 |
|---|---|---|
| `conditional.ts` 回應不完整 | `Error`，帶 `response.headers` | `incomplete: true` |
| `github.ts` `graphql()`，回應有 `errors` | `Error` | `response: { headers }` |
| `github.ts` `graphql()`，沒有 `data` | `Error` | `incomplete: true` |

錯誤原文一個字都不改，回應內文因此不變。

**中介層**

- `ContextVariableMap` 多 `readFailure?: ReadFailureKind`。
- `kind` 的取法：有沒被接住的例外，照舊寫類別名稱。沒有，而且狀態碼是 502、路由留了種類，寫那個種類。其他寫空字串。

**路由**

在接住讀取失敗、回 502 之前呼叫 `markReadFailure(c, e)`。一共 17 處：

| 檔案 | 路徑 |
|---|---|
| `read.ts` | `/api/tasks`、`/api/relations`、`/api/tasks/:number`、`/api/tasks/:number/pull-detail`、`/api/specs`、`/api/update-log`、`/api/specs/:feature`、`/api/specs/:feature/plans`、`/api/design-file`、`/api/design-dir`、`/api/pulls/:number/diff`、`/api/pulls/:number/evidence-index`、`/api/pulls/:number/evidence/*` |
| `poll.ts` | `/api/poll` |
| `notifications.ts` | `/api/notifications` |
| `notify-watch.ts` | `/api/notify-watch` |
| `ci-log.ts` | `/api/ci/jobs/:id/failure` |

- 原本寫 `catch {` 沒接錯誤值的那幾處，改成接住它再交給分類。錯誤值不放進回應。
- 預覽模擬的 502（`SIM_FAIL` 那幾處）不標。那不是真的讀取失敗。
- `actions.ts` 不動，它是送出。`annotate/plan-server.ts` 不動，它不經過日誌中介層。

**`errors` 指令**

```ts
read_failures: Record<string /* 路徑樣板 */, Partial<Record<ReadFailureKind, number>>>
```

- 只收 5xx 而且 `isReadFailureKind(kind)` 的行。
- `exceptions` 與 `by_kind` 只算 `kind` 非空而且不是這六種的行。
- `server_errors`、`by_route`、`by_status`、`by_time` 照舊。
- 沒有任何一筆時是 `{}`。

## Data Models

日誌一行的欄位不變：`t`、`path`、`status`、`kind`、`ms`。`record.ts` 不改。`kind` 現在有三種值：空字串、例外的類別名稱、上面六種之一。

## System Flows

```mermaid
sequenceDiagram
  participant B as 瀏覽器
  participant R as 唯讀路由
  participant S as 讀取來源
  participant M as 日誌中介層
  B->>R: GET
  R->>S: 讀
  S-->>R: 丟錯
  R->>R: markReadFailure
  R-->>B: 502，內文照舊
  M->>M: 寫一行，kind 是種類
```

多久叫一次、一次多貴：

| 什麼 | 多久一次 | 一次做什麼 |
|---|---|---|
| 中介層讀種類 | 每一個請求。畫面開著時 `/api/poll` 與 `/api/notify-watch` 約每 10 秒一次 | 讀一個記憶體裡的值 |
| 分類 | 只有讀取失敗那一次 | 看幾個屬性，不讀檔、不打 GitHub |
| 寫日誌 | 跟現在一樣，每個請求一行 | 跟現在一樣 |

## Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 六種各自分得出 | `read-failure.test.ts`，每一種一個假的錯誤物件 |
| 連不上與 5xx 分得開 | 同一份，用真的 `Octokit` 加假的 `fetch`：一個丟錯、一個回 503 |
| 17 條路由都記得下 | `routes/read-failure.test.ts`，逐條給會丟錯的讀取來源，收日誌行，看 `kind` |
| 回應沒變 | 同一份，比對狀態碼與內文跟改之前一樣 |
| 請求預算 | 同一份：一個失敗的請求，日誌只寫一行，讀取來源被叫的次數跟沒失敗的那一次一樣多，不因分類多叫 |
| `/api/specs` 恢復 | 同一份：經 `createCachedSource`，第一次丟錯回 502，下一次回 200 |
| 舊的行 | `summarize.test.ts`：`kind` 是空的 502 只進 `server_errors` |
| 固定的字 | 錯誤原文放網址、路徑與任務編號，日誌行裡都找不到 |

沒有畫面變化，不新增預覽情境。

## Integration & Migration Notes

一筆合併完就生效。舊的日誌行照舊讀得懂。控制台換版重啟之後寫的行才帶種類。

## Open Questions / Risks

- GraphQL 的拒絕（回 200、內容帶 `errors`）除了額度用完，一律歸「其他」。要分得更細得查 GitHub 的文件。
- GitHub 的次要限流如果回 403 而剩餘額度不是 0，會歸「GitHub 拒絕請求」。
- 本機檔案讀不到（證據檔）歸「其他」。
- 監控站開任務時帶不帶 `read_failures`，由共用的 `fac-monitor` 決定。

## Requirements Traceability

| 驗收條件 | Boundary | 在哪裡 |
|---|---|---|
| 1.1 | 讀取失敗的種類 | 分類、中介層、路由 |
| 1.2 | 讀取失敗的種類 | 分類表第 6 條 |
| 1.3 | 讀取失敗的種類 | 六種的清單 |
| 1.4 | 讀取失敗的種類 | Data Models |
| 1.5 | 讀取失敗的種類 | 路由、來源那一側的記號 |
| 2.1 | 讀取失敗的種類 | `errors` 指令 |
| 2.2 | 讀取失敗的種類 | `errors` 指令 |
| 2.3 | 讀取失敗的種類 | `errors` 指令 |
| 3.1 | 讀取失敗的種類 | Testing Strategy，`/api/specs` |
| 3.2 | 讀取失敗的種類 | Testing Strategy，`/api/specs` |
