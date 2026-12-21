# 實作任務 — media-annotate

- [x] 1. 證據標註的型別、草稿、純函式
- [x] 1.1 型別、草稿存放與送出文字
  - `types.ts` 的 `Annotation` 改成文字與證據兩種的聯集，加 `MediaAnnotation`（design 6.1）
  - `store.ts` 的驗證認得 `kind: "media"`，壞掉的一則讓整份當沒有草稿
  - `format.ts`：`docRank` 認得 `media:<PR>`；證據標註寫位置、時間、框的範圍與原圖尺寸、標示圖連結、`廠主說`（design 6.5）
  - `gateDoc.ts` 加 `mediaDoc`、`mediaDocs`，`verifyDocs` 回文章與證據兩份
  - `useAnnotations.ts` 對 `media` 不跑 `relocate`
  - 可觀察完成狀態：測試顯示一則 `media` 標註存進草稿再讀回來內容一樣；一個時刻只寫一個時間，一段時間寫「開頭 到 結尾」；時間段的送出文字有兩個圖片連結；`廠主說` 底下的開頭符號被跳脫；文章與證據標註混在一起時編號接續；沒有任何 `media` 時，現有的測試輸出一字不變
  - _偏離原計畫：design 6.5 沒寫標示圖連結在送出文字裡的路徑從哪來（路徑要等塊 3 的 `uploads.ts`）。`annotationsBlock` 與 `withAnnotations` 多一個選填的 `markPath`，沒傳就寫檔名 `annot-N.png`；塊 6 傳完整路徑。`useAnnotations` 的 `list` 只回文字標註，證據標註不進那份清單，所以不跑 `relocate`。_
  - _Requirements: 9.1, 9.2, 9.3, 9.6, 9.7_
  - _Boundary: 1. 證據標註的型別、草稿、純函式_
- [x] 1.2 框與時間軸的純函式
  - 新增 `src/web/media-annotate/geometry.ts`：畫面與原圖座標互換、`clampRect`、`resizeCorner`、`lanes`、`activeAt`、時間顯示
  - 可觀察完成狀態：測試顯示放大與位移之後同一個畫面點換回的原圖座標不變；框被夾在原圖內且寬高至少 8 像素；只有左上與右下兩個角能調；兩段時間重疊時排成兩排、不重疊一排；`activeAt` 在邊界與一個時刻 ±0.25 秒的行為符合 design
  - _Requirements: 1.8, 2.2, 2.3, 3.3, 3.5, 4.5_
  - _Boundary: 1. 證據標註的型別、草稿、純函式_

- [x] 2. 退回帶圖的 server
- [x] 2.1 `step-back` 收圖並先 commit 再留言再換標籤
  - _偏離原計畫：design 7 的 `images` 只有 `name`、`data`，但路徑要有前端產的時間資料夾，server 沒地方拿。請求多一個 `images_dir`（`yyyymmdd-hhmmss`，有圖時必填，server 驗格式）。另外請求大小上限（60 MB，同 annotate）加在所有 POST 路由的共用入口，超過回 413。_
  - `writer.ts` 新增 `commitEvidenceMarks`：只落在 `feedback/<任務編號>`，不存在就從預設分支開，不 force，只收 `annot-<N>.png` 與 `annot-<N>-end.png`
  - `annotate/submit.ts` 匯出 `checkImage`、`headerMatches`，邏輯不改
  - `actions.ts` 的 `step-back` 多收 `images`：驗證、commit、留言、換標籤，順序不能換（design 6.5）
  - 可觀察完成狀態：測試顯示沒帶 `images` 時行為與現在一樣；呼叫紀錄的順序是 commit、留言、換標籤；commit 失敗時沒有留言也沒有換標籤；留言失敗時沒有換標籤，而且回的訊息寫圖已經 commit；檔名不合、檔頭不是 PNG、超過 5 MB、超過 40 張都整個被拒且什麼都沒寫；有圖沒字被拒；寫入的分支名永遠是 `feedback/<路徑上的任務編號>`；請求大小的上限實測過並寫進測試
  - _Requirements: 9.8, 9.9_
  - _Boundary: 2. 退回帶圖的 server_

- [x] 3. 標示圖產生
- [x] 3.1 瀏覽器端畫標示圖
  - 新增 `renderMark.ts` 與 `uploads.ts`：圖片畫原圖加紅框與編號；錄影用看不見的 `<video>` 跳到那一刻、等 `seeked` 再畫；時間段畫開頭與結尾兩張；逾時 10 秒當失敗
  - `uploads.ts` 把標註變成 `images` 與送出文字用的路徑（`feedback/<任務編號>/<yyyymmdd-hhmmss>/<檔名>`）
  - 可觀察完成狀態：測試顯示輸出是有 PNG 檔頭的 Blob；時間段產出兩張，一個時刻與圖片各一張；檔名是 `annot-<N>.png` 與 `annot-<N>-end.png`；`seeked` 沒來時回失敗與原因而不是丟錯
  - _偏離原計畫：design 6.5 的 `renderMark` 回 `Promise<Blob>`，但完成狀態要求逾時回失敗與原因而不是丟錯，所以改回 `{ ok, blob } | { ok: false, reason }`，並多一個選填的 `deps`（畫布工廠、逾時毫秒），測試才能在沒有 DOM 的環境跑。`format.ts` 的 `sorted` 加了 `export`（編號 N 要用同一個排序），其他不動。_
  - _Requirements: 9.4, 9.5, 9.8_
  - _Boundary: 3. 標示圖產生_

- [x] 4. 燈箱標註：圖片
- [x] 4.1 燈箱的手勢與紅框
  - 新增 `gesture.ts`、`MarkLayer.tsx`、`MarkCard.tsx`、`useMediaMarks.ts`；`Lightbox.tsx` 多選填 prop `annotate`，沒傳時輸出不變
  - 長按 500 毫秒出框並開輸入框；長按再拖直接畫框；拖框、拖左上與右下角；點紅框開那一則；已有框的地方長按建立新的
  - 電腦版有「加標註」鈕，手機版沒有；圖片點紅框跳卡片，有「修改」「刪掉」，刪掉不再問
  - 寫到一半 `Esc` 與「關閉」不關；手機回上一頁關掉且不留紀錄；縮放、拖曳、換張不建立標註
  - 可觀察完成狀態：測試顯示沒傳 `annotate` 時燈箱輸出與更新日誌的測試都不變；長按未滿 500 毫秒或移動超過 10 像素或兩指都不出框；縮放與換張後沒有新標註；加上、修改、刪掉才寫草稿，拖框中不寫；手機沒有「加標註」鈕；寫到一半按 `Esc` 燈箱還在；請求預算測試顯示整個流程 `fetch` 0 次
  - _偏離原計畫：手機回上一頁沿用既有 `useBackCloses`，沒有另寫測試。`useMediaMarks` 與 `MarkLayer` 的行為合併測在 `Lightbox.annotate.test.tsx`，沒有另開 `useMediaMarks.test.tsx`。「寫到一半」指新增或修改的卡片開著，Esc 與「關閉」都不關，按「取消」才能關。_
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 2.4, 5.1, 5.2, 5.3, 5.4, 6.1, 6.2, 6.4, 6.5_
  - _Boundary: 4. 燈箱標註：圖片_
  - 驗證：沒有可操作的畫面（還沒接上驗證關卡），證據指向測試

- [x] 5. 燈箱標註：錄影
- [x] 5.1 時間軸、紅線與列表
  - 新增 `Timeline.tsx`、`MarkList.tsx`；錄影項目上啟用
  - 播放中長按先停住再取時間；圓點往右拖成時間段，畫面跟著走；紅線與分排；點紅線開那一則
  - 列表：手機在時間軸下面、電腦在右邊；照時間排、自己捲；點一則跳到那一刻並停住、框亮起、展開「修改」「刪掉」；播到的那一則亮起；沒有標註不出現；手機寫字時先收起
  - 電腦版燈箱：縮圖移到畫面下方一列，右邊是列表（只在 `annotate` 開時）
  - 手機輸入框在時間軸下面，不蓋住畫面
  - 可觀察完成狀態：測試顯示紅線依 `lanes` 分排；點紅線與列表互相展開；`timeupdate` 連發一百次，列表重畫次數不超過亮起集合改變的次數；錄影沒有卡片；沒有標註時沒有列表；手機寫字時列表收起；沒傳 `annotate` 時版面不變
  - _偏離原計畫：「列表重畫次數」的測試放在 `useVideoMarks.test.tsx`（影片用假的事件來源），其餘合併測在 `Lightbox.video.test.tsx`，沒有另開 `Timeline`、`MarkList` 的測試檔。錄影標註的卡片只有「新增」那張在時間軸下面，「修改」「刪掉」展開在列表那一則底下，所以錄影沒有浮在畫面上的卡片。_
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 6.3, 7.1, 7.2, 7.3_
  - _Boundary: 5. 燈箱標註：錄影_
  - 驗證：沒有可操作的畫面（還沒接上驗證關卡），證據指向測試

- [x] 6. 接上驗證關卡
- [x] 6.1 驗證關卡開標註、退回帶圖
  - `Verify.tsx` 判斷狀態標籤是 `fac-evidence` 才傳 `annotate`，經 `VerifyThumbs.tsx` 到燈箱；`MobileVerify.tsx` 同
  - `useStepBackBody.ts`、`StepBack.tsx`、`MobileStepBack.tsx`：驗證退回的標註含證據那一份；按退回時先畫標示圖，帶 `images`，畫不出來就不送並顯示原因；成功才清草稿，失敗保留
  - 更新日誌的燈箱不傳 `annotate`；`SHOWCASE` 不傳
  - 預覽的種子要有一筆停在 `fac-evidence`、帶截圖與錄影的任務；沒有就補種子資料，不動合約
  - 可觀察完成狀態：測試顯示 `fac-evidence` 時傳了 `annotate`，其他狀態與更新日誌沒傳；有證據標註時「核准合併」被擋（沿用 #2198 的擋法）；畫圖失敗時沒有送請求；退回請求的 `body` 含證據標註、`images` 的檔名與文字裡的連結一一對應；失敗時草稿還在
  - _偏離原計畫：手機驗證原本用 `EvidenceFiles` 直接擺圖，沒有燈箱，所以 `fac-evidence` 時手機改用 `VerifyThumbs`（縮圖加燈箱），其他狀態照舊。預覽種子要補錄影：任務 110（`fac-evidence`）的 PR 203 只有截圖，需要把一支 webm 放進 `seed/evidence/pr-203/`，但這一輪的工人不能複製二進位檔（指令被擋），沒有做。_
  - 驗證站證據：電腦錄長按出框、拖框、錄影標一個時刻與一段時間、紅線分排、列表跳過去、修改與刪掉、退回後看到留言與圖；手機（模擬觸控）錄長按、輸入框在時間軸下、回上一頁；證據寫明長按、系統儲存圖片選單與鍵盤只用模擬的觸控試過，不是真的手機
  - _Requirements: 6.5, 8.1, 8.2, 8.3, 9.1, 9.8, 9.9_
  - _Boundary: 6. 接上驗證關卡_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #2198 | 已上線，沿用它的檔案與擋法。不用等，也不掛 |
| #2176 | 只在 `MobileVerify.tsx` 多傳一個 prop。不用等，不掛 |

## 開子任務的順序與 blocked-by

| 塊 | blocked-by |
|---|---|
| 1 | 無 |
| 2 | 無（只動 server，不用塊 1 的東西） |
| 3 | 1（用 `MediaAnnotation` 型別） |
| 4 | 1（用型別、草稿、幾何函式） |
| 5 | 4（用 `MarkLayer`、`MarkCard`、`Lightbox` 的 `annotate` prop） |
| 6 | 2、3、5 |
