# 實作任務 — dispatch-paused

原稿：`docs/design/dispatch-paused/mock.html` 與同一個資料夾的 `README.md`，必須遵循。

- [x] 1. 派工暫停的讀取
  - _Depends: none_
- [x] 1.1 型別、讀取與路由
  - 照 design 第 6 節 B1 新增 `DispatchHalt` 型別、`readDispatchHalt`、`GET /api/dispatch-halt`
  - 掛進 `src/server/app.ts`，三個檔案的路徑由 `src/server/main.ts` 給
  - `since` 用 `readDispatchRows`，不另寫讀法
  - 可觀察完成狀態：測試對 design B1 判斷順序表的每一列都回得出表上的結果，5 分鐘的邊界兩邊各一個；`since` 有中斷超過 10 分鐘、原因換過、最後一行對不上三種測試；路由的測試裡 GitHub 的假物件沒有被呼叫
  - _Requirements: 1.1, 1.4, 1.6, 1.7, 2.3, 4.1, 4.2, 4.5, 4.6, 8.1_
  - _Boundary: B1 派工暫停的讀取_
- [x] 1.2 預覽情境
  - 照 design B1 的情況清單新增 `seed/dispatch-halt/`，實作 `seed-halt` 與 `step`
  - 在 `.factory/scenarios/` 登記情境：`.factory/scenarios/3300-dispatch-halt.json`，`name` 是「派工暫停：各種原因」，`tasks` 是 `"all"`
  - `how` 寫明：網址的 `#` 前面加 `?seed-halt=<名稱>`，列出每一個名稱；首頁與 `#/m/line`、任務頁 `#/task/9718` 與 `#/m/task/9718`；合併額度橫幅加 `&seed-quota=low` 或 `out`；`recover` 加 `&seed-poll-ms=2000`
  - 可觀察完成狀態：一支測試逐一讀 `seed/dispatch-halt/` 的每一個檔，回得出清單寫的 `kind` 與代號；不帶 `seed-halt` 時回應的 `halt` 是 `null`；`github` 模式帶 `seed-halt` 沒有作用
  - _Requirements: 4.5, 5.1, 5.2_
  - _Boundary: B1 派工暫停的讀取_

- [x] 2. 首頁的暫停提示
  - _Depends: 1_
- [x] 2.1 前端讀取與字
  - 照 design B2 新增 `src/web/halt/` 的讀取、context 與 `text.ts`，掛在 `App`
  - 負責原稿的字：`code-changed`、`usage-limit`、`docker-down`、沒有回報四種照原稿，其他照 requirements 的表
  - 可觀察完成狀態：`text.ts` 的測試對 requirements「每一種原因寫什麼字」每一列一字不差，含任務頁那一段與沒有編號、多個編號兩種；假計時器走 60 秒，`/api/dispatch-halt` 不超過 7 次，分頁看不見時 0 次
  - _Requirements: 1.3, 1.4, 1.5, 2.1, 2.2, 2.3_
  - _Boundary: B2 首頁的暫停提示_
  - _偏離原計畫：讀取要等打開那一次的資料到手才開始（才知道是不是預覽模式），不是 App 一掛上就讀_
- [x] 2.2 提示、手機版與合併額度橫幅
  - 新增 `HaltBanner`，接到 `Home` 與 `MobileLine`；首頁任務卡片不改
  - 照原稿：最上面一條，依序是粗體「派工暫停中」、原因、右邊灰色小字；左邊灰或橘；沒有回報時粗體「不知道派工的狀態」、右邊「最後一次紀錄」加時間；手機標題與時間同一行、原因用滿寬度、編號不自己斷成一行
  - 登記就緒 key `halt`，更新 `homeRegistry.test.tsx` 與 `taskPage.budget.test.tsx`
  - 可觀察完成狀態：畫面測試裡提示是首頁第一個區塊；`github-quota` 而有 `Quota` 時只有一條提示、沒有 `[data-quota]`；原因不是額度時額度橫幅照舊；回應變 `null` 後提示不用重掛就消失
  - 驗證站證據：情境「派工暫停：各種原因」的 `code-changed`：首頁與 `#/m/line`，電腦與 390 寬手機，淺色與深色各一張，點編號進任務頁
  - 驗證站證據：同一情境的 `docker-down`（橘色）與 `silent`（不知道派工的狀態）：首頁與手機產線頁
  - 驗證站證據：同一情境的 `github-quota` 加 `seed-quota=low` 與 `out`：只有一條
  - 驗證站證據：同一情境的 `recover` 加 `seed-poll-ms=2000`：不重新整理，提示自己消失
  - _Requirements: 1.1, 1.2, 1.7, 1.8, 4.1, 4.4, 4.6, 5.1, 6.1, 6.2, 6.3, 6.4, 7.1, 7.3, 7.4, 7.5_
  - _Boundary: B2 首頁的暫停提示_
  - _偏離原計畫：另有三支請求預算測試（兩支 `App.liveAge`、`PagerPreload`）沒列在設計的檔案清單。新的每 10 秒讀取讓它們超過寫死的總數，改成 `/api/dispatch-halt` 自己一條上限，其他請求的上限不變_

- [x] 3. 任務頁的暫停字
  - _Depends: 2_
- [x] 3.1 哪一筆要改字與改哪裡
  - 照 design B3 新增 `taskHalt.ts` 與 `TaskHaltContext`，接到 `TaskPage`、`MobileTask`、`WaitBody`
  - 照原稿：目前那一站的「待派工」寫成「派工暫停中」，手機頂端那一行也改，中間「待派工」下面寫表上那一段；沒有回報時小字照舊寫「待派工」
  - 登記就緒 key `halt`
  - 可觀察完成狀態：畫面測試裡，待派工與等上線的任務有上面的字；等別的任務、主任務等子任務、關係還沒讀到或讀不到、工人失敗、進行中的任務，畫面跟沒有暫停時一樣；回應變 `null` 後字改回來
  - 驗證站證據：情境「派工暫停：各種原因」的 `code-changed`：`#/task/9718` 與 `#/m/task/9718`，電腦與 390 寬手機，淺色與深色
  - 驗證站證據：同一情境的 `code-changed`：`#/task/9713`（在等別的任務）照舊寫「等待中」
  - 驗證站證據：同一情境的 `docker-down` 與 `silent`：`#/task/9718` 中間那一段
  - 驗證站證據：同一情境的 `recover` 加 `seed-poll-ms=2000`：任務頁不重新整理就改回原本的字
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.3, 4.7, 5.2, 7.1, 7.2, 7.4_
  - _Boundary: B3 任務頁的暫停字_
  - _偏離原計畫：設計假設待派工的任務中欄一定有「待派工」那一步。實際上排隊等寫規格、規格檔還沒有的任務，中欄是一塊空的「執行紀錄」占位；手機的規格站只有看規格的連結。改成只在暫停字適用時，這兩處補上「待派工」那一步（改到 `Spec.tsx`、`MobileStepper.tsx`），沒暫停時照舊_
  - _偏離原計畫：驗證站發現還有很多排隊中的任務沒有「待派工」那一步（最後一輪失敗、有 PR、做過決定、沒有任何紀錄、手機審查站沒讀執行紀錄、等拆子任務）。改成各站共用：目前這一站的步驟裡沒有「待派工」，就在最後一輪後面補一步，原本展開的那一步照樣展開（改到各站元件）_
  - _偏離原計畫：設計寫用 `stoppedKind` 排掉工人失敗，分辨站的失敗它不算。改成分辨站另外看派工的代號（工人失敗、工人停下來、標籤沒變三個，跟「待決定」共用一份），這幾筆照改動前顯示_
  - _偏離原計畫：需求寫把目前那一站的「待派工」改成「派工暫停中」，而子任務的左欄照另一份規格不列分辨與規格，停在那兩站時左欄沒有目前那一站。改成左欄照舊不加那一步，原因寫在中間的「待派工」下面，手機頂端那一行寫「派工暫停中」；手機一進頁面停在內文，「待派工」那一步放在內文上面（改到 `taskHalt.ts`、`TaskPage.tsx`、`MobileTask.tsx`、`MobileStepper.tsx`）_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3081 | 不是，只是改同一個檔案（`app.ts`、`main.ts`、`App.tsx`） | 不用等 |
| #3082 | 不是，只是改同一個檔案（`app.ts`、`main.ts`、`App.tsx`） | 不用等 |
| #3255 | 不是，只是改同一個檔案（`app.ts`、`main.ts`） | 不用等 |
| #3272 | 不是，只是改同一個檔案（`app.ts`、`main.ts`） | 不用等 |
