# 實作任務 — load-queue-late

順序是 1 → 2 → 3。每一個頂層項目是一筆子任務。每一筆的測試檔跟著改，放在原檔旁邊。

- [x] 1. 關卡按鈕與任務頁認得佇列沒定
- [x] 1.1 任務帶 `queue_check`
  - `src/shared/model.ts` 加可省略的 `Task.queue_check`：`{ status: "pending" }` 或 `{ status: "unreadable"; reason: string }`
  - `src/server/routes/read.ts` 的 `toTask` 在三個條件都成立時才寫：佇列是 `pending` 或 `unreadable`、任務停在驗證關卡、有開著的 PR
  - 沒有合併佇列（`off`）與讀取來源沒有讀佇列的能力時，不寫
  - `pending` 只加在 `src/server/line/queue.ts` 的 `QueueInput.state`。`QueueState` 與 `src/server/events/writer.ts` 不改
  - `src/server/line/pull.ts` 的 `queueOf` 接受 `pending`，PR 上不帶 `queue`
  - `src/shared/handling.ts` 加 `isQueueChecking(task)`，只有 `pending` 回真
  - 可觀察完成狀態：測試涵蓋 `pending`、`unreadable`、讀到、沒有合併佇列、不在驗證關卡、沒有開著的 PR 六種。只有前兩種的任務帶 `queue_check`
  - _Requirements: 7.1, 8.1, 8.3_
  - _Boundary: 關卡按鈕與任務頁認得佇列沒定_
- [x] 1.2 合併與退回照 `queue_check` 畫
  - _偏離原計畫：按鈕旁那一行沒有寫進 `src/web/styles.css`。`docs/tech-spec.md` 不准再加全域 class，所以做成電腦與手機共用的新檔 `src/web/actions/QueueCheckNote.tsx`，樣式用 Mantine 的屬性_
  - `pending`：合併畫出來但不能按，退回不能按，兩顆共用一行「合併佇列還在讀，讀完才能按」
  - `unreadable`：兩顆照原條件，旁邊黃字「合併佇列沒讀到，可能已經在排隊」
  - 合併原本就有擋住的理由時，照原本不畫合併。`pending` 時退回照樣不能按
  - `ReturnBar` 的 `blocked` 同時鎖第一顆按鈕與表單的送出。批註讓表單自己打開時也鎖得住
  - 手機的 `MobileStepBack` 用現有的 `disabled`。合併確認框開著時變成 `pending`，確認那一顆也不能按
  - `applyQueuedLocal` 加上 `queue` 時，同時拿掉 `queue_check`
  - 檔案：`src/web/actions/Merge.tsx`、`src/web/actions/queuedLocal.ts`、`src/web/task/ActionDock.tsx`、`src/web/task/ReturnBar.tsx`、`src/web/mobile/MobileVerify.tsx`、`src/web/styles.css`
  - 可觀察完成狀態：測試在電腦與手機各驗三種狀態。`pending` 時兩顆不能按，表單開著也送不出去。`unreadable` 時兩顆照原條件並有黃字。沒有欄位時跟今天一樣
  - _Requirements: 5.1, 7.1, 7.2, 7.3, 8.1, 8.3_
  - _Boundary: 關卡按鈕與任務頁認得佇列沒定_
- [x] 1.3 任務頁的「現在誰在動」
  - 新檔 `src/web/detail/QueueCheckMoving.tsx`，只在有 `queue_check` 時畫
  - `pending`：標題「現在誰在動」，一行「確認是否在合併中」，不寫「待決定」
  - `unreadable`：沿用 `MovingNowView` 的「讀不到：原因」
  - 放在 `src/web/task/stations/Verify.tsx` 與 `src/web/mobile/MobileVerify.tsx`
  - `src/web/poll/usePoll.ts` 把 `seed-fail=queue` 帶給重讀
  - 可觀察完成狀態：測試裡 `pending` 的畫面不含「待決定」，`unreadable` 寫出原因，沒有欄位不畫。重讀讀到佇列之後，這一行與按鈕旁的字都消失。網址帶 `seed-fail=queue` 時，重讀的請求也帶它
  - 驗證站證據：電腦與 390 寬手機各一次。情境「合併佇列：讀不到」，開首頁再點進「stepper 2：驗證站停在看證據後合併」的 #9132。合併能按，旁邊有黃字，「現在誰在動」寫得出讀不到的原因
  - _Requirements: 5.1, 7.4, 8.4, 8.5_
  - _Boundary: 關卡按鈕與任務頁認得佇列沒定_

- [x] 2. 佇列改在進去之後讀
- [x] 2.1 ready 不等合併佇列
  - _偏離原計畫：串流事件沒有 `stage` 這一種。開始讀時送既有的 `run`_
  - `src/server/routes/load.ts`：ready 只等設定、任務、PR、走過的路。組任務時佇列讀完就用結果，還沒就用 `pending`
  - 組任務排成一條，一次只跑一個，開始跑的時候才讀當下的規格、動作紀錄、佇列
  - 佇列事件用既有的 `stage`、`done`、`fail`，`key` 是 `queue`。開始讀時送 `stage`
  - 佇列讀完時，上一份清單沒帶到結果，就先送 `tasks` 再送 `done` 或 `fail`。帶到了就只送 `done` 或 `fail`
  - `done` 的數量是佇列裡的 PR 數，沒有合併佇列是 0。串流等佇列那一份送完才關
  - 組任務丟例外時，照現有做法把 `tasks` 標失敗
  - ready 組好、佇列也讀完之後寫一次用時紀錄，欄位仍是 `queue_ms` 與 `assemble_ms`
  - `src/shared/model.ts` 的 `LoadKey` 加 `queue`
  - 可觀察完成狀態：測試裡佇列卡住不回，ready 照樣送出。佇列先回、後回、比規格快、比規格慢，最後一份清單都同時帶規格、動作紀錄、佇列。佇列失敗仍進得去。一次 `/api/load` 讀合併佇列剛好 1 次，超過就紅。用時紀錄只有時間、固定路徑、狀態碼與兩個毫秒數
  - _Requirements: 1.1, 1.2, 1.3, 3.5, 3.6, 4.1_
  - _Boundary: 佇列改在進去之後讀_
- [x] 2.2 讀取畫面的「合併佇列」那一行
  - `src/web/load/useLoad.ts` 的 `LOAD_KEYS` 依序是 `console`、`tasks`、`pulls`、`timeline`、`queue`、`specs`、`traces`、`relations`。`queue` 不進 `BLOCKING`
  - `src/web/load/Details.tsx`：名稱「合併佇列」，副標「預設分支上排隊中的 PR」，失敗時自動展開
  - 退路：ready 之後串流斷了而佇列那一行沒結束，或 `tasks` 在 ready 之後失敗，就把手上清單的 `pending` 改成 `unreadable`，原因用斷掉的原因
  - 可觀察完成狀態：測試裡這一行在走過的路之後、規格檔案之前，標「不擋進入」，百分比不含它。讀完顯示 PR 筆數與秒數，0 筆寫 0。失敗照原文顯示原因並展開。串流中斷後沒有任何任務還是 `pending`
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 5.1_
  - _Boundary: 佇列改在進去之後讀_
- [x] 2.3 首頁的細列與缺口標示
  - _偏離原計畫：細列的樣式沒有寫進 `src/web/styles.css`。`docs/tech-spec.md` 不准再加全域 class，所以放在新檔 `src/web/load/QueuePendingBanner.module.css`_
  - 新檔 `src/web/load/QueuePendingBanner.tsx`。字是「合併佇列還在讀。讀完之前，卡片先不標『合併中』，停在驗證關卡的先標『確認是否在合併中』。」
  - `queuePending`：還沒有任何一次重讀成功，而且佇列那一行是 `wait` 或 `run`。在 `src/web/App.tsx` 算
  - 沒有任何沒定的任務時也畫。電腦放在 `src/web/Home.tsx` 的缺口標示旁，手機放在 `src/web/mobile/MobileBanners.tsx`
  - `src/web/load/gaps.ts` 加類別 `queue`，名稱「合併佇列」，影響「卡片可能少標『合併中』」
  - `src/server/poll/light-read.ts` 在佇列讀不到時回 `queue` 缺口。`src/web/poll/usePoll.ts` 認得它
  - `src/server/routes/poll.ts` 在只有佇列缺口時照樣把任務餵給快取
  - 細列的樣式放 `src/web/styles.css`
  - 可觀察完成狀態：測試裡佇列在讀時首頁有細列，讀到或讀失敗之後沒有。讀失敗時缺口標示多一類，寫出原因原文，跟規格檔案、動作紀錄一起失敗時類別數是對的。佇列是空的時沒有卡片標「合併中」。重讀回 `queue` 缺口不會被當成讀不懂
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 4.2, 4.3, 4.4, 5.1, 5.2_
  - _Boundary: 佇列改在進去之後讀_
- [x] 2.4 預覽情境
  - _偏離原計畫：驗證站證據 (b)、(d) 要在讀取畫面看到「合併佇列」那一行完成或失敗。預覽裡 PR 是最後讀完的擋住類，佇列在它之後才開始讀，ready 之後約 0.1 秒才回，讀取畫面拍不到。程式照設計不改。(b)、(d) 改拍那一行的位置、「不擋進入」與等待中，(d) 加拍進去後的缺口標示。完成與失敗的樣子由 `src/web/load/useLoad.queue.test.tsx` 驗_
  - `src/server/routes/load.ts` 認得 `seed-queue-slow=<毫秒>`，只有 seed 模式讀，上限 60000，只放慢 `/api/load` 的佇列讀取
  - `src/web/load/useLoad.ts` 的 `loadUrl` 帶 `seed-queue-slow` 與 `seed-load-slow`
  - `seed-load-slow` 照舊不套在合併佇列的讀取上，讀取畫面才看得到佇列那一行完成的樣子
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加一條：`name`「合併佇列：還沒讀到」，`how`「seed 模式，網址在 # 前面加 ?seed-queue-slow=30000&seed-poll-ms=60000。開首頁，再點進 #9132 的驗證站」，`from`「specs/load-queue-late/」
  - 可觀察完成狀態：測試裡 `loadUrl` 帶這兩個參數。GitHub 模式帶了也沒有作用。超過 60000 的值收成 60000。`contract.json` 有那一條。`npm test` 全綠，含展示版快照的測試
  - 驗證站證據：電腦與 390 寬手機都要。（a）情境「合併佇列：還沒讀到」：首頁有細列，#9132 的合併與退回不能按，30 秒後細列消失、按鈕恢復。（b）情境「整座工廠讀得慢」的參數 `?seed-load-slow=3000`，開首頁：讀取畫面「合併佇列」那一行的位置、「不擋進入」、完成後的數量與秒數。（c）情境「合併佇列：在佇列裡」：讀完之後任務 #108（PR #202）標「合併中」。（d）情境「合併佇列：讀不到」加 `seed-load-slow=3000`：讀取畫面那一行紅色、詳細列表自己展開，進去後有缺口標示
  - _Requirements: 2.4, 2.5, 3.1, 4.2, 5.1, 5.2_
  - _Boundary: 佇列改在進去之後讀_

- [x] 3. 沒定的任務怎麼算、怎麼排
- [x] 3.1 不計數、不是下一筆、排在段尾
  - 全部用 `isQueueChecking` 判
  - 不計數：親自決定與自動決定的筆數、待決定卡、手機導覽的數字、分頁標題、產線的「N 筆等你」
  - 不是下一筆：送出後的下一筆那一條、任務頁的上一筆與下一筆。目前這一筆自己沒定時，不畫上一筆與下一筆
  - 排在原本那一段的最後，照樣點得進去。只有這種任務時也要列，不寫「沒有任務待決定」
  - 檔案：`src/shared/handling.ts`、`src/shared/nextDecision.ts`、`src/web/decide/queue.ts`、`src/web/standing/WaitingList.tsx`、`src/web/standing/cells.ts`、`src/web/map/PipelineMap.tsx`、`src/web/mobile/MobileHome.tsx`
  - 可觀察完成狀態：測試混著親自決定、自動決定與沒定的任務，每一個筆數與清單位置各驗一次。只有沒定的任務時清單照樣列出它。讀不到佇列（`unreadable`）的任務照原本算。沒有沒定的任務時跟今天一樣
  - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 8.2_
  - _Boundary: 沒定的任務怎麼算、怎麼排_
- [x] 3.2 標記、手機落點與通知
  - _偏離原計畫：標記的樣式沒有寫進 `src/web/styles.css`。`docs/tech-spec.md` 不准再加全域 class，所以放在新檔 `src/web/state/QueueCheckChip.module.css`_
  - _偏離原計畫：檔案清單沒列 `src/web/map/StationDrawer.tsx` 與 `src/web/mobile/MobileStatusCards.tsx`。前者是框的清單卡，後者是手機的待決定卡的列，不改的話這兩處沒有標記（Requirement 5.1、6.1），所以一起改_
  - _偏離原計畫：design 只寫加標記。實際上沒定的那幾張同時拿掉「看證據，合併或退回」這類要廠主做什麼的字（產線圖卡的第三行、待決定列表、手機首頁）。留著就是在叫廠主決定，方案的清單卡也沒有這一句_
  - _偏離原計畫：`queuePending` 時改用載入的那一份任務，design 寫手機其他頁，實際做在 `useGateWatch`，電腦的分頁標題也一起。背景讀取十秒後回來的清單不知道佇列還沒定，不換的話標題會把它算回去_
  - 新檔 `src/web/state/QueueCheckChip.tsx`，藍色，字是「確認是否在合併中」，放在「合併中」標記的位置
  - 任務卡、待決定列表、待決定卡的列、手機首頁都帶它。大卡不寫「決定」
  - 手機打開時有沒定的任務就停在待決定頁，導覽那一格不變灰
  - 通知：這一筆照樣記成看過，只是不算進數字。讀完回到原本的段落，不當成新到的
  - 手機其他頁：`queuePending` 時，通知與數字改用載入的那一份任務
  - 檔案：`src/web/standing/StatusCard.tsx`、`src/web/standing/WaitingList.tsx`、`src/web/standing/cells.ts`、`src/web/map/MapCard.tsx`、`src/web/mobile/MobileHome.tsx`、`src/web/notify/useGateWatch.ts`、`src/web/App.tsx`、`src/web/styles.css`
  - 可觀察完成狀態：測試裡沒定的任務帶標記，佇列讀完標記消失，排在佇列裡的改標「合併中」，其餘回到原本的分段與筆數。`pending` 變回正常時不送新通知。只有沒定的任務時手機停在待決定頁。沒有沒定的任務時沒有任何標記
  - 驗證站證據：電腦與 390 寬手機都要。情境「合併佇列：還沒讀到」：卡片與待決定列表帶「確認是否在合併中」，數字不含它。30 秒後標記消失、數字回來
  - _Requirements: 5.1, 5.3, 6.1, 6.6, 6.7, 6.8_
  - _Boundary: 沒定的任務怎麼算、怎麼排_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2793 task-run-log-3 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2806 next-decision | 不是，只是改同一批檔案。它管送出之後的那一筆，這一份管佇列還沒定的那一筆 | 不用等 |
| #2826 article-image-source | 不是，只是改同一個檔案（`src/web/App.tsx`、`.factory/contract.json`） | 不用等 |
| #2877 browser-tab-product | 不是，只是改同一個檔案（`src/web/App.tsx`）。它改標題的名稱，這一份改數字 | 不用等 |
