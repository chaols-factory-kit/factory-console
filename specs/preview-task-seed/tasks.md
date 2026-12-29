# 實作任務 — preview-task-seed

順序：1 → 2 → 3。一個頂層項目開一筆子任務。

- [x] 1. 預覽照清單讀資料
  - _Depends: none_
- [x] 1.1 解析清單，挑出看得到的任務
  - 新增 `src/server/source/seed-scope.ts`：`parseSeedTasks` 與 `visibleTasks`，規則照 design 第 6 節 B1
  - `createSeedSource` 多一個 `only`。有給時照 design 的表回資料，沒給時行為不變
  - 清單外的檔案不讀內容、不等 `delayMs`
  - 可觀察完成狀態：`seed-scope.test.ts` 驗到沒帶、空的、`all`、打錯的值都讀整包；清單帶出主任務與子任務各一層，兩邊任一邊寫關係都算；清單裡的編號全不存在時回空的工廠；`only` 之下的任務、PR、規格、更新日誌沒有清單外的；既有測試不改而通過
  - _Requirements: 1.1, 1.2, 1.3, 3.1_
  - _Boundary: 預覽照清單讀資料_
  - _偏離原計畫：「清單外的檔案不讀內容」做不到全部：挑任務要讀全部任務檔（「它擋住的」也照整包算），配 PR 要讀全部 PR 檔，挑規格要讀每一份 `spec.json`。改成這幾種只拿來挑，內容不回；其他清單外的檔案不讀_
  - _偏離原計畫：design 第 6 節 B1 的表沒列 CI 執行清單。清單外 PR 的分支也回空的，照 PR 那幾列辦_
- [x] 1.2 依參數分給不同的 app，擋掉清單外的讀取
  - 新增 `src/server/scoped-app.ts`：`createConsoleApp`，最多留 32 個 app，滿了丟最早的
  - `src/server/app.ts` 的 `AppOptions` 多 `scopedReader` 與 `visibleTasks`
  - `/api/tasks/:number/runs`、`/rounds`、`/containers` 及其底下，清單外的編號回 404
  - `/api/standing/runs` 只回清單裡任務的工人
  - `src/server/main.ts`：只有 seed 模式給 `scopedReader`，`startServer` 改用 `createConsoleApp`
  - 可觀察完成狀態：`scoped-app.test.ts` 驗到下面每一項
    - 帶 `seed-tasks` 打 `/api/tasks`、`/api/load`、`/api/poll`、`/api/specs`、`/api/update-log`、`/api/relations`，回的內容只屬於看得到的任務
    - 清單裡的同一筆任務，帶參數與不帶參數的標籤、留言、PR、證據、執行紀錄一樣
    - 只列一筆有擋住它的任務時，`/api/load` 送得出 `ready`，`/api/relations` 讀得完
    - `/api/load` 的時間線與規格筆數等於看得到的數，不是整包的數
    - 同一個起著的 app 依序打兩份清單，再打不帶參數的，互不污染
    - `seed-tasks` 跟另一個 `seed-` 參數一起帶，兩個都生效
    - 用量的回應帶不帶清單都一樣
    - 清單外編號的執行紀錄回 404；進行中的工人沒有清單外的
    - 分出去的 app 照樣經過 `guard` 與安全標頭
    - github 模式帶參數，回全部任務
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 1.7, 2.2, 2.4, 2.5, 2.6, 3.1, 5.1_
  - _Boundary: 預覽照清單讀資料_
- [ ] 2. 網頁帶上清單
  - _Depends: 1_
- [ ] 2.1 把網址的清單帶到每一個 `/api/` 請求
  - 新增 `src/web/seedTasks.ts`：`installSeedTasks()`，做法照 design 第 6 節 B2
  - `src/web/main.tsx` 在畫面畫出來之前裝上。展示版不裝
  - 可觀察完成狀態：`seedTasks.test.ts` 驗到同源的 `/api/` 請求接上同一個值，原有的查詢參數還在；其他網址不動；只改 `#` 後面之後照樣接上；頁面網址沒帶時不包 `fetch`
  - 驗證站證據：情境「執行紀錄：做完、有失敗、超過 12 個動作」，網址用 `/?seed-tasks=9701#/task/9701`，電腦與手機。任務頁實作站那一步照舊；從那一頁回首頁只有 #9701，首頁照常就緒
  - 驗證站證據：沒改的舊情境「執行紀錄：工人剛起來」照舊讀整包，電腦與手機
  - _Requirements: 1.3, 2.1, 2.2, 2.3, 2.5, 2.6, 3.2_
  - _Boundary: 網頁帶上清單_
- [ ] 3. 情境寫明清單與 CI 檢查
  - _Depends: 1, 2_
- [ ] 3.1 CI 檢查情境有沒有寫明清單
  - 新增 `src/server/scenario-tasks.ts`：`checkScenarios`，檢查項目照 design 第 6 節 B3。`how` 裡的值用 `parseSeedTasks` 讀
  - 新增 `src/server/scenario-legacy.json`：`{ "names": [...] }`，列入當下沒有 `tasks` 的全部情境名稱，同名幾條就列幾次。之後只減不增
  - 失敗訊息照 design 的兩則，寫明補哪一欄、整包怎麼寫
  - 可觀察完成狀態：`scenario-tasks.test.ts` 用故意寫壞的情境各驗一條（漏寫、編號不存在、網址沒帶或帶錯、含 `/showcase`、`"all"` 卻帶 `seed-tasks=`），每一行訊息指出是哪一條；沒寫 `tasks` 的舊情境放行；真的 `contract.json` 跑出空陣列
  - _Requirements: 3.3, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 情境寫明清單與 CI 檢查_
- [ ] 3.2 第一條情境照新寫法
  - 改 `.factory/contract.json` 的 `preview.scenarios`，只改「執行紀錄：做完、有失敗、超過 12 個動作」那一條：加 `"tasks": [9701]`，`how` 的網址改成 `/?seed-tasks=9701#/task/9701`，寫出手機版與首頁的網址，原本的說明文字照舊
  - 同一份的 `preview` 底下加 `scenarios_note`：`tasks` 三種寫法的短版
  - 其他情境的內容與順序不動
  - 可觀察完成狀態：`contract.json` 的差異只有這兩處；第 3.1 項的測試通過
  - _Requirements: 1.5, 3.3, 4.4_
  - _Boundary: 情境寫明清單與 CI 檢查_

## 跟別的規格重疊

它們加的是各自的情境或各自的接線。沒有一份加 `tasks` 欄、`scenarios_note` 或 `seed-tasks`。

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案 | 不用等 |
| #3071 | 不是，只是改同一個檔案 | 不用等 |
| #3076 | 不是，只是改同一個檔案 | 不用等 |
| #3079 | 不是，只是改同一個檔案 | 不用等 |
| #3086 | 不是，只是改同一個檔案 | 不用等 |
| #3128 | 不是，只是改同一個檔案 | 不用等 |
