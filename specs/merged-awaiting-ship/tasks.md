# 實作任務 — merged-awaiting-ship

順序是 1 → 2 → 3。4 等 2。每一個頂層項目是一筆子任務。每一筆的測試檔跟著改，放在原檔旁邊。

- [x] 1. 預覽演出合併之後的幾段
- [x] 1.1 預覽的變化認得合併、上線站在跑、關掉
  - `src/server/poll/overlay.ts` 的變化檔，每一筆任務多三個可省略的欄位：`merged_at`、`running_station`、`closed_at`。意思照 `design.md` 第 6 節 A
  - `merged_at` 讓這筆任務的 PR 在所有讀 PR 的入口都是已合併
  - `closed_at` 讓這筆任務不在開著的清單，單筆讀回已關
  - `src/server/routes/poll.ts` 把 `running_station` 併進在跑的站
  - 只有 seed 模式讀。GitHub 模式帶了也沒有作用
  - 可觀察完成狀態：測試裡三個欄位各自生效。型別不對時整套演法當沒帶。GitHub 模式的重讀跟今天一樣
  - _Requirements: 5.1_
  - _Boundary: 預覽演出合併之後的幾段_
- [x] 1.2 兩筆初始資料與情境登記
  - #9840：帶 `fac-evidence`，開著的 PR #9842，有證據留言，排進 `seed/merge-queue.json`
  - #9841：帶 `fac-evidence`，已合併的 PR #9843。`seed/dispatch-waiting.json` 加一筆 `worker-failed`，時間晚於合併時間
  - 兩筆的時間線都要提到自己的 PR
  - 新檔 `seed/poll/ship-waiting.json`、`ship-running.json`、`ship-gone.json`。每一個寫完整的那一段，不靠前一個
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加兩條，`name`、`how`、`from` 照 `design.md` 第 6 節 A
  - 寫死筆數的現有測試與 `scripts/seed-verify.mjs` 撞到的話一起改
  - 可觀察完成狀態：照情境的網址重讀四次，#9840 依序是「PR 開著而且在佇列裡」「PR 已合併」「上線站在跑」「不在清單」。#9841 的等待紀錄讀得到。`contract.json` 有那兩條。`npm test` 全綠
  - _偏離原計畫：design 寫「開首頁看 #9840」就看得到「合併中」，實際上排在佇列裡的排在等廠主的後面，產線圖的框畫不到它，右側視窗的卡又沒有「合併中」字樣。改成 `src/web/map/StationDrawer.tsx` 的卡跟產線圖的卡一樣帶「合併中」（這一筆原本只加預覽資料），情境的 `how` 改寫成點開「驗證關卡」看_
  - _Requirements: 5.1, 5.2, 5.3, 5.4_
  - _Boundary: 預覽演出合併之後的幾段_

- [x] 2. 已合併的任務怎麼算
- [x] 2.1 server 判「上線到哪」
  - `src/shared/model.ts` 加可省略的 `Place.ship`：`"waiting"`、`"running"`、`"failed"`
  - 新檔 `src/server/line/ship.ts`：誰是已合併的任務、三種怎麼判。條件與代號清單照 `design.md` 第 6 節 B
  - `src/server/line/place.ts`：框是上線。狀態與起算時間照 `design.md` 的位置表
  - `src/server/line/derive.ts`：目前這一站是上線
  - `src/server/routes/read.ts`：`toTask` 換掉等廠主的項目
  - 可觀察完成狀態：測試涵蓋七個代號各一個。`evidence`、`held`、合併前的紀錄、沒有 `at`、沒有合併時間都是 `waiting`。在跑蓋過失敗。兩個 PR 照舊是異常。`fac-needs-decision` 換上去後在待裁決，來源是上線。關掉的任務沒有位置
  - _Requirements: 1.2, 1.6, 1.7, 2.1, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.2, 3.4, 3.5, 3.6_
  - _Boundary: 已合併的任務怎麼算_
- [x] 2.2 筆數、清單與通知
  - 新檔 `src/shared/ship.ts`：`Place` 進去，出來「等上線」「上線中」「上線沒成功，看留言」或空的
  - `src/shared/gate-notify.ts`：`waiting`、`running` 不算關卡
  - `src/server/notify/derive.ts`：這兩種的驗證關卡通知標成處理過，去處是上線，時間是合併時間
  - `src/shared/waitingLine.ts`：`failed` 回「上線沒成功，看留言」。另兩種回空的
  - 現有用 #804 與 `merged` 代號、期待「準備上線」的測試跟著改
  - 可觀察完成狀態：測試裡等上線與上線中的任務不在待決定任務、不在任何待決定筆數、分頁標題不算它、不發要決定的通知。等上線算待派工，上線中算進行中。上線沒成功的列在親自決定。手機的數字走同一份
  - _Requirements: 1.1, 1.3, 1.4, 1.6, 2.4, 2.5, 3.1, 3.3, 4.1_
  - _Boundary: 已合併的任務怎麼算_
- [x] 2.3 名詞表
  - `CONTEXT.md` 的「這個產品」加「等上線」「上線中」，各寫 `_避免_`
  - 「親自決定」「自動決定」「合併中」裡講到 PR 合併之後、任務還沒關的句子跟著改
  - 「工廠運作」那一節不動
  - 可觀察完成狀態：`CONTEXT.md` 有這兩個詞。沒有任何一句還說合併過的任務在等廠主，除非是上線沒成功
  - 驗證站證據：電腦與 390 寬手機都要。情境「合併之後：依序四段」：每一段首頁的「待決定任務」筆數，#9840 在哪一框。情境「合併之後：上線沒成功」：#9841 在「上線」框、算親自決定
  - _Requirements: 6.1, 6.2_
  - _Boundary: 已合併的任務怎麼算_

- [x] 3. 畫面寫出等上線與上線中
- [x] 3.1 卡片、清單、任務頁的字
  - 有 `Place.ship` 時，原本寫「待派工」「進行中」「看證據，合併或退回」的地方改寫 `src/shared/ship.ts` 給的字
  - 檔案：`src/web/map/MapCard.tsx`、`src/web/state/StateIcon.tsx`、`src/web/state/AutoMark.tsx`、`src/web/task/steps.ts`、`src/web/task/stations/shipSteps.ts`、`src/web/task/stations/Ship.tsx`、`src/web/detail/Now.tsx`、`src/web/decide/Header.tsx`
  - 上線站「已等」多久從 `Place.since` 算
  - `src/shared/task-stations.ts`：`failed` 時輪到廠主的是上線站
  - 不加新的全域 class
  - 可觀察完成狀態：測試在電腦與手機各驗三種值。卡片、清單、任務頁的步驟與標頭寫同一個字。沒有 `Place.ship` 的任務跟今天一樣
  - _偏離原計畫：列的檔案不夠寫出同一個字。右側視窗的卡、子任務清單、右欄、手機頂端、合併前的舊紀錄（停下來的畫面與等待原因）也要改，一併改了_
  - _偏離原計畫：任務內文要「誰處理」寫「自動」。只改那一格顯示的字，分法、篩選與通知照舊_
  - _Requirements: 2.2, 2.3, 3.3, 4.2, 4.3_
  - _Boundary: 畫面寫出等上線與上線中_
- [x] 3.2 合併過的不給合併與退回
  - `src/web/actions/StepBack.tsx`：有 `Place.ship` 就沒有退回
  - `src/web/mobile/MobileGatePage.tsx`：有 `Place.ship` 不進驗證關卡的手機頁
  - `src/web/article-annotate/gateDoc.ts`：有 `Place.ship` 不給批註證據
  - `src/server/routes/actions.ts`：合併過任務的退回要求拒絕，說明已經合併
  - 可觀察完成狀態：測試裡三種值在電腦與手機都沒有合併、退回、批註的鈕。直接打退回的路由被拒絕，GitHub 上沒有多任何事件
  - _偏離原計畫：手機「待決定」清單裡上線沒成功的卡，原本連到驗證關卡的手機頁，那一頁不再給合併過的任務進。design 沒寫改連哪裡，改連手機的任務頁。驗證關卡的批註除了 `gateDoc.ts`，`Verify.tsx` 的證據文字與手機清單的卡也一起拿掉_
  - 驗證站證據：電腦與 390 寬手機都要。情境「合併之後：依序四段」：每一段卡片與任務頁的字，合併過之後沒有合併與退回，中間沒有出現「看證據，然後合併或退回」。情境「合併之後：上線沒成功」：卡片、清單、任務頁都寫「上線沒成功，看留言」
  - _Requirements: 1.5, 4.4_
  - _Boundary: 畫面寫出等上線與上線中_

- [x] 4. 合併那一刻不閃回看證據
- [x] 4.1 佇列經過帶回合併時間
  - `src/shared/queue.ts` 的 `QueueTrail`（`ok`）加可省略的 `merged_at`
  - `src/server/source/github.ts` 的經過查詢多要 `mergedAt`。不多打請求
  - `src/server/source/seed.ts` 從 `seed/merge-queue.json` 可省略的 `merged`（PR 編號對時間）回 `merged_at`
  - `src/server/line/queue.ts` 的 `QueueInput` 加可省略的 `merged`
  - `src/server/routes/read.ts`：`toTask` 把 `merged` 裡的 PR 當成已合併、帶那個時間
  - 可觀察完成狀態：測試裡 PR 清單寫開著、佇列沒有它、經過寫已合併，任務的 `Place.ship` 是 `waiting`，沒有「看證據，然後合併或退回」。經過讀失敗、佇列讀不到時跟今天一樣。一次組任務讀經過的次數跟今天一樣，超過就紅
  - _Requirements: 2.10_
  - _Boundary: 合併那一刻不閃回看證據_
- [x] 4.2 背景通知也看得到已合併的 PR
  - `src/server/poll/light-read.ts`：不補讀 PR 的那條路，對開著、帶 `fac-evidence` 的任務照樣補讀時間線提到的 PR
  - 其他任務照舊不補
  - 可觀察完成狀態：測試裡背景通知讀到合併過的任務時，它是等上線，不算進通知。同一個 PR 在 5 分鐘內最多讀 1 次，超過就紅
  - 驗證：沒有可操作的畫面
  - _Requirements: 2.10_
  - _Boundary: 合併那一刻不閃回看證據_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2793 task-run-log-3 | 不是，只是改同一個檔案（`.factory/contract.json`），加的是另一條情境 | 不用等 |
| #2806 next-decision | 不是，只是改同一批檔案。它管送出之後的那一筆，這一份管合併之後的那一筆 | 不用等 |
| #2826 article-image-source | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2886 spec-branch-fast | 不是，只是改同一個檔案（`src/server/source/github.ts`） | 不用等 |
| #2887 load-queue-late | 不是，只是改同一批檔案。它加佇列還沒定，這一份加合併之後到哪 | 不用等 |
