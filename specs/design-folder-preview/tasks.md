# 實作任務 — design-folder-preview

- [x] 1. 讀資料夾
- [x] 1.1 路徑解析認得資料夾與舊寫法
  - `designKind` 結尾 `/` 回 `"folder"`；`isDesignPath` 擋掉 `docs/design/` 本身
  - `parseDesignPaths` 照 design 6.1 的取值表認路徑：反引號片段含 `/` 才收，沒有反引號從頭取到第一個分隔
  - _偏離原計畫：沒有反引號的值現在取到第一個空白為止（design 6.1），所以既有測試 `DesignPreview.test.tsx` (e) 的 `docs/design/a b.png` 改成用反引號包起來。_
  - 可觀察完成狀態：`design-paths.test.ts` 涵蓋 #2197（一列資料夾，說明裡的 `README.md`、`article.html` 不收）、#2245（一列）、#1998（兩列）、#1988（兩列）；沒有反引號的舊寫法結果不變；空內文與沒有那一節回 `[]`；`docs/design/` 本身不合格
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 1.1, 2.3_
  - _Boundary: 讀資料夾_
- [x] 1.2 列一層的來源方法與讀取路由
  - `ReadSource` 加 `listDesignDir`；`github.ts`、`seed.ts` 實作，`cached.ts` 穿過不快取；`model.ts` 加 `DesignDirEntry`、`DesignDirResponse`
  - `GET /api/design-dir` 照 design 6.3
  - 可觀察完成狀態：`design-dir.test.ts` 涵蓋：found 且資料夾在前、不截斷；GitHub 404 與回檔案是 missing；403、500、網路錯誤丟例外；路由 404 字樣「尚未合併，看不到」、502 字樣「讀取失敗」且不含本機路徑、資料夾外與非資料夾 400、含 `/` 的項目被濾掉；seed 的 `seed-fail/` 丟例外；沒展開不發請求這一半由 2 驗
  - _Requirements: 1.2, 1.6, 2.2, 2.3, 2.4, 3.2, 3.3_
  - _Boundary: 讀資料夾_
- [x] 1.3 初始資料與預覽情境
  - `seed/design/` 加：含檔案、內層資料夾、一個不能預覽的檔的資料夾；很多檔的資料夾；`seed-fail/` 底下的資料夾
  - `seed/issues.json` 的 #9113 設計稿那一節加資料夾列（含一個不存在的資料夾與一個 `seed-fail/` 資料夾）與一行舊寫法（路徑後帶說明）；#2598 先合併的話照當時的位置改
  - 改 `contract.json` 的 `preview.scenarios`，加「設計稿資料夾讀取失敗」，`from` 寫 `specs/design-folder-preview/`
  - 可觀察完成狀態：用 seed 來源 `listDesignDir` 讀 `docs/design/seed-demo/` 得到檔案與內層資料夾，不存在的資料夾是 missing，`seed-fail/` 丟例外；#9113 的內文用 `parseDesignPaths` 解析出資料夾列與舊寫法的路徑；`contract.json` 的 `preview.scenarios` 有那一條，`npm test` 與 `npm run seed:verify` 全綠。驗證：沒有可操作的畫面
  - _Requirements: 3.2, 3.3, 4.1_
  - _Boundary: 讀資料夾_

- [x] 2. 任務頁資料夾列
- [x] 2.1 資料夾列的展開、遞迴與狀態
  - `DesignPreview` 的 `Row` 加 `folder`：標籤「資料夾」，讀到後「資料夾 · N 個檔案」（N 只算這一層檔案）
  - 展開才讀那一層，記住結果；子列是既有檔案列或內層資料夾列；不能預覽的檔寫「不支援預覽」沒有箭頭；全部列出，不省略
  - 讀取中骨架、「尚未合併，看不到」、「讀取失敗」加「重試」，重試只重讀那一層
  - 可觀察完成狀態：`DesignPreview.test.tsx` 涵蓋標籤變化、縮排層級、內層可展開、子檔案列照既有方式展開、不能預覽的檔沒有箭頭、很多檔不省略、三種狀態字樣與重試。**請求預算**：3 個資料夾列的任務沒點時 0 次讀取、點開 1 個 1 次、展開外層不讀內層、收起再開不增加、內文沒變的重畫不增加、重試恰好多 1 次，上限寫死
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 3.1, 3.2, 3.3, 3.4_
  - _Boundary: 任務頁資料夾列_
- [x] 2.2 手機寬度排版
  - `DesignPreview.module.css`：縮排用變數乘深度，手機寬度縮小；列與檔名截斷加 `title`，`min-width: 0`，不撐出寬度
  - 可觀察完成狀態：測試檢查資料夾列與子列的樣式設了截斷與 `min-width: 0`。驗證站證據：情境「設計稿資料夾讀取失敗」與 `seed/design/` 的資料夾，電腦寬度與手機寬度各錄一段：展開資料夾、展開內層、展開檔案、尚未合併、讀取失敗按重試；手機寬度沒有左右捲動，排版照 `design-folder-preview-mobile.png`
  - _Requirements: 5.1, 5.2_
  - _Boundary: 任務頁資料夾列_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2598 seed-one-file-each | 不是，只是改同一個檔案（`src/server/source/seed.ts`、`seed/issues.json`）。它搬任務資料的位置，#2598 先合併的話，#9113 的位置照當時的改 | 不用等 |
| #2602 review-clean-at-gate | 不是，只是改同一個檔案（`seed/issues.json`、`.factory/contract.json`） | 不用等 |
| #2634 subtask-title-format | 不是，只是改同一個檔案（`seed/issues.json`） | 不用等 |
