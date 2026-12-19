# 實作任務 — mobile-waiting-gray

- [x] 1. A. 灰掉與跳過
- [x] 1.1 外殼算灰掉，分頁列那一格不能點
  - `App.tsx` 用 `countByHandling` 的結果算 `waitingTotal`（親自、待開工、自動決定三種相加），讀取中或 tasks 失敗傳 `null`，傳給 `MobileShell`
  - `MobileShell` 算 `gray = waitingTotal === 0 && 目前格不是待決定`，灰掉時那一格標 `aria-disabled`、點擊與 Enter 不換網址、不畫紅泡泡
  - `mobile.css` 加灰掉的樣式：淡色、不能點的游標
  - 可觀察完成狀態：測試看得到 `waitingTotal` 為 0 且在產線頁時，待決定那一格有 `aria-disabled="true"`、點了 `location.hash` 不變、沒有 `.m-badge`；為 1（含只有自動決定、只有待開工）、為 `null`、或目前在待決定頁（含規格頁）時都沒有 `aria-disabled`；親自決定至少 1 筆時紅泡泡數字只算親自的
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 4.2, 4.3_
  - _Boundary: A. 灰掉與跳過_
- [x] 1.2 左右滑跳過灰掉的那一格
  - `neighborsOf` 與 `Pager` 加 `skipWaiting`：灰掉時隔壁不含待決定，不掛待決定窗格，已掛過的卸掉，滑動的 `index` 與 `count` 照去掉之後的順序
  - 藍線的拖動量乘上跳過的格數
  - `MobileShell` 把 gray 傳給 `Pager`
  - 可觀察完成狀態：測試看得到 `skipWaiting` 為真時 `neighborsOf("line")` 的下一格是已完成、`neighborsOf("done")` 的上一格是產線；為假時行為與改之前一樣；灰掉時 DOM 裡沒有待決定窗格；產線拖到已完成時 `--m-swipe` 的終點是 2 格而不是 1 格
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 4.3_
  - _Boundary: A. 灰掉與跳過_
- [x] 1.3 正在看待決定頁時不跳走、空狀態與請求預算
  - 不新增程式。補測試：停在待決定頁、`waitingTotal` 由 1 變 0，畫面不換頁、那一格不灰；離開到產線後那一格灰
  - 補一條請求預算測試：灰掉與換頁前後 `/api/load` 與輪詢的請求數不比改之前多，上限寫死
  - 可觀察完成狀態：上述兩條測試存在且在 `commands.test` 裡跑；待決定頁 0 筆時仍寫出「沒有什麼」
  - _偏離原計畫：規格寫待決定頁 0 筆寫「沒有什麼」，code 實際寫的是「沒有任務」（`MobileHome` 有任務清單為空時寫「沒有任務待決定」，整張板沒有任務時寫「沒有任務」）。測試改驗「沒有任務」，沒有改待決定頁的字。_
  - 驗證站證據：預覽 `?seed-board=empty`，視窗 390×844，錄「待決定灰掉點不動、產線往右滑直接到已完成、已完成往左滑直接回產線」；再用 `?seed-poll-ms=2000&seed-poll-script=change:clear` 錄「停在待決定頁，輪詢後畫面不動，離開後那一格灰掉」。這一項要真瀏覽器，不用核取方塊
  - _Requirements: 4.1, 4.2, 4.4_
  - _Boundary: A. 灰掉與跳過_

- [x] 2. B. 打開時的落點
- [x] 2.1 打開手機版第一次判斷落點
  - `App.tsx` 加一個只做一次的 effect：手機版、第一個路由是 `m-home`、tasks 讀完且關係讀完（或 tasks 讀取失敗）時，`pending` 為 0 或 `null` 失敗就 `window.location.replace("#/m/line")`，`pending` 大於 0 不動
  - 用 `useRef` 記決定過；決定之前網址已離開 `m-home` 也記成決定過
  - 可觀察完成狀態：App 層測試看得到：親自決定 1 筆以上停在 `#/m`；0 筆、只有自動或待開工的、tasks 讀取失敗，網址換成 `#/m/line` 且歷史沒有多一筆；決定之後手動回 `#/m` 不再被導；讀完之前使用者先點了別格不被導
  - 驗證站證據：預覽直接開 `#/m`，錄「有親自決定停在待決定頁；`?seed-board=empty` 落到產線頁」。這一項要真瀏覽器，不用核取方塊
  - _Requirements: 3.1, 3.2, 3.3, 3.4_
  - _Boundary: B. 打開時的落點_

## 跟別的規格重疊

`push-spec.sh` 若印出重疊的規格，在這一節補一列一個編號。目前沒有已知的重疊。
