# 實作任務 — station-drawer-card

來源任務：#3061。

兩筆子任務，順序是 1 再 2。子任務 2 的驗證站要用子任務 1 加的資料與情境。

原稿在 `docs/design/station-drawer-card/`，效力是必須遵循，只照 B+C：`README.md`、`mock.html` 的 B+C 那一欄、`shots/bc-light.png`、`shots/bc-dark.png`、`shots/bc-360.png`。

| 子任務 | 負責的驗收條件 | 原稿 |
|---|---|---|
| 1 | 8.1、7.7 | 不碰畫面的版面 |
| 2 | Requirement 1 到 6 全部、7.1 到 7.7、8.2 | 照上面五個路徑 |

- [x] 1. 抽屜情境的初始資料
- [x] 1.1 補開子任務 2/5 的那一組
  - 新增 `seed/issues/9880.json`，主任務。新增 `seed/issues/9881.json`、`seed/issues/9882.json`，它的兩筆子任務
  - 新增 `seed/specs/drawer-spawning/spec.json`（`issue` 9880，`phase` 是 `implementing`）與 `tasks.md`（五個頂層項目）
  - 做法照 `seed/specs/parent-demo/` 與 `seed/issues/811.json`。只加資料，不改預覽專用的程式
  - `seed/` 的編號被用掉了就換沒用過的，1.4 的 `how` 跟著改。1.2、1.3 相同
  - 可觀察完成狀態：預覽產線圖的規格框有 #9880，它的卡寫「等待規格站補開子任務 2/5」
  - _Requirements: 8.1_
  - _Boundary: 抽屜情境的初始資料_
  - _偏離原計畫：design 沒寫等級。規格框在 1280 與 1920 寬只畫得下 2 張，沒分級的新卡排在最後、收進「＋N 筆」。改成 #9880、#9883、#9885 帶 `fac-sev-normal` 排到最前面；1280 寬看得到 #9880、#9883，三張一起看要 2560 寬，`how` 寫明_
- [x] 1.2 子任務都關了、在等合併的那一組
  - 新增 `seed/issues/9883.json`，主任務。新增 `seed/issues/9884.json`，它的子任務，已關掉
  - 新增 `seed/pulls/9890.json`，分支 `task/9884`，還開著
  - 新增 `seed/specs/drawer-merging/spec.json`（`issue` 9883，`phase` 是 `implementing`）與 `tasks.md`（一個頂層項目）
  - 可觀察完成狀態：預覽產線圖的規格框有 #9883，它的卡寫「子任務都關了，等合併」
  - _Requirements: 8.1_
  - _Boundary: 抽屜情境的初始資料_
- [x] 1.3 四筆開著的子任務的那一組
  - 新增 `seed/issues/9885.json`，主任務。新增 `seed/issues/9886.json` 到 `seed/issues/9889.json`，四筆開著的子任務，狀態各不同
  - 新增 `seed/specs/drawer-children/spec.json`（`issue` 9885，`phase` 是 `implementing`）與 `tasks.md`（四個頂層項目）
  - 可觀察完成狀態：預覽產線圖的規格框有 #9885，它的卡寫「等待子任務」、三個子任務編號與「另 1 筆」
  - _Requirements: 8.1_
  - _Boundary: 抽屜情境的初始資料_
  - _偏離原計畫：design 的檔案清單沒有 `seed/dispatch-running.json`。「進行中」只看這個檔，#9886 加進去，四筆子任務才有四種狀態（進行中、待決定、等待中、待派工）_
- [x] 1.4 登記情境
  - 改 `.factory/contract.json` 的 `preview.scenarios`，加一條。`name` 是「站的抽屜：每一種說明」，`from` 是 `specs/station-drawer-card/`
  - `how` 照 `design.md` Boundary 1「要看的／開哪一站、看哪一筆」那張表的每一列寫
  - #108、#109、#260、#302、#9200 落在哪一站，在預覽開一次確認，不對就改 `how`
  - 可觀察完成狀態：`preview.scenarios` 有這一條，`how` 涵蓋那張表的每一列；`npm test`、`npm run build`、`npm run check:secrets`、`npm run seed:verify` 全部通過
  - 驗證站證據：情境「站的抽屜：每一種說明」，錄產線圖上 #9880、#9883、#9885 三張卡
  - _Requirements: 8.1, 7.7_
  - _Boundary: 抽屜情境的初始資料_
  - _偏離原計畫：design 的檔案清單沒有三個變化檔。`clear.json` 要把新的待決定 4 筆（#9880、#9883、#9885、#9887）也換掉；`move-three.json` 的 #251 與 `hold-fast.json` 的 #321、#322 加 `fac-sev-notice`，不然帶等級的新卡佔掉規格框前 3 位，這兩個情境搬進來的卡看不到。既有測試裡寫死的清單（規格名稱、等廠主編號、各種「缺一種」要拿掉的編號）照慣例補上新編號_

- [x] 2. 兩張卡同一份資料
- [x] 2.1 關聯帶出抽屜要的兩件事
  - `src/shared/waiting-on.ts`：`BlockView` 的 `children` 加 `all`，是全部還開著的子任務。`open` 與 `more` 照舊
  - 匯出 `readRelations(task, relations)`，回 `ok`、`failed`、`pending`，判法用現有那一套
  - `src/shared/waiting-on.test.ts` 照新欄位改
  - 可觀察完成狀態：測試裡，四筆開著子任務的主任務，`open` 三筆、`more` 是 1、`all` 四筆；關聯讀不到與還沒讀到的任務，`readRelations` 分別回 `failed` 與 `pending`
  - _Requirements: 3.9, 3.10, 4.3_
  - _Boundary: 兩張卡同一份資料_
  - _偏離原計畫：design 寫 `all` 是必填。`MapCard.test.tsx` 與 `stations.test.tsx` 手寫舊的 `children` 值，2.3 要求前者一個字不改，必填的話型別檢查不過。型別寫成 `all?`，`waitingOn` 一定填_
- [x] 2.2 卡片資料 `cardFacts`
  - 新增 `src/web/map/cardFacts.ts`，型別與欄位照 `design.md` 的「卡片資料」。純函式，不讀時鐘、不發請求
  - 固定的字只寫在這個檔。「來源不明」給抽屜的是「不明」，規格那一行寫 `spec_stage` 原字
  - 新增 `src/web/map/cardFacts.test.ts`
  - 可觀察完成狀態：`cardFacts.test.ts` 通過，蓋到 `design.md` 欄位表的每一列，含關聯讀不到、主任務不在清單、超過三筆子任務
  - _Requirements: 3.3, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 4.6, 4.7, 4.8, 5.3_
  - _Boundary: 兩張卡同一份資料_
- [x] 2.3 產線圖的卡改從卡片資料取內容
  - `src/web/map/MapCard.tsx`：內容改從 `cardFacts` 拿，資訊元素掛 `data-fact`。版面與字不改
  - `src/web/state/useHandlingCtx.ts` 新增 `useAutoNumbers(tasks, relations)`，`src/web/map/PipelineMap.tsx` 改用它
  - 可觀察完成狀態：`MapCard.test.tsx`、`blocked.test.tsx`、`waiting-line.test.tsx` 一個字不改就通過
  - _Requirements: 5.3, 5.4_
  - _Boundary: 兩張卡同一份資料_
  - _偏離原計畫：design 的檔案清單沒有這幾處。狀態圖示、「自動」、「確認是否在合併中」與「of #N」的元件各加一個 `fact` 參數掛 `data-fact`（`MapCard.test.tsx` 要狀態圖示維持直接子元素，不能多包一層）。`classify.ts` 的「關聯讀取失敗」那一句改從 `cardFacts.ts` 拿。`MapCard.queue.test.tsx` 一條比對「合併中」原始碼的式子補上 `data-fact`_
- [x] 2.4 抽屜的卡與順序
  - `src/web/map/StationDrawer.tsx`：`StationCard` 照 `design.md`「抽屜的卡」與原稿重做
  - 第一行左邊是編號、等級的文字標籤、「自動」。右邊照 `design.md` 那張表的三種情況。待決定算不出等多久，寫「不知道等多久」
  - 完整標題換行不截斷。「合併中」「確認是否在合併中」照舊在標題下面。不寫「of #N」，子任務照舊拿掉標題開頭的「英文代號 子任務 K：」
  - 說明順序：原因、規格、來源、等待、等待子任務、關聯、主任務、子任務。沒有說明就不畫 `div.sc-notes`
  - 「原因」的字第一行右邊已經寫了（等上線、上線中），就不重寫一行。有完整理由時，整行是指到這一筆的連結，帶 `title`，`tabIndex` 是 -1
  - 擋住者與還開著的子任務全部列出，每一組「狀態圖示加編號」是一個連結。主任務掛的擋住者有說明
  - 「主任務」那一行只有編號是連結。主任務不在清單就只寫編號
  - `a.sc-main` 用 `::after` 鋪滿整張卡，別的任務的連結疊在上面。抽屜的卡沒有任何按鈕
  - 抽屜的 `tasks` 改傳全部任務，自己取這一站並用 `orderInBox` 排；新增 `relations`；拿掉 `kinds`。`src/web/Home.tsx` 與 `src/web/mobile/MobileLine.tsx` 只改這幾個參數
  - 可觀察完成狀態：`StationDrawer.test.tsx` 蓋到每一種第一行與說明；同一組任務，抽屜的順序等於 `orderInBox`；沒有說明的卡沒有 `div.sc-notes`；現有的「請求預算」換成帶說明的任務後仍通過
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 3.1, 3.2, 3.3, 3.4, 3.11, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 6.1, 7.1, 7.4, 7.5, 7.6_
  - _Boundary: 兩張卡同一份資料_
- [x] 2.5 抽屜卡片的樣式
  - `src/web/styles.css`：改現有的 `.station-card` 規則，不另寫第二份。外框的四條規則照 `design.md` 的順序，`bar-unrated` 排在 `holding` 後面
  - 說明區照原稿：分隔線 1px、欄位名欄寬 68px、字 12px、右欄 `minmax(0, 1fr)`。第一行與擋住者可以換行
  - 顏色全部用現有變數。聚焦框畫在整張卡
  - 可觀察完成狀態：讀 `styles.css` 的測試比對得到上面的規則與順序；`npm run check:css-dup` 通過
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 7.2, 7.3_
  - _Boundary: 兩張卡同一份資料_
- [x] 2.6 守著「不少於產線圖」
  - 新增 `src/web/map/cardParity.test.tsx`，三道照 `design.md`「守著的三道」：型別、畫出來的內容、掃 `MapCard.tsx` 原始碼
  - 「標出家族」的按鈕與父、子、兄的標記除外
  - 可觀察完成狀態：`cardParity.test.tsx` 通過；測試裡有反例，證明產線圖卡多一段沒有 `data-fact` 的字時，比對會判失敗
  - _Requirements: 5.1, 5.2_
  - _Boundary: 兩張卡同一份資料_
- [x] 2.7 手機、上一頁、舊測試與名詞表
  - `src/web/mobile/MobileLineDrawer.test.tsx`：手機抽屜用同一張卡；卡上別的任務編號去手機任務頁；按上一頁回到同一站、同一個捲動位置
  - `src/web/home-subtask.test.tsx` 改成抽屜不寫「of #N」。`src/web/ship-screens.test.tsx` 改成上線沒成功寫在「原因」
  - `CONTEXT.md` 的「子任務的 of #N」加一句：抽屜不寫 `of #N`，改寫成「主任務」那一行
  - 可觀察完成狀態：`npm test`、`npm run build`、`npm run check:secrets`、`npm run seed:verify` 全部通過；`CONTEXT.md` 有那一句
  - 驗證站證據：情境「站的抽屜：每一種說明」，抽屜裡每一種說明各錄到一次，亮色與深色
  - 驗證站證據：同一情境，抽屜的卡與產線圖同一筆的卡並排，含待決定（紫框）、等待中（虛線框）、還沒分級（虛線色條）、沒有說明的卡
  - 驗證站證據：同一情境，滑鼠停在「原因」看到完整理由；點擋住者編號去那一筆，按上一頁回到同一站、同一個捲動位置
  - 驗證站證據：同一情境加情境「手機與窄視窗」，手機產線頁的抽屜 360 寬，不破版、不能左右捲
  - _Requirements: 3.4, 4.9, 7.1, 7.2, 7.3, 7.7, 8.2_
  - _Boundary: 兩張卡同一份資料_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。兩邊在 `preview.scenarios` 各加自己的一條 | 不用等 |
| #3068 | 不是，只是改同一個檔案。`preview.scenarios` 各加各的；`styles.css` 它改 `.three-col-mid .text`，這一筆改抽屜卡片；`seed/` 的編號也不重疊 | 不用等 |
