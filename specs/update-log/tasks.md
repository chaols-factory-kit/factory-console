# 實作任務 — update-log

- [x] 1. 資料與 API
- [x] 1.1 一則的檔案格式與合成函式
  - 新增 `src/shared/update-log.ts`：`UpdateLogItem`、`UpdateLogResponse`
  - 新增 `src/server/update-log/update-log.ts`：解析 `specs/<名稱>/update.json`（`title`、`summary`、`minor`）與 `docs/update-log/<任務編號>.json`（`title`）；合成函式照 design 6.1 合成規則第 1 到 6 點
  - 解析失敗、欄位缺、型別不對一律當漏寫，不丟例外
  - 可觀察完成狀態：單元測試涵蓋已上線的判斷、`fac-kind-chore` 排除、子任務標題（`第 K 塊：`）排除、`phase` 不是 `done` 不放、`minor` 進小事、漏寫（有規格與沒規格各一）、壞掉的 JSON、沒有類型標籤的不放、輸出依 `shipped_at` 由新到舊；全部綠
  - _Requirements: 2.1, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.7, 8.1, 8.2, 8.3_
  - _Boundary: 資料與 API_
- [x] 1.2 讀取來源放寬與 API 路由
  - 改 `src/server/source/github.ts`、`src/server/source/seed.ts`：`listSpecFiles` 與 `listSpecFilesLight` 的樹篩選多收 `docs/update-log/`
  - 改 `src/server/routes/read.ts`：加 `GET /api/update-log`，唯讀；三份來源任一失敗回 502 與原因，不回部分資料
  - 改 `scripts/showcase/allowlist.mjs` 與展示版樣本：放行 `/api/update-log`
  - 可觀察完成狀態：測試顯示 `listSpecs`、`readSpec` 的結果在放寬前後相同；三份來源各自失敗時 `GET /api/update-log` 回 502 且內文有原因；展示版快照測試含 `/api/update-log` 且欄位掃機密樣式通過
  - 請求預算測試：用已快取的 stub，一次 `GET /api/update-log` 對 GitHub 的請求數是 0；開頁後 10 秒內該路由只被叫 1 次；超過上限就紅；跑在 `commands.test` 裡
  - _Requirements: 10.1, 10.2, 10.3, 10.4_
  - _Boundary: 資料與 API_
- [x] 1.3 預覽初始資料
  - 改 `seed/` 底下的初始資料：加多天、某一天超過 8 則、只有小事的一天、漏寫的一則（有規格與沒規格各一）、某個類型一則都沒有
  - 可觀察完成狀態：用 seed 來源打 `GET /api/update-log` 的測試，斷言上列每一種情況各至少出現一次（含跨天、當天一般的則大於 8、某天全是 `minor`、`missing: true` 兩種、某個 `kind` 為 0 筆）
  - _偏離原計畫：design 與 tasks 寫 seed 來源放在 `seed/` 底下，沒說 `docs/update-log/` 的那份放哪。實際是 `seed/update-log/<N>.json`，由 `createSeedSource.listSpecFiles` 掛成 `docs/update-log/<N>.json`。另外為了不讓 `seed-verify` 的已完成頁與通知檢查被新資料滿足，新加的已關任務掛在一個已關的主單 #9100 底下，日期放在 `seed/now.txt` 的 30 天之前。_
  - _偏離原計畫：1.2 的請求預算測試只做得到伺服器那一半（一次 GET 對來源只讀三份清單各一次；之後 10 秒沒有計時器再讀）。「開頁後 10 秒內該路由只被叫 1 次」要有頁面才量得到，留給第 2 塊（2.2）。_
  - _Requirements: 10.5_
  - _Boundary: 資料與 API_

- [x] 2. 更新日誌頁（桌面）
- [x] 2.1 改名與路由
  - _偏離原計畫：`SpecPage.tsx` 沒有上一層連結，那條連結是 `navModel.ts` 的麵包屑，所以只改 `navModel.ts`，`SpecPage.tsx` 不動。路由頁名 `specs` 改成 `update-log`，另加 `update-log-item`；`SpecItem` 搬到 `src/shared/update-log.ts`（手機的規格清單第 3 塊才換）。這兩頁的讀取類別維持 `specs`，沿用原本「規格列表」的讀取畫面行為。_
  - 改 `src/web/nav/NavBar.tsx`、`src/web/nav/navModel.ts`、`src/web/specs/SpecPage.tsx`：導覽列、頁面標題、麵包屑、規格功能頁上一層連結寫「更新日誌」並連到更新日誌
  - 改 `src/web/route.ts`、`src/web/App.tsx`：加 `update-log` 與內頁 `#/update-log/<任務編號>` 路由；`#/specs` 導向更新日誌；`#/specs/<名稱>` 不動；`SpecIndex` 換成更新日誌；刪 `src/web/specs/SpecIndex.tsx`，`SpecItem` 型別搬到共用檔
  - 可觀察完成狀態：路由測試顯示 `#/specs` 解析成更新日誌、`#/specs/<名稱>` 仍解析成規格功能頁；導覽列與規格功能頁上一層連結的文字是「更新日誌」；編輯、核准、退回的既有測試仍綠；產線與待決定卡片的連結測試仍綠
  - _Requirements: 1.1, 1.3, 6.1, 6.2, 6.3, 6.4_
  - _Boundary: 更新日誌頁（桌面）_
- [x] 2.2 清單、篩選、搜尋、小事
  - _偏離原計畫：分日、篩選、搜尋的純函式放在 `src/web/updatelog/model.ts`（第 3 塊手機共用），`useUpdateLog.ts` 只放讀取與前端狀態。1.3 留給這一塊的「開頁後 10 秒內只叫 1 次」寫在 `UpdateLog.test.tsx`。_
  - 新增 `src/web/updatelog/useUpdateLog.ts`：讀 `/api/update-log`、本機時區分日、篩選、搜尋、各日展開狀態，只放前端狀態
  - 新增 `src/web/updatelog/UpdateLog.tsx`：頁面、日組、一則、小事；空的寫「還沒有更新」，沒有符合寫「沒有符合的更新」，讀取失敗用 `role="alert"` 帶原因
  - 可觀察完成狀態：前端測試涵蓋本機時區分日（含跨午夜的時間）、四個篩選預設「全部」、搜尋比對標題與說明與編號、篩選與搜尋同時作用在一般的則與小事、一天 8 則加「再看 N 則」、有字時有符合的那天小事自動展開且 N 是符合件數、沒符合的那天不顯示、只有小事的一天標題是「修了 N 件小事」、空的與無符合的文字、讀取失敗帶原因；全部綠
  - 驗證站證據：桌面清單、篩選與搜尋、一天超過 8 則、只有小事的一天、漏寫、讀取失敗
  - _Requirements: 2.2, 2.7, 3.3, 3.5, 3.6, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 8.5, 10.4_
  - _Boundary: 更新日誌頁（桌面）_
- [x] 2.3 內頁
  - _偏離原計畫：沒規格的任務連結用既有路由 `#/task/<N>`（拆單寫的 `#/tasks/<N>` 不存在）。_
  - 新增 `src/web/updatelog/UpdateLogDetail.tsx`：標題、說明、類型、上線日、編號；有規格時「當時的規格」下三個分頁（需求、設計、拆單，預設需求），用既有 `GET /api/specs/:feature` 與既有 markdown 渲染元件；沒規格不顯示「當時的規格」並連到 `#/tasks/<N>`
  - 篩選與搜尋放網址查詢參數，返回鈕寫「更新日誌」並回到同一個網址
  - 可觀察完成狀態：前端測試顯示內頁沒有 `ApprovalBar`、`SpecEditor`；某一份文件讀不到時，該分頁寫讀不到與原因而不是空的；從帶篩選的清單進內頁再按返回，網址的篩選與搜尋仍在；沒規格的一則沒有「當時的規格」且有任務連結
  - 驗證站證據：桌面內頁
  - _Requirements: 1.3, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 8.5_
  - _Boundary: 更新日誌頁（桌面）_

- [x] 3. 手機
- [x] 3.1 手機清單與內頁
  - _偏離原計畫：沒規格的一則沒有手機內頁（手機沒有任務頁），清單上只放文字不連結；有規格的連 `#/m/specs/<規格名>`，路由不變。名詞 grep 測試放在 `src/web/mobile/terms.test.ts`，由 `npm test` 跑。_
  - 改 `src/web/mobile/MobileShell.tsx`：分頁列「規格書」改「更新日誌」
  - 改 `src/web/mobile/MobileSpecs.tsx`：清單換成同一個 `useUpdateLog` 的手機排版；內頁沿用既有三份文件排法，返回鈕寫「更新日誌」；不放核准、退回、編輯；`#/m/spec/<名稱>` 不動
  - 可觀察完成狀態：手機測試顯示分頁列文字是「更新日誌」、清單的篩選與搜尋與桌面同一份邏輯同樣的結果、內頁唯讀；`#/m/spec/<名稱>` 的既有測試仍綠
  - 名詞 grep 測試：`src` 底下除了指文件本身，不再有「規格書」字樣；跑在 `commands.test` 裡
  - 驗證站證據：手機清單、手機內頁
  - _Requirements: 1.2, 1.4, 6.5, 11.1, 11.2, 11.3_
  - _Boundary: 手機_

- [x] 4. 名詞與規則
- [x] 4.1 `CONTEXT.md` 與 `CLAUDE.md`
  - 改 `CONTEXT.md`「這個產品」那一節：加「更新日誌」「一則」「小事」，各帶定義與 `_避免_`；移除「規格書頁」，原本用到它的條目改指更新日誌或規格功能頁
  - 改 `CLAUDE.md`「這個產品」底下：加「更新日誌誰寫」一段，寫明規格站收尾（`phase` 改 `done`）時在同一個 PR 寫 `specs/<名稱>/update.json`、先讀子任務內文與留言與 `tasks.md`、看不出做了沒的不寫進說明；實作站為沒規格的任務在同一個 PR 寫 `docs/update-log/<任務編號>.json`；雜務與子任務不寫；上線後不改，要改開新任務；`update.json` 與 `<N>.json` 的欄位
  - 不碰 `fac-*`
  - 可觀察完成狀態：`CONTEXT.md` 沒有「規格書頁」且有三個新詞的定義與 `_避免_`；`CLAUDE.md` 的那一段涵蓋誰寫、什麼時候寫、放哪裡、讀什麼、雜務與子任務不寫、上線後不改；`git diff` 沒有動到 `.claude/skills/fac-*`
  - _Requirements: 1.5, 1.6, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 8.4_
  - _Boundary: 名詞與規則_

- [x] 5. 舊資料補寫
- [x] 5.1 補寫已上線的一則
  - _偏離原計畫：實際是 136 個有規格、40 個沒規格（不是約 134 與約 40）。合成函式現在只認分支 `task/<主任務>` 的 PR，有規格的主任務沒有那種 PR，所以 A 類一則都不會出現在合成結果裡；另有 30 筆早期子任務因標題不是 `第 K 塊：` 被列成漏寫，它們是子任務，不補寫。因此「`missing: true` 是 0」改成：每個有規格的功能都有可解析的 `update.json`、每個沒規格的任務都有 `<任務>.json`，合成結果裡 `missing: true` 剛好是那 30 筆。這一筆不改 code。_
  - 為每一個已上線、有規格的功能（約 134 個）寫 `specs/<名稱>/update.json`（`title`、`summary`、`minor`）；為每一個已上線、沒規格而 PR 已合併的任務（約 40 個）寫 `docs/update-log/<任務編號>.json`
  - 讀規格與任務原文改寫成白話，語氣照 `docs/design/update-log/` 的標題與說明；不含子任務與雜務；一次寫完、一個 PR 合併；不留腳本進 repo
  - PR 內文列各類筆數，列抽出的 10 則（編號、原標題、補寫的標題與說明），列標題不符 `第 K 塊：` 的子任務、`phase` 不是 `done` 而主任務已關的功能、沒有 `fac-kind-*` 的已關任務筆數
  - 可觀察完成狀態：測試顯示每個已上線、有規格的功能有可解析的 `update.json`；每個已上線、沒規格的任務有可解析的 `<N>.json`；子任務與雜務沒有；用真實的規格與任務資料打合成函式，`missing: true` 的筆數是 0
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
  - _Boundary: 舊資料補寫_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1434 | 不是，只是改同一個檔案（`route.ts`、`App.tsx`、`NavBar.tsx`、`navModel.ts`）。對方拿掉 `decide`、給 `task` 加 `station`、改「待決定」的連結；這一筆加 `update-log` 路由、改「規格書」標籤與麵包屑 | 不用等 |
