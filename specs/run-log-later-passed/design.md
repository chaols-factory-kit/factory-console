# 設計文件 — run-log-later-passed

## 1. Overview

執行紀錄裡沒過、後來過了的指令改成綠底。過了的那一次寫「過了，前面 N 次沒過」。總覽與篩選分開數。

「後來有沒有過」在 server 判。畫面拿到的指令被截到 300 字，判不準。server 手上有完整指令、是不是放背景跑、時限。這些在現成的 `.jsonl` 裡，不多讀檔。

畫面原稿是 `docs/design/run-log-later-passed/`（必須遵循）。字與規則以 `README.md` 為準，樣式照 `mock.html` 的「改後」。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| server 合成紀錄時，替沒過的指令記下後來哪一次過了 | 多讀檔、多請求、改輪詢間隔 |
| 兩種新的列、點開多一行、點時間捲過去 | 改動作紀錄的存法、改 `.factory/` 的共用零件 |
| 總覽與篩選多「後來過了」 | 跨輪比對 |
| 單看一輪、六站、手機、定位畫面同一套判斷 | 猜工人換個方式做成了沒有 |
| 看不出來就維持紅色 | 解析任意的 shell 寫法 |

## 3. Boundary Commitments

| Boundary | 一句話 | 可獨立完成 |
|---|---|---|
| B1 判定與預覽資料 | `RunCall` 多 `passed_by`，server 判定，預覽多一筆情境 | 是 |
| B2 執行紀錄畫面 | 兩種列、點開、跳過去、總覽、篩選、手機、深淺色 | 等 B1 |
| B3 定位畫面跟上 | 定位畫面（#3079）的動作清單用同一套 | 等 B2 與 #3091 |

## 4. Architecture

```mermaid
flowchart LR
  J[jsonl 事件] --> S[B1 server 合成]
  S --> R[RunRecord]
  R --> L[B2 動作清單]
  R --> P[B3 定位畫面]
  L --> P
  D[B1 預覽資料] -.供驗證站錄.-> L
```

| 節點 | 說明 |
|---|---|
| jsonl 事件 | `tool_use` 帶完整的 `input`（指令、`run_in_background`、`timeout`），`tool_result` 帶 `is_error` |
| B1 server 合成 | `build()` 讀同一批事件，多做一步判定 |
| RunRecord | 兩支既有路由與 #3079 的 `rounds/:key` 都回它，欄位跟著過去 |
| B2 動作清單 | 六站與單看一輪共用 `RunCalls` |
| B3 定位畫面 | #3079 另畫的清單，共用 B2 的分類函式 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/shared/run-record.ts` | 改，`RunCall` 加 `passed_by` | B1 |
| `src/server/runs/later-pass.ts` | 新增，判定的純函式 | B1 |
| `src/server/runs/later-pass.test.ts` | 新增 | B1 |
| `src/server/runs/run-record.ts` | 改，`build()` 接上判定 | B1 |
| `src/server/runs/run-record.test.ts` | 改 | B1 |
| `src/server/runs/seed-run-log.test.ts` | 改 | B1 |
| `seed/issues/9940.json` | 新增 | B1 |
| `seed/run-logs/index.json` | 改，加 `9940` 的輪 | B1 |
| `seed/run-records/20261204-112000-fac-implement-9940.jsonl` | 新增 | B1 |
| `seed/run-records/20261204-112000-fac-implement-9940.log` | 新增 | B1 |
| `scripts/seed-verify.test.mjs` | 改，新任務編號加進 `ADDED_RUNNING_LOG` | B1 |
| `.factory/contract.json` | 改，只動 `preview.scenarios` | B1、B3 |
| `src/web/task/run/laterPass.ts` | 新增，一列是哪一種 | B2 |
| `src/web/task/run/laterPass.test.ts` | 新增 | B2 |
| `src/web/task/run/RunCalls.tsx` | 改 | B2 |
| `src/web/task/run/RunCalls.test.tsx` | 改 | B2 |
| `src/web/task/run/CallRow.tsx` | 改 | B2 |
| `src/web/task/run/CallFilter.tsx` | 改 | B2 |
| `src/web/task/run/callText.ts` | 改，總覽那一行 | B2 |
| `src/web/task/run/callText.test.ts` | 改 | B2 |
| `src/web/styles.css` | 改 | B2 |
| `src/web/task/position/PositionCalls.tsx` | 改（#3091 建的） | B3 |
| `src/web/task/position/PositionTotal.tsx` | 改（#3091 建的） | B3 |
| `src/web/task/position/position.module.css` | 改（#3091 建的） | B3 |

## 6. Components & Interfaces

### B1 判定與預覽資料（Full Block）

**欄位**

```ts
// RunCall 多一個選填欄位。
passed_by?: number; // 後來過了的那一次，是這份紀錄攤平後第幾個動作（從 0 起）
```

- 只有 `status` 是 `failed`、而且後來過了的動作才有。其他一律不寫這個欄位。
- 攤平的順序是 `tool_use` 的順序，跟畫面的 `flatten` 一樣。
- 選填，別的分支既有的測試資料不用跟著改。

**判定（`later-pass.ts`）**

純函式。輸入是照順序的動作，每一個帶：工具名、原始 `input`、狀態、花多久、`tool_use` 與 `tool_result` 在事件裡的位置。輸出是「沒過的那一個 → 被指到的那一個」。不讀檔。原始指令只拿來比對，不放進回傳。

沒過的那一次要同時成立：工具是 `Bash`、狀態是 `failed`、`input.command` 是字串。

後來的那一次要同時成立：

| 條件 | 驗收條件 |
|---|---|
| 工具是 `Bash`，狀態是 `ok`。進行中的不算 | 1.1、6.5 |
| 它的 `tool_use` 排在沒過那一次的 `tool_result` 之後。並行的兩個指令不互相算 | 1.1 |
| `input.run_in_background` 不是 `true` | 2.1 |
| 花多久讀得到，而且小於時限 | 2.2 |
| 指令沒有用管線、`;`、`\|\|`、`&`、換行串起別的指令 | 2.3 |
| 指令比對得上，見下 | 1.1 到 1.5 |

好幾次都成立就指最早的那一次。

**時限**：`input.timeout` 是正數就用它，上限 600000。沒有就是 120000。這是 Claude Code 的預設值，repo 裡沒有改它。

**怎麼切指令**

- 認引號。引號裡的 `|`、`;`、換行不算串接。
- 重導向不算串接：`2>&1`、`>`、`>>`、`2>`、`&>`。比對測試檔時連同目標丟掉。
- 行尾的 `\` 接下一行不算換行。頭尾的空白先去掉。
- `&&` 不算串接：整串成功就是每一段都成功。
- 引號沒收、`<<` 這類切不開的，當成串接，不算過。

**指令比對得上**，兩種任一：

1. 兩邊指令字串一模一樣（去頭尾空白）。
2. 兩邊都看得出跑了哪些測試，而且後來的包含沒過的。

**看得出跑了哪些測試**，要全部成立，否則當成看不出（只剩第 1 種）：

| 項目 | 規則 |
|---|---|
| 認得的寫法 | `vitest`、`npx vitest`（可帶 `run`）、`npm test`、`npm t`、`npm run test`。前面可以有 `名字=值` |
| 段數 | 恰好一段跑測試。沒有 `cd`、`pushd` |
| 沒過的那一次 | 整串只能是那一段。跟別的指令 `&&` 串起來的，分不出是哪一段沒過 |
| npm 的參數 | 要在 `--` 後面。`--` 前面還有別的字就看不出 |
| 認得的旗標 | `--testTimeout`、`--hookTimeout`、`--reporter`、`--pool`、`--maxWorkers`、`--minWorkers`、`--retry`、`--bail`（以上帶值），`--run`、`--no-color`、`--color`、`--silent`、`--no-file-parallelism`、`--coverage`。`=` 寫法也認 |
| 其他旗標 | 一律看不出。`-t`、`--testNamePattern`、`--shard`、`--changed`、`--project`、`--exclude`、`--config`、`--passWithNoTests` 都在這裡 |
| 路徑參數 | 去掉開頭的 `./`、結尾的 `/`、worktree 前綴。帶 `:行號` 或 `*` 的看不出 |
| 其他 | `$(`、反引號、括號子殼層：看不出。`vitest related`、`watch`、`list`、`bench`：看不出 |

沒有路徑參數就是「全部測試」。

**包含**：後來的是全部測試，就包含任何一個。否則沒過的每一個路徑 `p`，都要在後來的路徑裡找得到 `a`，使 `p` 等於 `a`，或 `p` 以 `a/` 開頭。沒過的是全部測試時，只有全部測試包含得了它。

沒過的不是跑測試，只走第 1 種（2.7）。非指令的失敗與被擋不進判定（2.5、2.8）。

**預覽資料**

新任務 `#9940`，形狀照 `seed/issues/9722.json`，時間也照它。一輪實作站，15 個動作。`.log` 照順序放失敗訊息。路徑一律相對，不放 `/home/`。

| # | 動作 | 結果 |
|---|---|---|
| 1 | 讀檔 | 過 |
| 2 | 讀檔 | 失敗。紅 |
| 3 | `npx vitest run src/demo/alpha.test.ts` | 沒過。綠底 |
| 4 | 改檔 | 過 |
| 5 | 同第 3 個 | 沒過。綠底 |
| 6 | 改檔 | 過 |
| 7 | 同第 3 個 | 過。前面 2 次沒過 |
| 8 | `npx vitest run src/demo/beta.test.ts` | 沒過。綠底 |
| 9 | 第 8 個多帶 `--testTimeout 60000` | 過 |
| 10 | `npm run seed:verify`，花 70 秒，是貴的那一步 | 沒過。綠底，慢與貴 |
| 11 | 改檔 | 過 |
| 12 | `npm run seed:verify` | 過 |
| 13 | `npx vitest run src/demo/gamma.test.ts -t 寬度` | 沒過。紅 |
| 14 | `npm test`，`run_in_background` | 紀錄寫過。不能拿來算 |
| 15 | 搜尋 | 過 |

總覽要是「15 個動作 · 2 個失敗 · 4 個後來過了」。不放被擋的動作，免得蓋掉 `seed-verify` 既有的檢查。

情境登記進 `preview.scenarios`：`name`「執行紀錄：沒過、後來過了」，`how` 寫開 `#/task/9940` 的實作站（手機 `#/m/task/9940`），`from`「specs/run-log-later-passed/」。

### B2 執行紀錄畫面（Full Block）

**`laterPass.ts`**

```ts
export type RowKind = "failed" | "later" | "passed" | "other";
export interface RowLater {
  kind: RowKind;
  passedAt: number | null;   // later：被指到的那一次是第幾個
  failedBefore: number[];    // passed：前面沒過的是第幾個，由早到晚
}
export function laterOf(calls: RunCall[]): RowLater[];
```

`failed` 是到最後都沒過的。`later` 是沒過、後來過了。`passed` 是被指到的那一次。`other` 照舊，含被擋與進行中。

**一列的樣子**

| 哪一種 | `data-status` | 底色 | 狀態的字 | 預設 | 點開多一行（在原本內容上面） |
|---|---|---|---|---|---|
| later | `later` | 綠底 | 「沒過，後來過了」，沒有圖示 | 收著 | 「後來在 14:45:36 過了」 |
| passed | `passed` | 沒有 | 打勾圖示加「過了，前面 2 次沒過」 | 收著 | 「前面沒過的：14:44:57、14:45:22」 |
| failed | `failed` | 紅底，照舊 | 「失敗」，照舊 | 攤開 | 沒有 |
| other | 照舊 | 照舊 | 照舊 | 照舊 | 沒有 |

- later 列的動詞與狀態字是綠色。passed 列只有狀態字是綠色。
- later 列的錯誤訊息照樣顯示。
- 打勾用 `src/web/icons/index.ts` 的 `Done`。
- 展開狀態改成存「使用者自己選的開或關」，沒選過的照上表的預設。現在存的是「翻過」，一列從紅變綠時會反過來。
- 時間讀不到時，那一顆按鈕寫「那一次」。

**點時間**

時間是按鈕。點了依序：動作縮著就展開，有篩選就切回「全部」，捲到那一列（置中），框起來 1.5 秒。同一個時間再點一次照樣捲。

**總覽與篩選**

| 項目 | 規則 |
|---|---|
| 「N 個失敗」 | 只數 `failed`。0 個不寫。點了展開、有篩選選「失敗」、捲到第一個 `failed` 的列 |
| 「N 個後來過了」 | 數 `later`。接在失敗數後面，綠字加底線。0 個不寫。點了展開、有篩選選「後來過了」、捲到第一個 `later` 的列 |
| `summaryLine` | 多一個選填參數 `laterCount`，預設 0。別處既有的呼叫不用改 |
| 篩選 | 順序：全部、失敗、後來過了、工人說、各種動詞。「失敗」只列 `failed`。「後來過了」只列 `later`，綠框，選到時綠底。0 個不畫。超過 12 個才出現，照舊 |

**樣式**

| 變數 | 亮色 | 深色 |
|---|---|---|
| `--run-later-bg` | `#e9f7ec` | `#1b3323` |
| `--run-later-text` | `#1c6b33` | `#8fd6a3` |

綠底上每一種字都要 4.5 以上。原稿另外指定了開始時間、錯誤訊息、時間按鈕在綠底上的顏色，照 `mock.html`。慢與貴的標色在亮色綠底上用 `--warn-on-danger`，`--warn` 只有 4.4 左右。token 行與多出來那一行用內文色。

- 狀態那一欄現在寬 4.5em，放不下新的字，改成照字寬、至少 4.5em。
- 手機（640px 以下）：`later` 與 `passed` 列的狀態字放第二行，從目標那一欄起。`failed` 與其他列照舊。

**畫面欄位從哪裡來**

| 畫面欄位 | 來源 |
|---|---|
| 列的種類與底色 | `RunCall.status` 加 `RunCall.passed_by`（B1 新增） |
| 「後來在 … 過了」 | `passed_by` 那一個的 `RunCall.started_at_ms` |
| 「前面 N 次沒過」與那幾個時間 | `passed_by` 指到自己的那幾個，數量與 `started_at_ms` |
| 總覽與篩選的兩個數字 | `laterOf` 的結果 |
| 錯誤訊息 | `RunCall.error`，照舊 |

### B3 定位畫面跟上（Summary Only）

#3079 的定位畫面另畫一份動作清單，只分失敗與被擋。需求 6.1 要有執行紀錄的地方都一樣，所以它也用 `laterOf`：兩種列、點開多一行、時間可以點、「M 個失敗」不含後來過了的、多「N 個後來過了」。「N 個後來過了」能不能點，照那個畫面的「M 個失敗」。那個畫面的列全部預設收著，這一點不改。它沒有篩選，不加。

同一筆把定位網址寫進情境的 `how`。

## 7. Data Models

不存任何東西。只有 `RunCall.passed_by?: number`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant W as 畫面
  participant R as 紀錄路由
  participant B as build
  W->>R: 讀一輪（照舊的時機）
  R->>B: jsonl 與 log（照舊各開一次）
  B->>B: 合成動作，再判後來過了
  B-->>W: RunRecord
```

| 多久叫一次 | 一次多做多少 |
|---|---|
| 跑著的那一輪照現在的輪詢，做完的那一輪展開時一次 | 每個指令切一次（字數的線性），每個沒過的指令往後比一遍（沒過的個數乘動作數）。1000 個動作、100 個沒過是 10 萬次字串比對 |

指令在比對前每個只切一次，不在迴圈裡重切。

一輪還在跑時，後來的那一次一回來，下一次輪詢就把紅列改成綠列。畫面不另外做事。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 需求裡 #3077 的每一個例子 | `later-pass.test.ts` 照那幾條指令、順序、花多久重建 |
| 需求 2 的每一條不算 | 一條一個案例，另加引號裡的管線、`2>&1`、`&&`、並行 |
| 原始指令超過 300 字 | 兩個前 300 字相同、後面不同的指令，不互相算 |
| 成本 | `run-record.test.ts`：很多動作的一輪，讀檔仍是兩次 |
| 預覽資料 | `seed-run-log.test.ts` 斷言 #9940 的四種列與兩個數字 |
| 畫面 | `RunCalls.test.tsx`：四種列、點開、跳過去、篩選中跳、縮著跳、紅變綠、0 個不畫 |
| 對比 | 讀 `styles.css` 算深淺色綠底上每一種字，低於 4.5 就紅 |
| 請求數 | 既有的 `StationRunningLog.budget.test.tsx` 要照樣綠 |

## 10. Integration & Migration Notes

B1 先上：多一個欄位，畫面不讀它，沒有變化。B2 上了畫面才變。B3 等 #3091。舊的紀錄不用轉，讀的時候判。

## 11. Open Questions / Risks

| 事 | 怎麼辦 |
|---|---|
| `npm test` 含型別檢查。型別錯而沒過，後來只跑 `vitest` 過了，照需求 1.2、1.5 會標綠 | 照需求做。綠的意思是「後來同樣的測試過了」，不保證型別檢查過了 |
| 時限的預設值寫在程式裡。工人環境改了預設，2.2 會判錯 | 兩個數字寫成具名常數 |
| 兩次同樣的指令中間 `cd` 到別處，看不出來 | 接受。紀錄沒有目前資料夾 |
| 認得的寫法是白名單，認得出的比例可能低於設計稿試算的 190 認 119 | 寧可紅。沒有拿真紀錄量過 |
| 定位畫面不在設計稿裡 | 照需求 6.1 一起改，排成最後一筆，不擋前兩筆 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `contract.json`，情境不同 | 不用等 |
| #3063 design-preview-open | 不是，只是改同一個檔案 `contract.json`，情境不同 | 不用等 |
| #3071 spec-criteria-table | 不是，只是改同一個檔案 `contract.json`，情境不同 | 不用等 |
| #3076 task-split-order | 不是，只是改同一個檔案 `contract.json`，情境不同 | 不用等 |
| #3079 drawer-run-position | 不是。`run-record.ts`、`index.json`、`contract.json`、`RunCalls.tsx` 加的東西不同 | B1、B2 不用等。B3 改的是它新增的定位畫面，等 #3091 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5、1.6、1.7、1.8 | B1 |
| 2.1、2.2、2.3、2.4、2.5、2.6、2.7 | B1 |
| 2.8 | B1、B2 |
| 3.1、3.2、3.3、3.4、3.5、3.6、3.7、3.8、3.9、3.10、3.11 | B2 |
| 4.1、4.2、4.3、4.4、4.5、4.6、4.7 | B2 |
| 5.1、5.2、5.3、5.4、5.5、5.6、5.7、5.8、5.9 | B2 |
| 6.1 | B2、B3 |
| 6.2、6.3 | B2 |
| 6.4 | B1、B2 |
| 6.5、6.6 | B1 |
