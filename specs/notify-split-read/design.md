# 技術設計 — notify-split-read

## 1. Overview

通知與畫面分開讀。伺服器端新增一支輕量的通知讀取 `GET /api/notify-watch`，只讀開著的任務與開著的 PR，結果放行程記憶體的暫存，多個分頁共用。`/api/poll` 讀完順便餵這份暫存。關卡觀察者（`useGateWatch`）與鈴鐺關著時的筆數讀取改成不看分頁看不看得見，照常每 10 秒判一次；`useGateWatch` 不再讀 `/api/poll`。`/api/poll` 與任務詳情的容器輪詢只在分頁看得見時讀。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 新增 `/api/notify-watch`，有暫存，`/api/poll` 餵它 | 伺服器端背景輪詢 |
| `useGateWatch` 改讀它，每一頁、不論看不看得見都每 10 秒 | 放慢通知間隔 |
| 鈴鐺筆數不因看不見而停 | 改通知內容與種類 |
| `useContainers` 看不見就停，回來立刻讀 | 處理「看得見但人不在」 |
| | 把暫存寫到磁碟 |

## 3. Boundary Commitments

| # | Boundary | 一句話 | 可獨立完成的理由 |
|---|---|---|---|
| 1 | 通知輕量讀取（server） | 新路由、新暫存實例、`/api/poll` 餵暫存 | 只加 server 端；沒人呼叫它，CI 照綠 |
| 2 | 關卡觀察者與鈴鐺筆數（web） | `useGateWatch` 改讀新路由；`useBellFeed` 的筆數輪詢不因看不見而停 | 等第 1 塊的路由 |
| 3 | 容器輪詢看不見就停（web） | `useContainers` 加分頁可見性 | 與通知無關，不等任何一塊 |

第 2 塊等第 1 塊。第 3 塊並行。

## 4. Architecture

```mermaid
flowchart LR
  P[畫面 usePoll] -->|看得見才讀| A["/api/poll"]
  G[useGateWatch] -->|每 10 秒 一律| W["/api/notify-watch"]
  B[鈴鐺筆數] -->|每 10 秒 一律| N["/api/notifications?tab=count"]
  A -->|餵| C[(開著的暫存)]
  W -->|讀或過期重讀| C
  C -->|沒有或失敗| R[GitHub 讀取]
  N --> S[(全部任務暫存)]
```

| 圖上的 | 說明 |
|---|---|
| 開著的暫存 | 新。`createNotifyCache` 的第二個實例，只放開著的任務。在行程記憶體 |
| 全部任務暫存 | 現有的 `notifyCache`，不動。鈴鐺打開與筆數都讀它 |
| 看得見才讀 | 現有行為（`usePoll` 已經看不見就停）。這一筆不改它 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/server/routes/notify-watch.ts` | 新增。路由與讀取函式 |
| `src/server/routes/notify-watch.test.ts` | 新增。路由、暫存、請求預算 |
| `src/server/notify/cache.ts` | 改。`createNotifyCache` 多一個選填的新鮮時間參數，預設維持 30 秒 |
| `src/server/routes/poll.ts` | 改。選填 `openCache`，讀完餵它 |
| `src/server/app.ts` | 改。建開著的暫存，交給 poll 與 notify-watch |
| `src/shared/notify-watch.ts` | 新增。回應型別 `NotifyWatchResponse` |
| `src/web/notify/useGateWatch.ts` | 改。讀 `/api/notify-watch`，每一頁，不看可見性 |
| `src/web/notify/useGateWatch.test.tsx` | 改 |
| `src/web/notify/useBellFeed.ts` | 改。筆數輪詢拿掉 `visible` 條件 |
| `src/web/notify/useBellFeed.test.tsx` | 改 |
| `src/web/detail/useContainers.ts` | 改。看不見不排下一次，回來立刻讀 |
| `src/web/detail/useContainers.test.tsx` | 改 |
| `src/web/App.tsx` | 改。`useGateWatch` 的輸入不再需要 `homeTasks` 當資料來源（只留首次讀到之前的起點） |

## 6. Components & Interfaces

### 6.1 輕量通知讀取（Boundary 1）— Full Block

**回應型別**（`src/shared/notify-watch.ts`）：

| 欄位 | 型別 | 說明 |
|---|---|---|
| `now` | string | 這份暫存讀的時間，ISO 字串 |
| `tasks` | `Task[]` | 只有開著的任務。型別沿用 `src/shared/model.ts` 的 `Task` |

**為什麼回 `Task` 而不是瘦的新型別。** 通知要判的是「關卡新到」與「新的異常」，用的是 `pendingGates`、`taskHandling`、`place.box`。這幾個都吃 `Task`，且判處理方式要 `line.waiting_items`、`severity`、`dispatch_stopped`、`body` 的第一行。回同一個型別，通知判的函式一個字都不用改，也就保證通知內容與現在相同（Requirement 5.1）。欄位夠不夠這一題（分辨站的建議題）答案是：夠，因為就是 `Task`。省的是讀取，不是欄位。

**欄位來源（4.4）：**

| 通知要的 | 在伺服器側從哪來 |
|---|---|
| 任務開著沒 | `Task.state`，`listOpenTasks` 讀到的都是 `open` |
| 狀態標籤 | `Task.status_labels`，來自 `listOpenTasks` |
| 標題 | `Task.title`，來自 `listOpenTasks` |
| 同時帶兩個以上狀態標籤、對到幾個 PR（異常） | `Task.place.box`，由 `assembleTasks` 從標籤、時間線與 `listOpenPullsLight` 的結果算；時間線走 `memo.timeline`（`updated_at` 沒變就不重讀） |
| 判處理方式用的欄位 | `Task.line.waiting_items`、`Task.severity`、`Task.dispatch_stopped`、`Task.body`、`Task.gate_labels`，同一次 `assembleTasks` 算出 |

**讀取函式** `readOpenForNotify(reader, line, now, memo)`，放在 `src/server/routes/notify-watch.ts`：

1. 開著的任務清單：`reader.listOpenTasks()`。
2. 開著的 PR 清單：`reader.listOpenPullsLight(memo.forRead(now))`，沒有這個方法的來源（seed）用 `reader.listPulls()`。
3. 時間線：每筆開著的任務一次，走 `memo.timeline`。
4. 規格：**不向 GitHub 發新的讀取。** 用 `memo.knownSpecs()` 已有的那一份（`/api/poll` 或 `/api/notifications` 讀過就有）。行程剛起、`knownSpecs` 是空的，才讀一次並 `rememberSpecs`。理由：`waiting_items` 的 `hold` 與 `has_ui` 來自規格，完全不給規格會讓「親自決定／代處理」判錯，通知內容就跟現在不同。
5. 不讀每個開著的 PR 的細節、不讀消失的任務、不讀關係。

實作上重用 `lightRead` 裡的 `assembleTasks`，不複製一份。`lightRead` 現在把規格讀取寫死，要加一個選填參數讓呼叫端傳入規格來源；`gone` 與 PR 補讀不在這條路上。這是 Boundary 1 的工作，不新增一份平行的組裝。

**路由** `GET /api/notify-watch`：

| 項目 | 規則 |
|---|---|
| 沒有 `reader` 或 `line` | 404，同 `/api/notifications` |
| 成功 | 200，`NotifyWatchResponse`，`Cache-Control: no-store` |
| 讀失敗而暫存沒有任何舊的 | 502，文字經過 `scrub`（同 `/api/notifications`，不帶路徑） |
| 讀失敗而有舊的 | 200 回舊的，下次再試（Requirement 1.7） |
| seed 模式的模擬參數（`seed-script`、`step`） | 照 `simulatedReader`。模擬過的來源不讀暫存也不餵暫存，同 `/api/notifications` |
| 查詢字串 | 只認 seed 模式的模擬參數；超過 `MAX_QUERY_BYTES` 回 414 |

**暫存：**

| 項目 | 規則 |
|---|---|
| 實例 | `app.ts` 建第二個 `createNotifyCache(OPEN_FRESH_MS)`。與全部任務的 `notifyCache` 分開，因為兩者放的東西不同（開著的 vs 含已關的），混在一起鈴鐺會少掉「完成了」 |
| 新鮮時間 | `OPEN_FRESH_MS = 8_000`。比 10 秒的輪詢短，每一輪最多一次 GitHub 讀取；多個分頁同一輪共用 |
| 過期 | 先回舊的，背景重讀一次（Requirement 1.6）。沒有任何暫存才等 |
| 位置 | 行程記憶體。不寫檔（Requirement 5.4） |
| 失敗 | 舊的留著 |

**`/api/poll` 餵暫存（Requirement 2.1）：** `registerPollRoutes` 選填 `openCache`。`lightRead` 成功之後，若不是模擬過的來源，呼叫 `openCache.feed({ now, tasks })`；`tasks` 要先剔掉重新打開的重複與已關的，只留 `state === "open"`。失敗不餵。

**不在沒有分頁時讀 GitHub（Requirement 2.3）：** 沒有任何背景計時器。讀取只發生在請求進來的時候。

### 6.2 `useGateWatch` 與鈴鐺筆數（Boundary 2）— Full Block

**`useGateWatch`：**

| 項目 | 規則 |
|---|---|
| 讀什麼 | `fetch("/api/notify-watch")`，seed 模式帶 `step` 與 `seed-script`（同現在） |
| 哪一頁 | 每一頁，含首頁。拿掉 `onHome` 就不跑的條件 |
| 間隔 | `POLL_INTERVAL_MS`（seed 模式 `parseSeedPollMs`），請求結束才排下一次，同時只有一個請求 |
| 看不見 | **不看 `visibilityState`。** 不引入 `usePageVisible` |
| 結果 | `own` 直接放回應的 `tasks`。不再 `mergePoll`（回應本來就只有開著的、完整的任務） |
| 起點 | `own` 還沒有第一次讀到之前，用 `homeTasks`（`/api/load` 的全部任務）當起點，同現在的 `own ?? homeTasks` |
| 失敗 | 吞掉，標題與提示照舊，下一輪再試，不通知（Requirement 3.7） |
| `reads` | 每次讀成功加一，**首頁也算**。`useVersion` 用它判斷該重讀版本，首頁以前靠 `poll.lastOk`，兩者並存不衝突 |
| 通知判斷 | `pendingGates`、`arrivals`、`sendDesktop`、異常的已知集合不動 |

從首頁換到別頁，已知集合在 ref 裡不重置，所以換頁不會把已知的關卡當成新到。

**鈴鐺筆數（`useBellFeed` 的筆數輪詢）：** 依賴與條件拿掉 `visible`，其餘不動。筆數仍打 `/api/notifications?tab=count`。

這一條與 Requirement 3.5 的字面不同，見第 11 節風險 R1：筆數要算「完成了」，而它只在含已關任務的那份暫存裡。所以筆數讀的是現有的全部任務暫存（30 秒新鮮），不是開著的暫存。每 10 秒的請求多半命中暫存，不發 GitHub 讀取。

**打開鈴鐺（Requirement 3.6）：** 不動。`open()` 打 `tab=unread` 或 `tab=all`，讀全部任務。

### 6.3 容器輪詢（Boundary 3）— Summary Only

`useContainers` 用 `usePageVisible`。看不見時，一次讀完之後不排下一次；看不見變看得見時，清掉計時器並立刻讀一次，之後照原本的 3 秒或 10 秒。進行中的請求照讀完，不中止，同 `usePoll`。換任務與卸載的行為不動。

### 6.4 `usePoll`（Summary Only，不改）

已經有「看不見就不排下一次、回來立刻讀」。Requirement 4.1、4.2 靠現有行為；這一筆只加測試鎖住它。Requirement 4.5 的做法是 `useGateWatch` 不再讀 `/api/poll`，之後沒有第二個會在看不見時打它的呼叫端。

## 7. Data Models

只有一個新型別 `NotifyWatchResponse { now: string; tasks: Task[] }`。沒有新增儲存。

## 8. System Flows

**看得見、在首頁：** 畫面每 10 秒打 `/api/poll`，讀完餵開著的暫存。`useGateWatch` 也每 10 秒打 `/api/notify-watch`，命中新鮮暫存，不發 GitHub 讀取。

**切到別的分頁（首頁看不見）：** `usePoll` 停。`useGateWatch` 與鈴鐺筆數照常。暫存過期時，第一個來的請求回舊的並背景重讀。

**回來：** `usePoll` 立刻讀一次，之後每 10 秒。

**頻率 × 成本（4.6）：**

| 呼叫 | 多久一次 | 一次做多少事 |
|---|---|---|
| `/api/notify-watch` 命中暫存 | 每個開著的分頁每 10 秒 | 讀一個記憶體暫存 |
| `/api/notify-watch` 重讀 | 全行程每 8 秒最多一次（只有沒人餵、暫存過期時） | 2 次清單讀取，加每筆 `updated_at` 變了的任務各一次時間線；規格與 PR 細節 0 次 |
| `/api/notifications?tab=count` 命中暫存 | 每個開著的分頁每 10 秒 | 讀記憶體暫存，再算通知清單 |
| `/api/notifications?tab=count` 重讀 | 全行程每 30 秒最多一次 | 現狀，不動 |
| `/api/poll` | 只有看得見的分頁，每 10 秒 | 現狀，不動 |

通知延遲：暫存過期時回舊的，所以新關卡最慢在兩輪（約 20 秒）內跳出。現狀（首頁看得見時）是一輪。廠主說「通知要盡可能即時，現在這樣 OK」，這在可接受範圍；見 R2。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 路由回開著的任務，不含已關 | `notify-watch.test.ts`，用 seed 讀取來源 |
| 欄位足夠：同一份任務，用 `/api/notify-watch` 算出的 `pendingGates` 與 `/api/poll` 的相同 | 同一個測試檔。涵蓋待補充、待裁決、審查、驗證、異常 |
| 讀失敗有舊的回舊的，沒舊的回 502 且訊息不含路徑 | 同上 |
| `/api/poll` 餵暫存之後，`/api/notify-watch` 不發新讀取 | 計數用的假 `ReadSource` |
| **請求預算** | 假時鐘跑 60 秒、3 個分頁每 10 秒各打一次，數假 `ReadSource` 的 `listOpenTasks`、`listOpenPullsLight`、`listSpecFiles*`、`getPull` 呼叫：`listOpenTasks` 與 `listOpenPullsLight` 各不超過 8 次、規格與 `getPull` 為 0。上限寫死。它跑在 `checks.json` 的 `commands.test`，CI 擋得到 |
| 沒有請求就沒有讀取（2.3） | 同上，不打請求、過 60 秒，呼叫數為 0 |
| 模擬過的來源不讀也不餵暫存 | 同上 |
| `useGateWatch` 分頁看不見時照常發請求、判出新關卡、送桌面通知 | `useGateWatch.test.tsx`，把 `visibilityState` 設成 `hidden` |
| `useGateWatch` 不打 `/api/poll`，在首頁也打 `/api/notify-watch` | 同上，數 fetch 的網址 |
| 失敗不通知、下一輪再試 | 同上 |
| 鈴鐺筆數看不見時照常輪詢 | `useBellFeed.test.tsx` |
| 打開鈴鐺讀全部、「完成了」出現 | 既有測試保持綠 |
| `usePoll` 看不見不排、回來立刻讀 | `usePoll.test.tsx` 補一條鎖住現有行為 |
| `useContainers` 看不見不排、回來立刻讀、之後恢復 3／10 秒 | `useContainers.test.tsx` |
| 通知內容不變 | 既有 `derive` 與 `Bell` 測試保持綠；不改它們 |

## 10. Integration & Migration Notes

上線順序：第 1 塊（server，沒有呼叫端）→ 第 2 塊（web 改讀它）。第 3 塊不分先後。server 先上，舊的前端不受影響。沒有資料遷移。

預覽：seed 模式的 `step` 與 `seed-script` 在 `/api/notify-watch` 照 `simulatedReader` 處理，驗證站用現有的輪詢腳本就造得出新關卡。這一筆沒有新增預覽情境，不改 `contract.json`。

## 11. Open Questions / Risks

| # | 內容 | 這一份怎麼處理 |
|---|---|---|
| R1 | Requirement 3.5 寫鈴鐺筆數「走輕量讀取」，而 Requirement 5.1 要通知內容不變。筆數含「完成了」（來自已關的任務），開著的暫存沒有它，走輕量讀取筆數就會少算 | 照 5.1：筆數仍讀全部任務暫存，只拿掉看不見就停。省的是「看不見的分頁不再每 10 秒完整重讀」之外的部分不變，這一塊的成本是現狀。若廠主要的是筆數也不含「完成了」，要退回 requirements 改 3.5 |
| R2 | 暫存過期先回舊的（Requirement 1.6），通知最慢約 20 秒 | 在可接受範圍。要更即時就把 `OPEN_FRESH_MS` 調小；那是一個常數 |
| R3 | `waiting_items` 靠規格。行程剛起、沒有規格時第一輪要讀一次規格 | 只讀一次並記住，之後 0 次 |
| R4 | `useGateWatch` 在首頁也多打一支請求 | 命中暫存，不發 GitHub 讀取；預算測試鎖住 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.2、1.3 | 6.1 路由與欄位來源 |
| 1.4 | 6.1 讀取函式第 4、5 步 |
| 1.5、1.6、1.7 | 6.1 暫存 |
| 2.1 | 6.1 `/api/poll` 餵暫存 |
| 2.2 | 6.1 暫存、第 8 節 |
| 2.3 | 6.1 不在沒有分頁時讀 |
| 3.1、3.2、3.3、3.4、3.7 | 6.2 `useGateWatch` |
| 3.5 | 6.2 鈴鐺筆數（R1：讀全部任務暫存） |
| 3.6 | 6.2 打開鈴鐺 |
| 4.1、4.2、4.5 | 6.4 `usePoll` |
| 4.3、4.4 | 6.3 容器輪詢 |
| 5.1 | 6.1 回 `Task`、6.2 判斷函式不動、第 9 節 |
| 5.2 | 6.2 間隔 |
| 5.3 | 全部路由只有 GET |
| 5.4 | 6.1 暫存位置 |

| 塊 | 對到驗收條件 |
|---|---|
| 6.1 | 1.x、2.x、5.3、5.4 |
| 6.2 | 3.x、5.1、5.2 |
| 6.3 | 4.3、4.4 |
| 6.4 | 4.1、4.2、4.5 |
