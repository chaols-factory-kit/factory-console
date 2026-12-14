# 實作任務 — parent-waiting-children

- [x] 1. 判斷與資料
- [x] 1.1 `Place` 加 `awaiting_children`、`spec_blocks`
  - `src/shared/model.ts` 的 `Place` 加兩個欄位；`src/server/line/place.ts` 的 `derivePlace` 算它們，`BLOCK_RE` 照 `dispatch.py` 的 `BLOCK_RE`
  - 可觀察完成狀態：`place.test.ts` 看得到：`phase` 是 `implementing` 的規格站任務 `awaiting_children` 為真；其他 phase 為假；`tasks.md` 缺時 `spec_blocks` 是 `null`，不是 0；塊號重複只算一塊
  - _Requirements: 1.6, 3.1_
  - _Boundary: 判斷與資料_
- [x] 1.2 `waitingOn` 加三種 `BlockView`
  - `src/shared/waiting-on.ts`：加 `children`、`spawning`、`merging`；`classify` 在 blocker 那條之前先判母任務；`QUEUED_STATE` 補三個鍵
  - 可觀察完成狀態：`waiting-on.test.ts` 看得到：0 筆開著回 `free`；1 筆、3 筆各列出；4 筆列編號最小的 3 筆且 `more` 是 1；關一筆下次少一筆；子任務在待裁決時那一筆帶來源且母任務不是等廠主；子任務不在清單裡那一筆是 `unlinked` 且沒有被省略；掛上筆數少於塊數回 `spawning` 且不回 `children`；關係讀不到回 `unknown` 帶原因；關係還在讀回 `pending`
  - _偏離原計畫：`BLOCKERS_SHOWN` 原本定義在 `src/web/map/MapCard.tsx`，shared 不能 import 前端。改成定義在 `src/shared/waiting-on.ts`，`MapCard.tsx` 改成 import 並 re-export（一行）。`src/web/map/classify.ts` 的 `countsOf` 也補了新三種（算在「在等」），否則 tsc 過不了。兩處都是第 2 塊檔案，只動這幾行。_
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3_
  - _Boundary: 判斷與資料_
- [x] 1.3 對照派工的測試
  - `src/shared/waiting-on.dispatch.test.ts` 加 `extractChildrenRules`，從 `dispatch.py` 取 `implementing`、`在等子任務`、補開的條件、`子任務都關了，但`、`BLOCK_RE`
  - 可觀察完成狀態：測試對真的 `dispatch.py` 綠；把 `dispatch.py` 文字改掉其中一項（測試內用字串替換，不動檔案）就紅；取不出來丟的錯訊息寫明哪一項
  - _Requirements: 3.4_
  - _Boundary: 判斷與資料_
- [x] 1.4 預覽用的初始資料
  - `seed/issues.json` 加一筆 `implementing` 的母任務，底下 5 筆子任務：1 筆實作中、1 筆排隊、1 筆停在待裁決、2 筆關了；`seed/specs/parent-demo/spec.json`、`tasks.md` 新增，塊數 5
  - 可觀察完成狀態：seed 模式開首頁，那筆母任務在規格框；`seed/specs/parent-demo/tasks.md` 的塊數等於掛上的子任務筆數；`seed.test.ts` 載入不報錯
  - 驗證：沒有可操作的畫面。證據指向測試（畫面由第 2 塊錄）
  - _偏離原計畫：新增的 #811–#816 讓幾個既有的 seed 檢查多了符合者，所以一併改了 `seed/poll/clear.json`（#811、#814 換成 fac-ready，否則「套用後待決定要是 0 筆」紅）、`seed/dispatch-running.json`（#812 在跑）、`scripts/seed-verify.test.mjs`（六支「拿掉一種就紅」的測試把 #811–#816 一起拿掉）、`src/server/routes.tasks.test.ts` 與 `routes.specs.test.ts` 的清單。編號原本是 #801–#806，與 main 上 dispatch-stopped-owner 的 #801–#803 撞號，合併時改成 #811–#816。_
  - _Requirements: 1.1, 2.2_
  - _Boundary: 判斷與資料_

- [x] 2. 畫面
- [x] 2.1 卡片與詳細頁畫三種
  - `src/web/map/MapCard.tsx`、`cardState.ts`、`classify.ts`、`src/web/detail/BlockedNow.tsx`、`TaskSummary.tsx`：照 `ui/plan-a.html`。列出數沿用 `BLOCKERS_SHOWN`
  - 可觀察完成狀態：`MapCard.test.tsx` 看得到：「在等子任務」加編號；超過 3 筆寫「另 N 筆」；停在待裁決的那一筆旁邊寫「等廠主」與來源；`spawning` 寫「在等規格站補開子任務 N/M」；`merging` 寫「子任務都關了，等合併」；`unknown` 寫原因；母任務的卡片狀態是等待中，不是等廠主。`relations-budget.test.ts` 加一筆母任務與 10 筆子任務，請求數與沒有它時一樣
  - 驗證站證據：seed 模式錄首頁規格框那張母任務卡，與它的詳細頁
  - _偏離原計畫：規格寫子任務停在待裁決時畫「等廠主」，但 `src/web/wording.test.ts` 規定 `src/web/` 的畫面字串不含「等廠主」（已換成「待決定」），而設計第 6.3 節也寫「字由 `stateText` 出，不新寫」。改成「待決定・來源：實作站」，沒有來源就只寫「待決定」，字取自 `stateText("waiting")`。`cardState.ts` 的 `cardState` 已由第 1 塊的 `QUEUED_STATE` 涵蓋三種，只有 `shownState` 補了三種。`TaskSummary.tsx` 讀 `shownState`，沒有另改。_
  - _Requirements: 1.1, 1.4, 2.1, 2.2, 2.4, 3.1, 3.2, 3.3_
  - _Boundary: 畫面_

- [x] 3. 名詞表
- [x] 3.1 `CONTEXT.md` 卡片「在等什麼」
  - 在卡片「在等什麼」那幾條寫母任務在等子任務的規則：等的是還開著的子任務，是動態的；子任務在等廠主時母任務仍是在等子任務
  - 可觀察完成狀態：`CONTEXT.md` 的那幾條含「還開著的子任務」與「動態」兩個詞；沒有用 `_避免_` 列出的詞；`glossary` 相關的測試綠
  - 驗證：沒有可操作的畫面。證據指向測試
  - _Requirements: 4.1, 4.2_
  - _Boundary: 名詞表_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案 `src/web/map/MapCard.tsx`。改的是不同處 | 不用等 |
| #1265 card-family-highlight | 不是，只是改同一個檔案 `src/web/map/MapCard.tsx`、`seed/issues.json`。加的是不同的東西與不同的任務 | 不用等 |
| #1286 dispatch-stopped-owner | 不是，只是改同一個檔案 `src/shared/model.ts`、`seed/issues.json`。加的是不同的欄位與不同的任務 | 不用等 |
