# 實作任務 — article-lightbox

- [x] 1. B1 預覽造情境
- [x] 1.1 加一篇有圖、影片、流程圖、壞圖的證據文章，並登記情境
  - 改 `seed/evidence/pr-9531/summary.md`：三張圖（其中一張檔名很長）、一支影片、一張流程圖、一張不存在的圖。圖與影片引用同一個資料夾現有的檔案，不新增二進位檔
  - 另加一則只有一張圖的文章與一則含不存在的圖的文章，放在 `seed/evidence/` 底下現有的別的 PR 資料夾，照現有放法
  - 改 `.factory/contract.json` 的 `preview.scenarios`：加「文章裡的圖：多張／一張／讀不到」，`name`、`how`、`from` 寫 `specs/article-lightbox/`（任務內文寫明「改 `contract.json` 的 `preview.scenarios`」）
  - 可觀察完成狀態：seed 測試斷言那三篇文章的圖數與順序（3 圖加 1 影片加 1 流程圖加 1 壞圖；1 圖；含壞圖）；`contract.json` 是合法 JSON，`preview.scenarios` 有一條 `from` 為 `specs/article-lightbox/`；`npm test` 與 `npm run seed:verify` 綠
  - 驗證：沒有可操作的畫面
  - _偏離原計畫：pr-9531 資料夾裡沒有影片，也只有兩張截圖，而證據路徑不准 `..`。影片與第三張圖不新增檔案，改用絕對網址 `/api/pulls/9533/evidence/…` 指到別的 PR 資料夾現有的檔；檔名很長的那一張，是同一張截圖加一長串查詢字串。另外兩則放在 pr-9532（含壞圖）與 pr-9533（一張圖），兩邊原本沒有 summary.md_
  - _Requirements: 預覽情境（支撐驗證站證據）_
  - _Boundary: B1 預覽造情境_

- [x] 2. B2 光箱收媒體清單
- [x] 2.1 `Lightbox` 項目放寬、一張時精簡、流程圖白底
  - 改 `src/web/updatelog/Lightbox.tsx`：`items` 型別改 `LightboxItem[]`（`EvidenceRef` 或 `ArticleDiagram`）；加選填 `hideSingle`
  - 改 `src/web/updatelog/model.ts`：加 `lightboxSrc`，`evidenceSrc` 不動
  - 改 `src/web/updatelog/updatelog.css`：流程圖外框白底、圖寬度用明確像素
  - `diagram` 項目一律不開標註
  - 可觀察完成狀態：測試斷言：`hideSingle` 為真且一項時沒有上一張、下一張、側欄、頁碼，兩項時都有；`hideSingle` 沒傳時一項也照舊畫頁碼與側欄（更新日誌不變）；`diagram` 項目的外框帶白底的類別，即使有 `annotate` 也沒有「加標註」按鈕；現有 Lightbox 測試全綠
  - 驗證：沒有可操作的畫面（還沒有任何地方傳 `diagram` 或 `hideSingle`）
  - _Requirements: 1.2, 3.1, 3.3, 4.1, 4.2, 5.1, 5.2, 7.2_
  - _Boundary: B2 光箱收媒體清單_

- [x] 3. B3 流程圖淺色版
- [x] 3.1 抽出畫流程圖的函式，一次一張，提供淺色版網址
  - 新增 `src/web/docs/mermaidRender.ts`：`renderDiagram`（串列，每次先 `initialize`）與 `lightSvgUrl`
  - 改 `src/web/docs/MermaidBlock.tsx`：改走 `renderDiagram`，畫面行為不變
  - 可觀察完成狀態：測試（模擬 mermaid）斷言同時呼叫 `renderDiagram` 兩次、主題不同時，`render` 是一個接一個被呼叫，而且各用各的主題；`lightSvgUrl` 一律用 `default` 主題，失敗回 `null`；`MermaidBlock` 的現有測試全綠
  - 驗證：沒有可操作的畫面（文章裡的流程圖看起來沒變）
  - _Requirements: 4.3_
  - _Boundary: B3 流程圖淺色版_
  - _偏離原計畫：`MermaidBlock.test.tsx` 原本的模擬讓 `render` 永不結束。畫圖改成串列後，前一個測試沒結束的那張會卡住後面所有的圖，主題測試因此失敗。改成主題測試讓 `render` 馬上失敗，只有「載入中」那一條維持不結束。測試要斷言的東西沒變。_

- [x] 4. B4 文章登記與放大按鈕
- [x] 4.1 `Text` 的圖片、影片、流程圖加登記與按鈕，點了開光箱
  - 新增 `src/web/article-lightbox/ArticleMedia.tsx`、`order.ts` 與測試
  - 改 `src/web/Text.tsx`：`img`、`video`、流程圖包進外框與「放大」按鈕；加選填 `annotate`；被擋的圖與壞掉的不登記、不畫按鈕
  - 改 `src/web/docs/MermaidBlock.tsx`：畫好才登記，畫不出來不登記
  - 改 `src/web/styles.css`：按鈕在右上角、`user-select: none`
  - 開光箱：照 DOM 順序排；流程圖換成淺色版；一項時傳 `hideSingle`；關掉後還原捲動位置與焦點；用完 `revokeObjectURL`
  - 可觀察完成狀態：測試斷言：三張圖加一支影片加一張流程圖的文章，每一個都有「放大」按鈕；點圖與流程圖開光箱、`start` 是被點的那一個；點影片本身不開、按它的按鈕開；項目順序等於文章順序；`onError` 的圖與畫不出來的流程圖沒有按鈕，也不在項目裡；一項時光箱沒有切換與側欄；`selection.toString()` 不含「放大」，段落的 `data-src` 不變；關閉後 `scrollY` 還原；登記簿變動不讓 `Text` 多畫一次；`Text` 的現有測試全綠
  - 驗證站證據：用情境「文章裡的圖：多張／一張／讀不到」，錄點圖開光箱、縮放流程圖到放大、前後切換、淺色與深色各一次、390 寬各一次
  - _偏離原計畫：按鈕的圖示用 CSS 畫，不用行內 svg（現有測試規定頁面裡不能有 svg），也沒有 `aria-hidden`：按鈕可以用鍵盤，藏起來讀屏就讀不到。按鈕沒有文字，只有 `aria-label`，所以選字不會選到「放大」。證據位址的查詢字串拆回 `EvidenceRef` 時丟掉，光箱載入的是不帶查詢字串的檔案。_
  - _偏離原計畫：按鈕必須用 Mantine 的 `UnstyledButton`（現有規則禁止直接寫 `<button>`），它要有 `MantineProvider`。`Text.test.tsx` 有三條靜態輸出測試畫圖片與影片時沒有 provider，只在那三條包上 `MantineProvider`，斷言沒動。_
  - _Requirements: 1.1, 1.3, 1.4, 1.5, 2.2, 3.2, 3.4, 6.1, 6.2, 8.1, 8.2, 8.3_
  - _Boundary: B4 文章登記與放大按鈕_

- [x] 5. B5 各處接上
- [x] 5.1 分段文章共用登記簿，驗證站文章傳標註參數
  - 改 `src/web/article-annotate/AnnotatableText.tsx`：最外層提供一個登記簿
  - 改 `src/web/task/stations/Verify.tsx` 與 `src/web/mobile/MobileVerify.tsx`：畫證據文章的 `Text` 傳 `annotate={annotateOf(task)}`
  - 可觀察完成狀態：測試斷言：`AnnotatableText` 分成三段、每段一張圖時，光箱是三項、順序照原文；任務帶 `fac-evidence` 時，從證據文章點開的截圖有「加標註」，沒帶時沒有；任務內文、各站文章、留言、規格頁的文件（各抽一個呼叫端）點圖都開光箱
  - 驗證站證據：用同一個情境，錄任務頁中欄任務內文、留言、規格頁各一次開光箱；驗證站待決定的任務錄從文章點開截圖後加標註
  - _Requirements: 2.1, 7.1, 7.3_
  - _Boundary: B5 各處接上_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2636 task-decide-page | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2643 design-folder-preview | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2676 task-run-log | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/styles.css`） | 不用等 |
