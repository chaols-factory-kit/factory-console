# 實作任務 — spec-stage-label

- [ ] 1. 判斷與資料
- [ ] 1.1 `Place` 加 `spec_stage`，`derivePlace` 算它
  - `src/shared/model.ts` 的 `Place` 加選填的 `spec_stage`，型別是「需求」「設計」「拆任務」或 `null`
  - `src/server/line/place.ts` 照 design 6.1 的六條順序判斷，只讀 `specFor` 回的 `spec.json`，不讀 `tasks.md`
  - 可觀察完成狀態：`place.test.ts` 有測試涵蓋：沒檔與壞檔得「需求」、requirements 未產出得「需求」、design 未產出得「設計」、只差 tasks 與三道都產出（phase 不是 implementing 或 done）得「拆任務」、phase 是 implementing 與 done 得 `null`、某一道退回後回到那一道、box 不是「規格」得 `null`；把 `tasks.md` 內容換掉結果不變；`approvals` 缺時得「需求」
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.1, 3.2, 3.3_
  - _Boundary: 判斷與資料_
- [ ] 1.2 初始資料補五筆「規格」框的任務
  - `seed/issues.json` 加五筆開著、帶 `fac-needs-spec` 的任務：需求（有 `spec.json`）、需求（沒有 `spec.json`）、設計、拆任務、標題長到一行放不下的一筆（用「拆任務」那一種）
  - `seed/specs/` 為其中四筆各加一份 `spec.json`，`issue` 對到任務編號，沒有 `spec.json` 的那一筆不加
  - 既有的 #103、#114（規格關卡）與 #811（等子任務）沿用，不新增
  - `scripts/seed-verify.mjs` 與 `scripts/seed-verify.test.mjs` 加檢查：五筆各自預期的標籤
  - 可觀察完成狀態：`seed-verify` 的檢查通過，列出五筆各自算出的標籤是需求、需求、設計、拆任務、拆任務；#103、#114、#811 算出的標籤是 `null`；初始資料裡沒有 `issue` 對不到任務的 `spec.json`
  - 驗證：沒有可操作的畫面（這一塊只加資料與判斷，標籤要等第 2 塊才畫出來）
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_
  - _Boundary: 判斷與資料_

- [ ] 2. 卡片
- [ ] 2.1 `MapCard` 畫標籤，`aria-label` 帶標籤
  - `src/web/map/MapCard.tsx`：`place.box` 是「規格」且 `spec_stage` 有值時，在 `source` 同一格畫 `<span className="mc-stage" data-stage="">規格：<標籤></span>`
  - `aria-label` 後面接 `，規格：<標籤>`
  - `src/web/styles.css` 加 `.mc-stage`：照 `.mc-source`，中性色，不設截斷
  - 可觀察完成狀態：卡片測試涵蓋：「規格」框有標籤的卡有那一行，文字正確，`aria-label` 含它；規格關卡、其他框、在等子任務的卡沒有那一行；`spec_stage` 缺（舊快取）不出錯、不畫；有家族 icon 的卡也畫；`.mc-stage` 的樣式沒有 `overflow: hidden` 與 `text-overflow`；卡片原有的圖示、編號、等待時間、「合併中」「自動」都還在
  - 驗證站證據：預覽首頁產線圖「規格」框，三種標籤、沒有 `spec.json` 的那一筆、長標題那一筆各看得到；規格關卡與在等子任務的卡沒有標籤；窄版（約 130px 寬的卡）標籤沒被截成「…」
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 6.6_
  - _Boundary: 卡片_
- [ ] 2.2 「產線圖」區塊說明多一句
  - `CONTEXT.md`「產線圖」那一節的「名詞與筆數」，在「待裁決的卡片多一行來源」那一條後面加一條：「規格」框的卡片有標籤，寫現在在需求、設計、拆任務哪一道；在等子任務時沒有標籤
  - `src/server/glossary/blockHelp.test.ts` 加斷言
  - 可觀察完成狀態：解析後「產線圖」區塊的說明含這一句；`blockHelp.test.ts` 通過
  - _Requirements: 5.1_
  - _Boundary: 卡片_

- [x] 3. 快取
- [x] 3.1 規格檔清單的快取時間隨規格工人縮短
  - `src/server/source/cached.ts`：`createCachedSource` 加選填第四個參數 `opts?: { specRunning?: () => boolean }`，新增常數 `SPEC_RUNNING_TTL_MS = 10_000`；在跑用它，沒給、丟錯、為假用 `TREE_TTL_MS`；上一次為真、這一次為假時，這一次重讀一次；`blobs` 不動
  - `src/server/main.ts`：傳入 `() => readRuns(<runningFile>).runs.some((r) => r.station === "規格")`
  - 可觀察完成狀態：`cached` 的測試涵蓋：在跑時 10 秒內不重讀、10 秒後重讀；沒在跑維持 5 分鐘；`specRunning` 丟錯維持 5 分鐘；跑完那一次重讀一次；沒給參數時行為與現在相同；`blobs` 內容不因 TTL 改變而重讀
  - 可觀察完成狀態（請求預算）：測試用假時鐘與假 `inner`，規格工人在跑、60 秒內每 10 秒讀一次，`inner.listSpecFilesLight` 最多被叫 6 次；沒在跑，同樣情況最多 1 次；超過上限測試就紅，它跑在 `checks.json` 的 `commands.test` 裡
  - 驗證：沒有可操作的畫面（seed 模式沒有快取層，證據指向測試）
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_
  - _Boundary: 快取_

## 依賴順序

| 塊 | 等誰 | 原因 |
|---|---|---|
| 1 判斷與資料 | 無 | 先做，第 2 塊的畫面要有欄位型別與初始資料才錄得到 |
| 2 卡片 | 1 | 第 4 關：`spec_stage` 欄位與五筆初始資料是第 1 塊新增的 |
| 3 快取 | 無 | 與其他兩塊沒有共用的檔案或型別，可以並行 |

每一塊合併之後 CI 仍綠：第 1 塊只加選填欄位與資料，沒人讀它；第 2 塊在欄位缺時不畫；第 3 塊參數選填，沒傳行為不變。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1434 task-line-tabs | 不是，只是改同一個檔案。`src/shared/model.ts`：對方加 `PullRequest.rounds`、`Task.decisions`、`DecisionWho`，這一筆加 `Place.spec_stage`。`src/web/styles.css`：對方加分頁列、固定區、底部列、輪的樣式，這一筆加 `.mc-stage` | 不用等 |
| #1477 pipeline-map-zero-fill | 不是，只是改同一個檔案 `src/web/styles.css`。對方改 `.map-box[data-empty]` 那一組，這一筆加 `.mc-stage` | 不用等 |
