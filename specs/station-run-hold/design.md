# 設計文件 — station-run-hold

## 1. Overview

產線圖（`src/web/map/PipelineMap.tsx`）每次拿到新的任務清單，除了現有的換框閃（`specs/task-move-flash/`），多做一件事：一筆任務從工人站換到別框，而畫面沒顯示過它在那一站進行中，就在「畫給圖看的任務清單」裡把它的位置改回原本那一站、狀態改成進行中，撐 1 秒，再放它過去。

做法是在產線圖內部多一層：真實的 `tasks` 照舊給首頁其他區塊用；只有產線圖自己畫框與卡片時，改用「補完進行中的清單」（下稱顯示清單）。換框閃的比對也改吃顯示清單，所以補顯示期間不閃，補顯示結束、卡片真的換框那一刻才閃，閃不變。

「畫面顯示過進行中」與「上一份清單」放在產線圖元件的 ref。產線頁離開時元件被拆掉，ref 隨之丟掉，回來第一次不補（需求 2.3）。不放模組變數、不放瀏覽器儲存（需求 3.4、3.5）。

不動 server、不動 `src/shared/model.ts`、不動 API。證據用 `/api/poll` 已經帶的 `Task.line.stations[].trace`。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 跑太快的站補顯示 1 秒進行中 | 縮短等派工的時間、讓首頁讀得更頻繁（requirements 範圍不包含） |
| 只在沒顯示過、有證據、非待裁決與待補充時補 | 別的頁面的補顯示 |
| 上面幾張卡、清單、右欄照真實資料 | 補顯示的紀錄存起來 |
| 預覽造得出補與不補兩種 | 改 `/api/poll` 或任何 server 程式 |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 初始資料與預覽情境 | 新的變化檔、補它要的動作紀錄、`seed:verify` 的檢查、`contract.json` 登記情境 |
| 2 | 補顯示判斷 | 純函式：兩份清單比出誰該補、補成什麼樣、什麼時候結束 |
| 3 | 補顯示的畫面 | hook 加計時器，接到產線圖，換框閃改吃顯示清單 |

依賴順序：2 → 3。1 與 2、3 沒有程式依賴，但 3 的畫面要錄得到，要 1 先在。**1 排第一。** 見 tasks 5.3 第三關。

## 4. Architecture

```mermaid
flowchart LR
  A[Home tasks 真實] --> B[PipelineMap]
  B --> C[useRunHold]
  C --> D[runHold.ts 判斷]
  C --> E[顯示清單]
  E --> F[useMoveFlash]
  E --> G[BoxView 與 MapCard]
  A --> H[上面幾張卡 清單 右欄]
```

| 圖上的 | 意思 |
|---|---|
| Home tasks 真實 | 既有。`usePoll` 的結果，不改 |
| useRunHold | 新。每次 `tasks` 變，判斷、啟動 1 秒計時器，回傳顯示清單 |
| runHold.ts | 新。純函式，不碰 React、計時器、瀏覽器 |
| 顯示清單 | 真實 `tasks`，其中補顯示的那幾筆 `place` 換成「原站、進行中」。其餘原封不動 |
| useMoveFlash | 既有。輸入從 `tasks` 換成顯示清單 |
| 上面幾張卡、清單、右欄 | 不經過這一層，照真實資料（需求 3.1） |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `seed/poll/hold-fast.json` | 新增 | 1 |
| `seed/traces/` 底下對應的動作紀錄 | 新增或改 | 1 |
| `scripts/seed-verify.mjs` | 改：變化檔清單加一個，加檢查 | 1 |
| `scripts/seed-verify.test.mjs` | 改：對應的測試 | 1 |
| `.factory/contract.json` | 改：`preview.scenarios` 加一條 | 1 |
| `src/web/map/runHold.ts` | 新增 | 2 |
| `src/web/map/runHold.test.ts` | 新增 | 2 |
| `src/web/map/useRunHold.ts` | 新增 | 3 |
| `src/web/map/PipelineMap.tsx` | 改：呼叫 `useRunHold`，畫框與換框閃改吃顯示清單 | 3 |
| `src/web/Home.test.tsx` | 改：加補顯示的測試 | 3 |

## 6. Components & Interfaces

### 6.1 補顯示判斷（Boundary 2）— Full Block

**runHold.ts** 匯出：

| 名稱 | 型別 | 意思 |
|---|---|---|
| `HOLD_MS` | `1000` | 補顯示多久。只有這一個來源，hook 的計時器用它 |
| `Hold` | `{ box: Station; since: string \| null }` | 一筆補顯示：回到哪一站。`since` 照原本的 `place.since` |
| `Snapshot` | `Map<number, { box: Box; state: TaskState; since: string \| null; shownRunning: boolean; rounds: Partial<Record<Station, number>> }>` | 上一份清單裡每一筆開著的任務：框、狀態、當時畫面有沒有畫出它進行中、每一站動作紀錄的輪數 |
| `snapshotOf(display, visible)` | `(Task[], Set<number>) => Snapshot` | 從顯示清單做快照。`shownRunning` 是 `place.state === "running"` 而且編號在 `visible` 裡（真的畫在框裡） |
| `startHolds(prev, tasks, visible, active)` | `(Snapshot \| null, Task[], Set<number>, ReadonlyMap<number, Hold>) => Map<number, Hold>` | 回傳這一次新開的補顯示（不含 `active` 已有的） |
| `applyHolds(tasks, holds)` | `(Task[], ReadonlyMap<number, Hold>) => Task[]` | 顯示清單。有補顯示且任務還開著的，`place` 換成 `{ ...place, box: hold.box, state: "running", since: hold.since }`；其餘同一個物件 |

`startHolds` 對每一筆 `tasks` 裡的任務 N，**全部成立才開補顯示**：

| # | 條件 | 對到 |
|---|---|---|
| 1 | `prev` 不是 `null`（這個元件已經畫過一份清單） | 2.3 |
| 2 | N 在 `prev` 裡，N 現在開著而且 `place` 不是 `null`，現在的框與 `prev` 的框不同 | 1.1 |
| 3 | `prev` 的框是八站之一（`STATIONS`） | 2.5 |
| 4 | 現在的框不是 `待裁決`、`待補充` | 2.4 |
| 5 | `prev` 那一筆 `shownRunning` 為假 | 2.1 |
| 6 | 證據：N 的 `line.stations` 裡 `station === prev 的框` 那一站，`trace.rounds` 有一輪的 `started_at` 不早於 `prev` 的 `since`，而且該站的輪數比 `prev` 記的多。`prev` 的 `since` 是 `null`、或 `trace` 是 `null` 時，沒有證據 | 2.2 |
| 7 | 看得到：N 在 `prev` 畫出來的集合裡，或在這一份真實 `tasks` 畫出來的集合裡。兩邊都沒有就不補 | 2.6 |
| 8 | N 不在 `active` 裡 | 1.5 |

邊界條件：

| 情況 | 結果 | 對到 |
|---|---|---|
| 補顯示期間資料又更新，N 到了更後面的一框 | `active` 已有 N，不重開、不延長。1 秒到了，顯示清單照真實的框 | 1.5 |
| 補顯示期間 N 關掉，或 `place` 變 `null` | `applyHolds` 不套用。hook 同時把 N 的補顯示拿掉。卡片消失，換框閃比對看到 N 不在，不閃 | 1.6 |
| 補顯示期間 N 變成待裁決或待補充 | 仍然撐到 1 秒結束。1 秒本身很短，不另外打斷 | — |
| 同一次更新好幾筆符合 | 各自一筆 `Hold`，各自一個計時器 | 1.4 |
| 空的 `tasks` | 回空 Map | — |

**資安與紀錄**：`runHold.ts` 與 `useRunHold.ts` 不呼叫 `fetch`，不讀寫 `localStorage`、`sessionStorage`、`document.cookie`、網址。快照只在 hook 的 ref 裡。對到 3.2、3.4、3.5。

### 6.2 補顯示的畫面（Boundary 3）— Full Block

**useRunHold(tasks)** → `Task[]`（顯示清單）

| 步驟 | 做什麼 |
|---|---|
| 1 | ref `prev`：`Snapshot \| null`，開始是 `null`。state `holds`：`Map<number, Hold>`，開始是空的 |
| 2 | `useLayoutEffect`，依賴 `tasks`：用 `startHolds(prev, tasks, 真實畫得出的集合, holds)` 算新的。有新的就 `setHolds`，並每筆設一個 `HOLD_MS` 的計時器，到了就從 `holds` 拿掉。用 layout effect，是為了在畫出「已換框」的那一格之前先改成補顯示，不讓卡片先跳過去再跳回來 |
| 3 | 同一個 effect 結尾：`prev` 設成 `snapshotOf(顯示清單, 畫得出的集合)` |
| 4 | 回傳 `applyHolds(tasks, holds)` |
| 5 | 卸載：清掉全部計時器。`prev` 與 `holds` 隨元件丟掉 |

「畫得出的集合」用 `moves.ts` 既有的 `visibleNumbers(list, kinds)`。`kinds` 是 `classifyQueued(tasks, relations)` 的結果，PipelineMap 已經算好。

**PipelineMap** 的改動：

| 項目 | 改成 |
|---|---|
| 畫每一框 | `tasksInBox(顯示清單, c.box)`，不是 `tasksInBox(tasks, …)` |
| `bandIsEmpty`、`bandCount`（產線圖自己的條帶標題與休息狀態） | 吃顯示清單。補顯示期間卡片在哪一框，那一框就算有 |
| `closed`（「已完成 N 筆」） | 照真實 `tasks` |
| `useMoveFlash` | 輸入換成顯示清單 |
| `autos`、`handlingCtx`、`familyOf` | 照真實 `tasks`，不動 |

`Home` 傳給 `PipelineMap` 的 `tasks` 不改；`StatusRow`、`WaitingList`、右欄清單吃的就是真實 `tasks`，所以補顯示期間它們的筆數與清單照真實資料（需求 3.1）。

**畫面上每一個欄位從哪來**（4.4）

| 畫面上的 | 從哪來 | 狀態 |
|---|---|---|
| 補顯示的卡片在哪一框 | `useRunHold` 回傳的顯示清單，`Task.place.box` | 新增（hook） |
| 卡片是不是進行中的樣子 | 顯示清單裡 `Task.place.state === "running"`，`MapCard` 照現有的 class | 既有 |
| 原本那一站 | `prev` 快照的 `box` | 新增 |
| 證據 | `Task.line.stations[].trace.rounds[].started_at`（`src/shared/model.ts`，既有） | 既有 |
| 補顯示多久 | `HOLD_MS` | 新增 |

畫面沒有新的文字、沒有新的 class。補顯示的卡片與真的進行中的卡片同一個樣子（requirements「畫面」）。`/api/poll` 回的 `Task` 已經帶這些欄位，tasks 限定的介面不用多開。

**減少動態**（需求 3.7）：補顯示是計時器，不是動畫，不看 `prefers-reduced-motion`。

### 6.3 初始資料與預覽情境（Boundary 1）— Summary Only

新增 `seed/poll/hold-fast.json`，格式與既有 `change.json` 相同。內容：同一輪把兩筆任務換框，換框前兩筆都是待派工（不是進行中）、換到的框都不是待裁決與待補充，而且都排在 `cap` 之內。一筆在換框前那一站有動作紀錄、一輪的開始時間晚於它在那一站的開始時間（會補）；另一筆那一站沒有動作紀錄（不補）。兩筆從 `seed/issues.json` 挑，編號由實作站決定，動作紀錄放 `seed/traces/`，用 `seed:verify` 的新檢查把關。

`seed-verify.mjs` 的變化檔清單加 `hold-fast`，多兩條檢查：

| 檢查 | 失敗訊息要指出 |
|---|---|
| 套用前後至少一筆「該補」的：框換了、換框前是待派工、換框前那一站有符合上面條件的動作紀錄 | 哪個檔、實際符合幾筆 |
| 套用前後至少一筆「不補」的：框換了、換框前那一站沒有動作紀錄 | 哪個檔、實際符合幾筆 |

登記預覽情境（4.5）：`.factory/contract.json` 的 `preview.scenarios` 加一條：`name` 「跑太快的站補顯示進行中」，`how` 「seed 模式，網址加 `?seed-poll-ms=2000&seed-poll-script=change:hold-fast`。第一次輪詢之後，會補的那筆卡片在原本那一站顯示進行中 1 秒再換框；不補的那筆直接換框」，`from` 「specs/station-run-hold/」。

「剛打開頁面不補」不另外登記：直接打開網址，第一次不會有 `prev`，驗證站載入後等一次輪詢即看得到。

## 7. Data Models

| 項目 | 形狀 |
|---|---|
| `Snapshot` | 見 6.1。只放在 hook 的 ref |
| `holds` | hook 的 state：`ReadonlyMap<number, Hold>` |
| 共用型別 | 不改 `src/shared/model.ts` |

## 8. System Flows

| 情況 | 走法 |
|---|---|
| 第一次打開產線頁 | `prev` 是 `null` → 條件 1 不成立 → 不補，只記快照 |
| 開著時重讀，#N 從分辨（待派工）換到規格，分辨站有新的動作紀錄 | `tasks` 變 → 條件全成立 → `holds` 加 N → 顯示清單把 N 留在分辨、進行中 → 1 秒後拿掉 → 顯示清單 N 在規格 → 換框閃照舊 |
| 同上，但畫面上已經畫過 N 在分辨進行中 | 條件 5 不成立 → 直接換框 |
| 同上，但沒有動作紀錄（廠主手動改標籤） | 條件 6 不成立 → 直接換框 |
| 去別頁，期間 #N 換框，回來 | 元件卸載，`prev` 丟掉。回來第一次 `prev` 是 `null` → 不補。重讀回來 `tasks` 與快照同 → 沒有換框 → 換框閃照 `task-move-flash` 的邊界（它的 `lastSeen` 在模組裡，回來照樣閃） |
| 補顯示期間重讀失敗 | `tasks` 不變 → 不動 |
| 補顯示期間重新整理 | 模組重載，什麼都不留 |
| 每秒時鐘更新 `now` | `tasks` 同一份 → effect 不重跑 |

**多久被叫一次、一次多貴**（4.6）：

| | 多久一次 | 一次做多少事 |
|---|---|---|
| `startHolds` 與 `snapshotOf` | 每次 `tasks` 換一份才跑一次（首頁最多每 10 秒一次），`now` 每秒更新時不跑 | 走一遍任務清單，加兩次 `visibleNumbers`（各走一遍每一框）。不讀檔、不打網路 |
| 補顯示計時器 | 只有符合條件才設，每筆一次，1 秒後結束 | 一次 `setState` |

沒有新增輪詢、沒有新增請求。第 9 節排一條測試鎖住它。

## 9. Testing Strategy

| 層 | 測什麼 | 檔案 |
|---|---|---|
| 單元 | `startHolds` 的 8 個條件各一條「只有它不成立」的案例；`applyHolds` 的關掉、`place` 為 `null`；`snapshotOf` 的 `shownRunning` | `runHold.test.ts` |
| 元件 | 換 `tasks` 之後那張卡 1 秒內還在原本那一框、有 `running` class；1 秒後在新的框而且有 `data-flash`（fake timers）；同次兩筆各自補；補顯示期間又換到更後面的框，1 秒後在最新的框、只停一次；補顯示期間關掉，卡片消失、沒有 `data-flash`；上面幾張卡、清單、右欄的筆數在補顯示期間照真實資料；第一次掛上、卸載再掛上，不補；減少動態時照樣補 | `Home.test.tsx` |
| 紀錄 | 補顯示期間與之後，`localStorage`、`sessionStorage`、`document.cookie` 的寫入次數是 0；`fetch` 次數沒有因補顯示增加 | `Home.test.tsx` |
| 請求預算 | 用 fake timers 跑 60 秒、每 10 秒換一份 `tasks`，`fetch` 次數與沒有補顯示時相同，`startHolds` 呼叫次數不超過換清單的次數 | `Home.test.tsx` |
| 初始資料 | `seed:verify` 新檢查；`seed-verify.test.mjs` 的失敗案例 | `seed-verify.test.mjs` |
| 證據 | 驗證站在預覽用 `change:hold-fast` 錄會補的那筆在原站進行中 1 秒再換框，與不補的那筆直接換框 | — |

測試裡的初始資料編號從 `seed/` 讀，不寫死（`docs/tech-spec.md` 測試慣例）。

## 10. Integration & Migration Notes

順序：Boundary 1 → 2 → 3。每一塊合併後 CI 都過：1 只加檔案與檢查；2 是沒人呼叫的新模組；3 接上。不需要資料遷移，不需要旗標。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 「派工紀錄」的實際來源 | requirements 寫「派工紀錄證明那一站的工人跑過」。`DispatchRecord` 沒有時間，只有原始字串，分不出是這一輪還是上一輪，所以設計用 `trace.rounds` 的時間與輪數當證據。動作紀錄沒設定的環境（`trace` 是 `null`）就不補，寧可少補，不補錯 |
| 風險：補錯 | 證據比對失準時，畫面會顯示一個其實沒跑過的進行中。所以條件 6 同時要「開始時間不早於這一站的開始」與「輪數增加」兩者，且 `since` 缺就不補 |
| 風險：動作紀錄比標籤晚到 | 工人跑完換標籤，動作紀錄可能晚一點才讀得到。那一次讀到的是沒有證據，直接換框，下一次不再補。少補，不錯補，接受 |
| 風險：補顯示與換框閃的順序 | 換框閃吃顯示清單，補顯示結束那一刻才換框、才閃。要由元件測試鎖住「補顯示期間沒有 `data-flash`」 |
| 風險：先跳過去再跳回來 | 若補顯示的判斷放在普通 `useEffect`，會先畫一格已換框的畫面。所以用 `useLayoutEffect`（6.2 步驟 2） |
| 沒有未決的事要廠主答 | — |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案：它改 `preview.up_command` 並加它自己的情境，這一筆加的是另一條情境 | 不用等 |
| #1434 task-line-tabs | 不是，只是改同一個檔案：它只改既有那條情境的 `how` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 先留在原站顯示進行中 | 6.1 `startHolds` 條件 2、`applyHolds`；6.2 步驟 4 |
| 1.2 1 秒 | 6.1 `HOLD_MS`；6.2 步驟 2 |
| 1.3 之後照換框閃 | 6.2 `useMoveFlash` 改吃顯示清單 |
| 1.4 好幾筆各自補 | 6.1 邊界表「同一次更新好幾筆符合」 |
| 1.5 更新到更後面的框、不再停第二次 | 6.1 條件 8 與邊界表 |
| 1.6 補顯示期間關掉 | 6.1 邊界表、`applyHolds` |
| 2.1 畫過進行中不補 | 6.1 條件 5、`snapshotOf` |
| 2.2 沒有紀錄不補 | 6.1 條件 6 |
| 2.3 剛打開、回來不補 | 6.1 條件 1；6.2 步驟 1、5；第 8 節 |
| 2.4 下一框待裁決、待補充不補 | 6.1 條件 4 |
| 2.5 原本不是工人站不補 | 6.1 條件 3 |
| 2.6 兩邊都沒畫出來不補 | 6.1 條件 7 |
| 3.1 上面幾張卡、清單、右欄照真實資料 | 第 4 節圖；6.2 PipelineMap 改動表 |
| 3.2 不送 GitHub 事件、不改標籤與檔案 | 6.1 資安與紀錄；第 9 節紀錄測試 |
| 3.3 不延後派工 | 6.1 資安與紀錄（只在前端畫面層） |
| 3.4 不寫瀏覽器儲存 | 6.1 資安與紀錄；第 9 節紀錄測試 |
| 3.5 重新整理不保留 | 第 1 節；6.2 步驟 5；第 8 節 |
| 3.6 手機與電腦一樣 | 6.2：判斷在 `PipelineMap` 之上的資料層，沒有依螢幕分支 |
| 3.7 減少動態照樣停 1 秒 | 6.2 末段 |
| 4.1 初始資料有會補的一筆 | 6.3 `hold-fast.json` 與第一條檢查 |
| 4.2 初始資料有不補的一筆 | 6.3 `hold-fast.json` 與第二條檢查 |

塊對得到驗收條件：6.1 → 1、2；6.2 → 1、3；6.3 → 4。沒有塊在做沒人要的東西。
