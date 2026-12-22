# 實作任務 — station-run-keep

- [x] 1. A. 資料與可重用的展開內容
- [x] 1.1 `keptRows` 純函式
  - 新增 `src/shared/kept-runs.ts` 與測試：只留這一站、保持新的在上、去掉整筆最新一輪而且還沒有結果的那一筆、舊的沒結果的留著、不截斷
  - 可觀察完成狀態：`kept-runs.test.ts` 涵蓋只留這一站、順序、最新一輪沒結果被去掉、舊的沒結果留著、空陣列回 `[]`、14 輪全留；不寫死筆數；`npm test` 綠
  - _Requirements: 1.1, 1.3, 1.7, 3.5_
  - _Boundary: A. 資料與可重用的展開內容_
- [x] 1.2 匯出展開內容元件
  - `src/web/task/run/RunView.tsx` 的 `Record` 匯出為 `RunRecordBody`，行為不變，右欄點一輪照舊用它
  - 可觀察完成狀態：`RunRecordBody` 有 export；既有 `RunView.test.tsx` 與 `runRail` 相關測試不改一行仍綠；沒有第二份複製的展開內容
  - _Requirements: 2.4, 2.8, 5.3, 5.4_
  - _Boundary: A. 資料與可重用的展開內容_
- [x] 1.3 預覽資料檢查與區塊說明
  - `scripts/seed-verify.mjs` 加檢查：從 `seed/run-logs/index.json` 判斷有一站只有一輪、有一站三輪含失敗、有一站超過 10 輪、有一輪 `log` 是 `none`、有一站沒有輪。資料夠，不改 `seed/`；不夠才補，並在 PR 內文寫補了什麼
  - _偏離原計畫：規格寫「有一站三輪含失敗」，seed 裡沒有一站恰好三輪而含失敗的（#112 實作兩輪、另有分辨一輪，合起來三輪含失敗；設計 6.3 與畫面方案的「三輪（有失敗）」也是這個意思）。選項 A：檢查「一筆任務共三輪、含失敗、有一站不只一輪」，不動 `seed/`；選項 B：補一筆資料讓一站恰好三輪，會動到 #112 或 #115 的輪數，牽動既有測試。選 A：不改既有資料與測試，三輪含失敗的畫面情境照樣檢查得到_
  - `CONTEXT.md` 加「這一站跑過的輪」的區塊說明：是什麼、跑多久怎麼算（配不到寫「沒有」）
  - _偏離原計畫：覆蓋測試 `coverage.test.ts` 要求 CONTEXT.md 每一條區塊說明前端都有入口，而入口在第 2 塊才接。選項 A：把「這一站跑過的輪」加進測試裡既有的 `NO_ENTRY_OK`（跟「產線圖」同一個機制），第 2 塊接入口時拿掉；選項 B：第 1 塊先放一個沒用的問號，超出範圍。選 A。第 2 塊（2.2）要記得把它從 `NO_ENTRY_OK` 拿掉_
  - 可觀察完成狀態：`npm run seed:verify` 綠且上列五種都檢查到；`CONTEXT.md` 多一條區塊說明、只講這一區；`npm test` 綠
  - _Requirements: 6.1, 6.2_
  - _Boundary: A. 資料與可重用的展開內容_

- [x] 2. B. 六站中欄的「跑過的輪」
- [x] 2.1 `KeptRuns` 元件與請求預算測試
  - 新增 `src/web/task/run/KeptRuns.tsx`：讀 `RunShare.list`，用 `runRows` 與 `keptRows` 得到列；每列一顆 `button`，帶 `aria-expanded`；展開才掛 `RunRecordBody`；展開狀態是輪數的 `Set`；讀取中、讀取失敗、沒跑過各一句
  - 新增 `KeptRuns.test.tsx` 與 `keptRuns.budget.test.tsx`
  - 可觀察完成狀態：測試涵蓋一行有輪數、結果、跑多久、開始時間；跑多久配不到寫「沒有」；`aria-expanded` 隨點擊切換；點開才發 `GET runs/:n/record`、收起即卸載；清單多一輪時已展開的不變；換任務回到全縮起來；沒存的輪展開寫「這一輪沒有存執行紀錄」；清單讀取中寫「讀取中」、失敗寫原因而不是「這一站還沒有跑過」；沒有任何會啟動、停止、重起或刪除的按鈕。請求預算測試：掛載有 14 輪的任務頁且不展開，record 請求 0 次、`GET runs` 恰 1 次；展開兩輪 record 恰 2 次；假時鐘走 60 秒總請求不超過寫死的上限；超過就紅，跑在 `npm test`
  - _Requirements: 1.2, 1.5, 1.6, 1.8, 2.1, 2.2, 2.3, 2.5, 2.6, 2.7, 2.8, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 5.1, 5.2_
  - _Boundary: B. 六站中欄的「跑過的輪」_
- [x] 2.2 接進六站
  - `src/web/task/stations/Body.tsx`：六站各在原本內容與 `DecidedBlock` 之後、`dock` 之前放 `KeptRuns`；父任務（`byChildren`）不放。`TaskPage.tsx` 的 `Panel` 把 `share` 傳進各站（沿用 #2406 傳 `share` 的做法）。用 `key` 帶任務編號與站。樣式加進任務頁用的樣式檔
  - 這一塊要用右欄讀到的清單：#2379 拿掉右欄畫面時要留著讀取（`useRunList` 與 `onShare`），這一塊內文要寫明並在 PR 內文「給其他任務」那一節寫給 #2379
  - 可觀察完成狀態：測試渲染六站，每一站原本內容在前、這一塊在後；那一站沒有輪時寫「這一站還沒有跑過」；這一塊讀取失敗時那一站原本的內容照樣出現；父任務那一站沒有這一塊；`npm test`、`npm run build`、`npm run check:secrets` 綠；驗證站證據：#112 實作站縮起來與展開各一張、#121 實作站 11 輪、#116 一輪、#113 沒存的輪展開、一個沒跑過的站
  - _偏離原計畫：六站的組裝在 `TaskPage.tsx` 的 `Panel`，`stations/Body.tsx` 是內文那一步，不放這一塊；`Panel` 本來就把 `share` 傳進各站，只多放 `KeptRuns`。選項 A：改 `Panel`；選項 B：把六站搬進 `Body.tsx`，超出範圍。選 A。也沒有寫「渲染六站」的整頁測試（`Panel` 要的 props 太多、沒有匯出），只有 `KeptRuns` 元件測試與請求預算測試，這一條留給驗證站的證據看_
  - _Requirements: 1.1, 1.4, 1.5, 4.3, 5.5, 5.6, 5.7, 6.3_
  - _Boundary: B. 六站中欄的「跑過的輪」_

- [ ] 3. C. 三站沒有別的內容時預設打開最新一輪
- [ ] 3.1 `openLatest`
  - `KeptRuns` 多 `openLatest` prop：真的時最新一輪初始展開，其餘縮起來；廠主收起後不因清單重讀又打開。`Body` 對實作、審查、驗證站，用 #2406 的「沒有任何內容可畫」判斷（沿用它的名字）傳進去；上線等其他站不傳
  - 可觀察完成狀態：測試涵蓋三站沒有別的內容時最新一輪展開而前面的輪縮起來；有 PR、風險說明或證據時全縮起來；上線站與分辨、規格站永遠全縮起來；收起之後清單重讀仍是收起；沒有輪時不報錯；驗證站證據：沒有 PR 的實作站打開就看到最新一輪的執行紀錄
  - _Requirements: 2.1, 2.9_
  - _Boundary: C. 三站沒有別的內容時預設打開最新一輪_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2406 station-running-log | 是：`Panel` 把 `share` 傳給 `Implement`、`Review`、`Verify`；C 用它的「沒有任何內容可畫」判斷 | 沿用 #2406 的做法與名字。#2406 先加，B 與 C 開子任務時 `--blocked-by` #2406 的任務本身 |
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。這一筆最多補 `allowance` | 不用等 |
| #2380 task-right-decisions | 不是，只是改同一個檔案（`TaskPage.tsx`），加的不是同一個東西 | 不用等 |
| #2381 task-full-history | 不是，只是改同一個檔案（`TaskPage.tsx`、`seed-verify.mjs`），加的不是同一個東西 | 不用等 |
