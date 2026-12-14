# 實作任務 — merge-queue-visible

塊的編號以這一份為準（`design.md` 第 3 節的編號不同，名字一樣）。順序：塊 1 先做；塊 2（名詞表與預覽資料）等 1；塊 3（卡片與待決定）、塊 4（詳細頁兩塊）等 1 與 2；塊 5（合併按鈕走佇列）沒有畫面要錄初始資料，只等 1。`design.md` 第 3 節的順序「1 → 5 → 2、3、4」是設計的編號，對到這裡就是「佇列讀取 → 名詞表與預覽資料 → 其餘三塊」。

- [x] 1. 佇列讀取與型別
- [x] 1.1 型別與純函式
  - 新增 `src/shared/queue.ts`：`QueueState`、`QueueTrail`、`isQueued`、`whoIsMoving`、`kickedWithoutOwner`，「一輪」的常數
  - `src/shared/model.ts`：`PullRequest` 加 `queue`
  - 可觀察完成狀態：`queue.test.ts` 對 `whoIsMoving` 有 Requirement 2 第 3 到 12 條各一個案例，並有「同時被移出又落後」的順序案例；`kickedWithoutOwner` 有剛好一輪邊界前後、PR 已關、重新送進去四個案例；沒有任何畫面或路由用到它們，`npm test` 綠
  - _Requirements: 1.3, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12_
  - _Boundary: 佇列讀取與型別_
- [x] 1.2 從 GitHub 讀佇列與經過
  - `src/server/source/types.ts`：`ReadSource` 加 `getMergeQueue`、`getQueueTrail`；`PullInfo` 加 `behind`
  - `src/server/source/github.ts` 實作；`cached.ts` 透傳，不進快取
  - 可觀察完成狀態：測試用假的 GitHub 回應斷言三種結果：`ok` 帶清單與位置、`off`、讀失敗回 `unreadable` 而不是 `off`；`getQueueTrail` 的 `failed_checks` 那一列帶 `ci_url`，找不到 CI 時是 `null`；`mergeable_state` 為 `unknown` 時 `behind` 是 `false`
  - _偏離原計畫：`PullInfo.behind` 與 `PullRequest.queue` 做成選填，原本寫必填。必填會讓幾十個既有測試的 PR 物件都要補欄位，而這一塊沒有人讀它們。github.ts 一律填 behind。另外 `seed.ts` 先放兩個空的 `getMergeQueue`（off）與 `getQueueTrail`（空陣列），好讓 `ReadSource` 型別過；真正的 seed 資料是塊 2.1。_
  - _Requirements: 1.2, 2.12, 3.2, 3.6_
  - _Boundary: 佇列讀取與型別_
- [x] 1.3 請求預算測試
  - 可觀察完成狀態：測試數出輪詢 N 輪對 GitHub 的佇列清單請求恰好 N 次，有寫死的上限，超過就紅；它跑在 `checks.json` 的 `commands.test` 裡
  - _Requirements: 1.1_
  - _Boundary: 佇列讀取與型別_

- [x] 2. 名詞表與預覽資料
- [x] 2.1 預覽初始資料與情境
  - `seed/` 加三種：在佇列裡（有位置）、被踢過（多筆經過，含 22 筆與很長的原因）、讀不到（網址加 `?seed-fail=queue`）；新增 `seed/merge-queue.json`；`src/server/source/seed.ts` 讀它並回 `QueueState`、`QueueTrail`
  - 改 `contract.json` 的 `preview.scenarios`：加三個情境，`from` 為 `specs/merge-queue-visible/`（任務內文要寫明這句，實作站才准改那一份）
  - 可觀察完成狀態：`contract.json` 是合法 JSON，`scenarios` 多三條且 `from` 為 `specs/merge-queue-visible/`；seed 來源的 `getMergeQueue` 回 `ok` 且清單含至少一筆；加 `?seed-fail=queue` 回 `unreadable`；`getQueueTrail` 對「從沒進過」回空陣列、對「被踢過」回 22 筆；`scripts/seed-verify` 與既有的 seed 計數測試仍綠
  - _偏離原計畫：`?seed-fail=queue` 在 seed 來源這一層做成 `failSeedQueue(reader)` 包裝（`seed.ts`），不是 `createSeedSource` 看網址。網址在 route 才看得到，route 接上是 3.1。這一塊只把 `queue` 加進 server 與前端 `useLoad.ts` 的 seed-fail 白名單（測試守三處一致）。_
  - _Requirements: 3.3, 3.4, 3.6_
  - _Boundary: 名詞表與預覽資料_
- [x] 2.2 名詞表
  - `CONTEXT.md`：「這個產品」新增「合併中」，寫明不算待決定並附 `_避免_`；「區塊說明」新增「現在誰在動」與「合併佇列的經過」；「目前」那條的「合併 PR」改寫成送進合併佇列
  - 可觀察完成狀態：`CONTEXT.md` 有「合併中」一條含 `_避免_`、有兩條區塊說明且名稱同區塊標題；「目前」那一段的文字含「合併佇列」；既有的名詞表檢查（若有）綠
  - _偏離原計畫：三處跟原本寫的不同。(1) 「現在誰在動」的說明不寫「等廠主」三個字，改寫「輪到廠主，那一列寫理由」，因為 `blockHelp.test.ts` 禁止「這個產品」那一節出現「等廠主」。畫面上那一列要寫什麼字仍以 Requirement 2 第 11 條為準。(2) 兩條區塊說明的「想了解更多」指到既有的「待決定」，不新增學習順序的課，因為 `statusHelp.test.ts` 釘死 20 課。(3) `coverage.test.ts` 的 `NO_ENTRY_OK` 暫時加這兩個區塊，塊 4 做出畫面時要拿掉。`blockHelp.test.ts` 的區塊名單也補了這兩個。_
  - _Requirements: 5.1, 5.2, 5.3_
  - _Boundary: 名詞表與預覽資料_

- [x] 3. 卡片與待決定
- [x] 3.1 server 帶佇列狀態
  - `src/server/line/pull.ts` 的 `toPullRequest` 帶 `queue`；`src/server/routes/read.ts` 組 Task 時讀 `getMergeQueue`，讀不到時不帶 `queue` 也不新增等待項目
  - 可觀察完成狀態：測試中，排在佇列的開著的 PR，`/api/tasks` 回的那一筆 `pulls[].queue.position` 有值；`QueueState` 是 `off` 或 `unreadable` 時 `queue` 是 `null`／缺；PR 已合併或關閉時不帶
  - _偏離原計畫：(1) 佇列清單讀一次放在新檔 `src/server/line/queue.ts` 的 `readQueueInput`，`/api/tasks`、`/api/tasks/:n`、`/api/load`、`/api/poll`、`loadTask` 各自呼叫一次，傳進 `assembleTasks` 新的最後一個參數。(2) 被踢判斷要讀經過，所以同一個函式也對「帶 `fac-evidence`、PR 開著、不在佇列」的 PR 讀 `getQueueTrail`；其他任務不讀。(3) 每一輪輪詢多 2 次請求（GraphQL 清單 1、ruleset 1），`budget.ts` 加 `QUEUE_READS = 2`，算進冷、暖、開著三種預算，三份假 GitHub 補了這兩條 route，`poll.route.test.ts` 的「只收到 GET」放行唯一的 `POST /graphql`（查詢）。(4) `?seed-fail=queue` 在 `/api/tasks`、`/api/load`、`/api/poll` 接上 `failSeedQueue`。_
  - _Requirements: 1.1, 1.2_
  - _Boundary: 卡片與待決定_
- [x] 3.2 不算待決定、被踢沒人接手算親自決定
  - 在 `read.ts` 組 `waiting_items` 的地方：`isQueued` 為真就不加等廠主的項目；`kickedWithoutOwner` 為真就加一條 `hold: true` 的項目「合併佇列把它移出來了，沒有人接手」；`src/shared/handling.ts` 對這一條回 owner
  - 可觀察完成狀態：測試中，同一筆任務排在佇列裡時，待決定卡的筆數、待決定頁清單、分頁標題的數字、通知四處都不含它，且四處斷言取自同一個函式；被移出超過一輪且 PR 還開著時 `taskHandling` 回 `owner`；一輪內回原本的分類
  - _偏離原計畫：(1) 只清空 `waiting_items` 不夠：驗證關卡是關卡框，`derivePlace` 對關卡框一律回 `waiting`，四處又都吃 `place.state`。所以 `derivePlace` 加 `queued` 輸入，排在佇列時回 `queued`。選 `queued` 不選 `running`：`seed-runs.test.ts` 守著「進行中＝派工紀錄有它」。副作用：這一筆在畫面上算「待派工」那一類，不是「進行中」；要藍色進行中得放寬那條不變量，留給廠主決定。(2) `handling.ts` 沒改：被踢那一條帶 `hold: true`，`handlingOf` 原本就回 `owner`。測試用 `/api/tasks` 的結果直接斷言 `taskHandling`；待決定卡、頁、標題、通知四處吃的都是 `place.state`，所以斷言 `place.state` 一處，沒有逐一渲染四個畫面。_
  - _Requirements: 1.3, 1.4, 1.5_
  - _Boundary: 卡片與待決定_
- [x] 3.3 卡片標記
  - `src/web/map/MapCard.tsx`、`cardState.ts`：`isQueued` 為真多一個藍色「合併中」標記，其餘不動
  - 可觀察完成狀態：元件測試中，有 `queue` 的卡片含文字「合併中」、沒有的不含；除標記外卡片的 DOM 與沒有 `queue` 時相同（快照比對）
  - 驗證站證據：預覽「在佇列裡」情境，錄首頁卡片帶「合併中」；讀不到情境卡片不帶標記
  - _Requirements: 1.1, 1.2_
  - _Boundary: 卡片與待決定_

- [x] 4. 詳細頁兩塊
- [x] 4.1 經過的路由與 hook
  - `src/server/routes/read.ts` 新增 `GET /api/tasks/:n/queue`；`src/web/detail/useQueueTrail.ts` 讀它，只在開詳細頁時打一次
  - 可觀察完成狀態：路由測試斷言回 `QueueTrail` 的 `ok` 與 `unreadable` 兩種；請求預算測試：開一次詳細頁對 GitHub 恰好兩次請求，輪詢不打這條路由
  - _偏離原計畫：路由收的 `:n` 是任務編號，server 用 `matchPulls` 找那一筆的 PR（開著的優先，都關了取編號最大的），沒有 PR 回空經過、不問 GitHub。`?seed-fail=queue` 在這條路由才接上（seed 模式才讀）。前端的請求預算測試放在 `useQueueTrail.test.tsx`（只讀一次）與 `github.queue.test.ts`（一次詳細頁恰好兩次 GitHub 請求）。_
  - _Requirements: 3.1, 3.6_
  - _Boundary: 詳細頁兩塊_
- [x] 4.2 「合併佇列的經過」
  - `src/web/detail/QueueTrail.tsx`，放進 `DetailPage.tsx`：標題旁寫送進幾次、被踢幾次；每列時間、送進或被移出、原因、CI（有 `ci_url` 才連）；超過 6 筆預設 6 筆加總數與「展開全部」；原因過長截斷加 Tooltip
  - 可觀察完成狀態：元件測試涵蓋 0 筆（寫「還沒進過合併佇列」）、1 筆、22 筆（預設 6 列、有總數、按展開後 22 列）、原因 300 字（截斷且 Tooltip 有全文）、`failed_checks` 有連結、`unreadable`（寫讀取失敗與原因）
  - 驗證站證據：預覽「被踢過」情境，錄開詳細頁、展開全部
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_
  - _Boundary: 詳細頁兩塊_
- [x] 4.3 「現在誰在動」
  - `src/web/detail/MovingNow.tsx`，放進 `DetailPage.tsx`：只在帶 `fac-evidence`、有開著的 PR 時出現，一次一列，誰、做什麼、絕對起點時間、已多久；「等 #N」重用 `waitingOn`
  - 可觀察完成狀態：元件測試涵蓋 Requirement 2 第 3 到 12 條各一種，不帶 `fac-evidence` 或 PR 已關時整塊不出現；「等廠主」那列寫理由，派工停手時理由取 `dispatch_stopped.reason`；讀不到時寫「讀不到」與原文，不是任何一種正常列
  - 驗證站證據：預覽「在佇列裡」與「讀不到」情境，錄詳細頁的那一列
  - _偏離原計畫：(1) 第 11 條的「等廠主」畫面寫「待決定」：名詞表把「等廠主」列在 `_避免_`，`wording.test.ts` 禁止 src/web 的字串出現它。(2) 「等 #N」直接讀 `Relations` 的 `blocked_by`（只取還開著的），沒有重用 `waitingOn`：它只分類排隊中的任務，這一塊的任務停在驗證關卡，永遠回 free。(3) 資料讀不到的三種列，畫面不會出現：第 9 條（merge group 的 CI 還沒停）、第 5 條（落後 main，`PullRequest` 沒有 `behind`）、第 3 條（派工下一輪）。`whoIsMoving` 都支援，但前端沒有可信的來源可以餵，不猜。需要的話另開任務讓 server 帶這幾個欄位。(4) 第 10 條「被取消後重新送進」用經過推：最近一次是送進、前一次是被移出、佇列清單裡找不到它。(5) `Task` 沒有 `queue_status`，所以只有經過讀不到時才寫「讀不到」；等 3.1 帶 `queue` 之後，在佇列裡的列才會出現。_
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12_
  - _Boundary: 詳細頁兩塊_

- [x] 5. 合併按鈕走佇列
- [x] 5.1 `mergePull`
  - `src/server/events/writer.ts`：保留前面全部檢查；佇列 `ok` 送進佇列（GraphQL `enqueuePullRequest`，不呼叫 `PUT /merge`）回位置，讀不到位置回成功不帶位置；`off` 維持 `PUT`；`unreadable` 兩者都不呼叫並回錯；送不進回 GitHub 原文；`src/server/routes/actions.ts` 把位置與原因回給前端
  - 可觀察完成狀態：`writer.test.ts` 斷言：`ok` 時 `PUT /merge` 沒被呼叫；`off` 時被呼叫且回傳與現在一樣；`unreadable` 時兩者都沒被呼叫；GitHub 拒絕的原文逐字出現在回傳的錯誤；證據不算數、未審查、CI 紅三種擋法仍擋；同一次呼叫只對一個 PR 送一次
  - _偏離原計畫：取 PR 的 node id 用 REST `GET /pulls/{n}`（讀 `node_id`），不用 GraphQL 查詢。writer.ts 有原始碼檢查不准出現 owner／repo 參數，GraphQL 查 repository 要帶這兩個變數。送進佇列只有一次 `enqueuePullRequest`。_
  - _Requirements: 4.1, 4.2, 4.4, 4.5, 4.6, 4.7_
  - _Boundary: 合併按鈕走佇列_
- [x] 5.2 按鈕的回饋
  - `src/web/actions/Merge.tsx`：送出後按鈕停用到回應回來；成功寫「已送進合併佇列，第 N 位」（無位置不寫位置）；失敗顯示原文；成功時本機把那一筆 `pulls[].queue` 補上，卡片馬上帶「合併中」
  - 可觀察完成狀態：元件測試涵蓋：成功有位置、成功沒位置、失敗顯示原文且不顯示成功、送出中按鈕停用；成功之後同一個畫面的卡片含「合併中」，不用等輪詢
  - 驗證站證據：預覽按合併，錄詳細頁出現「已送進合併佇列，第 N 位」、回首頁卡片帶「合併中」
  - _偏離原計畫：本機補 `pulls[].queue` 做在 `src/web/actions/queuedLocal.ts`，App 把它套在 `pageTasks`，測試斷言的是補完之後 `pulls[].queue` 有值。卡片上的「合併中」標記是 3.3 的工作，這一塊沒做，所以卡片在 3.3 合併之前還不會畫出標記。送進去了但讀不到位置時，補的 `queue.position` 是 0（型別要求數字），畫面文字不寫位置。_
  - _Requirements: 4.3, 4.4, 4.5, 4.7_
  - _Boundary: 合併按鈕走佇列_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。這一筆加三個情境，它改 `up_command` 與它自己的情境 | 不用等 |
| #1215 card-open-decide | 不是，只是改同一個檔案 `src/web/map/MapCard.tsx`。它改 `href`，這一筆加標記 | 不用等 |
| #1286 dispatch-stopped-owner | 不是，只是改同一個檔案 `src/shared/model.ts`、`src/server/routes/read.ts`、`src/shared/handling.ts`、`seed/issues.json`。它加 `Task.dispatch_stopped`，這一筆加 `PullRequest.queue`，欄位與判斷條件不同 | 不用等 |
| #1292 parent-waiting-children | 不是，只是改同一個檔案 `src/shared/model.ts`、`MapCard.tsx`、`cardState.ts`、`seed/issues.json`。它改 `Place`，這一筆改 `PullRequest` | 不用等 |
