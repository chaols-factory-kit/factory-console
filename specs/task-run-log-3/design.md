# 設計文件 — task-run-log-3

## 1. Overview

server 讀同一份 `.jsonl` 時，把每一筆 `result` 事件收成「工人說」清單，跟紀錄一起送給前端。前端把它插在動作清單裡。最後一筆照舊放「工人最後說」。一輪還在跑時，server 不給 `outcome` 與 `summary`，所有說過的話都在清單裡。

現在的程式有一處要一起改：只要出現過一筆 `result`，`outcome` 就有值。畫面會顯示「工人最後說」，每 5 秒的重讀也會停（`useRunningRecord.ts` 的 `runEnded`）。

## 2. Goals / Non-Goals

**做：**
- 每一次停下來說的話，照時間插在動作裡，附時間。
- 一輪還在跑時不放「工人最後說」，重讀不因為中途停下而停。
- 篩選多一個「工人說」。手機版一起改。
- 預覽造得出「做完、中途停過」與「跑著、中途停過」兩種。

**不做：**
- 工人邊做邊說的話。檔案裡沒有記。
- 改 `stream-view.py` 或紀錄檔格式。`result` 事件已經帶 `t` 與 `result`。
- 改總計的 token 與費用。照舊取最後一筆 `result`。
- 改縮著時留的那一列。照舊只留動作。

## 3. Boundary Commitments

| Boundary | 做什麼 | 深度 |
|---|---|---|
| B1 紀錄資料與預覽情境 | 型別、server 合成、初始資料、情境登記 | Full Block |
| B2 動作清單的畫面 | 「工人說」那一列、篩選、縮起、手機 | Summary Only |

順序：B1 先，B2 後。B2 要 B1 的欄位與初始資料。

B1 單獨合併時，CI 是綠的。畫面上看得到的變化只有一個：跑著的一輪不再顯示「工人最後說」。中途的話要等 B2 才看得到。

## 4. Architecture

不新增路由、不新增請求、不多讀檔。資料沿用 `GET /api/tasks/:number/runs/:n/record`。

```mermaid
flowchart LR
  A --> B --> C --> D
```

| 代號 | 是什麼 |
|---|---|
| A | `.jsonl` |
| B | `run-record.ts` 合成一輪 |
| C | record 路由回傳的 `RunRecord` |
| D | `RunCalls` 畫清單與「工人最後說」 |

## 5. File Structure Plan

**B1**

| 檔案 | 改什麼 |
|---|---|
| `src/shared/run-record.ts` | 加 `RunSaid` 型別與 `RunRecord.said` |
| `src/server/runs/run-record.ts` | 收每一筆 `result`，判斷還在不在跑 |
| `src/server/runs/run-record.test.ts` | 加案例 |
| `seed/run-records/20261204-100000-fac-implement-9701.jsonl` | 插兩筆中途的 `result` |
| `seed/run-records/20261204-115700-fac-implement-9704.jsonl` | 插一筆中途的 `result` |
| `src/server/runs/seed-run-log.test.ts` | 守兩筆初始資料的中途 `result` |
| `.factory/contract.json` | `preview.scenarios` 加一條 |

**B2**

| 檔案 | 改什麼 |
|---|---|
| `src/web/task/run/SaidRow.tsx` | 新增。「工人說」那一列 |
| `src/web/task/run/SaidRow.module.css` | 新增。淡紫底與手機排版 |
| `src/web/task/run/RunCalls.tsx` | 合併兩種列、篩選、縮起、空的判斷 |
| `src/web/task/run/CallFilter.tsx` | 多一個「工人說」 |
| `src/web/task/run/RunCalls.test.tsx` | 加案例 |
| `src/web/task/stations/Triage.tsx` | 只有說的話時，分辨站失敗那一段照樣畫 |
| `src/web/task/stations/SpecSteps.tsx` | `data-log-state` 把說的話算進去 |
| `src/web/task/stations/StationRunningLog.tsx` | 同上 |

## 6. Components & Interfaces

### B1 紀錄資料與預覽情境（Full Block）

**型別：**

```ts
export interface RunSaid {
  at_ms: number | null;   // result 事件的 t 換成毫秒。讀不到是 null
  text: string;           // 去 ANSI、遮憑證、拿掉路徑、截斷到 SUMMARY_MAX_CHARS
  after_calls: number;    // 它前面有幾個 tool_use。畫面照這個插
}

// RunRecord 新增
said?: RunSaid[];
```

`said` 是選填，現有的測試假資料不用跟著改。server 一律填，沒有就是空陣列。

另開一個欄位，不塞進 `steps`。`steps` 還被 token 加總、費用攤法、動作數使用。

插的位置照檔案裡的順序（`after_calls`），不拿時間排序。紀錄檔是照發生順序一行一行寫的，所以讀不到時間也排得對。

**判斷還在不在跑：**

「後面還有事件」指最後一筆 `result` 之後還有 `tool_use`、`tool_result` 或 `turn`。

| `alive` | 後面還有事件 | 當成 |
|---|---|---|
| `running` | 不管 | 還在跑 |
| `unknown` | 有 | 還在跑 |
| `unknown` | 沒有 | 結束 |
| `gone` | 不管 | 結束 |

| | 還在跑 | 結束 |
|---|---|---|
| `outcome`、`summary` | `null` | 照最後一筆 `result`，跟現在一樣 |
| `said` | 每一筆 `result` | 最後一筆以外的每一筆 |
| `total` | 照舊 | 照舊 |

**邊界條件：**

| 情況 | 結果 |
|---|---|
| `result` 的文字是空的或不是字串 | 不進 `said` |
| 只有一筆 `result`、已結束 | `said` 是空的 |
| 沒有 `result` | `said` 是空的，其他照舊 |
| 最後一筆 `result` 沒有文字、已結束 | `summary` 照舊沒有字；前面幾筆留在 `said` |
| Docker 退路 | `said` 是空的 |
| 紀錄檔超過上限、只讀尾端 | 被切掉的那幾筆不列，跟動作一樣 |

`runEnded` 不用改：還在跑時 `outcome` 是 `null`，重讀就不會停。

**初始資料：**

| 任務 | 加什麼 |
|---|---|
| #9701 | 兩筆中途的 `result`，帶 `t`，插在兩批動作之間。第一筆有多行與 Markdown，含「工廠回饋」一節 |
| #9704 | 一筆中途的 `result`，帶 `t`，插在第二個與第三個動作之間 |

**情境登記：** `.factory/contract.json` 的 `preview.scenarios` 加一條：

- `name`：執行紀錄：中途停下來說話
- `how`：seed 模式，開 #/task/9701（做完）與 #/task/9704（跑著），實作站那一步。9701 中途停兩次，最後有「工人最後說」；9704 中途停一次，沒有「工人最後說」
- `from`：specs/task-run-log-3/

### B2 動作清單的畫面（Summary Only）

`RunCalls` 照 `after_calls` 把 `said` 插進動作列。「工人說」那一列由 `SaidRow` 畫，點開用現有的 `Text` 排 Markdown。文字先過 `splitFeedback`，剩下是空的就不列。篩選的門檻與「全部」的數量改算兩種列的合計。總覽的「N 個動作」照舊只算動作。畫面做法照 `ui/said.html`。

手機版與電腦版用同一個元件。「工人說」那一列沒有花多久與費用兩格，窄畫面只剩時間、「工人說」、第一行。

| 畫面上的欄位 | 從哪裡來 |
|---|---|
| 開始時間 | `RunSaid.at_ms`，用現有的 `formatClock` |
| 「工人說」 | 寫死的字 |
| 第一行 | `splitFeedback(RunSaid.text)` 的第一個非空行 |
| 全文 | `splitFeedback(RunSaid.text)` |
| 列的位置 | `RunSaid.after_calls` |
| 篩選的「工人說 K」 | 列得出來的 `said` 筆數 |
| 工人最後說 | `RunRecord.summary` 與 `outcome`，元件不改 |

## 7. Data Models

只加 `RunSaid` 與 `RunRecord.said`，見第 6 節。不存任何狀態。

## 8. System Flows

```mermaid
sequenceDiagram
  participant W as 工人
  participant F as 紀錄檔
  participant S as server
  participant U as 畫面
  W->>F: 動作、result（中途停下）
  U->>S: 每 5 秒讀一次
  S->>U: outcome 是 null，said 有一筆
  W->>F: 被叫醒，繼續做，最後一筆 result
  U->>S: 讀一次
  S->>U: outcome 有值，summary 是最後一筆
```

**多久一次 × 一次多貴：**

| | |
|---|---|
| 多久 | 跑著的一輪開在畫面上時，每 5 秒一次。跟現在一樣 |
| 一次做多少事 | 開 `.jsonl` 與 `.log` 各一次。跟現在一樣 |
| 變多的地方 | 現在中途停下一次，重讀就停了。改好之後讀到這一輪結束為止 |

## 9. Testing Strategy

| 測什麼 | 在哪 |
|---|---|
| 三筆 `result`：跑著與結束各給什麼 | `run-record.test.ts` |
| 第 6 節的判斷表與邊界條件 | `run-record.test.ts` |
| `said` 也遮憑證、拿掉路徑、截斷 | `run-record.test.ts` |
| 請求預算：中途有多筆 `result`，一次合成仍然只開 `.jsonl` 與 `.log` 各一次 | `run-record.test.ts` |
| 插的位置、篩選、縮起、只有說的話、跑著變結束 | `RunCalls.test.tsx` |
| 畫面與手機 | 驗證站，情境「執行紀錄：中途停下來說話」 |

## 10. Integration & Migration Notes

沒有資料要搬。舊的紀錄檔本來就留著每一筆 `result`，上線後舊的輪也看得到中途的話。前後端一起換版，不用相容舊的回應。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| Docker 讀不到時，停著等的一輪分不出來 | `alive` 是 `unknown`，而且中途那筆 `result` 後面還沒有事件，會暫時顯示「工人最後說」。要再多讀一個檔才分得出來，跟 Requirement 5 第 1 條衝突，所以不做 |
| 中途停下的那幾輪，總計的 token 可能只算到最後一段 | 沒有查證。照舊取最後一筆，這一筆不改 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 | B1、B2 |
| 1.2、1.3 | B2 |
| 1.4 | B1、B2 |
| 1.5 | B1、B2 |
| 2.1、2.2、2.3、2.4 | B1、B2 |
| 3.1、3.2、3.3、3.4、3.5 | B2 |
| 4.1、4.2 | B2 |
| 5.1、5.2 | B1 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2806 next-decision | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2826 article-image-source | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
