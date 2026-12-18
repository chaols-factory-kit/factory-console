# 實作任務 — task-run-record

順序：1 → 2 → 3 → 4 → 5。每一塊合併後頁面都能用，CI 都是綠的：1 到 4 只加東西，舊的兩塊到 5 才拿掉。

- [x] 1. 資料、網址與初始資料
- [x] 1.1 一列的合併與格式化
  - 新增 `src/shared/run-rows.ts`（`RunRow`、`runRows`）與 `src/shared/run-text.ts`（`tokenTotal`、`formatCost`、`formatTokens`、`formatSpan`），各附單元測試
  - 可觀察完成狀態：測試涵蓋「配得上、配不上、同一站多輪一對一、差超過 120 秒不配、正在跑的排最上面、失敗多次只標失敗的列」與「缺值回『沒有』不是 0、費用永遠帶『約』、token 四個欄位都加」，`npm test` 綠
  - _Requirements: 1.1, 1.2, 1.3, 1.6, 2.4, 2.5_
  - _Boundary: 資料、網址與初始資料_
- [x] 1.2 讀取與網址
  - `src/web/api.ts` 加 `fetchRunRecord`；新增 `useRunList`、`useRunRecord`；`stepHref.ts` 加 `runHref`；`route.ts` 的 `task` 多 `run` 欄位
  - 可觀察完成狀態：`parseRoute` 測試涵蓋 `run`、`run/3`、`run/0`、`run/abc`，舊網址的解析結果不變；hook 測試涵蓋換任務時晚到的回應被丟掉、請求失敗是 `failed` 不是空的；任務頁沒有任何畫面變化，既有測試全綠
  - _偏離原計畫：規格寫 `task` 多 `run: number | "latest" | null`。既有的 `parseRoute` 測試用 `toEqual` 比整個物件，多一個 `null` 欄位會讓舊網址的結果變了。改成 `run?: number | "latest"`，只有網址有 `run` 段才帶，舊網址的解析結果一個字都沒變。_
  - _Requirements: 1.5, 6.4, 8.4_
  - _Boundary: 資料、網址與初始資料_
- [x] 1.3 預覽的初始資料與情境
  - 補 `seed/run-logs/index.json` 與 `seed/run-records/`：一輪超過 100 個動作、很長的錯誤訊息、很多輪、讀不到的輪、沒有存的輪、被擋的動作、一筆「讀不到 Docker」正在跑的任務；`scripts/seed-verify.mjs` 檢查這幾種都有；`.factory/contract.json` 的 `preview.scenarios` 加一列、`allowance` 加三個 selector、`allowance_why` 改成十四項。**這一塊內文要寫明「改 contract.json 的 preview.scenarios」**
  - 可觀察完成狀態：`npm run seed:verify` 綠且涵蓋上列每一種；測試從目錄列出輪、不寫死筆數；`contract.json` 是合法 JSON，`scenarios` 多一條 `from` 為 `specs/task-run-record/`、`allowance` 多三項，`up_command` 與 `address` 不變
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_
  - _Boundary: 資料、網址與初始資料_
  - 驗證：沒有可操作的畫面
  - _偏離原計畫：規格寫「多放一筆任務」。實際沒有新增任務，用 `seed/issues.json` 裡本來就有、還沒有任何輪的 #118 到 #121 掛上新的輪（#118 超過 100 個動作加長錯誤加被擋、#119 讀不到與沒存、#120 讀不到 Docker 正在跑、#121 很多輪）。新增任務會動到產線圖的框數與其他一長串 seed 檢查。`allowance` 的三個 selector 是 `.run-started`、`.run-span`、`.run-live-call`，後面幾塊的畫面要用這三個 class。_
- [x] 2. 中間：一輪的執行紀錄
- [x] 2.1 `RunView` 與動作清單
  - 新增 `RunView`、`RunCalls`；`TaskPage` 在網址有 `run` 時中間換成它。總覽（成敗、時間、token、費用、模型）、總結、動作清單、同一步一組、右邊 token 與約略費用、只看失敗、被擋與失敗分開、`no-record`、`unreadable`、docker 退路
  - 可觀察完成狀態：元件測試涵蓋成功、失敗有訊息、失敗沒有訊息（寫「沒有存錯誤訊息」）、被擋、沒有總結（寫「這一輪沒有總結」）、沒有任何動作（寫「這一輪沒有存動作」）、`no-record` 與 `unreadable` 兩種字不同、只看失敗、超過 100 個動作、含 HTML 的內容當純文字；測試掃檔案沒有 `dangerouslySetInnerHTML`、沒有改動資料的 HTTP 方法
  - 驗證站證據：打開 `#/task/<編號>/run/<k>`，錄成功、失敗、被擋、超過 100 個動作、很長的錯誤訊息各一張（亮色加深色）
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 5.3, 6.1, 6.2, 6.5, 8.1, 8.3_
  - _Boundary: 中間：一輪的執行紀錄_
- [x] 3. 右欄：每一輪一列
- [x] 3.1 `RunRail` 與接進 `InfoRail`
  - 新增 `RunRail`；`InfoRail` 加「執行紀錄」區（放在子任務之後、決定之前）。一列：站、成敗、跑多久、開始時間、token；標亮；標記；點一列網址變 `run/<k>`；各種缺資料的字
  - 可觀察完成狀態：元件測試涵蓋沒有任何一輪（寫「還沒有執行紀錄」）、一輪、50 輪、現在看的站的輪有標亮屬性、選中的輪有 `aria-current`、「偏高」「失敗多次」、清單請求失敗只影響這一區、點一列後 `location` 變成 `run/<k>`、`log` 是 `none` 與 `unreadable` 的列字不同；#1746 的右欄測試全綠
  - 驗證站證據：右欄一輪一列、標亮、很多輪、清單讀取失敗各一張
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 6.1, 6.2, 6.4, 6.5_
  - _Boundary: 右欄：每一輪一列_
- [x] 4. 正在跑
- [x] 4.1 正在跑的那一輪
  - 新增 `useRunningRecord`：每 5 秒讀正在跑的那一輪，右欄不在畫面上或分頁隱藏就停；新動作接在清單尾端；狀態「正在跑」與已跑多久（用 `now` 算）、`alive` 是 `unknown` 寫「不知道還在不在跑」；結束後清單重讀一次，狀態改成成功或失敗並補總結與費用；右欄那一列顯示最後一個動作
  - 可觀察完成狀態：假計時器測試涵蓋新動作接在尾端、已在畫面上的不重畫、`alive` 三種的字、結束後狀態改變、右欄不在畫面上時 `fetch` 次數不增加；請求預算測試：掛載任務頁、換七次步驟、開三輪，`GET runs` 恰一次、record 只對開過的輪各一次；有正在跑的輪時假時鐘走 60 秒，record 不超過 13 次且只對那一輪；超過就紅，跑在 `npm test`
  - 驗證站證據：正在跑的那一輪錄動作一行一行接上來；用預覽情境錄「不知道還在不在跑」
  - _偏離原計畫：請求預算測試一開始紅：中間 `RunView` 與右欄各讀一次 `GET runs`，開一輪就打兩次。改成右欄讀、中間共用（`RunShare`），`useRunList` 多一個 `enabled` 參數；單獨掛載的 `RunView` 照舊自己讀。「右欄在不在畫面上」用 `getClientRects().length > 0` 判斷（窄視窗收起時 `display: none` 沒有方塊），每次發請求前問一次。_
  - _Requirements: 1.3, 4.1, 4.2, 4.3, 4.4, 6.3, 8.6_
  - _Boundary: 正在跑_
- [ ] 5. 取代舊的兩塊
- [ ] 5.1 入口、連結與拿掉舊的
  - 工人失敗那一站中間最上面放「看這一輪的執行紀錄」；`GateContainerAlert` 的連結改指向最新一輪；`StationFoot` 拿掉動作紀錄與 `ContainerSlot`、保留標籤紀錄；拿掉 `StationTabs` 在任務頁的使用與 `InfoRail` 的「其他動作」；沒有別的使用者的 `ContainerSlot`、`SavedRuns`、`useRunLogs` 一併刪（有人用就只拆任務頁的接線，並在子任務留言）；`/containers` 與 `/runs/:n/log` 兩條路由不動
  - 可觀察完成狀態：測試涵蓋工人失敗那一站有入口且點了開失敗的那一輪、清單沒讀到時寫「讀取中」不畫連結、任務頁的 DOM 裡沒有 `data-block="container"` 與舊的動作紀錄 `<details>`、標籤紀錄還在、`GateContainerAlert` 的連結落在 `run`；`npm test`、`npm run build`、`npm run check:secrets` 綠
  - _Requirements: 5.1, 5.2, 7.1, 7.2, 7.3, 7.5, 8.9_
  - _Boundary: 取代舊的兩塊_
- [ ] 5.2 `CONTEXT.md`
  - 「container」與「關卡的 container 警示」兩條區塊說明改成指向任務頁右欄的執行紀錄；不新增名詞、不動「工廠運作」那一節
  - 可觀察完成狀態：`CONTEXT.md` 的那兩條不再說 container 在任務頁自成一塊，改指向右欄執行紀錄；其他條一個字不動
  - _Requirements: 7.4_
  - _Boundary: 取代舊的兩塊_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1049 showcase-preview | 只是改同一個檔案（`.factory/contract.json`），加的不是同一個東西。不用等 |
