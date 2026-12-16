# 實作任務 — station-run-hold

- [x] 1. 初始資料與預覽情境
- [x] 1.1 新增變化檔與動作紀錄
  - 新增 `seed/poll/hold-fast.json`：同一輪把兩筆任務換框。換框前兩筆都是待派工，換到的框都不是待裁決與待補充，都排在 `cap` 之內
  - 一筆在換框前那一站有動作紀錄，一輪的開始時間不早於它在那一站的開始時間，而且輪數比套用前多（會補）
  - 另一筆那一站沒有動作紀錄（不補）
  - 動作紀錄放 `seed/traces/`，編號從 `seed/issues.json` 挑，不寫死
  - 可觀察完成狀態：套用 `hold-fast` 之後，預覽裡讀到的 `/api/poll` 有一筆「框換了、換框前是待派工、換框前那一站的動作紀錄符合 design 6.1 條件 6」與一筆「框換了、換框前那一站沒有動作紀錄」；既有的變化檔與 `seed:verify` 的其他檢查不受影響
  - _Requirements: 4.1, 4.2_
  - _Boundary: 初始資料與預覽情境_
  - _偏離原計畫：「輪數比套用前多」要兩次輪詢才看得到，靜態的 `seed:verify` 查不到，所以檢查只看「開始時間不早於 place.since」。輪數那一條留給預覽與後面的單元測試。_
  - _偏離原計畫：第 3 塊的預覽證據退回，原因是動作紀錄放在 `seed/traces/`，打開頁面時那一輪就已經有，輪數沒有比套用前多，補顯示永遠不開。改成會補那一筆的動作紀錄放 `seed/poll/hold-fast-traces/`，變化檔 `hold-fast.json` 用 `traces` 指到它，`/api/poll` 套用變化時才把它接進來；`seed:verify` 現在也檢查輪數比打開頁面時多。_
- [x] 1.2 `seed:verify` 檢查與預覽情境登記
  - `scripts/seed-verify.mjs` 的變化檔清單加 `hold-fast`，加兩條檢查（design 6.3）
  - `scripts/seed-verify.test.mjs` 加對應的失敗案例
  - 改 `.factory/contract.json` 的 `preview.scenarios`：加一條，`name` 「跑太快的站補顯示進行中」，`how` 與 `from` 照 design 6.3。**這一筆的任務內文要寫明這句，實作站才准改那一份**
  - 可觀察完成狀態：`contract.json` 是合法 JSON，`scenarios` 多一條 `from` 為 `specs/station-run-hold/`；拿掉動作紀錄或把兩筆都換成有紀錄時，`seed:verify` 會失敗並指出哪個檔、實際符合幾筆；`npm test` 綠
  - _Requirements: 4.1, 4.2_
  - _Boundary: 初始資料與預覽情境_

- [x] 2. 補顯示判斷
- [x] 2.1 純函式與測試
  - 新增 `src/web/map/runHold.ts`：`HOLD_MS`、`Hold`、`Snapshot`、`snapshotOf`、`startHolds`、`applyHolds`，簽名照 design 6.1
  - 新增 `src/web/map/runHold.test.ts`
  - 可觀察完成狀態：`startHolds` 對 design 6.1 的 8 個條件，每一條各有一個「只有它不成立就不補」的測試，全部成立時回一筆；`applyHolds` 對補顯示期間關掉或 `place` 為 `null` 的任務不套用；`snapshotOf` 的 `shownRunning` 只在進行中而且畫在框裡時為真；模組裡沒有 `fetch`、`localStorage`、`sessionStorage`、`document.cookie`；還沒有任何檔案呼叫它，`npm test` 綠
  - _偏離原計畫：條件 7 寫「在 `prev` 畫出來的集合裡，或在這一份真實 `tasks` 畫出來的集合裡」，但 `startHolds` 的簽名只收一個 `visible`（這一份的），`Snapshot` 也沒有記 `prev` 畫得出的集合，所以只能檢查這一份。照簽名做，沒有加欄位。第 3 塊若要補 `prev` 那一邊，要改 `Snapshot` 與簽名_
  - _偏離原計畫：`src/web/poll/mergeSlim.test.tsx` 的讀取點清單掃 `line.stations`，`runHold.ts` 讀它，所以在清單加了 `map/runHold.ts` 一行（只讀開著的任務）_
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.2, 3.4_
  - _Boundary: 補顯示判斷_

- [x] 3. 補顯示的畫面（等 2 的 `runHold.ts`；要錄畫面，等 1 的初始資料）
- [x] 3.1 hook 接上產線圖
  - 新增 `src/web/map/useRunHold.ts`，步驟照 design 6.2（`useLayoutEffect`、`HOLD_MS` 計時器、卸載清掉）
  - 改 `src/web/map/PipelineMap.tsx`：畫每一框、`bandIsEmpty`、`bandCount`、`useMoveFlash` 改吃顯示清單；`closed`、`autos`、`familyOf` 照真實 `tasks`
  - 改 `src/web/Home.test.tsx`：加 design 第 9 節元件、紀錄、請求預算三層的測試
  - 可觀察完成狀態：換 `tasks` 之後，符合條件的卡片 1 秒內還在原本那一框、有進行中的 class、沒有 `data-flash`；1 秒後在新的一框而且有 `data-flash`；同次兩筆各自補；補顯示期間又換到更後面的框，1 秒後在最新的框、只停一次；補顯示期間關掉的任務，卡片消失、沒有 `data-flash`；補顯示期間狀態列、等你清單、右欄的筆數照真實資料；第一次掛上與卸載再掛上都不補；減少動態時照樣停 1 秒；補顯示期間與之後寫入三種瀏覽器儲存的次數是 0，`fetch` 次數與沒有補顯示時相同。`npm test` 綠
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_
  - _Boundary: 補顯示的畫面_
  - _偏離原計畫：design 6.2 寫「layout effect 裡算新的補顯示再 `setHolds`」。實測 layout effect 的 `setState` 會先沖掉第一次 render 的 passive effect，換框閃會看到「已換框」而閃一次。所以新開的補顯示在 render 就用 `useMemo` 算進顯示清單，layout effect 只負責存進 state、設計時器、記快照。條件 7 只檢查這一份畫得出的集合（第 2 塊已記）。_
  - 驗證站證據：預覽用 `change:hold-fast`，錄會補的那一筆在原本那一站進行中約 1 秒再換框並閃，不補的那一筆直接換框；手機寬度錄一次

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）：它改 `up_command` 並加它自己的情境 | 不用等 |
| #1434 task-line-tabs | 不是，只是改同一個檔案（`.factory/contract.json`）：它只改既有那條情境的 `how` | 不用等 |
