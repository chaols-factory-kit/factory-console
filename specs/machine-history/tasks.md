# 實作任務 — machine-history

來源任務：#3255。需求見 `requirements.md`，做法見 `design.md`。版面照 `docs/design/machine-history/`，效力是必須遵循。

順序：1 → 2 → 3。下面寫「design 第 N 節」的，細節照那一節。

- [x] 1. 紀錄與統計
  - _Depends: none_
- [x] 1.1 增量讀取能換「一行轉一列」的函式
  - `src/server/local/timeline-rounds.ts`：增量讀取吃呼叫者給的轉換函式。派工紀錄的讀法不變
  - 可觀察完成狀態：`readDispatchRows` 既有的測試不改就通過；測試用另一個轉換函式讀得到自己的欄位
  - _Requirements: 1.8_
  - _Boundary: 紀錄與統計_
- [x] 1.2 讀輔機的紀錄
  - 新增 `src/server/local/machine-log.ts`，介面照 design 第 6 節
  - 只讀新增的位元組、64 MB 上限、不跟 symlink。壞行、缺 `at`、缺 `name` 的行略過
  - `reachable` 是 `false` 的那一行，`cpu` 與 `mem` 當沒有
  - 可觀察完成狀態：測試分得出 `ok`、`none`、`failed` 三種；檔案沒變時第二次讀 0 個位元組，多一行時只讀開頭那一行與新的部分
  - _Requirements: 1.9, 4.1, 4.2_
  - _Boundary: 紀錄與統計_
- [x] 1.3 算線與連不上的時段
  - 新增 `src/server/local/machine-history.ts`，純函式 `buildHelpers`
  - `src/shared/model.ts` 加 `TimelineOutage`、`TimelineHelper`，`TimelineMachine` 加可以沒有的 `helpers`（design 第 7 節）
  - 時段與點照 design 第 6 節的兩張表。稱呼用 `machineLabel()`
  - 可觀察完成狀態：測試涵蓋 design 兩張表的每一列，加上只有一行、單次問不到（線斷、沒有時段）、剛好差 10 分鐘、起點早於範圍、兩台交錯的行。一行紀錄都沒有時，每一台是 `log` 為 `empty`、沒有點、沒有時段
  - _Requirements: 1.5, 1.8, 1.9, 3.2, 3.10, 3.11, 3.12, 3.13, 4.1, 4.2_
  - _Boundary: 紀錄與統計_
- [x] 1.4 改動標線不帶機器的名稱與位址
  - `src/server/local/factory-changes.ts`：`name`、`ssh` 不進 `items`；diff 有 `name`、`ssh`、`machines` 任何一個，`title` 留空
  - 可觀察完成狀態：測試拿多行寫法的 `name`、`ssh` 改動，回傳的任何欄位都找不到它們的值
  - _Requirements: 6.1_
  - _Boundary: 紀錄與統計_

- [ ] 2. 路由與預覽資料
  - _Depends: 1_
- [ ] 2.1 路由回輔機的過去
  - `src/server/routes/usage-timeline.ts`：用 `registered()` 取登記的輔機，有登記才讀紀錄，結果放進 `body.machine.helpers`
  - `src/server/routes/usage.ts` 的 `UsageDirs` 加 `machinesFile`；`src/server/app.ts` 傳給路由；`src/server/main.ts` 的 github 模式指到 `.factory/dispatch-machines.jsonl`
  - 輔機與主機的讀取各自接住錯誤
  - 可觀察完成狀態：路由測試看得到：沒登記時回應沒有 `helpers` 而且紀錄沒有被打開；回應全文沒有登記的名稱與 `ssh`；一邊讀失敗時另一邊照回；github 模式不理 `seed-timeline`
  - _Requirements: 1.10, 4.5, 6.1_
  - _Boundary: 路由與預覽資料_
- [ ] 2.2 初始資料與預覽情境
  - `scripts/seed-timeline.mjs` 多產生 `seed/timeline/` 的 `machines.jsonl`、`machines-two.jsonl`、`machines-ongoing.jsonl`、`machines-clean.jsonl`、`machines-many.jsonl`、`factory-helpers.json`、`factory-helpers-two.json`。名稱與 `ssh` 用 `zz-` 開頭的合成字
  - 路由的 seed 模式認 design 第 6 節的七個 `seed-timeline` 值；`src/web/usage/timeline/api.ts` 放行它們
  - `scripts/seed-verify.mjs` 檢查每一份紀錄有它要的情況
  - 改 `.factory/contract.json` 的 `preview.scenarios`：加 design 第 9 節那幾條，`from` 是 `specs/machine-history/`
  - 不改 `seed/factory.json`
  - 可觀察完成狀態：路由測試裡七個值各回得出它要的狀況，`helpers,fail-dispatch` 回主機讀失敗加一台輔機；`npm run seed:verify` 通過；`npm run seed:timeline` 重跑後檔案不變
  - _Requirements: 7.1, 7.2, 7.3_
  - _Boundary: 路由與預覽資料_
- [ ] 2.3 展示版留著輔機的過去
  - `scripts/showcase/snapshot.test.mjs` 加一條測試
  - 可觀察完成狀態：測試看得到展示版快照留著 `machine.helpers`、沒有任何機器名稱與位址，`/api/usage` 的即時數字照舊拿掉
  - _Requirements: 6.2, 6.3_
  - _Boundary: 路由與預覽資料_

- [ ] 3. 畫面
  - _Depends: 2_
- [ ] 3.1 四條線的圖與圖例
  - 新增 `src/web/usage/timeline/MachineHistory.tsx` 與 `MachineHistory.module.css`；`MachineLine.tsx` 在 `machine.helpers` 有東西時交給它，沒有時走現在那一段，一個字不改
  - 圖 `viewBox` 440 × 220。顏色、線型、紅底、改動標線、圖例行為照 design 第 6 節；標題與說明不變
  - `src/web/icons/guard.test.ts` 的 `SVG_EXEMPT` 加 `usage/timeline/MachineHistory.tsx`：手寫 SVG 的圖不加進去，測試會紅
  - `TimelineSection.tsx` 的 `domainOf` 把輔機的點與時段算進「全部」的起點
  - 可觀察完成狀態：元件測試看得到：預設只開每一台的 CPU；按下會切換線與 `aria-pressed`；關著的按鈕變灰加刪除線；全部關掉寫「點下面的圖例選要看的」；一台的兩條都關，它的紅底不畫；切時間範圍開關不變；沒有輔機時的內容跟現在一樣
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.10, 1.11, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4_
  - _Boundary: 畫面_
- [ ] 3.2 斷線清單與訊息
  - 新增 `src/web/usage/timeline/OutageList.tsx`；清單一列的字放 `format.ts`
  - 各種列、次數、6 筆與「展開全部」、沒有紀錄與讀取失敗的字照 design 第 6 節
  - 可觀察完成狀態：元件測試看得到：`recovered`、`ongoing`、`unasked` 與跨日各自的字；次數是 `outage_count` 加總；新的在上面；兩台以上每一列寫稱呼；超過 6 筆先列 6 筆；圖例全關清單還在；沒有時段而紀錄都在時寫「這段時間沒有連不上」，有一台 `empty` 或 `failed` 時不寫這一句而寫它的訊息，兩種字不一樣；主機紀錄有問題時輔機照畫
  - _Requirements: 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.14, 3.15, 4.1, 4.2, 4.3, 4.4, 4.5_
  - _Boundary: 畫面_
- [ ] 3.3 手機排版
  - 寬度小於 640 px 時圖例一台一行；清單一列放不下時換行，不撐寬卡片
  - 手機外殼不新增用量頁（design 第 11 節）
  - 390 px 整頁超出的地方在用量頁裡就一起修；在共用外框就寫進 PR 的「偏離原計畫」
  - 可觀察完成狀態：樣式裡有 640 px 以下圖例每一組占整行的規則，清單的時間欄可以換行
  - _Requirements: 5.1, 5.2, 5.3_
  - _Boundary: 畫面_
  - 驗證站證據：「機器的過去：一台輔機」，一打開只有兩條 CPU、斷線那一段紅底與清單；點開四條全開；四條全關
  - 驗證站證據：「機器的過去：只有主機」
  - 驗證站證據：「機器的過去：兩台輔機」、「機器的過去：還沒恢復」、「機器的過去：沒有斷過」、「機器的過去：斷 30 次」按「展開全部」、「機器的過去：沒有紀錄與讀取失敗」
  - 驗證站證據：「機器的過去：手機」，寬 390，圖例一台一行、整頁不左右捲
  - _Requirements: 7.4_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。它加展示版的情境 | 不用等 |
| #3204 | 不是，只是改同一個檔案。它的 `UsageDirs` 欄位是開頁次數用的，路由與情境也不同 | 不用等 |
