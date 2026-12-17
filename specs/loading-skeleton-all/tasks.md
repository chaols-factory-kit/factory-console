# 實作任務 — loading-skeleton-all

- [x] 1. 共用占位塊
- [x] 1.1 `Skel` 補三種形狀，樣式與測試跟上
  - `Skel.tsx` 加 `shape`（`rect`、`pill`、`circle`），`round` 保留等於 `pill`；`circle` 只收一個 `size`
  - _偏離原計畫：`round` 仍輸出舊的 class `skel round`（樣式與 `.skel.pill` 一樣，都是 9999px），不改輸出 `skel pill`，因為既有測試與 `loadingStyles.test.ts` 認這個 class，要照舊綠_
  - `styles.css` 檔尾補 `.skel.pill`、`.skel.circle`；不放在第一條 `prefers-reduced-motion` 之前
  - 新增 `Skel.test.tsx`
  - 可觀察完成狀態：測試看得到三種形狀各自的 class；`circle` 渲染出的寬等於高；讀 `styles.css`，只有 `.skel.circle` 用 `50%`，其餘形狀沒有；既有鈴鐺與設定的測試照舊綠；`loadingStyles.test.ts` 照舊綠
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 5.1, 5.2_
  - _Boundary: 共用占位塊_

- [x] 2. 首頁與工廠選單（電腦）
- [x] 2.1 第 1、3 處：用量選單與待派工等待中卡
  - `UsageMenuSection.tsx`、`StatusCard.tsx` 的載入分支畫占位塊；`usageMenuModel.ts` 的「讀取失敗」仍寫字
  - 可觀察完成狀態：測試看得到載入時外層 `role="status"`、沒有「讀取中」「關係還沒讀」字樣；失敗時寫「讀取失敗」、沒有占位
  - _Requirements: 1.1, 3.1, 5.3_
  - _Boundary: 首頁與工廠選單（電腦）_
- [x] 2.2 第 2 處：進行中卡
  - `StatusCard.tsx` 的 `card.loading === true` 畫占位塊；讀失敗照 #1769 的字
  - 可觀察完成狀態：測試看得到 `loading` 為 true 時畫占位、讀失敗時寫字不畫占位
  - _Requirements: 1.4, 3.1_
  - _Boundary: 首頁與工廠選單（電腦）_
- [x] 2.3 第 4、5 處：產線圖卡片與待決定清單
  - `classify.ts` 的 `pending` 不再回「關聯讀取中」，畫面畫一小條膠囊；`relationLine.ts` 把還在讀與讀失敗分開，讀失敗仍寫「擋誰未知」
  - _偏離原計畫：待決定清單裡「回應裡沒有這一筆、重讀沒失敗過」原本寫「擋誰未知」；`relationOf` 把它算成還在讀，所以現在畫占位。重讀失敗過才寫「擋誰未知」。沒給關係（`relations` 為 undefined）照舊寫「擋誰未知」_
  - 可觀察完成狀態：測試看得到 `pending` 時卡片畫一條占位、沒有「關聯讀取中」字樣；讀失敗時卡片寫「關聯讀取失敗」；待決定清單讀失敗時寫「擋誰未知」，還在讀時畫一條占位
  - _Requirements: 1.3, 3.1, 3.2_
  - _Boundary: 首頁與工廠選單（電腦）_

- [x] 3. 任務頁（電腦）
- [x] 3.1 第 6、7 處：整頁與規格
  - `TaskPage.tsx` 兩處、`detail/Now.tsx`、`task/stations/Spec.tsx` 的載入分支畫占位塊；`Spec.tsx` 沿用 #1742 加的非等待時載入分支
  - 可觀察完成狀態：測試看得到載入時沒有「讀取中」「讀取規格中」字樣、外層 `role="status"`；找不到與失敗照舊寫字
  - _Requirements: 1.1, 3.1, 5.3_
  - _Boundary: 任務頁（電腦）_
- [x] 3.2 第 8、9、10 處：合併佇列、容器、存下來的 log
  - `QueueTrail.tsx`、`ContainerSlot.tsx`、`SavedRuns.tsx` 兩處載入分支畫占位塊
  - 可觀察完成狀態：測試看得到三處載入時沒有「讀取中」「正在讀容器」「正在讀 log」「正在讀存下來的 log」字樣；失敗與沒有資料的字照舊
  - _Requirements: 1.1, 3.1, 5.3_
  - _Boundary: 任務頁（電腦）_
- [x] 3.3 第 11、12 處：審查 diff 與標註入口
  - _偏離原計畫：讀取 hook 沒有狀態，`ReviewPanel` 自己 fetch。沒有補 hook，改在 `Review.tsx` 內補一個 `diffFailed` 欄位：失敗不再把錯誤字串塞進 `diff`，而是存在 `diffFailed`，畫面寫「diff 讀不到：原因」。只動 `Review.tsx` 一個檔案_
  - `Review.tsx` 把還在讀與讀不到分開：還在讀畫長方形占位，讀不到寫「diff 讀不到」；`AnnotatePage.tsx` 資料未到畫占位，不留空白
  - 可觀察完成狀態：測試看得到 diff 還在讀時畫占位、讀不到時寫字、讀到時畫 diff；標註入口資料未到時有占位、不是空的
  - _Requirements: 1.1, 1.5, 3.1, 3.3_
  - _Boundary: 任務頁（電腦）_

- [x] 4. 用量頁（電腦）
- [x] 4.1 第 13、14 處：每週結論與動作紀錄
  - `WeeklySection.tsx`、`QuestionColumn.tsx`、`WhereSection.tsx` 兩處的載入分支畫占位塊；讀取失敗的字照舊
  - 可觀察完成狀態：測試看得到載入時沒有「讀取中」字樣、有占位；`stale` 時寫「每週結論讀取失敗」「動作紀錄讀取失敗」；「監控上一次跑」載入時畫一小條
  - _Requirements: 1.1, 3.1_
  - _Boundary: 用量頁（電腦）_
- [x] 4.2 第 15、16 處：怎麼變化與監控報告
  - `TimelineSection.tsx`、`ReportsSection.tsx`、`ReportContentCard.tsx` 的載入分支畫占位塊
  - 可觀察完成狀態：測試看得到載入時沒有「讀取中」字樣；`stale` 時寫「怎麼變化讀取失敗」「監控報告讀取失敗」
  - _Requirements: 1.1, 3.1_
  - _Boundary: 用量頁（電腦）_

- [x] 5. 其他電腦頁面
- [x] 5.1 第 17、18、19 處：說明視窗、學習頁、更新日誌內頁
  - `HelpDialog.tsx`、`LearnPage.tsx`、`UpdateLogDetail.tsx` 兩處載入分支畫占位塊
  - 可觀察完成狀態：測試看得到三處載入時沒有「讀取中」字樣；失敗照舊
  - _Requirements: 1.1, 3.1_
  - _Boundary: 其他電腦頁面_
- [x] 5.2 第 20、21 處：流程圖與鈴鐺底端
  - `MermaidBlock.tsx` 兩處畫長方形占位；`Bell.tsx` 的 `bell-foot-loading` 畫一小條膠囊，高度仍是 `FOOT_H`
  - 可觀察完成狀態：測試看得到沒有「流程圖載入中」「讀取中」字樣；鈴鐺底端載入時只有一條占位；失敗的那一列照舊寫字
  - _Requirements: 1.1, 1.3, 3.1_
  - _Boundary: 其他電腦頁面_
- 驗證站證據：第 22 處導向中仍是字、開啟控制台與換頁的進度條仍在（Requirement 4.1、4.2，用既有測試加斷言，不新增程式）

- [x] 6. 手機版
- [x] 6.1 第 23、24 處：更多的用量與首頁進行中卡
  - `MobileUsageSection.tsx`、`MobileStatusCards.tsx` 載入分支畫占位塊；讀失敗照舊
  - 可觀察完成狀態：測試看得到載入時沒有「讀取中」字樣、有占位；失敗時寫字不畫占位
  - _Requirements: 1.1, 1.4, 3.1_
  - _Boundary: 手機版_
- [x] 6.2 第 25、26、28、29 處：首頁、產線、關卡頁、回答頁
  - _偏離原計畫：多一個檔案 `mobile/MobilePageSkel.tsx`，手機整頁占位（標題一條膠囊、三塊長方形）共用，六處整頁分支不各自重寫。規格的檔案清單沒列它_
  - `MobileHome.tsx`、`MobileLine.tsx`、`MobileGatePage.tsx`、`App.tsx` 手機回答畫面的整頁載入分支畫占位塊
  - 可觀察完成狀態：測試看得到四處 `tasks === null` 時沒有「讀取中」字樣、有 `role="status"` 占位；`tasks` 讀好換成內容
  - _Requirements: 1.1, 1.2, 5.3_
  - _Boundary: 手機版_
- [x] 6.3 第 27 處：已完成
  - `MobileDone.tsx`、`history/History.tsx`：歷史未到畫占位；歷史讀好而關聯未到時，在關聯的位置畫占位，不留空白
  - 可觀察完成狀態：測試看得到歷史未到時有占位；歷史到、關聯未到時關聯位置有占位、不是空的；關聯到了換成內容
  - _Requirements: 1.1, 1.6_
  - _Boundary: 手機版_
- [x] 6.4 第 30、31、32 處：任務頁、規格頁、審查
  - `MobileTask.tsx` 三處（整頁、完整內容、關聯）、`MobileSpec.tsx` 兩處（整頁、關聯）、`MobileReview.tsx` 檔案清單的載入分支畫占位塊
  - 可觀察完成狀態：測試看得到這幾處載入時沒有「讀取中」「關聯讀取中」字樣、有占位；失敗照舊寫字
  - _Requirements: 1.1, 3.1_
  - _Boundary: 手機版_

- [ ] 7. 名詞表
- [ ] 7.1 `CONTEXT.md` 兩處「關聯讀取中」改字
  - 把「關係還沒讀到時，卡片寫『關聯讀取中』」兩處改成「關係還沒讀到時，卡片畫成占位塊」；「關聯讀取失敗」不動
  - 可觀察完成狀態：`CONTEXT.md` 不再有「關聯讀取中」，仍有「關聯讀取失敗」那一句
  - _Requirements: 6.1, 6.2_
  - _Boundary: 名詞表_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1742 task-spec-always | 是：`task/stations/Spec.tsx` 非等待時的「讀取中」那一句字，它加、這邊換成占位塊 | #1742 先加。任務拆好時 Boundary 3 `--blocked-by` #1742 本身。`detail/Now.tsx`、`App.tsx` 只是改同一個檔案，不用等 |
| #1744 implement-pr-body-files | 不是，只是改同一個檔案（`styles.css`、`TaskPage.tsx`） | 不用等 |
| #1766 stale-banner-box | 不是，只是改同一個檔案（`styles.css`、`MobileSpec.tsx`） | 不用等 |
