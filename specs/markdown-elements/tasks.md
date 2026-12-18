# 實作任務 — markdown-elements

- [x] 1. 共用元件樣式
- [x] 1.1 外觀搬到 `.text`，補沒有樣式的元件
  - 把 `src/web/styles.css` 裡 `.three-col-mid .text` 底下的 `background`、`border`、`color`、`border-radius`、`padding`（程式碼、引用、表格、行內程式碼）搬到 `.text` 對應的選擇器，`.three-col-mid .text` 只留字寬、字級、行高、上下留白
  - `.text-scroll` 的 `overflow-x: auto` 與 `min-width: 0` 搬到不分頁面的 `.text-scroll`
  - 新增 `.text` 底下的 `h5`、`h6`、`hr`、`a`、`del`、`img`、`section[data-footnotes]`、`sup a`、返回連結的樣式，值照 `ui/markdown-elements.html` 右欄，顏色一律吃 `--mantine-color-*`
  - 新增 `src/web/markdownStyles.test.ts`
  - 可觀察完成狀態：`markdownStyles.test.ts` 讀 `styles.css`，`.text h5`、`.text h6`、`.text hr`、`.text blockquote`、`.text pre`、`.text-scroll table`、`.text section[data-footnotes]` 這些選擇器都存在，而且 `background` 與 `border` 的宣告在 `.text` 底下，不只在 `.three-col-mid` 底下；`.three-col-mid .text` 底下沒有 `background`、`border`、`color` 的宣告（`font-size`、`line-height`、`margin`、`max-width` 除外）
  - 驗證站證據：任務頁中間欄與規格頁，亮暗兩種主題各錄一次，內容含大標 1–6、分隔線、表格、引用、程式碼、註腳。中間欄的字寬字級與 #1747 的證據相同，規格頁字寬字級沒變
  - _Requirements: 1.1, 1.2, 1.3, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 5.1_
  - _Boundary: 共用元件樣式_
  - _偏離原計畫：`src/web/task/reading.test.tsx`（#1747 的測試）斷言「`.text-scroll` 的選擇器都以 `.three-col-mid` 開頭」與「`.three-col-mid .text-scroll` 有 `overflow-x: auto`」，與本任務把 `overflow-x` 搬到不分頁面的 `.text-scroll` 直接衝突。改成檢查不分頁面的 `.text-scroll` 有 `overflow-x: auto`，其餘斷言不動。_
- [x] 1.2 註腳連結留在頁面內，id 不撞
  - `src/web/Text.tsx` 的 `a`：`href` 以 `#` 開頭時不加 `target`、不加 `rel`；其他連結不變
  - `Markdown` 加 `remarkRehypeOptions={{ clobberPrefix }}`，前綴每個 `Text` 用 `useId()` 產一個
  - 可觀察完成狀態：`Text.test.tsx` 畫含 `[^1]` 的內文，參照連結與返回連結的 `href` 以 `#` 開頭且沒有 `target`；外部連結仍有 `target="_blank"`；同一個畫面畫兩個含 `[^1]` 的 `Text`，所有 `id` 沒有重複；每一個 `#` 連結的目標 id 在同一個 `Text` 裡存在
  - _Requirements: 3.4_
  - _Boundary: 共用元件樣式_
  - _偏離原計畫：remark-rehype 的註腳標題 id 固定是 `footnote-label`，不吃 `clobberPrefix`，兩個 `Text` 會撞。`Text.tsx` 另外給 `h2`（非規格頁）與 `section` 的 `aria-labelledby` 加同一個前綴，規格才做得到「所有 id 沒有重複」。_

- [x] 2. 待辦清單
- [x] 2.1 `Text` 的待辦項目輸出新結構
  - `src/web/Text.tsx` 加 `li` 元件：`className` 含 `task-list-item` 時，把第一個 `<input>` 與巢狀 `ul`、`ol` 取出，其餘包進 `<span className="task-text">`；`input` 勾選時 `li` 加 `task-done`；找不到 `input` 時照舊畫
  - 一般清單的 `li` 輸出不變
  - 可觀察完成狀態：`Text.test.tsx` 畫 `- [ ] a`、`- [x] b`：兩個 `li.task-list-item`，只有第二個帶 `task-done`，`input` 都是 `disabled`，文字在 `.task-text` 裡；巢狀待辦的子 `ul` 在 `.task-text` 外面且子項目也是 `li.task-list-item`；`- [ ]` 後面沒有字時畫出空勾選框、不報錯；`- a` 一般清單的 `li` 沒有 `task-text`
  - _Requirements: 2.2, 2.4, 2.6_
  - _Boundary: 待辦清單_
  - _偏離原計畫：remark-gfm 對 `- [ ]` 後面沒有字的項目不產生勾選框（當成一般項目，字面是 `[ ]`），所以畫不出空勾選框；測試改為確認不報錯。鬆散清單的 `input` 在 `<p>` 裡，頂層找不到，照設計的邊界「找不到 input 照舊畫」，勾選框不會自畫成新結構。_
- [x] 2.2 待辦清單的樣式
  - `src/web/styles.css`：`.text ul.contains-task-list` 去掉圓點；`li.task-list-item` 左側留勾選框寬度、`input` 絕對定位在第一行旁、`appearance: none` 自畫方框、勾選時填色加白色勾、`pointer-events: none`；`.task-done > .task-text` 用次要顏色加 `text-decoration: line-through`；顏色吃 `--mantine-color-*`
  - 可觀察完成狀態：`markdownStyles.test.ts` 檢查 `.text li.task-list-item`、`.text .task-done > .task-text`、`.text ul.contains-task-list` 的宣告存在，`list-style` 為 `none`，`.task-done > .task-text` 含 `line-through`
  - 驗證站證據：任務頁中間欄與規格頁（`tasks.md`），亮暗兩種主題各錄一次，內容含未勾選、已勾選、很長會換行的一項、巢狀子項目。勾選框停在第一行旁，已勾選與未勾選形狀不同，子項目沒有被劃掉。預覽沒有含待辦清單的內容時，證據指向測試並寫明缺口（design 第 11 節）
  - _Requirements: 1.1, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 5.1, 5.2_
  - _Boundary: 待辦清單_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1747 task-reading | 改同一個檔案（`styles.css`、`Text.tsx`），加的不是同一個東西。它已關、已在預設分支上。不用等 |
| #1831 | 已在預設分支上。不用等 |
