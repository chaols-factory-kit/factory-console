# 設計文件 — account-retry

## 1. Overview

控制台現在只在啟動時問一次 GitHub 帳號，問不到就一直是 `null`。這次改三件事：

1. 帳號改成一個可以被更新的持有者。問不到時，之後定時再問，問到就停。
2. 每一筆任務多帶一個旗標，說明「現在還不知道帳號」。
3. 桌面中欄與手機版在這個旗標成立時，寫明原因，不留白。

誰的證據算數的判斷（`toPullRequest`、`impersonatedOf`、合併前重讀）一行都不動。它們本來就在 `account === null` 時全部不採信，只是以前 `account` 永遠停在 `null`。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 問不到帳號時，自己再問到為止 | 改誰的證據算數 |
| 問到後不用重啟，任務頁就有證據與「合併」「退回」 | 設定檔明寫 `account` 與 seed 模式（本來就問得到） |
| 還問不到時，桌面與手機的任務頁寫明原因 | 帳號之外的 GitHub 讀取失敗 |
| 再問有次數上限（停止條件與間隔） | 換帳號時重新問 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| B1 帳號持有者與再問 | `account.ts` 新增持有者，`main.ts`、`events/context.ts`、`app.ts` 改成每次讀現在的值 |
| B2 任務帶帳號未知旗標 | `Task` 多一個 `account_unknown`，`toTask` 填 |
| B3 桌面中欄說明 | 風險說明與證據兩個步驟在旗標成立時寫原因 |
| B4 手機版說明 | 手機的審查頁與驗證頁同一句 |
| B5 預覽情境 | 預覽造得出「帳號還問不到」，並登記進合約 |

B2 等 B1 的欄位型別不需要，B3、B4 等 B2 的欄位。B5 等 B2。

## 4. Architecture

```mermaid
flowchart LR
  A[gh api user] --> H[帳號持有者]
  H -->|每次讀| L[LineContext.account]
  H -->|每次讀| E[EventContext.account]
  H -->|每次讀| V[頭像路由]
  L --> T[toTask]
  T -->|account_unknown| W[任務頁 桌面與手機]
```

| 元件 | 做什麼 |
|---|---|
| 帳號持有者 | 存目前的帳號。`get()` 回字串或 `null`。問到之後不再改 |
| LineContext、EventContext、頭像路由 | 以前存值，現在存持有者，每次讀都拿現在的 |
| `toTask` | `line.account === null` 時在任務上加 `account_unknown: true` |
| 前端 | 看 `task.account_unknown`，不自己判斷帳號 |

前端拿不到帳號本身，也不判斷誰的證據算數。判斷仍然只在 server。

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/server/account.ts` | 改：新增持有者與再問 | B1 |
| `src/server/account.test.ts` | 改：測再問 | B1 |
| `src/server/main.ts` | 改：建持有者、起計時、`createLineContext` 與 `createEventContext` 用它 | B1 |
| `src/server/events/context.ts` | 改：`account` 改成每次讀現在的值 | B1 |
| `src/server/app.ts` | 改：頭像路由收現在的值 | B1 |
| `src/shared/model.ts` | 改：`Task` 加 `account_unknown?: true` | B2 |
| `src/server/routes/read.ts` | 改：`toTask` 填旗標，新增預覽情境用的 `lineFor` | B2、B5 |
| `src/server/routes/history.ts` | 改：用 `lineFor` | B5 |
| `src/server/routes/task-load.ts` | 改：用 `lineFor` | B5 |
| `src/web/task/AccountUnknownNote.tsx` | 新增：那一句說明 | B3 |
| `src/web/task/stations/Verify.tsx` | 改：證據步驟 | B3 |
| `src/web/task/stations/Review.tsx` | 改：風險說明步驟 | B3 |
| `src/web/mobile/MobileVerify.tsx` | 改 | B4 |
| `src/web/mobile/MobileReview.tsx` | 改 | B4 |
| `src/web/load/useLoad.ts` | 改：`SEED_FAIL_VALUES` 加 `account` | B5 |
| `src/server/routes/load.ts` | 改：`SEED_FAIL_KEYS` 加 `account` | B5 |
| `.factory/contract.json` | 改：`preview.scenarios` 登記 | B5 |

## 6. Components & Interfaces

### B1 帳號持有者與再問（Full Block）

深度：Full Block。它決定誰的證據算數。

| 項目 | 規格 |
|---|---|
| 持有者 | `createAccountHolder(config, run?)` 回 `{ get(): string \| null; retry(): void; stop(): void }` |
| 起始值 | 呼叫 `resolveAccount(config, run)`，跟現在同一個函式，順序不變：設定檔明寫、seed、`gh api user` |
| 再問 | `get()` 是 `null` 時，`retry()` 才會再呼叫一次 `gh api user`。已經問到就什麼都不做 |
| 計時 | `main.ts` 啟動後，帳號是 `null` 才起計時，每 30 秒呼叫 `retry()`。問到就清掉計時。不用 `setInterval` 疊加：上一次還沒回就跳過這一次 |
| 失敗 | 問不到維持 `null`，不丟錯，不猜 |
| 讀的地方 | `LineContext.account` 與 `EventContext.account` 在建立時用 getter 取持有者的現在值；型別仍是 `string \| null`，既有的呼叫端不用改 |
| 頭像路由 | `registerAvatarRoutes` 在請求時讀 `opts.account`，`app.ts` 傳 getter，不在註冊時取值 |

邊界條件：

| 情況 | 結果 |
|---|---|
| 設定檔明寫 `account` | 啟動就有，不起計時 |
| seed 模式 | 啟動就有，不起計時 |
| 啟動時問不到，30 秒後問到 | 之後每一次請求讀到新帳號，計時停止 |
| 一直問不到 | 每 30 秒一次，不增加別的請求 |

### B2 任務帶帳號未知旗標（Full Block）

深度：Full Block。它是前端唯一的依據。

| 項目 | 規格 |
|---|---|
| 欄位 | `Task.account_unknown?: true`。只在 `line.account === null` 時有，其餘沒有這個欄位 |
| 填的地方 | `toTask` 最後組回傳物件時 |
| 採信規則 | 不動。`toPullRequest(p, line.account, …)` 照舊 |
| 瘦版任務 | 已關掉的任務送瘦版時保留這個欄位（關掉的任務沒有開著的 PR，不顯示說明，但不丟欄位） |

前端怎麼知道帳號問到了：下一次輪詢拿到的任務沒有這個欄位。

### B3 桌面中欄說明（Summary Only）

新增 `AccountUnknownNote`，一句固定的字：「還不知道你的 GitHub 帳號，證據先不顯示」。`Verify.tsx` 的證據步驟與 `Review.tsx` 的風險說明步驟，在 `task.account_unknown` 成立、而這一輪沒有內容時，用它取代「沒有紀錄」。旗標沒有時照舊，所以帳號已知而沒有證據時不會出現這句話。

畫面欄位來源：

| 欄位 | 來源 |
|---|---|
| 是否顯示說明 | `Task.account_unknown`（B2 新增） |
| 說明文字 | 寫死在 `AccountUnknownNote` |

「合併」不用改：`canMerge` 看 `evidence_valid`，帳號是 `null` 時永遠是 `false`；`VerifyGateActions` 在 `p.evidence === null` 時已寫「沒有證據，不能合併」。

### B4 手機版說明（Summary Only）

`MobileVerify` 的「沒有證據」與 `MobileReview` 的「讀不到風險說明」兩處，在旗標成立時改用同一個 `AccountUnknownNote`。欄位來源同 B3。

### B5 預覽情境（Summary Only）

預覽的帳號是 seed 的固定值，造不出「問不到」。加一個網址參數 `?seed-fail=account`：只有 seed 模式才看，`lineFor(line, source, raw)` 回一份 `account: null` 的 line。`/api/tasks`、`/api/tasks/:n` 的讀取路徑、輪詢、歷史都用它。登記進 `preview.scenarios`：名稱「帳號還問不到」，`from` 是 `specs/account-retry/`。`SEED_FAIL_KEYS` 與前端 `SEED_FAIL_VALUES` 要同一組，有既有的測試守著。

## 7. Data Models

只多一個欄位：`Task.account_unknown?: true`。不存檔，每次請求重算。

## 8. System Flows

```mermaid
sequenceDiagram
  participant M as main
  participant H as 帳號持有者
  participant G as gh
  participant P as 任務頁
  M->>H: 啟動，問帳號
  H->>G: api user
  G-->>H: 失敗
  Note over H: null，任務帶 account_unknown
  loop 每 30 秒
    M->>H: retry
    H->>G: api user
  end
  G-->>H: 成功
  Note over H: 有帳號，停止計時
  P->>M: 下一次輪詢
  M-->>P: 任務沒有 account_unknown，證據算數
```

被反覆叫的東西：

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 再問帳號 | 帳號是 `null` 時每 30 秒一次，問到就不再有 | 一次 `gh api user` |
| 填旗標 | 跟任務讀取同一次，不多請求 | 比一次 `null` |

帳號已知的機器上，再問的成本是零：不起計時。

## 9. Testing Strategy

| 測試 | 驗什麼 | 對到 |
|---|---|---|
| `account.test.ts` 假計時 | 第一次問不到、第二次問到：`get()` 變成帳號，之後不再呼叫 `gh` | R1.1、R1.2 |
| **請求預算測試** | 假計時跑 10 分鐘問不到：`gh` 呼叫次數不超過 21 次；問到之後再跑 10 分鐘：次數不再增加。進 `commands.test` | R1.5 |
| `read` 測試 | `account` 是 `null` 時任務帶 `account_unknown`，每一個 PR 的 `evidence` 與 `risk_note` 是 `null`、`impersonated_notes` 有內容；換成帳號後旗標消失、證據出現 | R1.3、R1.4、R3.1 |
| `read` 測試 | 帳號已知，另一個帳號貼的「## 證據」仍在 `impersonated_notes` | R3.2 |
| 前端元件測試 | 旗標成立：桌面證據步驟與風險說明、手機驗證與審查頁都出現那一句；旗標沒有而沒有證據：不出現；旗標成立時合併鈕不可用 | R2.1–R2.4、R3.3 |
| `events/writer` 既有測試 | 帳號是 `null` 時合併被拒，不改 | R3.3 |
| 預覽情境 | `?seed-fail=account` 只在 seed 模式生效 | R2 |

## 10. Integration & Migration Notes

先 B1、B2，再 B3、B4，B5 最後。B2 合併之後沒有畫面用它，但不改行為，CI 照綠。沒有資料遷移。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 間隔 30 秒 | 是我選的。太短會在 GitHub 連不上時一直打，太長廠主要等。要改在 B1 一處 |
| 前端怎麼知道要換掉 | 靠輪詢帶新的任務。若輪詢只送有變的任務，旗標變了也算變，要在 B2 的測試確認 |
| 預覽的路由數 | `lineFor` 要用在讀任務的幾條路徑。漏一條，預覽那一條看到的是帳號已知的樣子 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2670 | 不是，只是改同一個檔案（`Verify.tsx`、`MobileVerify.tsx`、`contract.json`） | 不用等 |
| #2743 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2806 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2816 | 不是，只是改同一個檔案（`read.ts`、`Verify.tsx`、`Review.tsx`、`MobileReview.tsx`、`contract.json`）。它加的是 `seed-relations-slow` 與主任務讀取三態，這一筆加的是 `account_unknown` 與 `seed-fail=account` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| R1.1 啟動問不到，之後再問 | B1 |
| R1.2 問到後用它判斷，不重啟 | B1 |
| R1.3 問到後任務頁顯示證據與合併、退回 | B1、B2 |
| R1.4 還問不到時不採信 | B2（採信規則不動） |
| R1.5 請求次數有上限 | B1 |
| R2.1 桌面中欄寫明 | B3、B5 |
| R2.2 手機版寫明 | B4、B5 |
| R2.3 問到後不再顯示 | B2、B3、B4 |
| R2.4 只在帳號問不到時出現 | B2、B3、B4 |
| R3.1 還問不到時一律不算數 | B2 |
| R3.2 帳號已知時別人貼的仍冒名 | B2 |
| R3.3 還問不到時合併不可用 | B3、B4 |
