# 設計文件 — merged-awaiting-ship

## Overview

合併過、還沒關的任務，server 在任務的位置上多寫一格「上線到哪」。值是等上線、上線中、上線沒成功。筆數、清單、通知、畫面都照這一格走。另外，讀佇列經過時順便讀 PR 的合併時間，合併那一刻才不會閃回「看證據」。預覽多一套演法，看得到合併之後的每一段。

## Goals / Non-Goals

**Goals**

- 合併過的任務不算等廠主決定。
- 「上線」站看得到等上線與上線中。
- 上線沒成功的照舊叫廠主。
- 合併中到消失，中間不閃回「看證據」。

**Non-Goals**

跟 requirements 的「本次範圍不包含」相同。另外兩件：

- 不改派工寫的任何檔案。控制台只讀。
- 不改讀取的先後順序。`specs/load-queue-late/` 正在改那一段。

## Boundary Commitments

| Boundary | 名稱 | 做什麼 | 深度 |
|---|---|---|---|
| A | 預覽演出合併之後的幾段 | 預覽多兩筆任務與一套演法 | Summary Only |
| B | 已合併的任務怎麼算 | server 寫「上線到哪」。位置、筆數、清單、通知照它。名詞表同步 | Full Block |
| C | 畫面寫出等上線與上線中 | 卡片、任務頁、手機的字。拿掉合併與退回 | Summary Only |
| D | 合併那一刻不閃回看證據 | 佇列經過帶回合併時間。背景通知也看得到已合併的 PR | Full Block |

順序是 A → B → C。D 排在 B 之後。C 與 D 互不相等。

- A 先做。B 與 C 的證據要靠它。
- B 合併之後、C 之前，合併過的任務在「上線」框寫「待派工」。筆數已經對了。

## Architecture

```mermaid
flowchart LR
  G[G] --> T[T]
  D[D] --> T
  T --> P[P]
  P --> N[N]
  P --> V[V]
```

| 代號 | 是什麼 | 這次改什麼 |
|---|---|---|
| G | GitHub 的任務、PR、佇列經過 | 佇列經過多讀一個欄位：合併時間 |
| D | 派工的兩個檔：在跑紀錄、等待紀錄 | 不改 |
| T | 組任務：`toTask` | 算「上線到哪」，換掉等廠主的項目 |
| P | 任務的位置：`derivePlace` | 合併過的放「上線」框 |
| N | 筆數與通知 | 等上線、上線中不算待決定 |
| V | 畫面 | 寫等上線、上線中、上線沒成功 |

控制台不存狀態。每一次都從 G 與 D 重算。架構規則沒有變：前端不多拿任何憑證，寫入路徑只多一個拒絕。

## File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/server/poll/overlay.ts` | 預覽的變化認得合併、上線站在跑、關掉 | A |
| `src/server/routes/poll.ts` | 把上線站在跑併進去 | A |
| `seed/issues/9840.json` | 新檔。依序走四段的任務 | A |
| `seed/issues/9841.json` | 新檔。上線沒成功的任務 | A |
| `seed/pulls/9842.json` | 新檔。#9840 的 PR，開著 | A |
| `seed/pulls/9843.json` | 新檔。#9841 的 PR，已合併 | A |
| `seed/merge-queue.json` | #9842 排在佇列裡 | A |
| `seed/dispatch-waiting.json` | #9841 的工人失敗紀錄 | A |
| `seed/poll/ship-waiting.json` | 新檔。第二段 | A |
| `seed/poll/ship-running.json` | 新檔。第三段 | A |
| `seed/poll/ship-gone.json` | 新檔。第四段 | A |
| `.factory/contract.json` | `preview.scenarios` 加兩條 | A |
| `src/shared/model.ts` | `Place.ship` | B |
| `src/shared/ship.ts` | 新檔。三個值的畫面用字 | B |
| `src/server/line/ship.ts` | 新檔。判「上線到哪」 | B |
| `src/server/line/place.ts` | 框、狀態、起算時間 | B |
| `src/server/line/derive.ts` | 目前這一站是上線 | B |
| `src/server/routes/read.ts` | B：換掉等廠主的項目。D：套上合併時間 | B、D |
| `src/shared/gate-notify.ts` | 等上線、上線中不算關卡 | B |
| `src/server/notify/derive.ts` | 驗證關卡那一則通知標成處理過 | B |
| `src/shared/waitingLine.ts` | 上線沒成功的那一行 | B |
| `CONTEXT.md` | 「這個產品」加兩個詞、改相關句子 | B |
| `src/web/map/MapCard.tsx` | 卡片的字 | C |
| `src/web/state/StateIcon.tsx` | 狀態的字可以換 | C |
| `src/web/state/AutoMark.tsx` | 清單那一列的字 | C |
| `src/web/task/steps.ts` | 上線那一步的字 | C |
| `src/web/task/stations/shipSteps.ts` | 步驟標題與起算時間 | C |
| `src/web/task/stations/Ship.tsx` | 同上 | C |
| `src/shared/task-stations.ts` | 上線沒成功時，輪到廠主的是上線站 | C |
| `src/web/detail/Now.tsx` | 那一句的字 | C |
| `src/web/decide/Header.tsx` | 同上 | C |
| `src/web/mobile/MobileGatePage.tsx` | 不進驗證關卡的手機頁 | C |
| `src/web/actions/StepBack.tsx` | 合併過的不給退回 | C |
| `src/server/routes/actions.ts` | 合併過的退回要求拒絕 | C |
| `src/web/article-annotate/gateDoc.ts` | 合併過的不給批註證據 | C |
| `src/shared/queue.ts` | `QueueTrail` 多 `merged_at` | D |
| `src/server/source/github.ts` | 佇列經過的查詢多一個欄位 | D |
| `src/server/source/seed.ts` | 佇列經過照樣回 `merged_at` | D |
| `src/server/line/queue.ts` | `QueueInput` 多「讀到已合併」那一份 | D |
| `src/server/poll/light-read.ts` | 背景通知也讀已合併的 PR | D |

每個 Boundary 的測試檔跟著改，放在原檔旁邊。

## Components & Interfaces

### A. 預覽演出合併之後的幾段（Summary Only）

兩筆新任務，編號 9840 與 9841，都帶 `fac-evidence`。

- #9840 開頭是開著的 PR #9842，排在佇列裡，所以寫「合併中」。
- #9841 的 PR #9843 已合併。等待紀錄寫 `worker-failed`，時間晚於合併時間。

變化檔的每一筆任務多三個可省略的欄位。只有預覽讀。

| 欄位 | 意思 |
|---|---|
| `merged_at` | 這筆任務的 PR 在這個時間合併 |
| `running_station` | 正在跑的是這一站。要跟 `running` 一起寫 |
| `closed_at` | 任務在這個時間關掉 |

預覽只套最後一個變化，不累加。所以三個變化檔各寫完整的樣子。

`preview.scenarios` 加兩條。`from` 都是 `specs/merged-awaiting-ship/`。

| `name` | `how` |
|---|---|
| 合併之後：依序四段 | seed 模式，網址在 # 前面加 `?seed-poll-script=ok,change:ship-waiting,change:ship-running,change:ship-gone&seed-poll-ms=15000`。開首頁看 #9840。每 15 秒走一段：合併中、等上線、上線中、消失 |
| 合併之後：上線沒成功 | seed 模式直接開首頁，看 #9841 |

### B. 已合併的任務怎麼算（Full Block）

**新欄位。** `Place.ship`，可省略。

| 值 | 意思 |
|---|---|
| `"waiting"` | 等上線 |
| `"running"` | 上線中 |
| `"failed"` | 上線沒成功 |
| 沒有這個欄位 | 不是已合併的任務。舊的快取也當這一種 |

**誰是已合併的任務。** 四個條件都成立：

1. 任務開著。
2. 狀態標籤只有 `fac-evidence`。
3. 對到的 PR 有已合併的，沒有開著的。
4. 這一筆沒有判成異常。

兩個以上的 PR 是異常，整套不適用，照今天。

**怎麼判三種。** 新模組 `src/server/line/ship.ts`，純函式。依序：

| 順序 | 條件 | 值 |
|---|---|---|
| 1 | 這筆在跑紀錄裡，站是上線，或站讀不出來 | `running` |
| 2 | 等待紀錄是上線沒成功 | `failed` |
| 3 | 其他 | `waiting` |

上線沒成功要三件都成立：

- 等待紀錄過得了現有的 `toWaitingNote`，也就是紀錄的標籤是 `fac-evidence`。
- 紀錄的 `at` 晚於最晚的合併時間。
- `code` 是下面這幾個之一：`pr-missing`、`advanced-stuck`、`worker-failed`、`worker-stopped`、`station-full`、`declarations`、`main-diverged`。

`evidence` 與 `held` 故意不列。合併之後還寫得出它們的，只有合併前就開始、合併後才寫完的那一輪派工。列了會誤報失敗。

讀不到紀錄、沒有 `at`、PR 沒有合併時間，都算 `waiting`。

**位置。**

| `ship` | 框 | 狀態 | 起算時間 | 筆數 |
|---|---|---|---|---|
| `waiting` | 上線 | `queued` | 最晚的合併時間 | 待派工 |
| `running` | 上線 | `running` | 同上 | 進行中 |
| `failed` | 上線 | `waiting` | 同上 | 親自決定 |

- 沒有合併時間時，起算時間照今天。
- 在跑的是別的站時，算 `waiting`，狀態是 `queued`。
- `line.current` 改成上線。任務頁與左欄才會停在上線站。

**等廠主的項目。** 在 `toTask` 換：

| `ship` | `line.waiting_items` |
|---|---|
| `waiting`、`running` | 空的 |
| `failed` | 一條：`{ kind: "other", text: "上線沒成功，看留言", hold: true }`，不帶 `cell` |

不帶 `cell`，現有的判法就算親自決定。

**筆數與通知。**

- `gate-notify.ts`：`waiting`、`running` 不算關卡。分頁標題與桌面通知因此不算它。`failed` 照現有的判法。
- `notify/derive.ts`：`waiting`、`running` 的驗證關卡通知照樣留著，標成處理過，去處是「上線」，時間是合併時間。沒有新的通知種類。
- `waitingLine.ts`：`failed` 回「上線沒成功，看留言」。`waiting`、`running` 回空的。原本的「準備上線」那一行不再出現。

**畫面用字。** `src/shared/ship.ts` 給一個函式：`Place` 進去，出來「等上線」「上線中」「上線沒成功，看留言」或空的。

**名詞表。** 「這個產品」加「等上線」「上線中」，各寫 `_避免_`。「親自決定」「自動決定」「合併中」裡講到合併之後的句子跟著改。

**畫面欄位的來源**

| 欄位 | 從哪來 |
|---|---|
| 在哪一框 | `Place.box` |
| 三個筆數 | 既有的 `Place.state` 與 `line.waiting_items` |
| 停多久 | `Place.since`。server 從 `PullInfo.merged_at` 填 |
| 「上線沒成功，看留言」 | 新欄位 `Place.ship` |

### C. 畫面寫出等上線與上線中（Summary Only）

有 `Place.ship` 時，原本寫「待派工」「進行中」「看證據，合併或退回」的地方，改寫 `src/shared/ship.ts` 給的字。卡片、待決定的清單、任務頁的步驟與標頭都一樣。手機用同一批元件，跟著改。

合併過的任務不給合併、不給退回、不給批註證據。合併的鈕本來只畫給開著的 PR，不用改。server 收到合併過任務的退回要求，拒絕並說明已經合併。

`failed` 時，任務頁輪到廠主的那一站是上線。工人失敗的重派鈕照現有的做法出現。

**畫面欄位的來源**

| 欄位 | 從哪來 |
|---|---|
| 「等上線」「上線中」「上線沒成功，看留言」 | `Place.ship`（B 加的） |
| 已等多久 | `Place.since` |
| 上線站的執行紀錄 | 既有的 `line.stations` |
| 失敗的原因 | 既有的 `Task.waiting_note` |
| 任務標題、編號、PR | 既有的 `Task` |
| 有沒有合併與退回 | `Place.ship` 有沒有值 |

### D. 合併那一刻不閃回看證據（Full Block）

**為什麼會閃。** PR 清單比合併佇列先讀。兩次讀之間合併完成的話，PR 還寫開著，佇列裡已經沒有它。任務就變回「看證據」。快取裡舊的開著版本蓋過已合併版本時也一樣。

**怎麼修。** 佇列經過本來就只讀這一種 PR：帶 `fac-evidence`、PR 開著、不在佇列裡。而且它讀在佇列之後。查詢多要一個 `mergedAt`。

| 型別 | 改什麼 |
|---|---|
| `QueueTrail`（`ok` 那一種） | 多可省略的 `merged_at: string` |
| `QueueInput` | 多可省略的 `merged: Map<number, string>`，PR 編號對合併時間 |

`toTask` 拿到配對的 PR 之後，編號在 `merged` 裡的，當成 `state: "merged"`、帶那個合併時間。後面全部照已合併算。

邊界條件：

- 不多打任何請求。查詢同一次多一個欄位。
- 經過讀失敗：照今天，PR 清單寫什麼就是什麼。
- 佇列是 `pending`、`unreadable`、`off`：不讀經過，照今天。
- `writer.ts` 不讀這一份。合併的寫入行為不變。

**背景通知。** 背景通知的輕量讀取不補讀已合併的 PR，合併過的任務看起來像沒有 PR。改成：開著、帶 `fac-evidence` 的任務，照樣補讀時間線提到的 PR。其他任務照舊不補。

## Data Models

不存任何東西。

| 型別 | 改什麼 |
|---|---|
| `Place` | 多可省略的 `ship` |
| `QueueTrail` | 多可省略的 `merged_at` |
| `QueueInput` | 多可省略的 `merged` |
| 預覽的變化檔 | 多 `merged_at`、`running_station`、`closed_at` |

## System Flows

```mermaid
stateDiagram-v2
  s1 --> s2
  s2 --> s3
  s2 --> s4
  s3 --> s4
  s4 --> s3
  s2 --> s5
  s3 --> s5
```

| 代號 | 是什麼 |
|---|---|
| s1 | 合併中 |
| s2 | 等上線 |
| s3 | 上線中 |
| s4 | 上線沒成功 |
| s5 | 任務關掉，消失 |

兩次重讀之間走得快的話，s1 可以直接到 s3 或 s5。

**多久一次 × 一次多貴。**

| 東西 | 多久一次 | 一次多貴 |
|---|---|---|
| 判「上線到哪」 | 每次組任務 | 只用手上的資料 |
| 佇列經過 | 跟今天一樣 | 同一個查詢多一個欄位 |
| 背景通知補讀 PR | 跟背景通知同步 | 每一筆已合併的任務，5 分鐘內最多 1 次 |

已合併的任務通常是個位數。上線站一做完任務就關掉。

## Testing Strategy

**A**

- 變化檔：三個新欄位各自生效。格式不對時整套演法當沒帶。
- 依序四段：清單裡的 #9840 依序是開著的 PR、已合併、上線站在跑、不在清單。

**B**

- 判三種：七個代號各一個。`evidence`、`held`、合併前的紀錄、沒有 `at` 都是 `waiting`。在跑蓋過失敗。
- `toTask`：框、狀態、起算時間、等廠主的項目。兩個 PR 照舊是異常。關卡自動與親自各一個。
- 筆數：待決定、分頁標題、通知、待派工、進行中。
- `fac-needs-decision` 換上去後，待裁決的來源是上線。
- 現有用 #804 與 `merged` 代號的測試跟著改。

**C**

- 電腦與手機各驗三種值的字。
- 合併過的任務沒有合併、退回、批註的鈕。server 拒絕退回。

**D**

- PR 清單寫開著、佇列沒有它、經過寫已合併：任務算等上線，沒有「看證據」。
- 經過讀失敗、佇列讀不到：跟今天一樣。
- **請求預算：** 一次重讀，佇列經過的次數跟今天一樣。背景通知在 5 分鐘內對同一個已合併的 PR 最多讀 1 次。超過就紅。

**驗證站的證據。** 電腦與 390 寬手機都要。

| Boundary | 情境 | 錄什麼 |
|---|---|---|
| A | 沒有可操作的新畫面 | 指向測試 |
| B | 合併之後：依序四段、上線沒成功 | 每一段「待決定任務」的筆數。#9840 的框 |
| C | 同上 | 每一段卡片與任務頁的字。合併過的沒有合併與退回 |
| D | 沒有可操作的畫面 | 指向測試。時間差預覽造不出來 |

## Integration & Migration Notes

- 上線順序 A → B → C，D 在 B 之後。
- 沒有資料要搬。
- 舊版前端快取沒有 `Place.ship`，當成沒有。重整就拿到新版。
- 改了 `specs/dispatch-stopped-merged/` 與 `specs/waiting-reason-line/` 合併之後那一段的行為。那兩份檔案不動。

## Open Questions / Risks

1. 佇列經過讀失敗，剛好又在合併那一刻：會閃一次「看證據」。下一次重讀就對。
2. 佇列整份讀不到時，本來就不寫「合併中」，改寫黃字提醒。這一筆不處理。
3. 重新整理時佇列還沒讀完（`specs/load-queue-late/`）：剛合併的那一筆可能短暫寫「確認是否在合併中」。讀完就對。
4. 派工新增一種「要廠主動手」的代號時，控制台不會認得，會寫「等上線」。新代號要補進那一張清單。
5. GitHub 的 PR 清單與佇列查詢都可能慢幾秒。經過讀到合併時間之前，畫面照舊寫「合併中」或清單上的樣子。

## Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4 | B |
| 1.5 | C |
| 1.6、1.7 | B |
| 2.1 | B |
| 2.2、2.3 | C |
| 2.4、2.5、2.6、2.7 | B |
| 2.8、2.9 | B |
| 2.10 | B、D |
| 3.1、3.2、3.4、3.5、3.6 | B |
| 3.3 | B、C |
| 4.1 | B |
| 4.2、4.3、4.4 | C |
| 5.1、5.2、5.3、5.4 | A |
| 6.1、6.2 | B |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2793 task-run-log-3 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2806 next-decision | 不是，只是改同一批檔案。它管送出之後的那一筆，這一份管合併之後的那一筆 | 不用等 |
| #2826 article-image-source | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2886 spec-branch-fast | 不是，只是改同一個檔案（`src/server/source/github.ts`）。它改找規格分支的查詢，這一份改佇列經過的查詢 | 不用等 |
| #2887 load-queue-late | 不是，只是改同一批檔案。它加佇列還沒定（`queue_check`、`pending`），這一份加合併之後到哪（`Place.ship`、`QueueInput.merged`） | 不用等 |
