# 設計文件 — dispatch-paused

## 1. Overview

控制台新增一條只讀的路由，從主機上的派工檔案讀出「派工現在有沒有暫停、為什麼、多久了、手上在跑哪幾筆」。首頁照它畫一條提示。任務頁照它改目前那一站的字。不寫 GitHub，不改派工。

## 2. Goals / Non-Goals

**做：**
- 一條 GET 路由與它的讀取邏輯
- 首頁與手機產線頁的暫停提示，跟額度橫幅合成一條
- 任務頁與手機任務頁的字
- 預覽造得出每一種情況

**不做：**
- 改 `.factory/dispatch.py`
- 寫進 GitHub
- 首頁卡片、其他頁、用量頁時間軸
- 通知與提示泡泡

## 3. Boundary Commitments

| Boundary | 做什麼 | 深度 |
|---|---|---|
| B1 派工暫停的讀取 | 讀檔、判斷、路由、預覽情境 | Full Block |
| B2 首頁的暫停提示 | 前端讀取、字、提示、合併額度橫幅 | Summary Only |
| B3 任務頁的暫停字 | 哪幾筆要改字、改哪裡 | Full Block |

## 4. Architecture

```mermaid
flowchart LR
  F[派工的三個檔案] --> S[控制台 server]
  S --> R[新路由]
  R --> H[前端讀取]
  H --> B[首頁提示]
  H --> T[任務頁]
```

| 圖上的框 | 內容 |
|---|---|
| 派工的三個檔案 | `.factory/dispatch-waiting.json`、`.factory/dispatch-running.json`、`.factory/dispatch-rounds.jsonl` |
| 新路由 | `GET /api/dispatch-halt` |
| 前端讀取 | 自己的計時器，每 10 秒一次 |

**為什麼不併進 `/api/poll`：** `/api/poll` 要讀 GitHub。GitHub 額度用完或讀不到時它會失敗，而那正是派工暫停的時候。這條路由只讀本機檔案。手機任務頁也沒有接 `/api/poll`。

**為什麼自己有計時器：** 版本與機器狀況跟著重讀的節拍走，節拍在 GitHub 讀不到時會停。提示不能跟著停。

## 5. File Structure Plan

| 檔案 | 新增或修改 | Boundary |
|---|---|---|
| `src/shared/dispatch-halt.ts` | 新增 | B1 |
| `src/server/local/dispatch-halt.ts` | 新增 | B1 |
| `src/server/routes/dispatch-halt.ts` | 新增 | B1 |
| `src/server/app.ts` | 修改 | B1 |
| `src/server/main.ts` | 修改 | B1 |
| `seed/dispatch-halt/` | 新增，一種情況一個檔 | B1 |
| `.factory/scenarios/3300-dispatch-halt.json` | 新增 | B1 |
| `src/web/halt/api.ts` | 新增 | B2 |
| `src/web/halt/useDispatchHalt.ts` | 新增 | B2 |
| `src/web/halt/DispatchHaltContext.ts` | 新增 | B2 |
| `src/web/halt/text.ts` | 新增 | B2 |
| `src/web/halt/HaltBanner.tsx` | 新增 | B2 |
| `src/web/halt/halt.module.css` | 新增 | B2 |
| `src/web/Home.tsx` | 修改 | B2 |
| `src/web/mobile/MobileBanners.tsx` | 修改 | B2 |
| `src/web/mobile/MobileLine.tsx` | 修改 | B2 |
| `src/web/App.tsx` | 修改 | B2、B3 |
| `src/web/ready/homeRegistry.test.tsx` | 修改 | B2 |
| `src/web/task/taskPage.budget.test.tsx` | 修改 | B2 |
| `src/web/halt/taskHalt.ts` | 新增 | B3 |
| `src/web/halt/TaskHaltContext.ts` | 新增 | B3 |
| `src/web/task/TaskPage.tsx` | 修改 | B3 |
| `src/web/mobile/MobileTask.tsx` | 修改 | B3 |
| `src/web/task/stations/WaitBody.tsx` | 修改 | B3 |

新增的檔案旁邊放測試。

## 6. Components & Interfaces

### B1 派工暫停的讀取（Full Block）

型別，放 `src/shared/dispatch-halt.ts`：

```ts
export type DispatchHalt =
  | { kind: "halted"; code: string; reason: string; since: string | null; running: number[] }
  | { kind: "silent"; last_at: string }
  | { kind: "unreadable" };
export interface DispatchHaltResponse { now: string; halt: DispatchHalt | null }
```

讀取，`readDispatchHalt({ files, nowMs, visible?, scenario? }): DispatchHalt | null`。依序判斷：

| 順序 | 條件 | 回什麼 |
|---|---|---|
| 1 | `dispatch-waiting.json` 不存在 | `null` |
| 2 | 不是 JSON、不是物件、`at` 缺或不是時間、`halt` 是字串與 `null` 以外的型別 | `unreadable` |
| 3 | `nowMs - at` 超過 5 分鐘 | `silent`，`last_at` 是 `at` |
| 4 | `halt` 缺、`null` 或空字串 | `null` |
| 5 | 其他 | `halted` |

`halted` 的欄位：

| 欄位 | 從哪裡來 |
|---|---|
| `code` | 等待檔的 `halt` |
| `reason` | 等待檔的 `halt_reason`，沒有就用 `code`。送出前過 `maskSecrets` |
| `since` | `dispatch-rounds.jsonl`，見下面 |
| `running` | `dispatch-running.json` 的每一個數字鍵，由小到大。不看 skill 名稱，外迴圈的任務也算。`visible` 有給就只留它裡面的。讀不到是空陣列 |

`since` 的算法：

1. 紀錄的最後一行的 `halt` 不是 `code`，回 `null`。
2. 從最後一行往回走。前一行的 `halt` 相同，而且兩行相隔不超過 `GAP_MS`（`src/shared/timeline.ts`，10 分鐘），就繼續。
3. 停下來那一行的 `at` 就是 `since`。

分段規則跟用量頁時間軸一樣。紀錄用 `src/server/local/timeline-rounds.ts` 的 `readDispatchRows` 讀，它只讀新增的位元組，不另寫讀法。等待檔用 `readJsonCached`。

路由 `GET /api/dispatch-halt`：`Cache-Control: no-store`，只有 GET，不碰 GitHub。`main.ts` 給三個檔案路徑。seed 模式讀 `seed/` 底下的同名檔案。

預覽參數，只有 seed 模式讀：

- `?seed-halt=<名稱>` 讀 `seed/dispatch-halt/<名稱>.json`。名稱只認小寫字母與連字號。
- 檔案內容是三個檔案的替身：`{ "waiting": <任意 JSON>, "rounds": [{ "at", "halt" }], "running": {…}, "recover_after": <數字，可省> }`。
- 有 `recover_after`，而請求的 `step` 大於它，當作沒有暫停。
- 沒帶參數照讀 `seed/` 的三個檔案。現有的 `seed/dispatch-waiting.json` 沒有暫停，所以預覽平常不出提示。

情況清單。`seed/now.txt` 是 `2026-12-04T12:00:00Z`：

| 名稱 | 造出什麼 |
|---|---|
| `code-changed` | 換成新版，23 分鐘，在跑 #9702 一筆 |
| `many` | 換成新版，在跑很多筆 |
| `no-running` | 換成新版，沒有任何編號 |
| `no-since` | 紀錄最後一行對不上，算不出時間 |
| `usage-limit`、`docker-down`、`github-quota`、`github-down`、`network-down`、`max-starts`、`github-app`、`off-default-branch` | 各一種原因 |
| `unknown-code` | 不認得的代號，原因很長 |
| `silent` | 最後一次紀錄在 20 分鐘前 |
| `silent-yesterday` | 最後一次紀錄在前一天 |
| `unreadable` | 等待檔的內容不是物件 |
| `recover` | 先暫停，第 4 次讀取起恢復 |

情境登記成 `.factory/scenarios/3300-dispatch-halt.json`，`tasks` 是 `"all"`。

### B2 首頁的暫停提示（Summary Only）

`useDispatchHalt` 掛在 `App`，結果放進 `DispatchHaltContext`。它有自己的計時器：掛上讀一次，之後每 10 秒一次，上一次結束才排下一次。分頁看不見時暫停，看得見時馬上讀。讀失敗保留上一次的結果。展示版不讀。seed 模式認 `seed-poll-ms`、`seed-halt`，帶 `seed-halt` 時另帶 `step`。第一次讀取結束後 `settled` 為真，首頁與產線頁登記 `halt` 這個就緒 key。

`text.ts` 把 `DispatchHalt` 轉成標題、顏色、首頁那一段、任務頁那一段。一段是文字與任務編號交錯的清單，元件把編號畫成連結。字照 requirements 的表。表上沒寫到的兩處：

| 情況 | 字 |
|---|---|
| 不認得的代號，任務頁 | `<派工寫的那一句>。恢復後會接著排這一筆。` |
| 換成新版而沒有編號，任務頁 | `派工換成新版，要先等手上的工人結束。恢復後會接著排這一筆。` |

`HaltBanner` 放在 `Home` 最上面。手機由 `MobileLine` 要求 `MobileBanners` 在最上面畫它，其他手機頁不畫。產線頁沒有任何任務時也畫。

畫面上的欄位：

| 欄位 | 從哪裡來 |
|---|---|
| 標題 | `text.ts`，照 `halt.kind` |
| 左邊顏色 | `text.ts`，照 `halt.code` 與 `halt.kind` |
| 原因 | `text.ts`；不認得的代號用 `halt.reason` |
| 任務編號與連結 | `halt.running`。電腦 `#/task/N`，手機 `#/m/task/N` |
| 停了多久 | 回應的 `now` 減 `halt.since` |
| 最後一次紀錄 | `halt.last_at`，跟回應的 `now` 不是同一天就加日期，照瀏覽器時區 |
| 剩幾次、重置時間、恢復時間 | 現有的 `Quota.remaining`、`Quota.reset_at` |
| 畫面停在哪個時間 | 現有的 `readAt` |

停了多久的寫法：不到 1 分鐘寫「不到 1 分鐘」；不到 60 分鐘寫「已 N 分鐘」；其他寫「已 H 小時 M 分鐘」，M 是 0 就省。`since` 是 `null` 不寫。

合併額度橫幅：只有 `halt.kind` 是 `halted`、`code` 是 `github-quota`、而且手上有 `Quota` 時，不畫 `QuotaBanner`，提示的原因換成：

| `Quota.state` | 原因 |
|---|---|
| `low` | GitHub 額度低於派工的門檻。剩 N 次，HH:MM 重置。 |
| `out` | GitHub 額度用完，畫面停在 HH:MM。HH:MM 恢復。沒有 `readAt` 就省掉「畫面停在」那一句 |

樣式寫在 `halt.module.css`，照原稿的 `css-new`。顏色用 Mantine 的變數，淺色與深色都成立。手機上標題與時間同一行，原因在下面用滿寬度。手機外殼把每一個 `a` 排成一整行，這裡要蓋掉，讓編號留在句子裡，點按範圍用 padding 撐大。

### B3 任務頁的暫停字（Full Block）

算一次，放 `src/web/halt/taskHalt.ts`。

**哪一筆要改字。** 全部成立才算：

| 條件 | 排掉誰 |
|---|---|
| 任務開著，`place.state` 是 `queued` | 進行中、等廠主、已關掉 |
| `waitingOn` 的結果是 `free` | 等別的任務、主任務等子任務、關係還沒讀到或讀不到 |
| `stoppedKind(task)` 是 `null` | 工人失敗那幾種 |
| 目前那一步的 `status` 是 `queued` | 其他畫面上不是待派工的 |

等上線的任務 `place.state` 是 `queued`，照這張表算待派工。

**改哪裡：**

| 位置 | `halted` | `silent`、`unreadable` |
|---|---|---|
| 左欄與手機步驟列的小字 | 「待派工」換成「派工暫停中」 | 照舊 |
| 手機頂端那一行 | 跟著步驟的小字 | 照舊 |
| 中間「待派工」那一步的內容 | 任務頁那一段 | 任務頁那一段 |

- `haltSteps(steps)`：回一份新的步驟清單。每一個 `status` 是 `queued`、key 不是 `subtasks` 的步驟，小字裡的「待派工」或「等上線」那一截換成「派工暫停中」。同一行的「第 N 輪」等其他截不動。
- 中間那一步的標題不改，跟原稿一樣。
- `TaskHaltContext` 給 `WaitBody` 要寫的那一段，不適用是 `null`。`WaitBody` 只在 `title` 是「待派工」而且沒有任務編號時用它，取代原本的短句。
- 中間段落裡的編號在手機連 `#/m/task/N`。
- `TaskPage` 與 `MobileTask` 各算一次，並登記 `halt` 就緒 key。抽屜裡的任務頁就是 `TaskPage`，不用另外接。

## 7. Data Models

只有 B1 的兩個型別。控制台不存任何狀態。

## 8. System Flows

```mermaid
sequenceDiagram
  participant W as 前端
  participant S as server
  participant F as 本機檔案
  W->>S: GET /api/dispatch-halt
  S->>F: 讀等待檔、在跑的清單、派工紀錄
  F-->>S: 內容
  S-->>W: now 與 halt
```

**成本：**

| 項目 | 數字 |
|---|---|
| 多久被叫一次 | 每一個看得見的分頁每 10 秒一次 |
| 一次讀什麼 | 兩個小 JSON 走快取；派工紀錄只讀新增的位元組，派工大約一分鐘寫一行 |
| 一次算什麼 | `since` 從尾端往回走，最多是保留 30 天的約 4 萬列，在記憶體裡 |
| GitHub 請求 | 0 |

## 9. Testing Strategy

| 測什麼 | 怎麼驗 |
|---|---|
| 判斷順序 | B1 表的每一列一個測試，加 5 分鐘的邊界 |
| `since` | 中斷超過 10 分鐘、原因換過、最後一行對不上 |
| seed 情況 | 每一個 `seed/dispatch-halt/` 的檔案都回得出預期的 `kind` |
| 只讀 | 路由只有 GET，GitHub 的假物件沒有被呼叫 |
| 字 | requirements 的表每一列一字不差 |
| 合併橫幅 | 四種組合：原因是或不是額度，有或沒有 `Quota` |
| 任務頁 | B3 的條件表每一列一個測試，加等上線 |
| 恢復 | 回應從有暫停變 `null`，提示與字不用重掛就消失 |
| 請求預算 | 假計時器走 60 秒，`/api/dispatch-halt` 不超過 7 次；分頁看不見時 0 次 |

畫面的樣子交給驗證站。

## 10. Integration & Migration Notes

順序是 B1、B2、B3。B1 合併後畫面沒有變化。沒有資料要搬。舊版的派工不寫 `halt`，控制台當作沒有暫停。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3081 | 不是，只是改同一個檔案（`app.ts`、`main.ts`、`App.tsx`）。它掛外迴圈的路由與頁面 | 不用等 |
| #3082 | 不是，只是改同一個檔案（`app.ts`、`main.ts`、`App.tsx`）。它掛升級差異的路由與頁面 | 不用等 |
| #3255 | 不是，只是改同一個檔案（`app.ts`、`main.ts`）。它給用量路由機器紀錄的路徑 | 不用等 |
| #3272 | 不是，只是改同一個檔案（`app.ts`、`main.ts`）。它掛機器位址的介面 | 不用等 |

## 11. Open Questions / Risks

| 風險 | 影響 |
|---|---|
| 派工某一次重排超過 5 分鐘沒寫紀錄，例如重建工人映像 | 首頁寫「不知道派工的狀態」。需求定的是 5 分鐘，不另外處理 |
| 點名跑一站時派工不寫紀錄 | 同上。需求已寫明 |
| 點名超過 10 分鐘之後原因沒變 | 「停了多久」從頭算 |

沒有要廠主回答的。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 | B1、B2 |
| 1.2 | B2 |
| 1.3 | B2 |
| 1.4 | B1、B2 |
| 1.5 | B2 |
| 1.6 | B1 |
| 1.7 | B1、B2 |
| 1.8 | B2（不改卡片） |
| 2.1 | B2 |
| 2.2 | B2 |
| 2.3 | B1、B2 |
| 3.1 | B3 |
| 3.2 | B3 |
| 3.3 | B3 |
| 3.4 | B3 |
| 3.5 | B3 |
| 3.6 | B3 |
| 3.7 | B3 |
| 4.1 | B1、B2 |
| 4.2 | B1 |
| 4.3 | B3 |
| 4.4 | B2 |
| 4.5 | B1 |
| 4.6 | B1、B2 |
| 4.7 | B3 |
| 5.1 | B2 |
| 5.2 | B3 |
| 6.1 | B2 |
| 6.2 | B2 |
| 6.3 | B2 |
| 6.4 | B2 |
| 7.1 | B2、B3 |
| 7.2 | B3 |
| 7.3 | B2 |
| 7.4 | B2、B3 |
| 7.5 | B2 |
| 8.1 | B1 |
