# 實作任務 — usage-updating-ready

- [x] 1. 兩區等更新結束才標記讀完
- [x] 1.1 新增 `useUpdatingReady`
  - 新增 `src/web/usage/useUpdatingReady.ts`，簽章與規則照 design 6.1
  - 上限用一次性計時器：更新中才開，結束或卸載就清
  - 算過一次就不收回，記憶放在 hook 內
  - 可觀察完成狀態：測試以假的 fetcher 與假時鐘確認五件事。更新中登記為未完成；新資料回來變完成；更新中滿 10 秒變完成且 `updating` 仍為真；完成後再切範圍不變回未完成；讀失敗變完成
  - 可觀察完成狀態：請求預算測試。快轉 10 秒，fetcher 被叫的次數等於初始一次加切範圍一次，計時器自己不引發請求。超過就紅
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_
  - _Boundary: 兩區等更新結束才標記讀完_
- [x] 1.2 兩區改用它
  - `WhereSection.tsx` 與 `TimelineSection.tsx` 各把 `useReadyWhen` 換成 `useUpdatingReady`，key 不變（`where`、`timeline`）
  - 其餘一個字不動，畫面不變
  - 可觀察完成狀態：兩區各有一條測試：切到別的範圍而 fetcher 不回，頁面登記未完成，「更新中」字樣在；fetcher 回了，登記完成，字樣消失
  - 驗證：沒有可操作的畫面（畫面沒有任何改動），驗證站不錄影，證據指向測試
  - _偏離原計畫：兩區的測試不能照寫「切範圍而 fetcher 不回，登記未完成」。第一次資料回來後這一區已標過，標了不收回（1.4），所以切範圍時登記仍是完成。「更新中不標」改由 hook 測試（`useUpdatingReady.test.tsx`）直接餵 `hasData` 為真、`updating` 為真來驗；兩區的測試改驗：更新中字樣在、登記仍完成、回來後字樣消失。_
  - _Requirements: 1.1, 1.2, 1.5_
  - _Boundary: 兩區等更新結束才標記讀完_

- [x] 2. 預覽造「更新中」並登記
- [x] 2.1 用量兩區的 `slow`
  - 前後端放行名單各加 `slow`：`src/web/usage/where/api.ts`、`src/web/usage/timeline/api.ts`、`src/server/routes/usage-where.ts`、`src/server/routes/usage-timeline.ts`
  - 兩個 server 路由改 async，seed 模式且帶 `slow` 時回應前等 3 秒。等待用可注入的 sleep
  - 可觀察完成狀態：測試注入 sleep 並記毫秒：seed 模式帶 `slow` 被叫一次、毫秒是 3000；沒帶、github 模式帶參數都不被叫；`slow` 與 `extreme` 並用兩個都生效
  - 可觀察完成狀態：前端網址函式測試：`slow` 被放行，不在名單的值被丟掉
  - 驗證站證據：在預覽用量頁加 `?seed-where=slow`（與 `seed-timeline=slow`）切範圍，錄到「更新中 → 更新完」。證據項目，不是核取方塊
  - _Requirements: 2.1, 2.2, 2.4_
  - _Boundary: 預覽造「更新中」並登記_
- [x] 2.2 更新日誌的 `refreshing`
  - 新增 `src/server/update-log/seed-refreshing.ts`，`createSeedRefreshing(now, windowMs = 4000, resetMs = 6000)` 照 design 6.4
  - `src/server/routes/read.ts` 的 `/api/update-log`：seed 模式、參數是 `refreshing`、走 snapshot 那一條時換掉回應的 `refreshing`
  - `src/web/updatelog/useUpdateLogFeed.ts` 讀取網址帶上放行的 `seed-update-log`，沒帶時網址仍是 `/api/update-log`
  - 可觀察完成狀態：測試注入時鐘：第一次回真；4 秒內仍真；4 秒後回假；與上一次相隔超過 6 秒再回真
  - 可觀察完成狀態：路由測試：seed 模式帶參數第一次回 `refreshing: true`；github 模式帶同一個參數回的是 snapshot 原本的值
  - 可觀察完成狀態：前端網址測試：沒帶參數網址不變；帶 `refreshing` 放行；別的值丟掉
  - 驗證站證據：預覽更新日誌頁加 `?seed-update-log=refreshing`，錄到開頁先「更新中」、約 4 秒後結束
  - _Requirements: 2.3, 2.4_
  - _Boundary: 預覽造「更新中」並登記_
- [x] 2.3 登記進合約宣告
  - 改 `.factory/contract.json` 的 `preview.scenarios`：加 design 6.5 的三列，`from` 是 `specs/usage-updating-ready/`。（這一塊的任務內文要寫明這句，實作站才准改那一份）
  - `src/server/contract.test.ts` 加一條
  - 可觀察完成狀態：`contract.json` 是合法 JSON；`scenarios` 有三列 `from` 為 `specs/usage-updating-ready/`；每一列的 `how` 含各自的網址參數（`seed-where=slow`、`seed-timeline=slow`、`seed-update-log=refreshing`）；`preview.address`、`up_command` 與其他列沒有被動到。PR 內文有「給其他任務」那一節（沒有就寫「無」）
  - _Requirements: 2.5_
  - _Boundary: 預覽造「更新中」並登記_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview（`.factory/contract.json`） | 不是，只是改同一個檔案。它動 `up_command` 與一列展示版情境，這一筆加三列別的情境 | 不用等 |
| #1720 dispatch-stopped-merged（`src/server/routes/read.ts`） | 不是，只是改同一個檔案。它改派工停止的判斷，這一筆只動 `/api/update-log` | 不用等 |
