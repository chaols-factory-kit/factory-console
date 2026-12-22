# 設計文件 — station-run-keep

來源任務：#2328。需求見 `requirements.md`（已核准，第二輪補了 Requirement 2 第 9 條）。畫面見 `ui/kept-runs.html`。

## 1. Overview

每一站的中欄，在那一站原本內容的下面多一塊「這一站跑過的輪」。一輪一行，預設縮起來，點了展開，展開的內容就是右欄點那一輪打開的那一個元件。

- 清單來自右欄已經讀到的 `RunShare.list`（`GET runs` 只打一次），一行的「跑多久」用現成的 `runRows` 合併，**不新增請求、不新增路由**。
- 展開才掛載 `useRunRecord`，每展開一輪讀一次。
- 實作、審查、驗證沒有別的內容時，最新一輪預設展開（Requirement 2 第 9 條）。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 六站中欄一塊：每輪一行、點了展開 | 正在跑的那一輪（#2327、#2406、#2288、#2287） |
| 重用右欄一輪的內容元件 | 右欄的清單與右欄拿掉一區（#1748、#2379） |
| 預覽的初始資料、區塊說明 | 記住展開狀態、手機版、改輪詢頻率 |

## 3. Boundary Commitments

三塊，順序 A → B → C。

| # | Boundary | 一句話 | 有畫面 |
|---|---|---|---|
| A | 資料與可重用的展開內容 | 一站的已完成輪的純函式、把 `RunView` 裡讀一輪的內容元件匯出、預覽資料檢查、區塊說明 | 否 |
| B | 六站中欄的「跑過的輪」 | `KeptRuns` 元件接進六站，縮起來／展開／各種缺資料的字 | 是 |
| C | 三站沒有別的內容時預設打開最新一輪 | Requirement 2 第 9 條 | 是 |

## 4. Architecture

```mermaid
flowchart TB
  TP[TaskPage] --> IR[InfoRail 右欄]
  IR --> RR[RunRail]
  RR --> SH[RunShare list 與 live]
  TP --> B[stations/Body]
  SH --> B
  B --> KR[KeptRuns]
  KR --> KF[keptRows 純函式]
  KF --> RW[runRows 既有]
  KR --> RB[RunRecordBody 展開內容]
  RB --> UR[useRunRecord 展開才讀]
```

| 元件 | 說明 |
|---|---|
| `RunShare` | 既有。`TaskPage` 已經把它傳給 `Body`（`Triage`、`Spec` 在用）。三站與上線站目前沒有接，這一筆把它傳進 `KeptRuns` |
| `keptRows` | 新。純函式：`RunRow[]` 濾成這一站、去掉正在跑的那一輪 |
| `RunRecordBody` | 既有 `RunView.tsx` 裡的 `Record`，改成匯出並改名。右欄點一輪與這一塊都用它，兩處不會對不上 |
| `KeptRuns` | 新。一塊的外框、每一行的按鈕、展開狀態 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/kept-runs.ts` | 新增。`keptRows` | A |
| `src/shared/kept-runs.test.ts` | 新增 | A |
| `src/web/task/run/RunView.tsx` | 改：`Record` 匯出為 `RunRecordBody`，行為不變 | A |
| `scripts/seed-verify.mjs` | 改：檢查預覽資料涵蓋一站一輪、三輪含失敗、超過 10 輪、沒存、沒跑過。**資料夠就只加檢查，不補資料** | A |
| `CONTEXT.md` | 改：加這一塊的區塊說明 | A |
| `src/web/task/run/KeptRuns.tsx` | 新增 | B |
| `src/web/task/run/KeptRuns.test.tsx` | 新增 | B |
| `src/web/task/run/keptRuns.budget.test.tsx` | 新增。請求預算 | B |
| `src/web/task/stations/Body.tsx` | 改：六站各在原本內容與 `DecidedBlock` 後面放 `KeptRuns`，操作用的 `dock` 之前 | B |
| `src/web/task/TaskPage.tsx` | 改：`Panel` 把 `share` 傳給 `Body` 全部的站 | B |
| `src/web/styles` 裡任務頁用的樣式檔 | 改：一行、展開區的樣式，子任務先查實際檔名 | B |
| `.factory/contract.json` | 改：只在換了新 class 時補 `allowance`（見 6.3） | B |
| `src/web/task/run/KeptRuns.tsx` | 改：加預設展開 | C |
| `src/web/task/stations/Body.tsx` | 改：三站傳 `openLatest` | C |

## 6. Components & Interfaces

### 6.1 `keptRows`（Full Block）

```
function keptRows(rows: RunRow[], station: StationKey): RunRow[]
```

| 規則 | 對到 |
|---|---|
| 輸入已經是新的在上（`runRows` 的輸出）。保持順序 | Req 1.3 |
| 只留 `keyOfStation(row.station) === station` 的列 | Req 1.1 |
| 去掉「最新一輪（整筆任務裡 `rows[0]`）而且 `result === null`」，判法與右欄 `runningN` 一樣。其他 `result === null` 的舊輪留著，一行寫「還沒有結果」 | Req 1.7 |
| 空陣列是合法結果，由元件寫「這一站還沒有跑過」 | Req 1.5 |
| 不截斷、不分頁 | Req 3.5 |

一行讀的欄位，全部來自 `RunRow`：

| 畫面欄位 | 來源 |
|---|---|
| 輪數 | `RunRow.n` |
| 結果 | `RunRow.result`。文字沿用右欄 `resultText` 的三種加「還沒有結果」，抽成共用或複製同樣的字，子任務擇一，要字相同 |
| 跑多久 | `formatSpan(RunRow.duration_ms)`，`null` 顯示「沒有」（既有行為，Req 1.6） |
| 開始時間 | `formatTime(RunRow.started_at)`，`null` 顯示「沒有」 |
| 沒存／讀不到 | `RunRow.log`，展開前一行不寫，展開後由 `RunRecordBody` 寫（Req 1.8） |

### 6.2 `KeptRuns`（Full Block）

```
function KeptRuns(props: {
  task: Task; station: StationKey; share: RunShare | null;
  openLatest?: boolean;          // C 才有
}): ReactNode
```

| 狀態 | 畫面 | 對到 |
|---|---|---|
| `share === null` 或 `list.phase === "loading"` | 「讀取中」 | Req 4.1 |
| `list.phase === "failed"` 或 `result.status === "unreadable"` | 寫讀取失敗與原因，不寫「還沒有跑過」 | Req 4.2 |
| 讀到、`keptRows` 為空 | 「這一站還沒有跑過」 | Req 1.5 |
| 讀到、有列 | 每列一顆 `<button aria-expanded>`；展開時下面掛 `RunRecordBody` | Req 1.1、2.2、2.3、2.5 |

- 展開狀態是元件自己的 `Set<number>`（輪數），一次作用在一輪，沒有全部展開。
- `key` 帶任務編號與站，換任務或換站時元件整個卸載重掛，展開回到縮起來（Req 2.6）。
- 清單重讀多一輪：`Set` 不動、依輪數對，已展開的不收（Req 2.7）。
- 讀取元件的失敗（`RunRecordBody` 的 `failed`）原本就寫「讀取失敗：原因」，沿用（Req 2.8）。
- 這一塊讀不到不丟例外、不影響同一站的其他內容：它只回傳自己的狀態字（Req 4.3）。
- 沒有任何會啟動、停止、重起、刪除的按鈕；按鈕只切本地狀態，不呼叫 `fetch`、不寫 GitHub 事件（Req 5.1、5.2）。
- 紀錄當純文字：`RunRecordBody` 既有，沿用（Req 5.3、5.4、5.5）。

放的位置：`Body` 裡每一站，在那一站原本的內容與 `DecidedBlock` 之後、`dock` 之前。`byChildren` 的父任務分支不放（沒有工人跑那一站）。

### 6.3 預覽與證據比對（Summary Only）

預覽初始資料已經涵蓋：#116 一站一輪、#112 實作三輪含失敗與另一站、#121 實作超過 10 輪、#113 沒存、其他任務沒有輪。這一筆只在 `scripts/seed-verify.mjs` 加檢查，不改資料。一行的開始時間與跑多久用既有的 `.run-started`、`.run-span`，已在 `allowance`，不用補；新的元素若用別的 class 再補一條。

## 7. Data Models

沒有新資料。`RunRow` 不變。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant K as KeptRuns
  participant S as RunShare
  participant R as RunRecordBody
  U->>K: 打開任務頁
  K->>S: 讀已有的 list
  K-->>U: 每輪一行 縮起來
  U->>K: 點一行
  K->>R: 掛載
  R-->>U: 讀一次 然後顯示
  U->>K: 再點
  K-->>U: 卸載 收起
```

**多久被叫一次 × 一次多貴（4.6）：**

| | 多久一次 | 一次做多少事 |
|---|---|---|
| `keptRows` | 每次 `share` 更新，右欄每 5 秒最多一次，且只在有正在跑的輪時才更新 | 對記憶體裡的陣列走一遍，不發請求 |
| `RunRecordBody` | 只在廠主展開一輪時掛載一次 | 一次 `GET runs/:n/record`；收起就卸載，再展開再讀一次 |

沒展開任何一輪時，新增的請求數是 0。

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `kept-runs.test.ts` | 只留這一站、順序、去掉最新一輪還沒結果的那一筆、舊的沒結果留著、空陣列、很多輪不截斷 |
| `KeptRuns.test.tsx` | 縮起來一行有輪、結果、跑多久、開始時間；`aria-expanded` 切換；點開掛載、再點收起；清單多一輪時已展開的不變；換任務回到縮起來；沒存的輪展開寫「這一輪沒有存執行紀錄」；讀取中、讀取失敗不寫成沒跑過；跑多久讀不到寫「沒有」 |
| **請求預算** `keptRuns.budget.test.tsx` | 掛載有 14 輪的任務頁、不展開：`GET runs/:n/record` 為 0 次、`GET runs` 恰 1 次；展開兩輪：record 恰 2 次；假時鐘走 60 秒，總請求不超過右欄原本的上限。超過就紅，跑在 `npm test` |
| 既有 `RunView.test.tsx` | 匯出改名後仍綠 |
| 驗證站證據 | 打開 #112、#121、#116、#113、一個沒跑過的站，各錄縮起來與展開一次 |

## 10. Integration & Migration Notes

順序 A → B → C。A、B 不依賴別的規格。C 依賴 #2406 的「這一站沒有任何內容可畫」判斷（見第 13 節）。B 合併後三站已經有這一塊，只是都縮起來。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| #2379 拿掉右欄「執行紀錄」一區 | `share` 現在由右欄的 `RunRail` 讀。#2379 只拿掉右欄的畫面，讀取（`useRunList`、`onShare`）要留著，否則這一塊沒有資料。#2379 的 design 還沒寫，**在這一筆 B 的子任務內文寫明**，並在 #2379 留言（見任務留言） |
| 跑完的輪的跑多久 | 靠 `runRows` 把清單與 `trace.rounds` 配對。配不到顯示「沒有」，已是既有行為 |
| 展開很多輪 | 每輪一份完整紀錄，頁面會變長。預設縮起來，一次一輪，不做「全部展開」 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 | 6.2 放進六站；6.1 `keptRows` |
| 1.2 | 6.1 一行的欄位 |
| 1.3 | 6.1 順序 |
| 1.4 | 6.2 放的位置 |
| 1.5 | 6.2 空狀態 |
| 1.6 | 6.1 跑多久 |
| 1.7 | 6.1 去掉正在跑的那一輪 |
| 1.8 | 6.2 沿用 `RunRecordBody` |
| 2.1 | 6.2 預設縮起來；C 例外 |
| 2.2、2.3 | 6.2 展開狀態 |
| 2.4 | 4 `RunRecordBody` 兩處共用 |
| 2.5 | 6.2 `<button aria-expanded>` |
| 2.6 | 6.2 `key` |
| 2.7 | 6.2 `Set` 依輪數 |
| 2.8 | 6.2 沿用失敗字 |
| 2.9 | C：`openLatest` |
| 3.1、3.2、3.3、3.4 | 8 請求流程；9 請求預算 |
| 3.5 | 6.1 不截斷 |
| 4.1、4.2、4.3 | 6.2 狀態表 |
| 5.1 至 5.7 | 6.2 末三條；9 既有檢查 |
| 6.1 | A：`CONTEXT.md` |
| 6.2 | 6.3、A：`seed-verify.mjs` |
| 6.3 | 6.3 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案。它在 `.factory/contract.json` 改 `preview.up_command` 與 `scenarios`；這一筆最多補 `allowance` | 不用等 |
| #2406 station-running-log | 是：`Panel` 把 `share` 傳給 `Implement`、`Review`、`Verify`。這一筆也要三站拿到 `share` | 用同一個做法，傳 `share` 這個 prop。#2406 先加，這一筆沿用，B 與 C 都 `--blocked-by` #2406 的任務本身。它的 Block C「還沒有東西可看」的判斷，C 也沿用 |
| #2380 task-right-decisions | 不是，只是改同一個檔案。它在 `TaskPage.tsx` 的 `Panel` 各站放 `DecidedBlock` 並加 `jump`；這一筆把 `share` 傳進各站、在 `DecidedBlock` 之後放 `KeptRuns` | 不用等 |
| #2381 task-full-history | 不是，只是改同一個檔案。它在 `TaskPage.tsx` 加 `history` 分支，在 `seed-verify.mjs` 加歷史的檢查；這一筆在 `seed-verify.mjs` 加另一組檢查 | 不用等 |

## 13. 其他重疊的細節

| 對方 | 重疊的檔案 | 怎麼辦 |
|---|---|---|
| #2406（`station-running-log`） | `src/web/task/TaskPage.tsx`（它也傳 `share` 給 `Implement`、`Review`、`Verify`） | 加的不是同一個東西，B 不用等。傳 `share` 進 `Body` 的各站已有，B 只多傳給 `KeptRuns` |
| #2406 | 它的 Block C 在三站「沒有任何內容可畫」時寫「還沒有東西可看」 | **C 用同一個判斷**，沿用它的名字。C `--blocked-by` #2406 的任務本身。B 合併時三站若有跑過的輪，不寫「還沒有東西可看」；兩邊的衝突在 C 解 |
| #2379（`right-column-trim`） | `RunRail.tsx`、`InfoRail.tsx` | 這一筆不改那兩個檔案。#2379 拿掉右欄畫面時要留下讀取，見第 11 節 |
