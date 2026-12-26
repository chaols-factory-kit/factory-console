# 設計文件 — no-screen-auto-mark

## Overview

控制台判「親自決定」與「自動」時，加上派工的那一條例外。server 從 PR 的證據、風險說明與 CI 算出「這一筆沒有東西可看」，寫成任務上的一個欄位。前後端共用的判法 `taskHandling` 再對上主任務的模式。所有畫面本來就讀 `taskHandling`，所以只改這一處。預覽另外加五筆子任務，看得到五種情況。

需求的「要廠主回答」第 1 題已經答了：工程師模式也標「自動」。

> 都要
>
> —— 廠主，2026-12-27 Claude Code 對話，回應「核准 #2928 的需求，工程師模式選 A，也標「自動」」

## Goals / Non-Goals

**Goals**

- 派工會替廠主過的那一筆，從進驗證關卡起標「自動」。
- 派工停下來的、不會過的，照舊標「親自決定」。
- 讀不準的時候照現在的判法。寧可多叫廠主，不要漏叫。

**Non-Goals**

跟 requirements 的「本次範圍不包含」相同。另外兩件：

- 不照腳手架 #338 多核對任務內文那一行「驗證：沒有可操作的畫面」。任務內文寫明那是另一筆，已開成 #2947。見第 11 節第 1 點。
- 任務頁驗證站的步驟與合併、退回鈕照舊。廠主仍然可以自己合併或退回。那不是標法。

## Boundary Commitments

| Boundary | 名稱 | 做什麼 | 深度 |
|---|---|---|---|
| A | 預覽造得出五種情況 | 預覽多一筆主任務、五筆子任務與它們的 PR | Summary Only |
| B | 判法加上例外 | server 算「沒有東西可看」，判法照它，名詞表同步 | Full Block |

順序是 A → B。B 的證據要靠 A 的初始資料。

A 合併之後、B 之前，五筆都標「親自決定」。那就是今天的樣子。

## Architecture

```mermaid
flowchart LR
  G[G] --> N[N]
  G --> T[T]
  N --> T
  D[D] --> T
  T --> H[H]
  S[S] --> H
  H --> V[V]
```

| 代號 | 是什麼 | 這次改什麼 |
|---|---|---|
| G | GitHub 的任務、PR、留言、CI | 讀 CI 時多記一件事：派工還會不會接手 |
| N | 「沒有東西可看」的判斷 | 新的純函式 |
| T | 組任務：`toTask` | 把 N 的結果寫到任務上 |
| D | 派工的等待紀錄 | 不改。只讀 |
| S | 關卡設定與主任務的模式 | 不改 |
| H | 判法：`taskHandling` | 加一條例外 |
| V | 畫面、筆數、通知 | 不改。本來就讀 H |

控制台不存狀態。每一次都從 G、D、S 重算。架構規則沒有變：前端不多拿任何憑證，沒有新的寫入。

## File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `seed/issues/9860.json` | 新檔。主任務，帶 `fac-gate-pm` | A |
| `seed/issues/9861.json` | 新檔。CI 全綠的子任務 | A |
| `seed/issues/9862.json` | 新檔。CI 還在跑的子任務 | A |
| `seed/issues/9863.json` | 新檔。CI 紅、派工還沒停的子任務 | A |
| `seed/issues/9864.json` | 新檔。CI 紅、派工停下來的子任務 | A |
| `seed/issues/9865.json` | 新檔。自己帶 `fac-gate-pm` 的子任務 | A |
| `seed/pulls/9871.json` | 新檔。#9861 的 PR | A |
| `seed/pulls/9872.json` | 新檔。#9862 的 PR | A |
| `seed/pulls/9873.json` | 新檔。#9863 的 PR | A |
| `seed/pulls/9874.json` | 新檔。#9864 的 PR | A |
| `seed/pulls/9875.json` | 新檔。#9865 的 PR | A |
| `seed/dispatch-waiting.json` | 加 #9862、#9864 兩筆 | A |
| `scripts/seed-verify.mjs` | 檢查五種情況都在 | A |
| `.factory/contract.json` | `preview.scenarios` 加一條 | A |
| `src/server/source/types.ts` | `PullInfo.ci_followup` | B |
| `src/server/source/github.ts` | 讀 CI 時寫 `ci_followup` | B |
| `src/server/line/pull.ts` | 取留言與對 head 的兩個函式讓別的檔案用得到 | B |
| `src/server/line/no-screen.ts` | 新檔。判「沒有東西可看」 | B |
| `src/shared/model.ts` | `Task.nothing_to_see` | B |
| `src/server/routes/read.ts` | `toTask` 寫 `nothing_to_see` | B |
| `src/shared/handling.ts` | 加例外 | B |
| `CONTEXT.md` | 「親自決定」「自動決定」與「區塊說明」的「待決定」 | B |

測試檔放在原檔旁邊。跟派工原始碼對字的那一支是新檔 `src/shared/handling.dispatch.test.ts`。

## Components & Interfaces

### A. 預覽造得出五種情況（Summary Only）

主任務 #9860 開著，帶 `fac-gate-pm`，寫法照 #9735。五筆子任務都帶 `fac-evidence` 與 `fac-sev-normal`，各有一個開著的 PR。

每一個 PR 有兩則 `seed-owner` 寫的留言，標題的 commit 碼都對得上 head：

- 風險說明，有一行「落在哪一格：好撤銷 × 小範圍。」
- 證據，有單獨一行「整筆沒有可操作的畫面：是」。

| 任務 | `ci` | `ci_followup` | 等待紀錄 | B 之後的標法 |
|---|---|---|---|---|
| #9861 | `success` | 不寫 | 沒有 | 自動 |
| #9862 | `pending` | 不寫 | 在等 CI 全綠 | 自動 |
| #9863 | `failure` | `true` | 沒有 | 自動 |
| #9864 | `failure` | `true` | 派工停下來 | 親自決定 |
| #9865 | `success` | 不寫 | 沒有 | 親自決定 |

兩筆等待紀錄的 `label` 是 `fac-evidence`，`code` 是 `evidence`，`human` 是 `true`。這是派工實際寫的樣子。`reason` 照抄：

| 任務 | `reason` |
|---|---|
| #9862 | `不派工。沒有可操作的畫面，等 CI 全綠。待核准：看證據，然後合併或退回` |
| #9864 | `不派工。CI 紅了，派工退回過一次，同一個 head 還是紅的。派工沒有退回，等你看。沒有可操作的畫面，但 CI 紅了。待核准：看證據，然後合併或退回` |

`preview.scenarios` 加一條，`from` 是 `specs/no-screen-auto-mark/`。

| `name` | `how` |
|---|---|
| 沒有畫面的子任務：自動與親自 | seed 模式，不加參數。首頁看 #9861 到 #9865 的標記與第三行，再開 #/task/9861 看右欄的「誰處理」。#9860 帶 `fac-gate-pm` |

### B. 判法加上例外（Full Block）

#### B1. CI：派工還會不會接手

現在的 `ci` 把「取消」也算成 `failure`。派工不算：它只把三種結果當紅的。所以多讀一件事。

`PullInfo` 多可省略的 `ci_followup?: true`。只在 `ci` 是 `failure`，而且下面至少一件成立時寫：

- 有一個 check run 跑完了，結果是 `failure`、`timed_out` 或 `startup_failure`。
- 還有 check run 或 commit status 在跑。

commit status 的 `failure`、`error` 不算紅的。派工也不算。

這個欄位寫成正面的：沒有它就當作派工不接手。舊的快取沒有這個欄位，照現在的判法。不多打任何請求。

#### B2. 「沒有東西可看」

新模組 `src/server/line/no-screen.ts`，純函式。

```ts
nothingToSee(pulls: PullInfo[], account: string | null): boolean
```

下面全部成立才回 `true`：

| 順序 | 條件 |
|---|---|
| 1 | 開著的 PR 剛好一個 |
| 2 | 有工廠帳號寫的最新一則證據，與最新一則風險說明 |
| 3 | 兩則的 commit 碼都對得上 PR 的 head |
| 4 | 證據符合 `/^整筆沒有可操作的畫面：是\s*$/m` |
| 5 | 證據不符合 `/^兩次比對不一致：是\s*$/m` |
| 6 | 風險說明的 `/落在哪一格：\s*(好撤銷\|難撤銷)\s*[×xX]\s*(小範圍\|大範圍)/` 讀出來是好撤銷、小範圍 |
| 7 | `ci` 是 `success` 或 `pending`；或是 `failure` 而且 `ci_followup` |

- 「最新一則」照留言時間。**不用** `PullRequest.evidence`：它先挑對得上 head 的，不一定是最新的。
- 帳號問不到時沒有任何一則算數，回 `false`。
- 這幾條抄自派工的 `nothing_to_see`。任務內文那一條不抄。

`toTask` 只在任務開著、狀態標籤只有 `fac-evidence` 時呼叫。回 `true` 才寫 `Task.nothing_to_see: true`。

#### B3. 判法

`src/shared/handling.ts` 加兩個不匯出的函式。

| 函式 | 回 `true` 的條件 |
|---|---|
| `passesNoScreen(task, settings, parent)` | `task.nothing_to_see`；設定讀得到；`effective(...)` 的 `source` 是 `parent`；`cells.verify` 是 `stop` |
| `isCiWait(note)` | `note.code` 是 `evidence`，而且 `note.reason` 開頭是 `不派工。沒有可操作的畫面，等 CI 全綠。` |

改兩個地方：

| 哪裡 | 改成 |
|---|---|
| `handlingOf`，算出那一格的值之後 | 值是 `stop`、`item.cell` 是 `verify`、`passesNoScreen` 成立，回 `auto` |
| `taskHandling`，`note.human === true` 那一行 | `isCiWait` 與 `passesNoScreen` 都成立時不回 `owner`，往下照原本判 |

- `source` 是 `own` 表示模式直接貼在自己身上，不適用例外。派工對這種照樣停。
- `source` 是 `parent` 而且 `cells.verify` 是 `stop`，就涵蓋工程師、PM、一般人三種模式。不比對模式名稱。
- 前面的幾條照舊排在例外之前：待補充、待裁決、不處理、異常、重大、`hold`。
- 派工停手留言、`worker-failed`、`held` 那幾條也照舊排在前面。
- `code` 是 `evidence`、`human` 是 `true`，但理由不是在等 CI：照舊回 `owner`。派工新增的停法因此自動算親自決定。

**畫面欄位的來源**

| 欄位 | 從哪來 |
|---|---|
| 「自動」標記 | `taskHandling` |
| 三個筆數、分頁標題、鈴鐺、桌面通知、「下一筆」 | `taskHandling` |
| 任務頁的「誰處理」 | `taskHandling` |
| 第三行 | 既有的 `waitingLine`，讀 `Task.waiting_note` 與 `Task.status_labels` |
| 沒有東西可看 | 新欄位 `Task.nothing_to_see`（本 Boundary 加） |
| 模式沿用自誰 | 既有的 `Task.gate_labels`、主任務與 `GateSettings` |

#### B4. 名詞表

三處各加一句，意思是：子任務沿用主任務的模式停在驗證關卡，而整筆沒有可操作的畫面、好撤銷 × 小範圍、CI 沒有停住，算自動決定。派工停下來就改算親自決定。「區塊說明」那一條最多兩句，寫在現有的「自動決定」那一行裡。

## Data Models

不存任何東西。

| 型別 | 改什麼 |
|---|---|
| `PullInfo` | 多可省略的 `ci_followup?: true` |
| `Task` | 多可省略的 `nothing_to_see?: true` |

## System Flows

一筆停在驗證關卡的子任務：

```mermaid
flowchart TD
  a{a} -->|否| o[o]
  a -->|是| b{b}
  b -->|否| o
  b -->|是| c{c}
  c -->|是| o
  c -->|否| u[u]
```

| 代號 | 是什麼 |
|---|---|
| a | `nothing_to_see` |
| b | 沿用主任務的模式，而且看證據後合併是停 |
| c | 派工停下來，或本來就一定要廠主動手 |
| o | 照現在的判法 |
| u | 自動 |

**多久一次 × 一次多貴。**

| 東西 | 多久一次 | 一次多貴 |
|---|---|---|
| `nothingToSee` | 每次組任務，只算停在驗證關卡的那幾筆 | 兩則留言的字串比對。不讀檔、不打網路 |
| `ci_followup` | 跟讀 CI 一樣 | 用同一份回應。請求數不變 |
| `passesNoScreen` | 畫面每次算筆數與標記 | 讀任務上的欄位與手上的設定 |

## Testing Strategy

**A**

- `npm run seed:verify`：五種情況少一種就紅。

**B**

- `nothingToSee`：第 2 張表的七個條件各一個反例。帳號問不到。較舊但對得上 head 的證據後面還有一則新的、對不上的：回 `false`。
- CI：全綠、在跑、紅、紅加在跑、取消、取消加在跑、commit status 紅、沒有任何 CI。
- `taskHandling`：工程師、PM、一般人三種主任務模式都回 `auto`。自己貼模式、主任務沒貼、主任務讀不到、設定讀不到、重大、`hold` 都照舊。
- `taskHandling` 加等待紀錄：在等 CI 回 `auto`；同一個 `code` 換別的理由回 `owner`；沒有紀錄回 `auto`；停手留言回 `owner`。
- 筆數與通知：預覽的五筆算出 3 筆自動、2 筆親自。分頁標題、鈴鐺、桌面通知同一個數字。
- **請求預算：** 讀一次 PR 清單的請求數跟今天一樣。超過就紅。
- **跟派工對字：** 讀 `.factory/dispatch.py`，比對在等 CI 的那一句、「不派工。」、三種紅的結果。寫法照 `src/shared/timeline.dispatch.test.ts`。派工改字就紅。

**驗證站的證據。** 電腦與 390 寬手機都要。

| Boundary | 情境 | 錄什麼 |
|---|---|---|
| A | 沒有畫面的子任務：自動與親自 | 首頁有 #9861 到 #9865 五張卡 |
| B | 同上 | 五張卡的標記與第三行、三個筆數、#9861 與 #9864 任務頁的「誰處理」 |

## Integration & Migration Notes

- 上線順序 A → B。
- 沒有資料要搬。
- 舊的快取沒有兩個新欄位，照現在的判法。
- 任務 #2918 也在改 `toTask` 與名詞表。兩件不互相依賴：合併過的任務沒有開著的 PR，`nothing_to_see` 不會寫。

## Open Questions / Risks

1. **派工在需求核准之後多了一條檢查（腳手架 #338）。** 任務內文也要寫「驗證：沒有可操作的畫面」，派工才替廠主過。控制台照需求只看證據。所以內文沒寫那一行的子任務，會先標「自動」，派工下一輪看過才改成「親自決定」，而且不補桌面通知。跟派工一致的那一步是 #2947。要併進這一筆，就照退回的做法退回 requirements。
2. 派工改了在等 CI 那一句：控制台改標「親自決定」，跟今天一樣。對字的測試會紅。
3. 沒有合併佇列的工廠，派工自己跟上 base 之後，證據的 commit 碼對不上新的 head。控制台照需求標「親自決定」，派工其實還會合併。
4. 剛貼上 `fac-evidence` 的那一次重讀，如果 PR 的留言還是舊的，會短暫標「親自決定」，可能跳一次桌面通知。下一次重讀就對。
5. 派工讀 PR 上任何帳號寫的風險說明與證據，控制台只認工廠帳號寫的。一般情況下兩邊讀到同一則。工廠帳號沒寫時，控制台照現在的判法。

## Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5 | B |
| 2.1、2.2、2.3、2.4、2.5 | B |
| 2.6、2.7、2.8、2.9、2.10、2.11 | B |
| 3.1、3.2、3.3、3.4、3.5 | B |
| 4.1、4.2、4.3、4.4、4.5 | A |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2793 task-run-log-3 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2806 next-decision | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2826 article-image-source | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2886 spec-branch-fast | 不是，只是改同一個檔案。它改找規格分支的查詢與儲存介面，這一份改讀 CI | 不用等 |
| #2887 load-queue-late | 不是，只是改同一批檔案。它加佇列還沒定（`queue_check`），這一份加沒有東西可看（`nothing_to_see`） | 不用等 |
| #2918 merged-awaiting-ship | 不是，只是改同一批檔案。它加合併之後到哪（`Place.ship`），預覽加的是另外兩筆任務與另一筆等待紀錄 | 不用等 |
| #2936 pr-row | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
