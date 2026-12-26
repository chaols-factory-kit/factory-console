# 設計文件 — load-queue-late

## Overview

打開控制台時，「看得到畫面」不再等合併佇列讀完。合併佇列改在進去之後讀。還沒讀到之前，停在驗證關卡、有開著的 PR 的任務帶一個新欄位，寫「還沒定」。畫面照這個欄位標「確認是否在合併中」、不計數、鎖住按鈕。讀完就把欄位拿掉。讀失敗就改寫成「讀不到」和原因。

## Goals / Non-Goals

**Goals**

- 畫面比合併佇列先出現。載入畫面與本機紀錄看得到佇列讀了多久。
- 佇列沒定之前，廠主不會把在排隊的任務當成待決定，也按不了合併與退回。
- 佇列讀失敗，廠主照樣進得去，看得到原因。

**Non-Goals**

跟 requirements 的「本次範圍不包含」相同。另外兩件：

- 不清掉沒有掛在畫面上的舊元件，例如 `StepBack`、`StationPanel`。
- 不改分頁標題現在把「合併中」任務算進去的方式。見 Open Questions 第 3 條。

**待廠主答的那一題。** requirements 第 7 條第 2 款問「退回」要不要一起鎖。廠主核准了 requirements，照建議：「退回」一起鎖。

## Boundary Commitments

| Boundary | 名稱 | 做什麼 | 深度 |
|---|---|---|---|
| A | 關卡按鈕與任務頁認得佇列沒定 | 任務多一個欄位。合併、退回、「現在誰在動」照它畫 | Full Block |
| B | 佇列改在進去之後讀 | server 不再等佇列。載入畫面、橫幅、首頁提示 | Full Block |
| C | 沒定的任務怎麼算、怎麼排 | 不計數、不是下一筆、排在段尾、帶標記、不重複通知 | Summary Only |

順序是 A → B → C。

- A 先做。這時 server 還在等佇列，只有「讀不到」那一種會出現。「還沒讀到」由測試守。
- B 打開「不等佇列」。按鈕在 A 已經會鎖，所以 B 上線到 C 上線之間按不錯。
- A 合併之後、B 之前，畫面行為只在佇列讀不到時改變。
- B 合併之後、C 之前，沒定的任務會暫時照「親自決定」計數。佇列讀完就對了。

## Architecture

```mermaid
flowchart LR
  G[G] --> R[R]
  R --> S[S]
  S --> C[C]
  R --> P[P]
  P --> C
  C --> V[V]
```

| 代號 | 是什麼 | 這次改什麼 |
|---|---|---|
| G | GitHub 的合併佇列 | 不改。讀法與次數都不變 |
| R | 組任務：`toTask` | 依佇列狀態寫 `queue_check` |
| S | 載入串流：`/api/load` | ready 不等佇列。佇列讀完補送 |
| P | 重讀：`/api/poll` | 讀不到時多回一個缺口 |
| C | 前端的載入與重讀狀態 | 多一行「合併佇列」。缺口認得它 |
| V | 畫面 | 標記、按鈕、計數、提示 |

`/api/tasks/:number` 走同一個 `toTask`，它自己讀佇列，所以只會是「讀不到」或沒有欄位。

架構規則沒有變。前端不多拿任何憑證。寫入路徑不改。

## File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/shared/model.ts` | A：`Task.queue_check`。B：`LoadKey` 加 `queue` | A、B |
| `src/shared/handling.ts` | A：`isQueueChecking`。C：排序與計數 | A、C |
| `src/server/routes/read.ts` | `toTask` 寫 `queue_check` | A |
| `src/server/line/queue.ts` | `QueueInput.state` 認得 `pending` | A |
| `src/server/line/pull.ts` | `queueOf` 接受 `pending` | A |
| `src/web/actions/Merge.tsx` | 鎖住或提示 | A |
| `src/web/actions/queuedLocal.ts` | 剛送進佇列的任務拿掉 `queue_check` | A |
| `src/web/task/ActionDock.tsx` | 按鈕列上方的一行，傳 `blocked` | A |
| `src/web/task/ReturnBar.tsx` | 新的 `blocked` | A |
| `src/web/mobile/MobileVerify.tsx` | 鎖住、提示、「現在誰在動」 | A |
| `src/web/task/stations/Verify.tsx` | 「現在誰在動」 | A |
| `src/web/detail/QueueCheckMoving.tsx` | 新檔。只在有 `queue_check` 時畫「現在誰在動」 | A |
| `src/web/poll/usePoll.ts` | A：`seed-fail=queue` 帶給重讀。B：缺口認得 `queue` | A、B |
| `src/web/styles.css` | A：按鈕旁那一行。B：首頁提示。C：標記 | A、B、C |
| `src/server/routes/load.ts` | 不等佇列、串流順序、用時紀錄、放慢參數 | B |
| `src/server/poll/light-read.ts` | 佇列讀不到時回缺口 | B |
| `src/server/routes/poll.ts` | 只有佇列缺口時照樣餵快取 | B |
| `src/web/load/useLoad.ts` | 多一行、放慢參數、斷線時的退路 | B |
| `src/web/load/Details.tsx` | 名稱、副標、失敗時自動展開 | B |
| `src/web/load/gaps.ts` | 缺口類別「合併佇列」 | B |
| `src/web/load/QueuePendingBanner.tsx` | 新檔。首頁那一條提示 | B |
| `src/web/Home.tsx` | 放提示 | B |
| `src/web/mobile/MobileBanners.tsx` | 放提示 | B |
| `src/web/App.tsx` | B：算 `queuePending`。C：數字、落點、通知用哪一份任務 | B、C |
| `.factory/contract.json` | `preview.scenarios` 加「合併佇列：還沒讀到」 | B |
| `src/web/state/QueueCheckChip.tsx` | 新檔。「確認是否在合併中」標記 | C |
| `src/shared/nextDecision.ts` | 略過沒定的 | C |
| `src/web/decide/queue.ts` | 前後一筆略過沒定的 | C |
| `src/web/standing/WaitingList.tsx` | 標記、不計數 | C |
| `src/web/standing/cells.ts` | 待決定卡不計數、大卡不寫「決定」 | C |
| `src/web/standing/StatusCard.tsx` | 列上的標記 | C |
| `src/web/map/MapCard.tsx` | 卡片標記 | C |
| `src/web/map/PipelineMap.tsx` | 「N 筆等你」不算 | C |
| `src/web/mobile/MobileHome.tsx` | 標記、不計數 | C |
| `src/web/notify/useGateWatch.ts` | 數字不算，但記住這筆 | C |

每個 Boundary 的測試檔跟著改，放在原檔旁邊。

## Components & Interfaces

### A. 關卡按鈕與任務頁認得佇列沒定（Full Block）

**新欄位。** `Task.queue_check`，可省略。兩種值：

| 值 | 意思 |
|---|---|
| `{ status: "pending" }` | 還沒讀到 |
| `{ status: "unreadable"; reason: string }` | 讀失敗，附原因 |
| 沒有這個欄位 | 讀到了，或跟這一筆無關 |

**誰寫。** `toTask`，三個條件都成立才寫：

1. 佇列狀態是 `pending` 或 `unreadable`。
2. 任務在「驗證關卡」那一框。
3. 任務有開著的 PR。

沒有合併佇列（`off`）算讀到，不寫。reader 沒有讀佇列的能力時，也不寫。

**`pending` 放在哪。** 只加在 `QueueInput.state`。`QueueState` 本身不加。`writer.ts` 把「不是 ok 也不是 unreadable」當成可以直接合併，加進去會改到寫入的行為。`pending` 時 `queueOf` 跟讀不到一樣，PR 上沒有 `queue`。

**判斷函式。** `isQueueChecking(task)`：`queue_check.status` 是 `pending`。只有這一種影響計數。`unreadable` 照原本算。

**按鈕。**

| 狀態 | 合併 | 退回 | 旁邊那一行 |
|---|---|---|---|
| `pending` | 畫出來，不能按 | 不能按 | 「合併佇列還在讀，讀完才能按」，兩顆共用一行 |
| `unreadable` | 照原條件 | 照原條件 | 黃色：「合併佇列沒讀到，可能已經在排隊」 |
| 沒有 | 照原條件 | 照原條件 | 沒有 |

邊界條件：

- 合併原本就有擋住的理由時，照原本不畫合併。「退回」在 `pending` 時照樣不能按。
- 寫過批註時，「退回」的表單會自己打開。`ReturnBar` 的 `blocked` 要同時鎖住第一顆按鈕與表單的送出。現有的 `locked` 只鎖第一顆，不夠用。
- 手機的 `MobileStepBack` 用現有的 `disabled`。
- 手機的合併確認框開著時，狀態變成 `pending`，確認那一顆也不能按。
- `applyQueuedLocal` 加上 `queue` 時，同時拿掉 `queue_check`。

**「現在誰在動」。** 它的舊元件現在沒有掛在任何畫面上。新的小元件只在有 `queue_check` 時出現：

- `pending`：標題「現在誰在動」，一行「確認是否在合併中」。不寫「待決定」。
- `unreadable`：沿用 `MovingNowView` 的「讀不到：原因」。
- 沒有欄位：不畫，跟今天一樣。

放在 `Verify.tsx`，電腦的任務頁與手機的任務頁都走它。另外放在 `MobileVerify.tsx`。

**預覽。** 重讀今天只帶 `seed-fail` 的 `specs`、`traces`。要多帶 `queue`，不然第一次重讀就把「讀不到」蓋掉。

**畫面欄位的來源**

| 欄位 | 從哪來 |
|---|---|
| 按鈕能不能按 | 新欄位 `Task.queue_check.status` |
| 旁邊那一行的字 | 依 `status` 寫死在畫面 |
| 「現在誰在動」的原因 | 新欄位 `Task.queue_check.reason` |

### B. 佇列改在進去之後讀（Full Block）

**載入串流的順序。**

- ready 只等設定、任務、PR、走過的路。
- ready 要組任務時，佇列已經讀完就用結果，還沒就用 `pending`。
- 所有組任務的工作排成一條。一次只跑一個，開始跑的時候才讀當下的規格、動作紀錄、佇列。後送的清單不會比先送的舊。
- 佇列事件用既有的 `stage`、`done`、`fail`，`key` 是 `queue`。開始讀時送 `stage`。
- 佇列讀完時，上一份清單沒帶到結果，就先送 `tasks`，再送 `done` 或 `fail`。
- 上一份清單已經帶到結果，只送 `done` 或 `fail`。
- `done` 的數量是佇列裡的 PR 數。沒有合併佇列是 0。
- 串流要等佇列那一份送完才關。
- 組任務丟例外時，照現有做法把 `tasks` 標失敗。

**用時紀錄。** ready 組好、佇列也讀完之後寫一次。欄位不變：`queue_ms` 與 `assemble_ms`。

**前端。**

- `LOAD_KEYS` 改成：設定、任務、PR、走過的路、合併佇列、規格、動作紀錄、關係。「合併佇列」因此排在「進去之後再讀」那一組，走過的路之後、規格之前。走過的路在清單裡往前移一格。
- 名稱「合併佇列」，副標「預設分支上排隊中的 PR」。不在 `BLOCKING`，所以不進百分比，也自動帶「不擋進入」。
- 這一行失敗時自動展開詳情。
- 退路：ready 之後串流斷了，而佇列那一行沒結束；或 `tasks` 在 ready 之後失敗。這兩種把手上清單的 `pending` 改成 `unreadable`，原因用斷掉的原因。不然沒有重讀的手機頁會一直鎖著。

**缺口橫幅。** 缺口類別加 `queue`，名稱「合併佇列」，影響寫「卡片可能少標『合併中』」。載入時照佇列那一行。重讀時照 `/api/poll` 的 `gaps`。`usePoll` 要認得這個值，不然整個回應會被當成讀不懂。只有佇列缺口時，`poll.ts` 照樣把任務餵給快取。

**首頁提示。** `queuePending` 成立的條件：還沒有任何一次重讀成功，而且佇列那一行是 `wait` 或 `run`。成立時畫「合併佇列還在讀。讀完之前，卡片先不標『合併中』，停在驗證關卡的先標『確認是否在合併中』。」沒有任何沒定的任務時也畫。電腦放在 `Home.tsx` 的缺口橫幅旁。手機放在 `MobileBanners`。

**預覽怎麼造「還沒讀到」。** 只有 seed 模式認得 `?seed-queue-slow=<毫秒>`，上限 60000。它只放慢 `/api/load` 的佇列讀取。`loadUrl` 要把它帶過去。同一筆登記進 `.factory/contract.json` 的 `preview.scenarios`：

| 欄位 | 值 |
|---|---|
| `name` | 合併佇列：還沒讀到 |
| `how` | seed 模式，網址在 `#` 前面加 `?seed-queue-slow=30000&seed-poll-ms=60000`。開首頁，再點進 #9132 的驗證站 |
| `from` | `specs/load-queue-late/` |

**預覽怎麼停在載入畫面。** 合約宣告有「整座工廠讀得慢」，參數是 `seed-load-slow`。查過：`loadUrl` 沒有把它帶給 `/api/load`，載入畫面慢不下來。B 讓 `loadUrl` 帶它。錄載入那一行時用 `?seed-load-slow=3000`。

**畫面欄位的來源**

| 欄位 | 從哪來 |
|---|---|
| 載入那一行的名稱與副標 | `Details.tsx` 的 `TEXT`，新增 `queue` |
| 狀態、數量、秒數 | 既有的 `LoadLine`：`state`、`total`、`runAt`、`endAt` |
| 失敗原因 | 既有的 `LoadLine.reason` |
| 橫幅的類別、原因、影響 | 既有的 `LoadGap`，`key` 多一個 `queue` |
| 首頁提示要不要畫 | `LoadLine.state` 與既有的 `poll.polled` |
| 「合併中」 | 既有的 `PullRequest.queue` |

### C. 沒定的任務怎麼算、怎麼排（Summary Only）

所有地方都用 A 的 `isQueueChecking`。

- **不計數：** 親自決定與自動決定的數字、待決定卡、手機導覽的數字、分頁標題、產線的「N 筆等你」。
- **不是下一筆：** 送出後的下一筆列、任務頁的前後一筆。目前這一筆自己沒定時，不畫前後一筆。
- **位置：** 照原本分到哪一段，排在那一段最後。照樣點得進去。只有這種任務時也要列，不寫「沒有任務待決定」。
- **標記：** 任務卡、待決定列表、待決定卡的列、手機首頁，都帶「確認是否在合併中」。大卡不寫「決定」。
- **手機落點：** 有沒定的任務就停在待決定頁，導覽那一格不變灰。
- **通知：** 這筆照樣記成看過，只是不算數字。讀完回到原本的段落，不當新的通知。
- **手機其他頁：** `queuePending` 時，通知與數字改用載入的那一份任務。另一份清單不知道佇列還沒定。

**畫面欄位的來源**

| 欄位 | 從哪來 |
|---|---|
| 「確認是否在合併中」 | `Task.queue_check`（A 加的） |
| 各處的數字 | 既有的 `countByHandling`、`pendingByHandling`，多略過沒定的 |

## Data Models

不存任何東西。控制台沒有自己的狀態。

| 型別 | 改什麼 |
|---|---|
| `Task` | 多 `queue_check`，可省略 |
| `LoadKey` | 多 `queue` |
| `PollResponse.gaps` 的 `key` | 多 `queue` |
| `QueueInput.state` | 多 `pending` |
| `QueueState` | 不改 |

## System Flows

```mermaid
sequenceDiagram
  participant B as B
  participant S as S
  participant G as G
  B->>S: 1
  S->>G: 2
  S-->>B: 3
  G-->>S: 4
  S-->>B: 5
  B->>S: 6
```

| 代號 | 是什麼 |
|---|---|
| B | 瀏覽器 |
| S | 控制台的 server |
| G | GitHub |
| 1 | 要載入 |
| 2 | 讀任務與 PR，接著讀佇列與走過的路 |
| 3 | ready。佇列沒回來就帶 `pending` |
| 4 | 佇列回來，成功或失敗 |
| 5 | `tasks`，再來 `queue` 的 `done` 或 `fail` |
| 6 | 之後每 10 秒重讀，跟今天一樣 |

重讀成功之後，畫面用重讀的清單。重讀裡沒有 `pending`。之後哪一次重讀讀到佇列，讀不到的那幾行就自己消失。

**多久一次 × 一次多貴。**

| 東西 | 多久一次 | 一次多貴 |
|---|---|---|
| 佇列讀取 | 每次載入一次 | 跟今天一樣，只是不擋 ready |
| 佇列讀完後再組一次任務 | 每次載入最多一次 | 只用手上的資料算，不打 GitHub |
| `/api/poll` | 每 10 秒 | 跟今天一樣 |

## Testing Strategy

**A**

- `toTask`：`pending`、`unreadable`、讀到、沒有合併佇列、不在驗證關卡、沒有開著的 PR，各一個。
- 按鈕：三種狀態在電腦與手機各驗。寫了批註、表單開著時，`pending` 送不出去。
- 「現在誰在動」：`pending` 不含「待決定」。`unreadable` 寫出原因。沒有欄位不畫。重讀讀到之後，那幾行消失。

**B**

- 佇列卡住不回時，ready 照樣送出。
- 佇列先回、後回、比規格慢、比規格快，最後一份清單都同時帶規格、紀錄、佇列。
- 佇列失敗仍進得去。缺口橫幅的類別數對。
- 載入那一行的位置、「不擋進入」、百分比不含它。
- 串流中斷時，`pending` 改成 `unreadable`。
- `seed-fail` 兩邊清單一致的現有測試照樣綠。
- **請求預算：** 一次 `/api/load`，讀合併佇列剛好 1 次。超過就紅。

**C**

- 每一個計數與清單位置各一個。混著親自決定與沒定的任務。
- 只有沒定的任務時，清單不寫「沒有任務待決定」，手機停在待決定頁。
- `pending` 變回正常時，不送新的通知。

現有測試裡，假設 ready 已經帶佇列結果的、寫死 `LOAD_KEYS` 順序或缺口類別的，跟著改。

**驗證站的證據。** 電腦與手機都要。

| Boundary | 情境 | 錄什麼 |
|---|---|---|
| A | 合併佇列：讀不到 | #9132 的合併能按，旁邊有黃色那一行。「現在誰在動」寫得出讀不到的原因 |
| B | 合併佇列：還沒讀到 | 首頁提示、#9132 的兩顆按鈕不能按。30 秒後提示消失、按鈕恢復 |
| B | 整座工廠讀得慢 | 載入畫面「合併佇列」那一行的位置、標籤、完成後的數量與秒數 |
| B | 合併佇列：在佇列裡 | 任務 #108（PR #202）讀完標「合併中」 |
| B | 合併佇列：讀不到，加 `seed-load-slow=3000` | 載入那一行紅色、詳情展開。進去後的缺口橫幅 |
| C | 合併佇列：還沒讀到 | 卡片與清單帶標記、數字不含它。30 秒後數字回來 |

## Integration & Migration Notes

- 上線順序 A → B → C，理由見 Boundary Commitments。
- 沒有資料要搬。
- 展示版的快照讀 `/api/load` 與 `/api/poll`。ready 帶 `pending`、後面跟 `tasks` 事件，它照樣拼得出來。B 要跑一次它的測試。
- 瀏覽器裡開著舊版前端時，重整才拿到新版。跟今天一樣。

## Open Questions / Risks

1. 「現在誰在動」現在沒有掛在任何畫面上，requirements 當它在。照 requirements 第 7 條第 4 款與第 8 條第 4 款，只在佇列沒定或讀不到時畫出來。要整個掛回去是另一筆任務。
2. 佇列還沒讀完時直接開任務網址：單筆讀取先回來，按鈕能按。載入清單一到就變成不能按，讀完又能按。時間是佇列的讀取秒數。不另外處理。
3. 分頁標題今天把「合併中」的任務也算進去。這次不改。所以讀完之後，排隊中的任務會回到標題的數字裡。requirements 第 6 條第 7 款寫「其他回到原本的段落與計數」，排隊中的照今天的算法。
4. `LOAD_KEYS` 順序一動，載入畫面「現在在讀什麼」那一行的先後跟著動：走過的路會排在規格之前。
5. `loadUrl` 帶上 `seed-load-slow` 之後，「整座工廠讀得慢」那一條情境才真的會慢。只影響預覽。

## Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3 | B |
| 2.1、2.2、2.3、2.4、2.5 | B |
| 3.1、3.2、3.3、3.4、3.5、3.6 | B |
| 4.1、4.2、4.3、4.4 | B |
| 5.1 | A、B、C |
| 5.2 | B |
| 5.3 | C |
| 6.1、6.2、6.3、6.4、6.5、6.6、6.7、6.8 | C |
| 7.1、7.2、7.3、7.4 | A |
| 8.1、8.3、8.4、8.5 | A |
| 8.2 | C |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2793 task-run-log-3 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2806 next-decision | 不是，只是改同一批檔案。它管送出之後的那一筆，這一份管佇列還沒定的那一筆 | 不用等。`pickNext` 已經在 code 裡，直接在它上面改 |
| #2826 article-image-source | 不是，只是改同一個檔案（`src/web/App.tsx`、`.factory/contract.json`） | 不用等 |
| #2877 browser-tab-product | 不是，只是改同一個檔案（`src/web/App.tsx`）。它改標題的名稱，這一份改數字 | 不用等 |
