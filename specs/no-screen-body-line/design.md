# 設計文件 — no-screen-body-line

## Overview

控制台算「沒有東西可看」時，多看一件事：子任務內文有沒有單獨一行「驗證：沒有可操作的畫面」。認那一行的寫法照抄派工。沒有那一行就不寫 `Task.nothing_to_see`，判法自然標「親自決定」。預覽加一筆沒有那一行的子任務。

對過 #2928 的技術設計與已經上線的程式。它的做法與需求沒有衝突：`nothingToSee` 只缺內文這一件。

## Goals / Non-Goals

**Goals**

- 控制台標「自動」的子任務，跟派工真的會過的那些一致。
- 認那一行的寬嚴跟派工一樣。派工改了寫法，測試會紅。
- 讀不準的時候標「親自決定」。

**Non-Goals**

跟 requirements 的「本次範圍不包含」相同。

## Boundary Commitments

| Boundary | 名稱 | 做什麼 | 深度 |
|---|---|---|---|
| A | 判法多看內文那一行 | 判法、預覽的初始資料、名詞表一起改 | Full Block |

只切一個。初始資料跟判法分開合併的話，中間那一段預覽的標法是錯的，而改的東西很少。

## Architecture

```mermaid
flowchart LR
  G[G] --> N[N]
  G --> T[T]
  N --> T
  T --> H[H]
  D[D] --> H
  H --> V[V]
```

| 代號 | 是什麼 | 這次改什麼 |
|---|---|---|
| G | GitHub 的任務與 PR | 不改。任務內文本來就讀進來了 |
| N | `nothingToSee` | 多收任務內文 |
| T | `toTask` | 把內文交給 N |
| D | 派工的等待紀錄 | 不改。只讀 |
| H | `taskHandling` | 多認一種過時的等待紀錄 |
| V | 畫面、筆數、通知 | 不改。本來就讀 H |

不多打任何請求。前端不多拿任何憑證，沒有新的寫入。

## File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/server/line/no-screen.ts` | 認內文那一行 | A |
| `src/server/line/no-screen.test.ts` | 那一行的各種寫法 | A |
| `src/server/routes/read.ts` | `toTask` 把內文交給 `nothingToSee` | A |
| `src/shared/handling.ts` | 認過時的等待紀錄 | A |
| `src/shared/handling.test.ts` | 同上 | A |
| `src/shared/handling.dispatch.test.ts` | 跟派工對字多兩件 | A |
| `src/shared/model.ts` | 只改 `nothing_to_see` 的註解 | A |
| `CONTEXT.md` | 「親自決定」「自動決定」與「區塊說明」的「待決定」 | A |
| `src/shared/blockHelpParse.test.ts` | 逐字比對的那一段跟著改 | A |
| `seed/issues/9860.json` | 子任務清單加 #9866 | A |
| `seed/issues/9861.json` | 內文加那一行 | A |
| `seed/issues/9862.json` | 內文加那一行 | A |
| `seed/issues/9863.json` | 內文加那一行 | A |
| `seed/issues/9864.json` | 內文加那一行 | A |
| `seed/issues/9865.json` | 內文加那一行 | A |
| `seed/issues/9866.json` | 新檔。內文沒有那一行的子任務 | A |
| `seed/pulls/9876.json` | 新檔。#9866 的 PR | A |
| `seed/poll/clear.json` | 加 #9866 | A |
| `scripts/seed-verify.mjs` | 多檢查一種情況 | A |
| `scripts/seed-verify.test.mjs` | 同上 | A |
| `src/server/seed-no-screen.test.ts` | 五筆變六筆 | A |
| `src/server/routes.tasks.test.ts` | 清單加 #9866 | A |
| `.factory/contract.json` | 改 `preview.scenarios` 現有的那一條 | A |

## Components & Interfaces

### A. 判法多看內文那一行（Full Block）

#### A1. 認那一行

`src/server/line/no-screen.ts`：

```ts
export const SPEC_NO_SCREEN = /^[\s>*_-]*驗證[：:][\s*_]*沒有可操作的畫面/m;

nothingToSee(pulls: PullInfo[], account: string | null, body: unknown): boolean
```

- `SPEC_NO_SCREEN` 照抄 `.factory/dispatch.py` 的 `SPEC_NO_SCREEN_RE`，一個字都不改。
- `body` 不是字串，或對不上 `SPEC_NO_SCREEN`，回 `false`。
- 其他七件照 #2928，不動。

照抄之後，兩邊認的寫法如下。

| 內文的那一行 | 算不算 |
|---|---|
| `驗證：沒有可操作的畫面` | 算 |
| `- 驗證：沒有可操作的畫面` | 算 |
| `> 驗證: 沒有可操作的畫面` | 算 |
| `**驗證：沒有可操作的畫面**` | 算 |
| `內文要寫「驗證：沒有可操作的畫面」` | 不算。在句子中間 |
| `**驗證**：沒有可操作的畫面` | 不算。派工也不算 |

`toTask` 呼叫的時機不變：任務開著、狀態標籤只有 `fac-evidence`。傳 `issue.body`。

#### A2. 過時的等待紀錄

內文沒有那一行時，派工會寫一筆要人看的等待紀錄。廠主補上那一行之後，這一筆紀錄要到派工下一輪才換掉。需求 1.6 要控制台下一次讀到就照新的內文標。

`src/shared/handling.ts` 的 `isCiWait` 改名為 `isOutdatedWait`：`note.code` 是 `evidence`，而且 `note.reason` 的開頭是下面任一句。

| 開頭 | 為什麼不用叫廠主 |
|---|---|
| `不派工。沒有可操作的畫面，等 CI 全綠。` | 照舊。派工下一輪會自己合併 |
| `不派工。驗證站說沒有可操作的畫面，但規格沒說這一筆沒有畫面。` | 只在 `nothing_to_see` 成立時略過。那表示內文現在有那一行了 |

`taskHandling` 用它的地方不變，照舊要 `passesNoScreen` 一起成立。所以內文沒有那一行時，兩句都回 `owner`。

其他理由不略過。例如派工寫「讀不到任務內文」，照舊回 `owner`。

#### A3. 畫面上的欄位從哪裡來

畫面沒有新欄位。

| 欄位 | 從哪來 |
|---|---|
| 「自動」標記、三個筆數、通知、「誰處理」 | 既有的 `taskHandling` |
| 任務內文 | 既有的 `IssueRef.body` |
| 沒有東西可看 | 既有的 `Task.nothing_to_see`。型別不改 |

#### A4. 預覽的初始資料

#9861 到 #9865 的內文各加單獨一行「驗證：沒有可操作的畫面」。不加的話，原本的三筆「自動」會全變成「親自決定」。

新增 #9866 與它的 PR #9876。除了下面這一件，其他照 #9861：CI 全綠、沒有等待紀錄、主任務是 #9860。

- 內文沒有單獨那一行。句子中間提到它，順便看得到「句子中間不算」。

| 任務 | 改之前 | 改之後 |
|---|---|---|
| #9861、#9862、#9863 | 自動 | 自動 |
| #9864、#9865 | 親自決定 | 親自決定 |
| #9866 | 自動（只看證據的話） | 親自決定 |

`preview.scenarios` 不加新的，改「沒有畫面的子任務：自動與親自」的 `how`：看 #9861 到 #9866，再開 #/task/9861 與 #/task/9866 看「誰處理」。

#### A5. 名詞表

三處都把「沒有可操作的畫面」寫成「證據與子任務內文都寫沒有可操作的畫面」。「區塊說明」那一段不加句子。

## Data Models

不存任何東西。型別不改。

## System Flows

一筆停在驗證關卡的子任務：

```mermaid
flowchart TD
  a{a} -->|否| o[o]
  a -->|是| b{b}
  b -->|否| o
  b -->|是| c{c}
  c -->|否| o
  c -->|是| u[u]
```

| 代號 | 是什麼 |
|---|---|
| a | 內文有那一行 |
| b | #2928 的其他幾件都成立 |
| c | 沒有過時以外的、要廠主動手的理由 |
| o | 親自決定 |
| u | 自動 |

**多久一次 × 一次多貴。** 每次組任務跑一次，只算停在驗證關卡的那幾筆。一次是對一份內文做一次字串比對。不讀檔，不打網路。

## Testing Strategy

- `nothingToSee`：A1 那張表六種寫法各一例。內文是空字串、`undefined`，回 `false`。冒號全形半形。CRLF 換行。
- `toTask`：內文有那一行才有 `nothing_to_see`。同一筆加上、拿掉那一行，結果跟著變。
- `taskHandling` 加等待紀錄：有 `nothing_to_see` 時，A2 的兩句回 `auto`。沒有時兩句都回 `owner`。「讀不到任務內文」那一句回 `owner`。
- 筆數與通知：預覽六筆算出 3 筆自動、3 筆親自。分頁標題、鈴鐺、桌面通知同一個數字。
- **跟派工對字：** 從 `.factory/dispatch.py` 取出 `SPEC_NO_SCREEN_RE` 的字串，要跟 `SPEC_NO_SCREEN.source` 一樣，兩邊都是多行比對。取出「規格沒說這一筆沒有畫面」那一句，丟進 `taskHandling`。派工改字就紅。
- **請求預算：** 這次不加任何讀取。#2928 那一條「讀一次 PR 清單的請求數」照舊要過。
- `npm run seed:verify`：多一種情況「其餘條件都成立、內文沒有那一行」，拿掉就紅。原本五種的放行條件也要看內文那一行。

**驗證站的證據。** 電腦與 390 寬手機都要。

| Boundary | 情境 | 錄什麼 |
|---|---|---|
| A | 沒有畫面的子任務：自動與親自 | #9861 到 #9866 六張卡的標記、三個筆數、#9861 與 #9866 任務頁的「誰處理」 |

## Integration & Migration Notes

- 沒有資料要搬。
- 上線之後，內文沒寫那一行、還停在驗證關卡的子任務，會從「自動」變成「親自決定」。派工本來就不會過它們。

## Open Questions / Risks

1. 派工改了認那一行的寫法或那一句理由：控制台要跟著改。對字的測試會紅。
2. 廠主拿掉那一行，而派工還沒重跑：控制台馬上標「親自決定」。派工下一輪也停。兩邊一致。

## Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5、1.6 | A |
| 2.1、2.2、2.3、2.4 | A |
| 3.1、3.2、3.3 | A |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。這一份只改現有一條情境的 `how` | 不用等 |
| #2793 task-run-log-3 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2806 next-decision | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2826 article-image-source | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2887 load-queue-late | 不是，只是改同一批檔案。它加佇列還沒定（`queue_check`），這一份不加欄位 | 不用等 |
| #2918 merged-awaiting-ship | 不是，只是改同一批檔案。它加合併之後到哪（`Place.ship`）與它自己的情境 | 不用等 |
| #2957 lightbox-rework | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
