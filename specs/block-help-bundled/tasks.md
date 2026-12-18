# 實作任務 — block-help-bundled

- [x] 1. 建置時打包
- [x] 1.1 解析程式搬到共用位置
  - 把 `parseBlockHelp` 從 `src/server/glossary/blockHelp.ts` 搬到 `src/shared/blockHelpParse.ts`，內容不變；解析測試搬到 `src/shared/blockHelpParse.test.ts`
  - `src/server/glossary/blockHelp.ts` 只留 `readBlockHelp`，改從共用位置 import；`statusHelp.test.ts` 與 `standing.test.tsx` 的 import 一起改
  - 可觀察完成狀態：`src/shared/blockHelpParse.ts` 存在並匯出 `parseBlockHelp`；`src/server/glossary/blockHelp.ts` 不再含解析邏輯；`GET /api/block-help` 的回應與改動前一樣
  - _Requirements: 1.1_
  - _Boundary: 建置時打包_
- [x] 1.2 Vite 外掛與虛擬模組
  - 新增 `src/build/blockHelpPlugin.ts`：讀 repo 根目錄 `CONTEXT.md`，產出 `virtual:block-help`，匯出 `blockHelp`；讀不到就丟錯，訊息含檔名與原因；`addWatchFile`
  - `vite.config.ts` 與 `vitest.config.ts` 掛上同一個外掛；新增 `src/web/virtual-block-help.d.ts`
  - 外掛不收任何路徑參數，只讀不寫
  - 可觀察完成狀態：`blockHelpPlugin.test.ts` 確認模組內容等於 `parseBlockHelp(CONTEXT.md)`、`CONTEXT.md` 不存在時丟出含檔名的錯、跑完後 `CONTEXT.md` 沒變、設 `config.local_path` 到別處結果不變；`npm run build` 與 `npm run build:showcase` 的產物都含說明文字；`tsc --noEmit` 通過
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: 建置時打包_
  - _偏離原計畫：「兩種建置的產物都含說明文字」現在驗不到：前端還沒有人 import 虛擬模組（第 2 塊才接），未被引用的模組不會進產物。這一塊改驗兩種建置都成功、外掛測試確認模組內容；產物含說明文字留到第 2 塊。外掛不收路徑參數，所以另匯出 `buildBlockHelpModule(root)` 讓測試用暫存目錄，外掛本身固定讀 repo 根目錄。_
- [x] 1.3 覆蓋測試改對打包內容
  - `src/web/help/coverage.test.ts` 的區塊與課改取 `virtual:block-help`，需要原文的案例照舊對 `CONTEXT.md`
  - 可觀察完成狀態：拿掉一條區塊說明、多一條沒人用、課名不在學習順序、學習順序名詞找不到，四種案例各自失敗並指出區塊或名詞；真正的 `CONTEXT.md` 通過
  - _Requirements: 5.1, 5.2, 5.3, 5.4_
  - _Boundary: 建置時打包_

- [x] 2. 前端改讀打包內容
- [x] 2.1 說明視窗與前情知識頁
  - `HelpDialog.tsx`、`LearnPage.tsx` 改 import `virtual:block-help`，拿掉 fetch、讀取中、讀不到狀態；`HelpProvider` 若 `nonce` 只為重讀而存在就拿掉
  - 區塊不在打包內容裡，視窗寫「這一區還沒有說明」
  - 三節、連結、粗體、行內程式碼、目錄、下一課維持原樣
  - 可觀察完成狀態：測試在 `fetch` 被換成會丟錯的函式時，點問號與開前情知識頁仍顯示完整內容；原始碼不含 `/api/block-help`；既有的顯示斷言原樣通過；含 `<b>` 的說明顯示為文字
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: 前端改讀打包內容_
- [x] 2.2 測試拿掉對 API 的模擬
  - `standing.test.tsx`、`taskPage.budget.test.tsx`、`HelpDialog.test.tsx`、`LearnPage.test.tsx` 拿掉 `/api/block-help` 的模擬與允許項
  - 可觀察完成狀態：`npm test` 全綠，整個 `src/web` 底下除了第 3 塊要刪的檔案外沒有 `/api/block-help` 字樣
  - _Requirements: 2.3_
  - _Boundary: 前端改讀打包內容_

- [ ] 3. 拿掉 API
- [ ] 3.1 server 與展示版
  - 刪 `read.ts` 的 `/api/block-help` 路由與 import；刪 `src/server/glossary/blockHelp.ts`、`blockHelp.test.ts`、`routes.blockhelp.test.ts`；刪 `model.ts` 的 `BlockHelpResponse`；`allowlist.mjs` 拿掉 `/api/block-help`，`snapshot.test.mjs` 若有相關斷言一併改
  - 可觀察完成狀態：請求 `/api/block-help` 得到 404；`FIXED_PATHS` 不含它；`src/server` 底下沒有檔案 import `blockHelpParse` 或含區塊說明解析；`/api/glossary` 的測試不改且通過；`npm test` 與 `npm run build` 綠
  - _Requirements: 3.1, 3.2, 3.3_
  - _Boundary: 拿掉 API_

## 跟別的規格重疊

沒有被 `push-spec.sh` 列出的重疊。
