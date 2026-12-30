# 設計文件 — run-log-gaps

## Overview

執行紀錄的動作之間補上空檔的時間。server 在合成一輪紀錄時，從同一份事件多算三樣東西：空檔清單、三個總計、還在跑時正在做哪一種。畫面照著插一行、加一行總計、加一行轉圈。不多讀檔，不多請求。

## Goals / Non-Goals

**做：**
- 任務頁的執行紀錄：空檔那一行、總計那一行、還在跑的轉圈那一行。電腦與手機，亮色與深色。
- 預覽的初始資料補上看得到這三樣的三筆任務。

**不做：**
- 定位畫面的動作清單。
- 改 `.factory/worker/stream-view.py`：要的時間紀錄裡已經有。
- 改右側的時間、費用、橘色標示。
- 把用指令等待的時間算成等背景工作。

## Boundary Commitments

| Boundary | 內容 | 深度 |
|---|---|---|
| 空檔時間 | 算空檔與總計、畫那三種行、預覽的初始資料與情境 | Full Block |

只切一個：算的與畫的分開做的話，前一半在畫面上什麼都看不到，要多跑一輪審查與驗證。

## Architecture

```mermaid
flowchart LR
  A --> B --> C --> D
```

| 代號 | 是什麼 |
|---|---|
| A | `.factory/runs/*.jsonl` 的事件，已經讀進來的那一份 |
| B | `run-gaps.ts`：純函式，算空檔、總計、正在做哪一種 |
| C | `RunRecord` 多三個欄位，走既有的 record 路由 |
| D | `RunCalls`：插行。任務頁各站與手機共用 |

算的部分放 server：回應開始的時間只在事件裡，畫面拿到的 `RunRecord` 沒有它。

## File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/shared/run-record.ts` | 改：加 `RunGap`、`RunTimes` 與三個欄位 |
| `src/server/runs/run-gaps.ts` | 新增：算的純函式 |
| `src/server/runs/run-gaps.test.ts` | 新增 |
| `src/server/runs/run-record.ts` | 改：呼叫 `run-gaps.ts`，把「只讀了尾端」傳進去 |
| `src/server/runs/run-record.test.ts` | 改 |
| `src/web/task/run/gapRows.ts` | 新增：插行與總計那一行的字，純函式 |
| `src/web/task/run/gapRows.test.ts` | 新增 |
| `src/web/task/run/GapRow.tsx` | 新增：空檔與轉圈那一行 |
| `src/web/task/run/GapRow.module.css` | 新增：那一行與總計那一行的樣式 |
| `src/web/task/run/RunCalls.tsx` | 改：插行、總計、轉圈 |
| `src/web/task/run/RunCalls.test.tsx` | 改 |
| `seed/issues/9455.json` | 新增：做完的一輪 |
| `seed/issues/9456.json` | 新增：跑著，準備下一步 |
| `seed/issues/9457.json` | 新增：跑著，等背景工作 |
| `seed/run-logs/index.json` | 改：加三筆 |
| `seed/run-records/20261204-113000-fac-implement-9455.jsonl` | 新增 |
| `seed/run-records/20261204-115300-fac-implement-9456.jsonl` | 新增 |
| `seed/run-records/20261204-114000-fac-implement-9457.jsonl` | 新增 |
| `seed/run-records/docker.json` | 改：9456、9457 是 `running` |
| `.factory/scenarios/3455-run-log-gaps.json` | 新增：登記情境 |

## Components & Interfaces

### 空檔時間（Full Block）

#### 型別

```ts
export type RunGapKind = "wait" | "prep";

export interface RunGap {
  kind: RunGapKind;        // wait 是等背景工作，prep 是準備下一步
  duration_ms: number;     // 一定 >= 10000
  after_calls: number;     // 插在第幾個動作之前（攤平後，從 0 起）
  said_before: number;     // record.said 裡前幾筆排在它上面
}

export interface RunTimes {
  wait_ms: number | null;  // 沒有等背景工作是 null
  action_ms: number;
  prep_ms: number;
}

// RunRecord 多三個欄位
gaps?: RunGap[];
times?: RunTimes | null;
idle?: RunGapKind | null;  // 只有還在跑、沒有動作正在跑時有值
```

`source` 是 `docker` 的紀錄不填這三個欄位。

#### 讀哪些事件

| 要什麼 | 從哪裡 |
|---|---|
| 動作開始、結束 | `tool_use.t`、同一個 `id` 的第一筆 `tool_result.t` |
| 停下來 | `result.t`。每一筆 `result` 都算，包含說的話是空的那幾筆 |
| 回應開始 | `turn.start` |
| 工人起來、最後一個時間 | 所有事件裡最小與最大的 `t`。`turn` 的 `start` 不另外算 |

`t` 與 `start` 是秒，換成毫秒。

#### 等背景工作

每一次停下來，結束時間取下面三個裡最早的那一個，有哪個算哪個：

1. 停下來之後第一筆帶 `start` 的 `turn` 的 `start`
2. 停下來之後第一個動作的開始
3. 下一次停下來

三個都沒有，就是還沒結束，不寫。長度是結束減開始，小於 0 當 0。滿 10 秒才進 `gaps`。舊紀錄沒有 `start`，自然落到第 2、3 個。

#### 準備下一步

第 i 個動作（i 從 1 起）之前：

- 起點是前面所有動作裡最晚的結束時間。第 i-1 個沒有結束時間，這一段不算。
- 終點是第 i 個動作的開始。起點不早於終點就沒有空檔。
- 秒數是這一段扣掉跟任何一段等背景工作重疊的部分。滿 10 秒才進 `gaps`。

第一個動作之前、最後一個動作之後不算。

#### 順序

`gaps` 照 `after_calls` 排。同一個位置，`wait` 照發生順序在前，`prep` 在最後。

`said_before`：`wait` 是那一次停下來以前（含那一次）列進 `record.said` 的筆數。`prep` 是 `after_calls` 不大於它的 `said` 筆數。這樣「接在工人說下面」與「沒有工人說那一列」用同一條規則。

#### 三個總計

| 值 | 怎麼算 |
|---|---|
| 整輪 | 最後一個時間減工人起來 |
| `action_ms` | 所有動作區間的聯集長度 |
| `wait_ms` | 滿 10 秒的等背景工作區間聯集，扣掉跟動作重疊的部分。沒有滿 10 秒的是 `null` |
| `prep_ms` | 整輪減上面兩個 |

不滿 10 秒的停頓落在「準備」裡。

#### 什麼時候不給

| 情況 | `gaps` | `times` |
|---|---|---|
| 有一個動作或一次停下來沒有 `t` | 空 | `null` |
| `alive` 是 `running` | 照算 | `null` |
| 只讀了尾端 | 照算 | `null` |
| `alive` 是 `unknown`，而最後一筆 `result` 之後還有事件，或沒有 `result` | 照算 | `null` |
| 有動作沒有回來 | 照算得出的 | `null` |

#### 正在做哪一種（`idle`）

只有 `alive` 是 `running`、而且沒有沒回來的動作時給值：最後一筆 `result` 之後沒有 `tool_use`，是 `wait`；其他（包含沒有 `result`）是 `prep`。`turn` 不改變它。`idle` 不受「沒有 `t`」那一列影響。

#### 畫面

- `gapRows.ts`
  - 把 `gaps` 插進 `mergeSaid` 的結果：排在序號小於 `after_calls` 的動作之後，也排在 `said` 序號小於 `said_before` 的「工人說」之後，其他東西之前。
  - 總計那一行：`等背景 22m · 動作 16m · 準備 14m`。`wait_ms` 是 `null` 就不寫第一項。四捨五入成秒後不到 60 寫秒，滿 60 寫整數分鐘。
- `GapRow.tsx`：一個 `li`，不是按鈕。兩種字「等背景工作」「準備下一步」。秒數用 `formatDuration`。轉圈版用既有的 `run-call-spin`，不寫秒數。
- `GapRow.module.css`：
  - 字級 `.85em`，沒有底色，下面一條分隔線。
  - 亮色字 `--mantine-color-gray-7`，深色 `--mantine-color-dark-1`。
  - 欄寬照動作列除以 `.85`：字從動詞那一欄起，秒數落在「花多久」那一欄。
  - 640 以下三欄，秒數靠右。
  - 總計那一行的樣子跟總覽那一行一樣，用這裡的 class，不掛 `run-overview-line`。
- `RunCalls.tsx`：
  - 總計那一行在總覽下面，縮著與展開都寫。
  - 只有篩選是「全部」時插空檔與轉圈。
  - 展開時轉圈在清單最下面。縮著時在留著的那一列下面。
  - 沒有動作也沒有「工人說」時照舊。
  - 「N 個動作」、篩選數量、要不要出現篩選的門檻，都不把空檔算進去。
  - `mergeSaid` 不改，定位畫面不受影響。

## Data Models

不新增儲存的資料。畫面上的欄位從這裡來：

| 畫面欄位 | 來源 |
|---|---|
| 空檔那一行的字 | `RunRecord.gaps[].kind`（新增） |
| 空檔的秒數 | `RunRecord.gaps[].duration_ms`（新增） |
| 空檔的位置 | `gaps[].after_calls`、`gaps[].said_before`（新增） |
| 總計三個 | `RunRecord.times`（新增） |
| 轉圈那一行 | `RunRecord.idle`（新增） |

新欄位只有數字與固定的兩個值，不帶紀錄裡的任何文字。

## System Flows

```mermaid
flowchart LR
  A --> B --> C --> D --> E
```

| 代號 | 是什麼 |
|---|---|
| A | 畫面讀一輪的 record。還在跑時每 5 秒一次，跟現在一樣 |
| B | server 開 `.jsonl` 與 `.log` 各一次，跟現在一樣 |
| C | 解析事件 |
| D | 多走一遍事件算空檔 |
| E | 回 `RunRecord`，畫面插行 |

| 會重複叫的 | 多久一次 | 一次多做什麼 |
|---|---|---|
| record 路由 | 看得到的、正在跑的那一輪每 5 秒一次 | 已經解析的事件多走一遍，加一次區間排序。不多讀檔 |

## Testing Strategy

| 測什麼 | 哪一支 |
|---|---|
| 兩種空檔、10 秒的界線、同時跑的動作、兩種都有的順序、舊紀錄沒有 `start` | `run-gaps.test.ts` |
| 總計相加等於整輪、重疊只算一次、什麼時候是 `null` | `run-gaps.test.ts` |
| `idle` 的三種值 | `run-gaps.test.ts` |
| 請求預算：有空檔的一輪合成一次，`.jsonl` 與 `.log` 各開一次 | `run-record.test.ts` |
| 插行位置、總計的字 | `gapRows.test.ts` |
| 篩選、縮著、轉圈、沒有動作、數量不變 | `RunCalls.test.tsx` |

寬 390 不左右捲動與深色對比，在預覽裡看。

## Integration & Migration Notes

沒有資料要搬。舊紀錄有時間的，上線後就看得到空檔。

## Open Questions / Risks

| 風險 | 影響 |
|---|---|
| 工人醒來開始回應的那幾秒，紀錄裡還沒有 | 畫面繼續寫「等背景工作」。需求已寫明 |
| 回應開始的時間寫在那次回應結束時，晚於它的第一個動作 | 還在跑時，剛出現的「等背景工作」秒數下一次讀可能少幾秒。貼近 10 秒的那一行可能消失 |
| 初始資料裡已經有時間的舊紀錄會開始出現空檔 | 別的測試可能要跟著改 |

沒有要廠主回答的。

## Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.8、1.9 | 空檔時間：準備下一步 |
| 1.4、1.5、1.6、1.7 | 空檔時間：畫面 |
| 2.1、2.4、2.6 | 空檔時間：等背景工作 |
| 2.2、2.3、2.5 | 空檔時間：順序與插行 |
| 3.1、3.9 | 空檔時間：畫面 |
| 3.2、3.3、3.4、3.5 | 空檔時間：三個總計 |
| 3.6、3.7、3.8 | 空檔時間：什麼時候不給 |
| 4.1、4.2、4.4、4.5 | 空檔時間：正在做哪一種 |
| 4.3、4.6、4.7 | 空檔時間：畫面 |
| 5.1、5.2、5.3、5.4 | 空檔時間：畫面 |
| 5.5、5.6 | 空檔時間：什麼時候不給 |
| 6.1、6.2、6.3、6.4 | 空檔時間：畫面 |
