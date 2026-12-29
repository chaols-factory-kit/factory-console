# 實作任務 — outer-loop-page

每一筆都照 `design.md`。畫面照原稿 `docs/design/factory-outer-loop/`，效力是必須遵循。原稿與 `design.md` 不一樣的地方，只有 `design.md` 標「問題 N」的那幾處與需求「故意不照參考做的地方」，照它們做。

- [ ] 1. 讀取與預覽資料
  - _Depends: none_
  - 驗證：沒有可操作的畫面
- [ ] 1.1 組出外迴圈的畫面資料
  - `src/shared/outer-loop.ts`：型別、組 `OuterView` 的純函式、判「要不要決定」的純函式，含 `count`。
  - `src/server/outer/state.ts`：讀 `.factory/outer/`。讀檔走 `src/server/local/fs-cache.ts`，不然 `check:fs-reads` 會紅。瀏覽器不能指定路徑。
  - `src/server/routes/outer.ts` 的 `GET /api/outer-loop`，掛進 `src/server/app.ts`，目錄由 `src/server/main.ts` 給。
  - `phase`、「最近一次」、能不能再啟動，照 `design.md` 第 6 節的表。
  - 工人寫的每一個字送出前過 `maskSecrets`。
  - 找 PR：只有 `apply.step` 到了合併之後才找，找到記在記憶體。
  - `docs/tech-spec.md` 記新路由與狀態檔的讀法。
  - 可觀察完成狀態：測試看得到每一種 `phase`。狀態檔壞掉或任務清單讀不到回 `ok: false` 與原因。目錄不存在回「還沒跑過」。含假憑證的字串出來時已經遮掉。請求預算的測試是任務清單 1 次、PR 0 次、執行紀錄 0 次，超過就紅。
  - _Requirements: 1.5, 3.7, 3.11, 3.13, 3.14, 5.12_
  - _Boundary: 讀取與預覽資料_
- [ ] 1.2 預覽造得出每一種狀態
  - `seed/outer/<種類>/`，種類照 `design.md` 第 6 節的表。
  - `src/server/scoped-app.ts`、`src/server/source/seed-outer.ts`、`src/web/seedTasks.ts`：網址帶 `?seed-outer=<種類>` 才有外迴圈任務。
  - 資料要有極端的量：沒有問題、很多問題、很長的字。`done` 那一種有已合併的 PR。
  - 在 `.factory/scenarios/3081-outer-loop-states.json` 登記情境「外迴圈頁：各種狀態」。
  - 可觀察完成狀態：測試裡每一個種類的 `GET /api/outer-loop` 回對應的 `phase`，`unreadable` 回失敗。沒帶參數時回「還沒跑過」，現有情境的待決定數量不變。
  - _Requirements: 3.11, 3.13_
  - _Boundary: 讀取與預覽資料_

- [ ] 2. 外迴圈頁
  - _Depends: 1_
  - 原稿的需求：2.8、2.9、3.1、3.5、3.8、3.9、3.10、4.1 到 4.9、8.1、8.2、8.3、9.1、9.2、10.1、12.2、12.4。
- [ ] 2.1 路由、標題與六站
  - `#/outer-loop` 與 `#/m/outer-loop`：`src/web/route.ts`、`src/web/App.tsx`、`src/web/load/pageNeeds.ts`、`src/web/nav/navModel.ts`、`src/web/mobile/MobileShell.tsx`。
  - `src/web/outer/` 的 `OuterLoopPage.tsx`、`OuterLoopPage.module.css`、`useOuterLoop.ts`、`Stations.tsx`。
  - 進頁讀一次，之後每 10 秒一次，分頁藏起來就停。
  - 六站的圖示加在 `src/web/icons/index.ts`。
  - 開頁次數：`src/shared/page-opens.ts` 加「工廠外迴圈」，`src/web/page-opens/record.ts` 兩條新路由歸到它。
  - 展示版打開這個網址轉回首頁。
  - `waiting` 寫：已經送出等派工、已經等多久、「派工手上有別的工人時，要等它做完」、任務的 GitHub 連結。
  - 可觀察完成狀態：測試看得到每一種 `phase` 的標題與六站能不能點。頁面開 60 秒 `/api/outer-loop` 最多 7 次，分頁藏起來 0 次。
  - _Requirements: 1.7, 2.1, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.9, 3.10, 3.12, 11.1_
  - _Boundary: 外迴圈頁_
- [ ] 2.2 各站內容與結束的畫面
  - `src/web/outer/StationPanels.tsx`：找問題、查原因、分層級、開任務、進行五站。決定那一站的卡片是第 5 項。
  - 表裡的「哪一站」用 `StationName`。
  - 分層級的「怎麼看」照層級寫固定一句（問題 8）。
  - 沒有建議、改好了、停在失敗、「這一次收掉了」各自的畫面。停在失敗只寫站與原因，沒有按鈕（問題 5）。
  - 寫「下次什麼時候」的地方一律加「大約」。派工可能自己再跑一次。
  - 進行那一表上面寫：「只改了核准的檔案就自動合併，不會比對內容。改了別的檔案，會停下來等你。」
  - 「看改動」在合併中與改好了兩種狀態都點得到。
  - 手機寬 390 時表格改直排。顏色一律用主題變數。
  - 可觀察完成狀態：測試看得到五站的欄位照 `design.md`「畫面上的字與來源」。合併中與改好了都有「看改動」。「下次」那一句有「大約」。全部不改的結束畫面不畫五步。
  - 驗證站證據：情境「外迴圈頁：各種狀態」。電腦與 390 寬手機，含深色。找問題、查原因、分層級、開任務、進行，加上還在跑、沒有建議、改好了、停在失敗、還沒跑過。
  - _Requirements: 3.8, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 8.1, 8.2, 8.3, 8.6, 9.1, 9.2, 12.2, 12.4_
  - _Boundary: 外迴圈頁_
- [ ] 2.3 以前改過的
  - `src/web/outer/OuterHistory.tsx`：用現有 `GET /api/factory-log` 的前 4 條。狀態固定寫「已生效」。升級那種寫「腳手架更新 N 項」。
  - 下面放「看全部外迴圈紀錄」。
  - 可觀察完成狀態：測試看得到決定、進行、還在跑、沒有建議、改的不一樣、改好了、還沒跑過這幾種畫面最下面都有它。最多 4 條，沒有任何一條時不壞，按了到「外迴圈紀錄」那一頁。
  - 驗證站證據：情境「外迴圈頁：各種狀態」，頁底的清單。
  - _Requirements: 10.1, 10.2_
  - _Boundary: 外迴圈頁_

- [ ] 3. 任務清單與卡片
  - _Depends: 2_
  - 原稿的需求：2.3、2.6（`entry.png`）。
- [ ] 3.1 外迴圈任務不走產線
  - `src/shared/model.ts`：`Box` 加「工廠外迴圈」、`Task.outer`。`src/shared/handling.ts` 算親自決定。
  - `src/server/routes/read.ts` 放 `outer` 與 `place`，`src/server/poll/light-read.ts` 不用暫存。
  - 用同一個 `listable` 判斷排掉：`src/server/routes/history.ts`、`src/server/update-log/update-log.ts`、`src/web/standing/cells.ts`、`src/web/mobile/MobileDone.tsx`、`src/web/relations/graph.ts`。
  - `src/web/icons/index.ts` 與 `src/web/task/chipKind.ts` 補新的 `Box`。
  - `scripts/showcase/snapshot.mjs`：清單、load、poll 拿掉 `outer` 有值的任務。
  - 通知只通知等廠主決定的。
  - 可觀察完成狀態：測試看得到它不在產線圖、歷史、更新日誌、完成清單、關係圖與快照。狀態檔變了而任務沒變也會重算。正在重寫、另一個還沒決定時，卡片不消失。
  - _Requirements: 2.6, 11.2_
  - _Boundary: 任務清單與卡片_
- [ ] 3.2 待決定的卡與轉開
  - `src/web/standing/WaitingList.tsx`、`src/web/mobile/MobileHome.tsx`：卡片的字照 `design.md` 第 6 節。
  - `src/web/map/taskHref.ts`、`src/web/task/TaskRoute.tsx`、`src/web/App.tsx`：指向這一筆任務的入口換成外迴圈頁，用 replace。
  - `src/web/taskDrawer/DrawerTask.tsx`：抽屜開到它只給「打開工廠外迴圈」，沒有回答與退回按鈕。
  - 可觀察完成狀態：測試看得到兩種卡的字。任務網址轉到外迴圈頁。抽屜與任務頁都沒有回答、退回按鈕。
  - 驗證站證據：情境「外迴圈頁：各種狀態」的 `decide` 與 `different`。電腦與 390 寬手機：待決定的卡、點卡到外迴圈頁、直接開任務網址。
  - _Requirements: 2.3, 2.4, 2.5, 2.7_
  - _Boundary: 任務清單與卡片_

- [ ] 4. 送出動作
  - _Depends: 1_
  - 驗證：沒有可操作的畫面
- [ ] 4.1 啟動與決定的三條路由
  - `src/server/routes/outer-actions.ts`：`start`、`:issue/decision`、`:issue/choice`。掛進 `src/server/app.ts` 的 POST 清單。
  - `src/server/events/writer.ts`：開任務、貼決定標籤、留言。
  - GitHub 事件與拒絕的情況照 `design.md` 第 6 節的兩張表。
  - 退回先留言再貼標籤。留言不加站名註記，派工靠這一點認出廠主的留言。
  - 授權沿用現有動作那一套。控制台不建標籤。
  - 可觀察完成狀態：測試看得到每一種事件剛好一次。每一種拒絕都沒有送出任何事件。連按兩次啟動只開一筆。
  - _Requirements: 1.3, 1.5, 7.2, 7.11, 8.8_
  - _Boundary: 送出動作_
- [ ] 4.2 原有動作不碰外迴圈任務，改寫 `SPEC.md`
  - `src/server/routes/actions.ts`：回答、換狀態、重跑、關閉、改模式，碰到 `fac-outer` 任務一律拒絕。
  - `SPEC.md`「不做的事」那一條照需求 12.5 的原文改。只改這一條，不動不變量。
  - 可觀察完成狀態：測試看得到五種原有動作各自拒絕而且沒有送事件。`SPEC.md` 那一條跟需求 12.5 一樣。
  - _Requirements: 2.7, 12.5_
  - _Boundary: 送出動作_

- [ ] 5. 決定與選擇
  - _Depends: 2, 4_
  - 原稿的需求：6.1 到 6.6、7.1、7.4、7.5、7.6、7.8、8.4、8.7、12.2、12.4。
- [ ] 5.1 建議卡
  - `src/web/outer/SuggestionCard.tsx`，放在決定那一站。欄位照 `design.md` 第 6 節。沒有「不改會怎樣」那一列（問題 1）。
  - 哪一站用 `StationName`。
  - 「來源」那一列這一筆不畫，由第 6 項加上。免得先上線一個點開是空的東西。
  - 送出用現有的 `sendAction`。送出中三顆都不能按。失敗寫原因，按鈕照舊在。
  - 另一個建議正在重寫時，這一張的「退回」不能按，旁邊寫「建議 N 正在重寫，回來再退回」。不可以只變灰。
  - 在 `.factory/scenarios/3081-outer-loop-decide.json` 登記情境「外迴圈頁：決定」。
  - 可觀察完成狀態：測試看得到最多兩張卡、沒有一次決定兩個的按鈕、空的退回不能送、失敗不寫已決定、不能按的「退回」旁邊有原因。
  - 驗證站證據：情境「外迴圈頁：決定」。電腦與 390 寬手機，含深色：兩張卡、核准、不改、退回、送出失敗、正在重寫。
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 7.1, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 12.2, 12.4_
  - _Boundary: 決定與選擇_
- [ ] 5.2 改的跟建議不一樣
  - `src/web/outer/ChoiceCard.tsx`：整次一張卡（問題 3）。旁邊寫「這三個選擇管這一次全部核准的建議」。
  - 「看改了什麼」展開後連到 GitHub 比較頁。
  - 可觀察完成狀態：測試看得到三顆按鈕各送一次對的選擇與 `head`。失敗寫原因，不寫已經決定。
  - 驗證站證據：情境「外迴圈頁：決定」的改的不一樣。電腦與 390 寬手機。
  - _Requirements: 8.4, 8.7, 8.9, 12.2, 12.4_
  - _Boundary: 決定與選擇_

- [ ] 6. 來源與看紀錄
  - _Depends: 2, 5_
  - 原稿的需求：5.1 到 5.8、5.10、5.11、6.3、12.3。抽屜裡面怎麼停是 #3079 已經做好的，不改。
- [ ] 6.1 查來源
  - `src/server/outer/sources.ts` 與 `src/server/routes/outer.ts` 的 `GET /api/outer-loop/sources`。
  - 找那一輪、停哪裡、倍數照 `design.md` 第 6 節。`run` 只拿來比對，不拼路徑。讀檔走 `fs-cache`。
  - 引句與動作過 `maskSecrets`。
  - 可觀察完成狀態：測試看得到找不到的輪回 `link: null`、三種停的位置、平常算不出來時沒有倍數、假憑證已遮。
  - _Requirements: 5.4, 5.7, 5.11, 5.12_
  - _Boundary: 來源與看紀錄_
- [ ] 6.2 來源清單與「看紀錄」
  - `src/web/outer/SourceList.tsx`，接到找問題的表與建議卡的「來源」。哪一站用 `StationName`。
  - 「看紀錄」是一般的位置連結，由現有抽屜攔下來開。
  - `current` 與 `currentAt` 對得上的那一筆框起來，寫「正在看」。
  - 寬 701 以上而抽屜開著，這一頁右邊讓出抽屜的寬度。
  - 可觀察完成狀態：測試看得到先列的筆數與「再看 N 筆」「再看 N 輪」的 N。紀錄已經不在的按鈕不能按。沒展開時來源路由 0 次。
  - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.6, 5.8, 5.9, 5.10, 6.3, 12.3_
  - _Boundary: 來源與看紀錄_
- [ ] 6.3 預覽錄得到來源
  - `seed/outer/` 的來源指到預覽裡真的有的執行紀錄。缺的紀錄加在 `seed/traces/`，現有情境看到的數字不變。
  - 要造得出：失敗超過 3 筆、異常超過 2 輪、有引句、沒有引句、紀錄已經不在、平常算不出來。
  - 在 `.factory/scenarios/3081-outer-loop-sources.json` 登記情境「外迴圈頁：看紀錄」。
  - 可觀察完成狀態：測試裡預覽的來源路由回得出上面六種。
  - 驗證站證據：情境「外迴圈頁：看紀錄」。電腦：展開來源、看紀錄、抽屜停的位置、「正在看」、直接點下一筆。390 寬手機：抽屜蓋滿、返回鍵只關抽屜。
  - _Requirements: 5.1, 5.4, 5.6, 5.11_
  - _Boundary: 來源與看紀錄_

- [ ] 7. 入口與紀錄頁
  - _Depends: 2, 4_
  - 原稿的需求：1.1（`entry.png`）。
- [ ] 7.1 選單與更多頁的兩項
  - `src/web/nav/ActionMenu.tsx`、`src/web/mobile/MobileMore.tsx`：「啟動外迴圈」與「工廠外迴圈」。展示版都不畫。
  - 選單打開時讀一次。讀不到寫原因，「啟動外迴圈」不能按。
  - 送出用現有的 `sendAction`。成功後打開外迴圈頁，失敗寫原因。
  - 可觀察完成狀態：測試看得到兩種小字、不能按的兩種情況、按「工廠外迴圈」不送任何事件、展示版沒有這兩項。
  - 驗證站證據：情境「外迴圈頁：各種狀態」加 `?seed-action=ok` 與 `fail`。電腦選單與 390 寬手機更多頁。
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 2.2, 11.1, 12.1_
  - _Boundary: 入口與紀錄頁_
- [ ] 7.2 紀錄頁的路徑與更新日誌的入口
  - `src/web/factorylog/FactoryLogPage.tsx` 與 `src/web/nav/navModel.ts`：路徑中間一段改成「工廠外迴圈」，按了到這一頁。手機的路徑一起改。
  - 刪掉 `src/web/factorylog/FactoryLogDoor.tsx`，`src/web/updatelog/UpdateLog.tsx` 拿掉上方入口。
  - 這一筆開工時「與腳手架差異」那一頁（#3082）如果已經在 code 裡，它的路徑中間一段也換成「工廠外迴圈」。不在就不做。
  - 可觀察完成狀態：測試看得到紀錄頁路徑的新字與連結。更新日誌頁沒有「外迴圈紀錄」的入口。
  - 驗證站證據：電腦與 390 寬手機的紀錄頁路徑、更新日誌頁上方。
  - _Requirements: 10.3, 10.4_
  - _Boundary: 入口與紀錄頁_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3082 | 不是，只是改同一批檔案。它做「與腳手架差異」那一頁、升級卡與升級的三個事件；這一份做「工廠外迴圈」那一頁、外迴圈卡與 `fac-outer` 的事件。頁面、網址、標籤的值都不一樣 | 不用等。後合併的那一邊自己併。紀錄頁與差異頁的路徑見第 7 項 |
| #3204 | 不是。它做開頁次數與手機次數頁；這一份只多一頁，在它的清單加一列 | 不用等。清單已經在 code 裡，照它現在的形狀加 |
| #3255 | 不是。它改機器用量的型別與檔案路徑；這一份加 `Box` 的值、`Task.outer` 與外迴圈目錄 | 不用等 |
