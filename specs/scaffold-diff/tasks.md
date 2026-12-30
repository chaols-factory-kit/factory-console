# 實作任務 — scaffold-diff

要你判斷的是拆法與先後：分成 4 筆子任務，一筆接一筆做，不並行。前兩筆沒有畫面，第 3 筆起看得到「與腳手架差異」頁。

每一筆都照 `design.md`。畫面照原稿 `docs/design/factory-outer-loop/`，效力是必須遵循。原稿與 `design.md` 不一樣的地方，只有需求「故意不照參考做的地方」與設計第 11 節廠主選 A 的三題，照它們做。

- [x] 1. 升級狀態
  - _Depends: none_
  - 驗證：沒有可操作的畫面
- [x] 1.1 讀升級檔並推導狀態
  - `src/shared/scaffold-diff.ts`：型別與三個標籤名。
  - `src/server/local/scaffold-upgrade.ts`：讀升級檔與安裝版本，逐欄檢查。讀檔走 `src/server/local/fs-cache.ts`，不然 `check:fs-reads` 會紅。
  - `src/server/scaffold/view.ts`：狀態推導與升級卡，照 `design.md` 6.1 的兩段判法。版本從任務標題認。
  - 可觀察完成狀態：`view.test.ts` 看得到推導表 12 列各一個結果，升級卡的每一個條件各有成立與不成立。檔案不在、不是 JSON、缺欄位、有 `diff.error` 各回 `ok: false` 與原因。原因裡沒有本機路徑。長短版本比得出是同一版。
  - _Requirements: 2.10, 2.11, 4.6, 4.8, 5.1, 5.5, 6.3, 6.4, 6.5, 6.6, 7.1, 7.2, 7.3, 7.4_
  - _Boundary: 升級狀態_
  - _偏離原計畫：`design.md` 6.1 寫 `checks.gates.looser` 是名稱的清單、第 11 節第 1 題寫腳手架不給是哪幾格。腳手架升級後每一項是 `{title, gates}`，改成帶 `{title, gates: string[]}` 給前端；只有名稱的舊格式與沒寫的，`gates` 是空的。第 2 項的 `released` 要比的是各項的 `title`。第 3 項的確認視窗與三列檢查有格子就列出放掉哪幾格，空的才寫「腳手架沒有寫是哪幾格」_
- [x] 1.2 讀升級任務、讀取路由、任務清單排掉它們
  - `src/server/source/types.ts`、`github.ts`、`cached.ts`、`seed.ts`：加 `listUpgradeRequests()`。型別檢查要求的假來源一起補。
  - `listTasks`、`listOpenTasks`、`listTasksSince` 不回升級任務，`getTask` 回 `deleted`。
  - `src/server/routes/scaffold-diff.ts`：`GET /api/scaffold-diff`，只讀。掛進 `src/server/app.ts`，兩個檔案的路徑由 `src/server/main.ts` 給。
  - GitHub 的結果記 10 秒，並提供清掉它的方法，給第 2 項用。
  - `docs/tech-spec.md` 的資料模型加一列。
  - 可觀察完成狀態：測試看得到帶 `fac-upgrade` 或 `fac-upgrade-skip` 的任務不在三種清單裡，單筆讀取回 `deleted`。升級任務讀不到時路由回 `ok: false`。請求預算的測試是 10 秒內讀路由多次只讀一次升級任務，超過就紅。讀路由不送任何寫入。
  - _Requirements: 1.3, 4.6, 7.5, 7.6_
  - _Boundary: 升級狀態_
- [x] 1.3 預覽造得出每一種狀態
  - `seed/scaffold-diff/<名>.json`，名字照 `design.md` 6.1 的表，共 11 個。
  - `?seed-scaffold=<名>` 只有 seed 模式讀，名字只認那 11 個。沒帶是 `available`。預覽不讀 `manifest.json`。
  - 在 `.factory/scenarios/` 登記情境：一個名字一個檔案 `3082-<名>.json`，欄位是 `name`、`how`、`from`，再加 `"tasks": "all"`。`how` 照 `design.md` 6.1。
  - 資料要有極端的量：很多項、很長的標題、一項沒有白話說明。
  - `loosen` 與 `waiting` 帶會讓關卡變鬆的項目，不然確認視窗沒有東西可列。
  - 可觀察完成狀態：測試看得到 11 個名字的路由各回表上寫的狀態，`unknown` 回 `ok: false`。`waiting` 與 `stopped` 帶升級卡。不認得的名字不會讀到別的檔案。
  - _Requirements: 2.11, 7.3, 9.4_
  - _Boundary: 升級狀態_

- [x] 2. 升級事件
  - _Depends: 1_
  - 驗證：沒有可操作的畫面
- [x] 2.1 三個事件與三支送出路由
  - `src/server/events/writer.ts`：升級、略過、確認。標籤名寫死，呼叫端傳不進別的。標題裡版本前面有半形空格。
  - `src/server/routes/actions.ts`：`POST /api/scaffold-diff/upgrade`、`/skip`、`/confirm`，掛在現有的 `route()` 上。
  - 送出前重讀、重算狀態。能不能送照 `design.md` 6.2 的表。內容過期回「內容變了，請重新看一次」。
  - 送成功後清掉第 1 項記住的 GitHub 結果。
  - 可觀察完成狀態：`writer.test.ts` 與 `scaffold-actions.test.ts` 看得到三個事件的標題、內文、標籤。每一個不送的條件都沒有送出任何事件。每一次只動一筆任務。出了新版或放掉的項目變多時，確認送不出去。沒有憑證不送。
  - _Requirements: 3.3, 3.4, 3.5, 4.1, 4.2, 5.3, 6.1_
  - _Boundary: 升級事件_
  - _偏離原計畫：`design.md` 6.2 寫 `released` 排序後等於現在的 `looser` 加 `unknown`，當時兩邊都是名稱的清單。現在 `looser` 每一項是 `{title, gates}`，所以 `released` 照原樣送 `[...looser, ...unknown]`（型別 `ScaffoldReleased`），放掉的格一起比、先後不算。同一項後來多放掉一格也送不出去（任務留言要求）。第 1.1 項偏離裡寫的「比各項的 `title`」不照做。第 3.3 項送確認時照這個形狀_
  - _偏離原計畫：`design.md` 6.2 的條件表沒有「同版略過還開著」這一條。派工由新到舊處理任務，舊的略過最後才做，會把剛開的升級收掉。改成同版還有開著的略過任務時不送，回「剛剛按了略過，等它處理完再升級」（廠主退回時決定）。停下來等確認的那一版，「升級」鈕走 `confirm`，所以 `upgrade` 與 `confirm` 兩支都擋。第 3.3 項照樣把這句當送失敗的原因顯示_
- [x] 2.2 改寫 `SPEC.md`「不做的事」
  - 加一條自己的條目：整版升級腳手架與略過是控制台的按鈕，只落成 GitHub 事件，由派工接手。控制台自己不改 `fac-*` skill。
  - 「不改 `fac-*` skill，也不改工廠宣告」那一條的字不動，只在它後面加新的一條。#3081 會改寫那一條，分開寫才不會互相蓋掉。
  - 不動不變量。
  - 可觀察完成狀態：`SPEC.md`「不做的事」多一條，寫得到「整版升級」「略過」「GitHub 事件」「派工」「控制台自己不改 `fac-*` skill」。「不變量」那一節沒有改動。
  - _Requirements: 8.1, 8.2_
  - _Boundary: 升級事件_

- [x] 3. 差異頁
  - _Depends: 1, 2_
  - 原稿的需求：2.1 到 2.6、2.8、3.1、4.4、4.5、7.1、7.2、9.1（`upgrade.png`、`latest.png`、`phone-upgrade.png`、`mock.html`）。
- [x] 3.1 網址與兩個殼
  - `src/web/route.ts`：`#/scaffold-diff` 與 `#/m/scaffold-diff`。`src/web/App.tsx`、`src/web/load/pageNeeds.ts` 跟著接。
  - `src/web/nav/navModel.ts` 的麵包屑：做的時候 `#/outer-loop` 那一頁已經在 code 裡，中間一段寫「工廠外迴圈」連過去。還沒有就寫「外迴圈紀錄」，並在 PR 內文「給其他任務」寫明請 #3081 換掉。
  - `src/web/mobile/MobileShell.tsx`：手機這一頁亮「更新日誌」。
  - 開頁次數：`src/shared/page-opens.ts` 加「與腳手架差異」，`src/web/page-opens/record.ts` 兩個網址歸到它。
  - 展示版打開這個網址，畫更新日誌。
  - 可觀察完成狀態：測試看得到兩個網址各開到這一頁，麵包屑三段與連結正確，開一次記一次開頁。展示版打網址看到的是更新日誌。
  - _Requirements: 1.2, 2.1, 9.2, 9.5_
  - _Boundary: 差異頁_
- [x] 3.2 各種狀態的內容
  - `src/web/scaffold/ScaffoldDiffPage.tsx`、`ScaffoldDiffPage.module.css`、`api.ts`、`useScaffoldDiff.ts`。
  - `api.ts` 把頁面網址的 `seed-scaffold` 與 `seed-action` 帶給請求。
  - 標題、改動清單、檢查區、按鈕的有無照 `design.md` 6.3 的表。每個欄位的來源照同一節。
  - 腳手架給的字全部當純文字畫。顏色只用主題變數。
  - 手機寬度改前、改後上下排。很長的字換行，不截掉。
  - 只有 `upgrading` 每 10 秒重讀一次。分頁看不見時不重讀。
  - 可觀察完成狀態：`ScaffoldDiffPage.test.tsx` 看得到每一種狀態的標題與按鈕有無。打開時第一項展開，按一列收起與展開。只有 1 項時沒有「要一起裝」那一句。兩版同一天時日期後面有時間。帶 `<b>` 的字照字面顯示。請求預算的測試是打開讀 1 次、展開 0 次，不是 `upgrading` 時不重讀，超過就紅。
  - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.11, 2.12, 3.1, 3.2, 5.2, 7.1, 7.2, 7.3, 7.4, 7.5, 9.1, 9.2, 9.3, 9.4_
  - _Boundary: 差異頁_
  - _偏離原計畫：`design.md` 的檔案清單之外多兩個檔案：`words.ts`（放掉哪幾格的說法）、`ChangeDetail.tsx`（改前、改後，清單與確認視窗共用）。`design.md` 沒寫的字由實作定：檢查沒過的那幾句、派工沒寫原因時的兩句。打勾打叉用圖示元件，不用文字符號（守門測試不准）_
- [x] 3.3 按鈕與確認視窗
  - 「升級」「略過」接第 2 項的三支路由。
  - `src/web/scaffold/ConfirmDialog.tsx`：列出每一個放鬆的項目與改前、改後，固定寫「腳手架沒有寫是哪幾格」。按「我了解」才送。手機的返回鍵只關視窗，用 `useBackCloses`。
  - 送成功先換成「正在升級」或「這一版已略過」。送失敗寫原因，畫面不換。
  - 可觀察完成狀態：測試看得到改過共用檔案或有要手動改的檔案時「升級」不能按、「略過」能按。只有關卡那一項沒過時「升級」能按。確認視窗按「取消」0 次送出，按「我了解」送 1 次確認。送出失敗看不到「正在升級」。
  - 驗證站證據：情境 `available`、`long`、`loosen`、`blocked`、`upgrading`、`waiting`、`stopped`、`skipped`、`latest`、`latest-docs`、`unknown`。電腦 1280 與手機 390，含深色。展開一項、`waiting` 按「升級」開確認視窗。`available` 加 `seed-action=ok` 與 `fail` 按「升級」與「略過」。
  - _Requirements: 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.3, 5.4, 6.1, 6.2, 6.5, 9.2, 9.3_
  - _Boundary: 差異頁_
  - _偏離原計畫：`design.md` 6.3 與上面寫確認視窗固定寫「腳手架沒有寫是哪幾格」。腳手架現在會寫放掉的格（任務 #3304 留言，以它為準），改成每一項列放掉的格，用工廠設定選單上的名稱；那一項沒寫格子才寫那一句。三列檢查的關卡那一列同一個做法_
  - _偏離原計畫：`design.md` 只寫正在升級時重讀。另外在每次送出之後（成功或失敗）讀一次，內容換了廠主才看得到_

- [x] 4. 入口與紀錄
  - _Depends: 3_
  - 原稿的需求：1.1（`log.png`）。
- [x] 4.1 外迴圈紀錄的提示與小連結
  - `src/web/scaffold/ScaffoldDoor.tsx`，放進 `src/web/factorylog/FactoryLogPage.tsx` 的標題下。各狀態的字照 `design.md` 6.4。
  - 打開讀一次，之後每 30 秒。分頁看不見時不重讀。展示版不畫，也不讀。
  - 可觀察完成狀態：測試看得到 `available` 是有外框的一整列，其他狀態各是一行小連結，按了到差異頁。展示版沒有提示也沒有打這支路由。開 60 秒最多讀 3 次，分頁藏起來 0 次，超過就紅。
  - 驗證站證據：情境 `available`、`latest`、`unknown`、`skipped`、`upgrading`、`stopped` 開 `#/outer-loop-log` 與 `#/m/outer-loop-log`。`available` 按提示到差異頁。
  - _Requirements: 1.1, 1.2, 1.4, 4.8, 6.3, 9.2, 9.3, 9.5_
  - _Boundary: 入口與紀錄_
  - _偏離原計畫：`design.md` 的檔案清單之外多一個 `ScaffoldDoor.module.css`。每 30 秒讀一次的那一段寫在既有的 `useScaffoldDiff.ts` 裡（`useScaffoldWatch`），提示與升級卡共用_
- [x] 4.2 待決定的升級卡
  - `src/web/scaffold/ScaffoldWaitingCard.tsx`，放進 `src/web/standing/WaitingList.tsx` 與 `src/web/mobile/MobileHome.tsx` 最上面、分段之上。
  - 寫「腳手架升級停下來了」與原因，點了開差異頁。它不算進「N 筆」。
  - 可觀察完成狀態：測試看得到 `card` 有值時兩個殼都有卡片，沒有值時沒有。有卡片時不寫「沒有任務待決定」。`available` 沒有卡片。首頁既有的請求預算測試照舊過。
  - 驗證站證據：情境 `waiting`、`stopped` 開首頁 `#/` 與 `#/m`，電腦與 390 寬手機，含深色。點卡片到差異頁。情境 `available` 的首頁沒有卡片。
  - _Requirements: 1.3, 5.1, 5.2, 5.5, 6.6, 9.2, 9.3_
  - _Boundary: 入口與紀錄_
  - _偏離原計畫：上面寫「首頁既有的請求預算測試照舊過」。`home-request-budget.test.tsx` 沒有改，照舊過。另外三支數「全部請求」的測試（兩支 `App.liveAge`、`PagerPreload`）跟 `design.md` 第 8 節的每 30 秒讀一次對不上：改成升級卡這一支分開數、各自定上限，其他請求的上限不變。停止派工那一支本來就是這樣數的_
- [x] 4.3 紀錄裡的升級列
  - `src/shared/factory-log.ts`：升級列加 `count`。
  - `src/server/local/ledger-entries.ts`：認得四欄的升級列。認法、併列、項數、切法照 `design.md` 6.4。
  - `src/web/factorylog/FactoryLogPage.tsx`：標題用 `count`。超過 5 項最後一列寫「另有 M 項，帳本沒有記」。
  - `seed/factory-log.md`：加四欄的升級列，一列 2 項、一列超過 5 項。
  - 可觀察完成狀態：`ledger-entries.test.ts` 看得到四欄列認成升級、跟同一版的十欄列併成一列、切出的數量不對時整格當一項、超過 5 項時有另外幾項。
  - 驗證站證據：情境「外迴圈紀錄：預設」，點開兩列升級列。電腦與 390 寬手機。
  - _Requirements: 4.7, 5.5_
  - _Boundary: 入口與紀錄_
  - _偏離原計畫：四欄列與同一版的十欄列併成一列時，項目與項數只用四欄列的，十欄列只出日期與影響哪幾站（`design.md` 沒寫十欄列的標題怎麼辦，兩邊都列會重複算）。「工廠外迴圈」頁的歷史（`OuterHistory.tsx`，不在檔案清單）標題也改用帳本寫的項數，兩頁才不會寫出不同的數字_
  - _偏離原計畫：`design.md` 6.4 寫升級列是四欄、最多 5 項。那是舊的寫法，腳手架的升級程式現在照帳本的表頭寫十欄、每一項都列（腳手架 #380），照原本的認法真的紀錄點不出項目。改成四欄與十欄的「N 項：…」都認：切出的數量等於 N 就每一項都列；等於 5 而 N 更大才列 5 項加「另有 M 項，帳本沒有記」；其他整格當一項、不寫另有幾項（那一格裡可能每一項都在）。上面「四欄列與十欄列併成一列」現在是照「N 項」那一列（任務留言退回時要求）_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3081 | 不是，只是改同一批檔案。它做「工廠外迴圈」那一頁、外迴圈卡與 `fac-outer` 的事件。這一份做差異頁、升級卡與升級的三個事件。`SPEC.md`「不做的事」兩邊各寫各的條目 | 不用等。麵包屑中間那一段照第 3.1 項 |
| #3204 | 不是。這一份只在它的開頁清單加一列 | 不用等。清單已經在 code 裡 |
| #3255 | 不是，只是改同一個檔案。它改機器用量的型別與檔案路徑 | 不用等 |
