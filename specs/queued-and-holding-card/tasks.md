# 實作任務 — queued-and-holding-card

- [x] 1. 第四張卡
- [x] 1.1 `computeCards` 算合計與 free 筆數
  - 待派工卡的 `label` 改成「待派工與等待中」
  - `count` 是 free 加 waiting；`queuedCounts.pending > 0` 時是 free
  - `Card` 加 `queuedFree`，待派工卡填 free 筆數，其他卡填 0
  - `items` 照舊只列 free
  - 可觀察完成狀態：測試裡，3 筆待派工加 2 筆等待中，`count` 是 5、`queuedFree` 是 3、`blocked` 是 2、`items` 有 3 筆；關聯未知的任務不進 `count`；關係還沒讀時 `count` 等於 free；沒有任何排隊任務時 `count` 是 0
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 2.1, 2.2_
  - _Boundary: 第四張卡_
- [x] 1.2 `StatusCard` 寫那一行、空狀態與變淡
  - 那一行：「待派工 N・等待中 M」，K 大於 0 才接「・關聯未知 K」
  - 關係還沒讀時寫「待派工 N・關係還沒讀」，不寫等待中的數字
  - 下段 `items` 是空而 `blocked > 0` 時寫「沒有待派工的任務」；`count` 是 0 時寫「沒有任務」
  - 變淡條件改成 `count === 0 && !blockedPending`
  - 可觀察完成狀態：元件測試裡，M 是 0 時畫面有「等待中 0」；K 是 0 時沒有「關聯未知」；pending 時有「關係還沒讀」而沒有「等待中」；只有等待中時下段文字是「沒有待派工的任務」且卡不帶 `is-zero`；兩邊都 0 且不是 pending 時文字是「沒有任務」且卡帶 `is-zero`
  - _Requirements: 1.3, 1.4, 1.5, 1.6, 1.7, 2.3, 2.4_
  - _Boundary: 第四張卡_
  - 驗證站證據：首頁第四張卡有等待中的任務時，標籤是「待派工與等待中」，大數字是合計，下面一行拆開寫

- [x] 2. 顯示狀態
- [x] 2.1 新增 `shownState`
  - 在 `src/web/map/cardState.ts` 加 `shownState(task, view)`，條件照 design 6.1
  - 可觀察完成狀態：單元測試裡，`place` 是 null 回 `null`；queued 且 view 是 waiting 回 `"holding"`；queued 且 view 是 unknown、pending、undefined 或 free 回 `"queued"`；running 與 waiting 照 `place.state`
  - _Requirements: 3.4, 3.5_
  - _Boundary: 顯示狀態_
- [x] 2.2 任務頁標題列與摘要
  - `Top`、`TaskSummary` 多收 `tasks`、`relations`；`DetailPage` 兩個 `Top` 呼叫與 `TaskSummary` 呼叫都傳
  - 只有開著而且 `place.state === "queued"` 才算 view
  - 圖示與狀態字、摘要的「所在」都用 `shownState` 與 `stateText`
  - 補測試鎖住 `BlockedNow` 的「目前」對等待中寫「等待中」
  - 可觀察完成狀態：測試裡，等待中的任務標題列是等待中圖示與「<框> · 等待中」，摘要「所在」同；關係讀不到時寫「待派工」；進行中、待決定的任務字與圖示不變
  - _Requirements: 3.1, 3.3, 3.4, 3.5_
  - _Boundary: 顯示狀態_
  - 驗證站證據：任務頁開一筆等待中的任務，標題列與摘要寫「等待中」
- [x] 2.3 手機版清單
  - `MobileLine` 對全部 `tasks` 算一次 `classifyQueued`，傳 `kinds` 給 `StationList` 與 `TaskLink`
  - `TaskLink` 的圖示用 `shownState`；`kinds` 沒給就照 `place.state`
  - 可觀察完成狀態：元件測試裡，等待中的一筆畫等待中圖示，同一框的待派工那一筆仍是待派工圖示；沒給 `kinds` 時全部照舊
  - _Requirements: 3.2, 3.4, 3.5_
  - _Boundary: 顯示狀態_
  - 驗證站證據：手機版點開有等待中任務的一框，清單那一筆是等待中圖示

- [x] 3. 文件
- [x] 3.1 改 `CONTEXT.md` 的「待派工卡」
  - 上段筆數寫成待派工加等待中的合計；筆數之後寫「待派工 N・等待中 M」，M 是 0 照寫
  - 關係還沒讀時寫「待派工 N・關係還沒讀」；關聯未知與關係還沒讀的任務不進合計
  - 下段只有待派工的；只有等待中時寫「沒有待派工的任務」
  - 變淡的條件照 design 6.2
  - 條目名「待派工卡」不改
  - _偏離原計畫：規格說既有的 `CONTEXT.md` 覆蓋測試維持綠，但 `blockHelp.test.ts` 有一條鎖著舊句「待派工不含等待中」。改成鎖新句（合計、「待派工 N・等待中 M」），並加兩條 not.toContain 鎖住舊話。_
  - 可觀察完成狀態：該節沒有「待派工不含等待中」與「M 是 0 時不寫」這兩句舊話；既有的 `CONTEXT.md` 區塊說明覆蓋測試維持綠
  - _Requirements: 4.1, 4.2_
  - _Boundary: 文件_
  - 驗證：沒有可操作的畫面

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案（`StationList.tsx`）。它改 `TaskLink` 的 `href`，這一筆改圖示與多收 `kinds` | 不用等 |
