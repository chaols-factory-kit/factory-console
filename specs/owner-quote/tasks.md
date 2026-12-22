# 實作任務 — owner-quote

- [x] 1. 名牌列
- [x] 1.1 認記號的 remark 外掛
  - 新增 `src/web/docs/remarkOwnerQuote.ts` 與它的單元測試
  - 命中：引用最後一個段落的最後一行以「—— 廠主，」開頭、後面有出處，且刪掉記號行之後引用還有內容。刪掉記號行，在引用上記 `data-owner`
  - 不命中：樹完全不改
  - 可觀察完成狀態：單元測試涵蓋命中、記號在中間、只有記號行（不動）、巢狀引用、出處前後有空白、記號行與原話在同一段，全過；不命中的輸入，輸出的樹與輸入相同
  - _Requirements: 1.1, 1.2, 1.3, 1.6, 1.8_
  - _Boundary: 名牌列_
- [x] 1.2 `Text` 畫名牌列
  - `src/web/Text.tsx` 四組外掛清單都加上外掛
  - `blockquote` 元件：有 `data-owner` 畫名牌列加原話，沒有就照舊；`lineMarks` 開著時兩種都帶 `data-src`
  - 出處當純文字放進 DOM
  - 可觀察完成狀態：畫面測試中，命中的引用有名牌列（出現「廠主」與出處）而沒有記號行文字；沒命中的引用仍是單純的 `<blockquote>`；`lineMarks` 開關各跑一次都帶 `data-src`；`spec`、`shortPaths`、`taskLinks` 的組合都畫得出名牌列；出處含 HTML 標記時，DOM 裡沒有對應的元素；引用以外的內文，輸出與改之前相同
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 1.7, 1.8_
  - _Boundary: 名牌列_
- [x] 1.3 名牌列樣式
  - `src/web/styles.css` 在 `.text` 底下加名牌列：細框圓角、框線偏藍、名牌列淡藍底、字比內文小、左邊圓點、出處換行不撐破外框
  - 顏色吃主題變數，不寫死色碼；`.three-col-mid .text` 底下不加顏色
  - 可觀察完成狀態：樣式測試確認 `.text .owner-quote` 有框線與圓角、名牌列有 `background:`、這幾條規則沒有寫死色碼、有 `overflow-wrap`；既有「`.three-col-mid .text` 只留尺寸」的測試仍過
  - _Requirements: 1.4, 1.5, 2.1, 2.2_
  - _Boundary: 名牌列_
- [x] 1.4 預覽初始資料
  - `src/server/source/seed.ts` 的初始資料，至少一則任務內文或留言加一個帶記號的引用，與一個不帶記號的引用
  - _偏離原計畫：規格寫改 `seed.ts`，實際初始資料放在 `seed/issues.json`，`seed.ts` 只是讀它的程式。改成在 `seed/issues.json` 的 #110 內文加三個引用（帶記號、不帶記號、出處很長的），沒動 `seed.ts`。不放 #101：`TaskPage.test.tsx` 拿它的內文逐字比對。新測試在 `src/server/source/seed-owner-quote.test.ts`。_
  - 可觀察完成狀態：既有的 seed 測試仍過；有一個測試確認初始資料裡有帶記號與不帶記號的引用各至少一個
  - _Requirements: 1.1, 1.2_
  - _Boundary: 名牌列_
- 驗證站證據：明、暗兩種主題下，名牌列與一條線的引用並排看得出差別；出處很長時不撐破外框

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2377 | 不是，只是改同一個檔案 `src/web/styles.css` | 不用等 |
| #2378 | 不是，只是改同一個檔案 `src/web/styles.css` | 不用等 |
| #2380 | 不是，只是改同一個檔案 `src/web/styles.css` | 不用等 |
