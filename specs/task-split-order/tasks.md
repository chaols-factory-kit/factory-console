# 實作任務 — task-split-order

順序：1 最先。2 與 3 可以同時做。4 等 2、3。5 等 3。4 與 5 可以同時做。

- [x] 1. 預覽內容
- [x] 1.1 五組任務與規格的初始資料
  - 全部是合成的。長相照 `design.md` 的 B1 那張表
  - 任務：`seed/issues/` 加 #9901、#9902、#9910 到 #9917、#9920 到 #9922、#9930、#9931。子任務的標題寫 `<feature> 子任務 K：<名稱>`，前面不加「範例：」
  - 規格：`seed/specs/` 加 `split-wait`、`split-plain`、`split-open`、`split-unreadable`、`split-single`。`split-wait`、`split-plain` 停在拆任務等核准。另外三組的 `phase` 是 `implementing`
  - `split-wait` 的退回歷史放 `seed/spec-versions/split-wait/`：`spec.json.json` 依序是拆任務寫好、退回、再寫好，`tasks.md.json` 放兩版全文。任務上帶退回的留言。做法照 `seed/spec-versions/stepper-returned/`
  - `split-open` 照 `docs/design/task-split-order/subtasks.png`：#9911、#9912、#9913 已上線。#9914 在跑，等前三筆。#9915 等廠主，等 #9912、#9913。#9916 等 #9914、#9915、#9917。#9917 開著
  - #9914 在跑要在 `seed/dispatch-running.json` 加一筆
  - #9922 帶 `relations_fail`，而且要停在關卡上（例如帶 `fac-evidence`）。`seed:verify` 只准關卡上的任務帶它
  - 可觀察完成狀態：seed 來源讀得到上面每一筆任務與五份規格；讀 #9922 的關係會失敗，其他新任務讀得到；`split-wait` 的 `tasks.md` 有四個頂層項目、每個有 `_Depends:`、第一項前有表格、最後一項後有一節、有「對應需求」9 條的、夾一條找不到的、全部找不到的各一行；`split-plain` 沒有 `_Depends:` 而有一句順序說明
  - _Requirements: 範圍界定「預覽的初始資料」_
  - _Boundary: 預覽內容_
- [x] 1.2 檢查、測試與預覽情境跟上
  - _偏離原計畫：規格要子任務標題寫 `split-open 子任務 K：…`，而 `seed-verify.mjs` 的合成標題規則只認 `demo-` 開頭的代號，改成另外放行 `split-open`、`split-unreadable`、`split-single` 這三個名字_
  - `seed/poll/clear.json`：新任務裡算待決定的（帶 `fac-needs-spec`、`fac-evidence` 這一類）都要清掉，不然 `seed:verify` 紅
  - `src/server/source/seed.test.ts`：「恰好有一筆 `relations_fail`」改成兩筆。其他數初始資料筆數的測試一起改
  - `scripts/seed-verify.mjs`：檢查五份規格、它們的任務與拆單的退回歷史還在
  - 改 `.factory/contract.json` 的 `preview.scenarios`：登記七個情境，名稱與網址照 `design.md` 第 9 節那張表，`from` 是 `specs/task-split-order/`
  - 不要改 `seed/traces/` 與 `seed/where-traces/`，它們的內容有雜湊釘住
  - 上面的 `clear.json`、`dispatch-running.json`、`seed.test.ts` 設計第 5 節沒列，不改 CI 會紅
  - 可觀察完成狀態：`npm run seed:verify` 與全部測試綠；拿掉任一份新規格，`seed:verify` 紅；`contract.json` 有那七個情境
  - 驗證站證據：情境「子任務：並排與先後」的子任務清單有六筆；情境「拆單：有 `_Depends:`」開得到 #9901 的拆單
  - _Requirements: 範圍界定「預覽的初始資料」_
  - _Boundary: 預覽內容_

- [x] 2. 子任務分批圖
- [x] 2.1 分批算法
  - 新增 `src/web/task/waves/waves.ts` 的 `buildWaves`。型別與邊界條件照 `design.md` 的 B2
  - 可觀察完成狀態：單元測試涵蓋 B2 邊界表的每一列；六筆的形狀（1、2、3 不等；4 等 1、2、3；5 等 2、3；6 等 4、5 與 #2897）分成三批，第 6 筆的字是「等 4、5、#2897」；沒有任何一筆時不丟例外
  - _Requirements: 2.2, 2.3, 2.6, 2.7, 2.10_
  - _Boundary: 子任務分批圖_
- [x] 2.2 分批圖元件
  - _偏離原計畫：設計 B2 與上面的完成狀態寫「手機時批次字在上」，而必須遵循的原稿（`subtasks-360.png` 與 `mock.html` 640px 以下）批次字在左，改成照原稿：批次字在左（欄寬 64px），框一個一列_
  - 新增 `WaveGraph.tsx` 與 `WaveGraph.module.css`
  - 可觀察完成狀態：元件測試顯示標題「先後順序」、每批寫「第 N 批」、兩筆以上多寫「可以同時做」而一筆不寫、框裡有「K. 名稱」與「等 …」；不給 `extra` 時框不是連結，給了整個框是連結；手機時批次字在上、框一個一列
  - _Requirements: 2.1, 2.4, 2.5, 2.8, 7.3_
  - _Boundary: 子任務分批圖_
- [x] 2.3 子任務清單換成圖
  - 新增 `subtaskWaves.ts`，`SubtaskList.tsx` 改用它。清單留作退路。`SubtaskList` 的參數不變
  - 可觀察完成狀態：測試顯示 `design.md` B2「子任務這一邊」表的每一列各畫出對的東西；四種外框用 `data-tone` 分得出來，其他是一般外框；框裡有任務編號、站、狀態、幾分鐘前，還在等的只寫編號加「等 …」；電腦的框連到 `#/task/<編號>`，手機連到 `#/m/task/<編號>`；「已上線 N／M」照舊；畫出有已關子任務的圖、時鐘走 60 秒，`fetch` 是 0 次
  - 驗證站證據：情境「子任務：並排與先後」的三批與四種外框，電腦與手機，亮色與深色，360 寬沒有橫向捲動，點一個框開到那一筆；情境「子任務：關係讀不到」的清單與那句話；情境「子任務：只有一筆」沒有圖
  - _Requirements: 2.1, 2.9, 2.10, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 7.1, 7.2, 7.3, 7.4_
  - _Boundary: 子任務分批圖_

- [x] 3. 拆單全文
- [x] 3.1 全文畫法
  - 新增 `TasksDoc.tsx` 與 `remarkTasksDoc.ts`，`Text.tsx` 加 `tasksDoc` 選項。對照表照 `design.md` 的 B3
  - 只改語法樹，不改原文字串
  - 可觀察完成狀態：測試用一份沒有勾選的 `tasks.md`，縮排與不縮排各一份：第一項前與最後一項後的內容都在，沒有任何一段要點開，沒有勾選方塊與「做完了」的勾，沒有最上面的大標題，「1.」是二級標題、「1.1」是三級標題，行號沒跑掉；`_Depends: 1, 2_` 顯示「要等：1、2」，`none` 顯示「要等：無」
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 3.5, 3.6_
  - _Boundary: 拆單全文_
- [x] 3.2 目錄與標註
  - `titles.ts` 加 `tocOfTasks`，`ReadingToc.tsx` 的 `TOC_STEPS` 加 `spec-tasks`
  - `AnnotatableText.tsx` 傳下 `tasksDoc`，`locate.ts` 把項目行當標題看
  - 可觀察完成狀態：測試顯示目錄列得出 1、1.1 的標題，少於三個不畫；選標題與內文各標註一次，`quote` 是原文那一行，位置寫得出項目，例如「拆單 › 1.2 補初始資料」
  - _Requirements: 1.7, 1.8_
  - _Boundary: 拆單全文_
- [x] 3.3 電腦與手機換用全文
  - `SpecDocs.tsx`、`Spec.tsx`、`MobileSpec.tsx` 換用 `TasksDoc`。舊的輪次 `annotate` 是 `false`。更新日誌照舊用 `TasksList`
  - 手機核准頁拆單的「目錄」用 `tocOfTasks`
  - 原本每一列的「#N 開著」拿掉
  - 刪 `taskRows.ts` 與 `taskRows.test.ts`，拿掉 `src/web/ui-wording.test.ts` 的 `RECOGNIZERS` 裡指它的那一條；`gatePanels.test.tsx`、`Spec.test.tsx` 舊清單的斷言改掉
  - 可觀察完成狀態：元件測試顯示任務頁與手機核准頁的拆單是全文；舊的輪次是那一版的全文；更新日誌的拆單列表跟改之前一樣；全部測試綠
  - 驗證站證據：情境「拆單：有 `_Depends:`」的全文從頭捲到尾、目錄按鈕點一項、選字加標註；手機 `#/m/spec/split-wait` 與它的「目錄」；情境「拆單：舊的輪次」；360 寬沒有橫向捲動，亮色與深色
  - _Requirements: 1.1, 1.7, 1.8, 1.9, 7.1, 7.2_
  - _Boundary: 拆單全文_

- [x] 4. 拆單分批圖
- [x] 4.1 順序從哪裡讀
  - _偏離原計畫：設計 B4 寫「任何一個頂層項目沒有認得的那一行」才不畫、兩行就合起來，沒寫同一項一行認得、一行寫壞時怎麼辦；改成有任何一行寫壞就不畫，免得少畫一條先後。程式碼區塊裡的 `_Depends:` 與標題也不算_
  - 新增 `src/web/task/waves/tasksWaves.ts` 的 `tasksGraph`。判斷順序照 `design.md` 的 B4
  - `_Depends:` 的格式照需求 3.1。拆任務這一輪（2026-12-28）讀過腳手架 #349：還開著，建議的寫法一致。開工時讀得到就再看一次；讀不到照需求 3.1 做，不停
  - `_Depends:` 那一行縮排與不縮排都要認。`parseTasks` 不收沒縮排的行，而它的行為照舊，所以不縮排的那一種從原文讀；`tasksGraph` 的參數可以多帶原文
  - 可觀察完成狀態：單元測試涵蓋 B4 判斷表的每一列；壞格式、指到不存在的編號、指到 `1.1`、有一項沒寫，都回不畫；縮排與不縮排畫出同一張圖；同一個範圍兩行合起來；互相等回「排不出」那一句
  - _Requirements: 2.9, 2.10, 3.1, 3.2, 3.3, 3.4, 3.7_
  - _Boundary: 拆單分批圖_
- [x] 4.2 圖放進拆單
  - `TasksDoc` 加 `graph` 參數；`TaskPage.tsx` 把 `relations` 傳給規格站，`Spec.tsx`、`MobileSpec.tsx` 傳下去。舊的輪次與 `tasks` 還沒讀到時不傳
  - 可觀察完成狀態：元件測試顯示圖在全文上面、框不能點、只寫編號名稱與等誰、不在可標註的範圍裡；舊的輪次沒有圖；畫出有已關子任務的圖、時鐘走 60 秒，`fetch` 是 0 次
  - 驗證站證據：情境「拆單：有 `_Depends:`」的圖（含「等 #9917」），電腦與手機，360 寬，深色；情境「拆單：沒有固定格式」沒有圖、順序那句話照舊在；情境「子任務：並排與先後」開 `#/task/9910/spec/tasks`；情境「子任務：關係讀不到」開 `#/task/9920/spec/tasks` 寫明讀不到
  - _Requirements: 2.1, 2.11, 3.1, 3.4, 3.7, 7.1_
  - _Boundary: 拆單分批圖_

- [x] 5. 對應需求
- [x] 5.1 那一行做成連結
  - `remarkTasksDoc.ts` 加 `links` 選項，`TasksDoc` 接點擊。規則照 `design.md` 的 B5
  - 可觀察完成狀態：測試顯示有條號的整行是一個連結，沒有條號的是一般文字，重複的條號只算一次；有修飾鍵的點擊放行；舊的輪次與沒有來源任務的規格沒有連結
  - _Requirements: 5.1, 5.2_
  - _Boundary: 對應需求_
- [x] 5.2 換到需求與回來
  - _偏離原計畫：設計寫「回到拆單」直接搬狀態、下一個畫格捲回去。瀏覽器退回那一筆時會放回它記的捲動位置，手機上比拆單晚捲，蓋掉原位置；改成按鈕走跟上一頁同一條路。抽屜裡目錄按鈕晚一個畫格長出來會多折一行，捲回去改等兩個畫格_
  - 新增 `reqJump.ts`；`TaskPage.tsx`、`Spec.tsx`、`MobileSpec.tsx` 照 `design.md`「誰接」那張表接上
  - 可觀察完成狀態：測試顯示點了換到需求而且需求那一步打開；「回到拆單」與上一頁都回到拆單，拆單那一步打開並呼叫捲回原位置；換到別的地方，標亮與最上面那一行都不在
  - _Requirements: 5.3, 6.1, 6.2, 6.5_
  - _Boundary: 對應需求_
- [x] 5.3 標亮與最上面那一行
  - _偏離原計畫：設計沒寫手機外殼的情況。`.m-shell` 的 `overflow-x: hidden` 讓「固定一行」黏不住，改成有那一行時用 `clip`，頂端列照舊跟著捲走_
  - 新增 `ReqHits.tsx` 與 `ReqHits.module.css`；`remarkSpecDisplay.ts` 給驗收條件加 `data-req`；`SpecDocs.tsx` 只在最後一輪的需求外面包 `ReqHits`
  - 可觀察完成狀態：測試顯示列出的每一條有 `data-req-hit` 而別條沒有，捲到第一條找得到的；最上面寫從哪一項來、幾條、「回到拆單」；找不到一部分時寫「找不到：…」；全部找不到時一句都不標，照樣換過去並寫出是哪幾條
  - 驗證站證據：情境「對應需求」三行各點一次；點過去、按上一頁與「回到拆單」各一次，位置回到原處；手機 `#/m/spec/split-wait`；360 寬沒有橫向捲動，亮色與深色的標亮
  - _Requirements: 5.4, 5.5, 5.6, 5.7, 6.3, 6.4, 7.1, 7.2, 7.5_
  - _Boundary: 對應需求_

## 依賴

| 子任務 | 等誰 | 為什麼 |
|---|---|---|
| 1 預覽內容 | 無 | 後面幾筆要它的資料才錄得到 |
| 2 子任務分批圖 | 1 | 要錄並排、先後、讀不到、只有一筆 |
| 3 拆單全文 | 1 | 要錄全文與舊的輪次 |
| 4 拆單分批圖 | 2、3 | 用到 2 的 `buildWaves` 與 `WaveGraph`，3 的 `TasksDoc` |
| 5 對應需求 | 3 | 用到 3 的 `TasksDoc` 與 `remarkTasksDoc` |

4 與 5 改到同幾個檔案。後合併的那一筆自己併。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。`contract.json` 的情境名稱不同 | 不用等 |
| #3061 | 不是，只是改同一個檔案。`contract.json` 的情境名稱不同 | 不用等 |
| #3068 | 不是，只是改同一個檔案。它加圖片段落的屬性、卡片位置、中間欄的 class | 不用等 |
| #3072 | 不是，只是改同一個檔案。它改送出成功之後的重讀 | 不用等 |
| #3079 | 不是，只是改同一個檔案。它停在某一輪的某個動作，用網址帶位置。這一筆標亮驗收條件，不加網址 | 不用等 |
