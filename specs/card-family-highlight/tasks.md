# 實作任務 — card-family-highlight

- [x] 1. 家族算法
- [x] 1.1 新增 `familyOf`
  - 新增 `src/shared/family.ts`：`familyOf(picked, tasks, relationOf)` 回 `Map<編號, "parent"｜"child"｜"sibling"> | null`，規則照 design 6.1
  - 只讀 `Relations` 的 `status`、`parent`、`children`，不讀 `Task.body`
  - 可觀察完成狀態：`family.test.ts` 通過，涵蓋：點主任務（其他都是子）、點子任務（主任務是父、同主任務的其他子任務是兄）、子任務自己有子任務（它的子任務是子，不追孫）、主任務不在任務清單裡但兄弟仍推得出、點的那筆 `Relations` 不是 `ok` 回 `null`、沒有主任務也沒有子任務回 `null`、一個編號兩種身分取「父」「子」「兄」的第一個、結果不含點的那一筆自己；測試裡沒有 `body` 欄位的讀取
  - _Requirements: 2.1, 2.4, 2.6, 5.4, 1.1, 1.2_
  - _Boundary: 家族算法_

- [x] 2. 初始資料與名詞
- [x] 2.1 補初始資料
  - 在 `seed/issues.json` 用新編號加：一個開著的主任務，底下至少 8 個開著的子任務，分散在至少三個框
  - 加一筆子任務，它的主任務已經關了
  - 加一筆沒有任何關係的開著任務，和一筆又是子任務又有自己的子任務的任務
  - 不改既有任務，不新增網址參數，不改 `.factory/contract.json`
  - 可觀察完成狀態：`npm run seed:verify` 與 `npm test` 全過；初始資料裡數得出：某個主任務的 `sub_issues` 至少 8 筆且它們的 `labels` 對到至少三個不同的框，某一筆的 `parent` 指向 `state: "closed"` 的任務，某一筆開著任務沒有 `relations`，某一筆同時有 `parent` 與 `sub_issues`
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_
  - _Boundary: 初始資料與名詞_
- [x] 2.2 補「家族」詞條
  - `CONTEXT.md`「這個產品」那一節加「家族」：一筆任務、它的主任務、主任務的其他子任務、它自己的子任務；說明「父」「子」「兄」是相對於點的那一張
  - 不改「工廠運作」那一節，不替換「主任務」「子任務」
  - 可觀察完成狀態：`CONTEXT.md` 的「這個產品」那一節有「家族」詞條；「工廠運作」那一節的內容與改之前逐字相同；詞條寫了三個標記的意思
  - _Requirements: 7.1, 7.2, 7.3_
  - _Boundary: 初始資料與名詞_

- [ ] 3. 畫面
- [ ] 3.1 卡片 icon 與標記
  - `MapCard.tsx` 加 icon 按鈕、標記、變淡的 class；有 icon 的卡片用「`div.map-card` ＋ `a.mc-main` ＋ 兄弟的 `button`」結構，沒有 icon 的維持原來的 `<a>`。以合併當下 code 裡的 `taskHref` 為準
  - 新增 prop：`hasFamily`、`pressed`、`familyMark`、`dimmed`、`onFamily`
  - `styles.css` 加 `.fam-btn`、`.fam-mark`、`.fam-dim`，不用 `background`、`border`、`box-shadow`，不碰 `.flash` 的變數
  - 可觀察完成狀態：`MapCard.test.tsx` 通過，涵蓋：`hasFamily` 才有按鈕；按鈕名稱是「標出 #N 的家族」；`pressed` 時 `aria-pressed="true"`；點按鈕不觸發連到詳細頁（按鈕不在 `<a>` 裡）；標記是文字「父」「子」「兄」，`aria-label` 有完整讀法；閃爍中的卡片照樣有按鈕。樣式測試看得到三個新 class 的規則不含 `background`、`border`、`box-shadow`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.3, 2.4, 2.5, 2.7, 2.8_
  - _Boundary: 畫面_
- [ ] 3.2 選取狀態與取消
  - `PipelineMap.tsx` 持有 `pickedFamily`，用 `familyOf` 算家族，把 props 傳給每張卡
  - 有標出時掛 `document` 的點擊監聽：不在 `.fam-btn` 裡就取消；卸載時拆掉。再點同一個 icon 取消，點另一個換一家
  - 重讀後 `familyOf` 回 `null`（被點的那筆不在圖上或沒關係了）就取消；卡片搬框保留標記與變淡
  - 不新增請求、不寫 `localStorage`、不加計時器
  - 可觀察完成狀態：`familyHighlight.test.tsx` 通過，涵蓋：標出後家族以外的卡片帶 `fam-dim`、家族的卡片有標記；點空白處、點卡片本身都取消；再點同一個取消；點另一個換一家；重讀後被點的那筆沒關係就取消；搬框後標記還在；家族成員不在圖上時沒有任何提示文字；掛載與卸載後 `document` 沒有多的監聽；整個流程 `fetch` 呼叫數為 0，`home-request-budget` 照舊通過
  - 驗證站證據：預覽裡點主任務、點子任務各錄一段，並錄到有「主任務已關、不在圖上」的那一筆；閃爍中的卡片仍看得到 icon
  - _Requirements: 2.1, 2.2, 2.6, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 5.1, 5.2, 5.3_
  - _Boundary: 畫面_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1215 card-open-decide | 不是，只是改同一個檔案 `src/web/map/MapCard.tsx`、`src/web/map/PipelineMap.tsx`、`src/web/styles.css`。它把 `href` 改用 `taskHref`、`waitingTasks` 改用 `isWaitingTask`、拿掉 `.waiting-go`；這一筆加 icon、標記、選取狀態與 `.fam-*` | 不用等 |
| #1264 band-sub-count | 不是，只是改同一個檔案 `src/web/map/PipelineMap.tsx` 與 `src/web/styles.css`。它加 `bandCount` 與 `.band-sub`；這一筆加選取狀態與 `.fam-*` | 不用等 |
