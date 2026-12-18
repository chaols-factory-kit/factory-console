# 實作任務 — task-reading

- [x] 1. 閱讀排版
- [x] 1.1 中間欄的閱讀樣式與任務內文
  - `src/web/styles.css`：`.three-col-mid` 底下加閱讀樣式。行寬約 40 個全形字（`em`），字級 17px，行高 1.9，內文不加框，大標、引用、清單、表格、程式碼照 `docs/design/task-three-columns/` 畫面稿，顏色用主題變數
  - `src/web/task/TaskPage.tsx`：任務內文由 `<pre>` 改成 `Text` 畫，內文空的不畫
  - 可觀察完成狀態：測試看得到任務內文裡的標題與清單被畫成標題與清單元素；內文空時沒有內文區塊；樣式檔裡閱讀樣式的選擇器全部以 `.three-col-mid` 開頭，不影響 `.text` 在別處的外觀
  - 驗證站證據：亮暗兩種主題各錄一次任務內文與規格需求，看得到字級、行高與欄寬
  - _Requirements: 1.1, 1.2, 1.3, 2.1, 7.1_
  - _Boundary: 閱讀排版_
- [x] 1.2 表格自己左右捲
  - `src/web/Text.tsx`：表格外包 `.text-scroll`，樣式讓它 `overflow-x: auto`
  - 可觀察完成狀態：測試中 `Text` 畫出的 `table` 外有 `.text-scroll`；`.three-col-mid` 底下 `.text-scroll` 的 `overflow-x` 是 `auto`
  - 驗證站證據：預覽裡開一份有寬表格的規格，錄到表格自己左右捲、頁面沒有出現橫向捲軸
  - _Requirements: 2.2_
  - _Boundary: 閱讀排版_
- [x] 1.3 流程圖暗色版本
  - `src/web/docs/MermaidBlock.tsx`：依 Mantine 目前主題，暗色用 mermaid 的 `dark`，亮色用 `default`，主題變了重畫
  - 可觀察完成狀態：測試中暗色主題時 `mermaid.initialize` 收到 `theme: "dark"`，亮色時收到 `default`；`securityLevel` 仍是 `strict`
  - 驗證站證據：暗色主題錄一次有流程圖的設計文件
  - _Requirements: 7.2_
  - _Boundary: 閱讀排版_

- [x] 2. 目錄
- [x] 2.1 讀標題與標出讀到哪
  - 新增 `src/web/task/ReadingScope.tsx`、`src/web/task/useReadingToc.ts`；`TaskPage.tsx` 中間欄包 `ReadingScope` 並呼叫 `useReadingToc`
  - 可觀察完成狀態：測試中三個以上標題回傳三項以上、兩個回傳目錄不畫；沒有 `id` 的標題補上 `reading-<序號>`、已有的不改；內容換了或晚到時重算；沒有任何標題時回空陣列不報錯；容器內沒有標題時 `activeId` 是 `null`
  - _偏離原計畫：設計寫 `IntersectionObserver` 的 root 是中間欄容器。中間欄本身沒有 `overflow`，捲的是頁面，所以 root 用視窗，判斷讀到哪時以中間欄上緣為準。`ReadingScope` 用 `scopeRef` 屬性帶 ref，沒有另外做 context。_
  - _Requirements: 3.1, 3.2, 3.3, 3.5_
  - _Boundary: 目錄_
- [x] 2.2 右欄最上面的目錄
  - 新增 `src/web/task/ReadingToc.tsx`；`src/web/task/InfoRail.tsx` 最上面放它；樣式加進 `src/web/styles.css`
  - 可觀察完成狀態：測試中 `InfoRail` 的第一個區塊是目錄（有三個以上標題時）、少於三個時右欄第一個區塊是原來的「這筆任務」；點一項呼叫 `scrollIntoView`；現在讀到的那一項有 `aria-current="location"`；換步驟時右欄其他區沒有重掛
  - 驗證站證據：預覽裡開一份長規格，捲動中間欄，錄到右欄目錄的標示跟著換，點一項中間欄捲過去
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 7.1_
  - _Boundary: 目錄_
- [x] 2.3 任務頁的規格文件不再畫自己的目錄
  - `src/web/docs/SpecDocs.tsx` 加 `toc` 參數，預設為真；`src/web/task/stations/Spec.tsx` 傳 `toc={false}`
  - 可觀察完成狀態：測試中任務頁的規格站畫面沒有 `.spec-toc`；規格頁（不傳 `toc`）仍有 `.spec-toc`，位置不變；`SpecDocs` 與更新日誌既有測試照樣綠
  - _Requirements: 3.1, 6.1, 6.2_
  - _Boundary: 目錄_
- [x] 2.4 請求預算
  - `src/web/task/taskPage.budget.test.tsx` 加案例：掛載任務頁、換七次步驟、捲動 50 次，數 `fetch` 次數
  - 可觀察完成狀態：這個測試在 `commands.test` 裡跑，目錄多發任何請求就紅；沒有選中的步驟不發請求
  - _Requirements: 3.3, 3.5_
  - _Boundary: 目錄_

- [x] 3. 證據與空區塊
- [x] 3.1 證據圖放說明上面
  - `src/web/task/stations/Verify.tsx`：每一輪的 `EvidenceFiles` 與舊輪的「檔案沒有留下來」移到說明 `Text` 前面
  - 可觀察完成狀態：測試中每一輪裡圖與錄影（或「檔案沒有留下來」）的節點排在說明文字的節點之前；舊輪沒有檔案時寫「檔案沒有留下來」
  - 驗證站證據：預覽裡開有證據的任務，錄到截圖與錄影在說明上面
  - _Requirements: 5.1, 5.3_
  - _Boundary: 證據與空區塊_
- [x] 3.2 證據說明表格的路徑只顯示檔名
  - `src/web/Text.tsx` 加 `shortPaths` 參數；`Verify.tsx` 傳它
  - 可觀察完成狀態：測試中表格儲存格裡的 `a/b/c.png` 顯示 `c.png`、`title` 是 `a/b/c.png`；表格外的路徑原樣；沒有 `/` 的原樣；不傳參數時全部原樣
  - _Requirements: 5.2_
  - _Boundary: 證據與空區塊_
- [x] 3.3 沒有資料的區塊不畫
  - `src/web/task/StationFoot.tsx`：標籤紀錄是空的時整區不畫（標題與框都不畫）。逐站看一遍中間欄，其他「標題加一行沒有」的區塊同樣處理；讀取失敗的區塊與「沒有 PR」這類單行說明不動
  - 可觀察完成狀態：測試中沒有標籤紀錄時畫面上找不到「標籤紀錄」標題；有紀錄時照舊；讀取失敗時仍寫出失敗與原因；沒有任何一區有資料時中間欄不畫空框
  - _Requirements: 4.1, 4.2_
  - _Boundary: 證據與空區塊_
  - _偏離原計畫：逐站看過後，除了標籤紀錄，另外拿掉兩處「標題加一行沒有」：分辨站的「分辨站的留言」（沒有留言時）與上線站的「部署結果」（走過上線但沒有部署留言時）。「還沒上線」「沒有 PR」這類說明照舊。_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1746 task-three-columns | 不是，只是改同一個檔案。它已關，外框已在預設分支上 | 不用等 |

子任務的順序：塊 2、塊 3 各自等塊 1。塊 2 與塊 3 之間不掛。
