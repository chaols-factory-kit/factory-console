# 實作任務 — multi-machine

每一個頂層項目是一筆子任務。介面、畫法的表與欄位來源見 `design.md` 第 6 節。畫面的原稿是 `docs/design/multi-machine/`（必須遵循），只照卡片 A 與選單 B。原稿沒畫的地方在 `ui/uncovered.html`。

`design.md` 寫的 `machineLabel`、`MachinesProvider`、`seed/machines/` 都由第 1 項新增，第 2 到 5 項用它們。

- [x] 1. 機器資料
  - _Depends: none_
- [x] 1.1 讀三個檔案並開 `GET /api/machines`
  - 新增 `src/shared/machines.ts`：`MachineState`、`MachineRow`、`MachinesResponse`、`machineLabel`
  - 新增 `src/server/local/machines.ts`：照 `design.md` 第 6 節讀 `factory.json`、`dispatch-machines.json`、`dispatch-running.json`，走 `fs-cache`
  - 新增 `src/server/routes/machines.ts`。`src/server/app.ts` 註冊。`src/server/main.ts` 注入三個檔案的位置，seed 模式指到 `seed/`
  - 回應一個欄位一個欄位挑出來組，不展開任何原始物件。不讀任何連輔機的金鑰，不連輔機
  - 可觀察完成狀態：單元測試涵蓋 `state` 表每一列；沒有登記輔機、`dispatch.machines` 寫錯時回 `{ machines: [], tasks: [] }`；三個檔案任一個不存在、不是 JSON、缺欄位都不丟錯；回應的 JSON 字串裡找不到替身的機器名稱、`ssh`、`reason`；`checks.json` 裡 `red_blocks_merge: true` 的檢查全過
  - _Requirements: 1.2, 9.1, 9.2, 9.3_
  - _Boundary: 機器資料_
  - _偏離原計畫：`design.md` 列的「`dispatch.machines` 寫錯」只有不是陣列、名稱重複或是 `main`、`slots` 超出範圍；派工（`.factory/remote.py`）另外把名稱空白、`ssh` 沒寫或格式不對也當成寫錯、全在主機跑 → 控制台照派工判，這幾種也回空清單_
- [x] 1.2 前端共用的讀法
  - 新增 `src/web/machines/api.ts`、`useMachines.ts`、`MachinesContext.tsx`。`src/web/App.tsx` 持有讀取、掛 Provider
  - 讀一次，之後 tick 變了才重讀，不自己開計時器。tick 用跟版本檢查同一個
  - 可觀察完成狀態：測試裡 tick 不變時不重讀，變一次讀一次；讀失敗保留上一次的結果；從沒讀到過是 `null`
  - _Requirements: 9.1_
  - _Boundary: 機器資料_
- [x] 1.3 預覽情境
  - 新增 `seed/machines/` 的八份：`two`、`lost`、`three`、`three-lost`、`loading`、`unreadable`、`stale`、`parked`。內容照 `design.md` 第 6 節 Boundary 1 的兩張表
  - 網址參數 `seed-machines=<名稱>`，只有 seed 模式讀，名稱只認小寫字母與連字號
  - 替身裡的機器名稱用畫面上不會出現的字串
  - `scripts/seed-verify.mjs` 檢查八份齊全
  - 改 `contract.json` 的 `preview.scenarios`：加八條，名稱定為下表。每一條的 `tasks` 照下表，`how` 的網址是 `/?seed-tasks=<那幾筆>&seed-machines=<名稱>#/`，`from` 是 `specs/multi-machine/`

    | `name` | `seed-machines` | `tasks` |
    |---|---|---|
    | 機器：兩台都正常 | `two` | `[121,122,812,2393,9702,9704]` |
    | 機器：輔機連不上 | `lost` | 同上 |
    | 機器：三台 | `three` | 同上 |
    | 機器：三台、輔機 B 連不上 | `three-lost` | 同上 |
    | 機器：輔機讀取中 | `loading` | `[121,122,812,9702]` |
    | 機器：狀況檔讀不到 | `unreadable` | `[121,122,812,2393,9702,9704]` |
    | 機器：狀況過舊 | `stale` | 同上 |
    | 機器：輔機位子 0 | `parked` | `[121,122,812,9702]` |

  - `loading` 與 `parked` 的輔機沒有工人，替身的 `remote` 是空的，所以只挑四筆主機的
  - 可觀察完成狀態：測試裡每一個名稱的 `GET /api/machines` 回得出表上說的情況；`two` 是主機 4 筆、輔機 2 筆在跑，各 4 個位子，輔機那兩筆含 #2393；`parked` 與 `loading` 是主機 4 筆、輔機 0 筆；`lost` 的最後看到在預覽的時區是 20:15；沒帶參數回單台；`npm run seed:verify` 過
  - _Requirements: 9.6_
  - _Boundary: 機器資料_
- [x] 1.4 展示版快照
  - `scripts/showcase/allowlist.mjs` 收 `/api/machines`
  - `scripts/showcase/snapshot.mjs` 寫出之前把每一列的 `cpu`、`memory` 改成 `null`
  - 可觀察完成狀態：快照測試裡 `api/machines.json` 沒有機器名稱與位址，每一列的 `cpu`、`memory` 是 `null`；沒有輔機時是空清單
  - _Requirements: 9.4, 9.5_
  - _Boundary: 機器資料_

- [x] 2. 進行中卡片
  - _Depends: 1_
- [x] 2.1 電腦版大卡
  - `src/web/standing/cells.ts` 的 `computeCards` 多收 `MachinesResponse | null`。`StatusRow.tsx` 從 context 拿了傳進去
  - 有輔機時照 `design.md` Boundary 2 的表算筆數、清單、比平常久、上限與每一台那一段
  - `StatusCard.tsx` 與新增的 `StatusCard.module.css`：每一段不斷行，段與段之間可以換行；文字欄可以縮，不蓋到右上角圖示；連不上的那一段是紅字
  - `CONTEXT.md`「區塊說明」的「進行中」多一句：「有輔機時，上限是各台位子數加總；主機另有一個不占位子的工人，所以筆數可能超過上限。」
  - 可觀察完成狀態：測試裡 `two` 寫「6 /8 筆」與「主機 4・輔機 2」；`lost` 寫「4 /4 筆」、紅字「輔機連不上」，清單沒有輔機的任務；`parked` 寫「輔機不派工」且上限不加；`loading`、`unreadable` 寫「輔機讀取中」「輔機讀取失敗」且位子照算；任一台 `slots` 是 `null` 就不寫上限；沒有任何任務在跑時各台寫 0；機器清單是空的或 `null` 時輸出跟現在一樣
  - _Requirements: 1.1, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9_
  - _Boundary: 進行中卡片_
  - 驗證站證據：「機器：兩台都正常」「機器：輔機連不上」的首頁卡片。連不上那一張拍到紅字
  - 驗證站證據：「機器：三台」「機器：三台、輔機 B 連不上」的卡片，量補充行沒有蓋到右上角圖示
  - 驗證站證據：「機器：輔機位子 0」的卡片，看得出是不派工、不是壞掉
  - 驗證站證據：不帶 `seed-machines` 的首頁，卡片跟現在一樣
  - 驗證站證據：「進行中」的說明鈕打開，看得到上限那一句
- [x] 2.2 手機小卡與產線圖任務卡
  - `src/web/mobile/MobileStatusCards.tsx`：小卡照現在只寫筆數，用同一個 `computeCards`。連不上的一台一行紅字「<label>連不上」
  - `src/web/map/MapCard.tsx`：任務在連不上那一台時，照「合併中」那一行的做法多一行紅字「輔機連不上」，兩台以上輔機寫 `label`。卡留在原來的框、還是進行中的圖示
  - 可觀察完成狀態：元件測試裡 `lost` 的小卡寫 4 與一行紅字；`three-lost` 的紅字點名「輔機 B」；`lost` 時輔機那幾筆的任務卡有紅字，主機的沒有；沒有輔機時小卡與任務卡跟現在一樣
  - _Requirements: 1.1, 2.6, 8.2, 8.3, 8.6_
  - _Boundary: 進行中卡片_
  - _偏離原計畫：`design.md` 的檔案清單沒列抽屜的卡 → 現有的 `cardParity.test.tsx` 要求抽屜的卡講的事不少於產線圖的卡，所以紅字做進 `cardFacts.ts`，`StationDrawer.tsx` 的卡也寫同一行_
  - 驗證站證據：390 寬手機首頁，「機器：輔機連不上」與「機器：三台、輔機 B 連不上」，頁面不會左右捲
  - 驗證站證據：「機器：輔機連不上」的產線圖，輔機那幾筆的卡還在、帶紅字

- [ ] 3. 頭像選單與頭像的點
  - _Depends: 1_
- [ ] 3.1 「機器」表與工人滿位藍色
  - 新增 `src/web/nav/MachinesTable.tsx` 與樣式，電腦與手機共用。固定欄寬
  - `src/web/nav/usageMenuModel.ts`：有輔機時拆成「機器」與「共用」；工人列不再給滿位的色調，單台也一樣
  - `UsageMenuSection.tsx`、`src/web/mobile/MobileUsageSection.tsx`：有輔機時換版面。冷卻中與讀取失敗寫在「機器」標題右邊
  - 每一種列照 `design.md` Boundary 3 的表
  - 可觀察完成狀態：元件測試涵蓋表上每一種列，`last_seen` 是 `null` 時只寫「連不上」；主機在最上面，幾台就幾列；滿位的工人數與條是藍色，CPU、記憶體、REST、GraphQL 的紅色規則測試照舊通過；有輔機時沒有「即時用量」「執行中」「閒置」；沒有輔機時選單跟現在一樣
  - _Requirements: 1.1, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 5.1, 5.2, 8.1, 8.6_
  - _Boundary: 頭像選單與頭像的點_
  - 驗證站證據：「機器：兩台都正常」「機器：輔機連不上」「機器：三台」的頭像選單，電腦與 390 寬手機各一張。手機不會左右捲
  - 驗證站證據：「機器：輔機讀取中」「機器：狀況檔讀不到」「機器：狀況過舊」「機器：輔機位子 0」的選單
  - 驗證站證據：「機器：兩台都正常」加「用量：冷卻中」的 `seed-usage=cooldown`，「機器」標題右邊寫冷卻中
  - 驗證站證據：不帶 `seed-machines` 開選單，跟現在一樣。工人滿位那一台是藍色
- [ ] 3.2 頭像的點
  - 新增 `src/web/avatar/avatarDot.ts` 與樣式，三個點的優先順序只寫這一處。`src/web/nav/RepoChip.tsx`、`src/web/mobile/MobileAvatar.tsx` 用它
  - 橘點沿用現有點的位置與大小，只換顏色，`aria-label` 是「輔機連不上」
  - `src/server/routes/load.ts`：seed 模式認 `seed-credential=ok`，回應的 `has_credential` 是 `true`。github 模式連看都不看。`src/web/load/useLoad.ts` 只放行 `ok`
  - 改 `contract.json` 的 `preview.scenarios`：加一條「頭像：有憑證」，`"tasks": "all"`，`how` 寫「seed 模式，網址在 # 前面加 `?seed-credential=ok`。不加就是沒有憑證、亮紅點。可跟 `seed-machines`、`seed-version=newer` 一起用」，`from` 是 `specs/multi-machine/`
  - 可觀察完成狀態：測試涵蓋紅、橘、藍、沒有四種；沒有憑證且連不上只回紅；連不上且有新版本只回橘；選單沒打開時也亮橘點；seed 模式帶 `seed-credential=ok` 時 `has_credential` 是 `true`，github 模式帶了也不變；帶了它之後動作路由照舊因為沒有憑證而失敗
  - _Requirements: 4.1, 4.2, 4.3, 8.4_
  - _Boundary: 頭像選單與頭像的點_
  - 驗證站證據：「頭像：有憑證」加「機器：輔機連不上」，選單沒打開時亮橘點，電腦與 390 寬手機各一張
  - 驗證站證據：同上再加「有新版本」，只亮橘點
  - 驗證站證據：「機器：輔機連不上」不帶 `seed-credential`，只亮紅點
- [ ] 3.3 展示版不帶主機的 CPU、記憶體
  - `scripts/showcase/snapshot.mjs`：快照的 `/api/usage` 拿掉 `machine`
  - 展示版的 CPU、記憶體格寫「不提供」，不寫「讀取失敗」，單台的那兩列也一樣
  - 可觀察完成狀態：快照測試裡 `api/usage.json` 沒有 `machine`；展示版的元件測試看到「不提供」，單台與多台都是
  - _Requirements: 9.5_
  - _Boundary: 頭像選單與頭像的點_
  - 驗證站證據：「展示版」情境打開頭像選單，CPU、記憶體寫「不提供」

- [x] 4. 每一台的工人數
  - _Depends: 1_
- [x] 4.1 讀寫輔機的位子數
  - `src/shared/model.ts` 的 `GateSettings` 多 `helpers`。`src/server/settings/gates.ts` 從 `factory.json` 算它
  - `src/server/routes/actions.ts` 的 `/api/settings` 收 `machine: { index, slots }` 與 `sha`
  - `src/server/events/factoryJson.ts`、`writer.ts`：照 `design.md` Boundary 4 的「寫入的界線」驗值，在原文上做文字替換。路徑與分支照舊寫死
  - `scripts/showcase/snapshot.mjs`：設定的白名單多 `helpers`
  - 可觀察完成狀態：測試裡只動指定那一台的 `slots`，`name`、`ssh` 與排版原文不變；`slots` 不是 1 到 32 的整數、`index` 沒有那一台、`sha` 對不上都不寫；回應裡沒有機器名稱；沒有輔機或 `dispatch.machines` 寫錯時 `helpers` 是 `[]`
  - _Requirements: 6.2, 6.3, 9.2, 9.3_
  - _Boundary: 每一台的工人數_
- [x] 4.2 設定頁一台一格
  - `src/web/settings/SettingsContent.tsx`：有輔機時是「主機的工人數」加每一台「<label>的工人數」，各自一份草稿、各自一組儲存與還原
  - 位子是 0 的那一格顯示 0，旁邊灰字「不派工」，打開時不畫錯誤
  - 新增 `seed/factory/factory-helpers.json`、`seed/factory/factory-helpers-parked.json`
  - 改 `contract.json` 的 `preview.scenarios`：加兩條「設定：登記了輔機」`?seed-factory=helpers`、「設定：輔機位子 0」`?seed-factory=helpers-parked`。兩條都寫 `"tasks": "all"`，`from` 是 `specs/multi-machine/`
  - 可觀察完成狀態：元件測試裡存一格只送那一台；連不上的那一台一樣可以改；打開時 0 的那一格沒有錯誤，改過之後才照 1 到 32 檢查；沒有輔機時跟現在一樣是一列「工人數」
  - _Requirements: 1.1, 6.1, 6.2, 6.3, 6.4_
  - _Boundary: 每一台的工人數_
  - 驗證站證據：「設定：登記了輔機」改輔機那一格並儲存，加「預覽造動作結果」的 `seed-action=ok`。主機那一格不動。手機版沒有這個畫面
  - 驗證站證據：「設定：輔機位子 0」打開時寫「不派工」、沒有錯誤
  - 驗證站證據：不帶 `seed-factory` 的設定頁，跟現在一樣

- [x] 5. 任務頁
  - _Depends: 1_
- [x] 5.1 在輔機跑的那一輪照樣是正在跑
  - `src/server/routes/run-record.ts` 的 `runStateOf`：問 Docker 之前，照 `design.md` Boundary 5 的三個條件判。`src/server/app.ts` 把 `dispatch-running.json` 的位置交給它
  - 不寫死站名
  - 可觀察完成狀態：路由測試裡在輔機的那一輪 `alive` 是 `running`，假的 Docker 一次都沒被叫；缺 `remote_id`、`skill` 不一樣、不是那一站最新一輪時照舊問 Docker；在主機的照舊；檔案讀不到時照舊，不丟錯
  - _Requirements: 7.2, 7.3, 7.4, 7.6_
  - _Boundary: 任務頁_
- [x] 5.2 「在輔機跑」標籤
  - 新增 `src/web/task/run/RunPlaceTag.tsx` 與樣式
  - `src/web/task/stepper/Stepper.tsx`、`src/web/task/TaskPage.tsx`、`src/web/mobile/MobileStepper.tsx`：放在目前那一輪「執行紀錄」那一步的標題旁。沒有 stepper、直接放正在跑的紀錄框的站，放在框上面
  - 連不上時標籤加紅字「<label>連不上，最後看到 時:分」
  - 可觀察完成狀態：元件測試涵蓋在主機（什麼都不畫）、在輔機、那一台連不上三種；連不上時仍是正在跑，沒有「已經結束」或「沒有 container」；做完的輪沒有標籤
  - _Requirements: 1.1, 7.1, 7.5, 7.6, 7.7, 8.5, 8.6_
  - _Boundary: 任務頁_
  - 驗證站證據：「機器：兩台都正常」開 #2393 的驗證站，看得到「在輔機跑」、正在跑與執行紀錄，電腦與 390 寬手機各一張。手機不會左右捲
  - 驗證站證據：「機器：輔機連不上」開同一頁，寫連不上與最後看到的時間
  - 驗證站證據：同一個情境開一筆在主機跑的任務，跟現在一樣

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案 | 不用等 |
| #3079 | 不是，只是改同一個檔案 | 不用等 |
| #3086 | 不是，只是改同一個檔案 | 不用等 |
| #3128 | 不是，只是改同一個檔案。`GateSettings` 兩邊加的欄位不同 | 不用等 |
| #3204 | 不是，只是改同一個檔案。`main.ts` 兩邊加的路徑不同 | 不用等 |
