# 實作任務 — article-annotate

- [x] 1. 標註的純函式
- [x] 1.1 型別、分句、選取對到原文
  - 新增 `src/web/article-annotate/types.ts`、`sentences.ts`、`locate.ts`，與各自的測試
  - `Annotation` 帶 `kind: "text"`；分句以「。！？」切，標題與選項各算一句
  - 原文行範圍轉成位置、原文、選取的字、第 K 處；表格補表頭；規格位置寫明哪一份
  - 可觀察完成狀態：測試涵蓋整段、半句、跨多行、表格補表頭、同一句出現兩次寫「第 2 處」、規格位置為「設計 › 標題」；標題與選項各自成一句；跨出可標範圍回 `null`
  - _Requirements: 1.3, 2.1, 5.2, 5.4, 5.5, 5.6, 5.7_
  - _偏離原計畫：design 6.2 的 `pickFromSelection(root, sel, markdown)` 與 `Picked.doc` 改成 `pickFromSelection(root, sel)`、`Picked` 只有 `lines` 與 `selected`：quote 由 `toAnnotation` 從 markdown 切，doc 由 `toAnnotation` 的參數給，這裡用不到。另外 `toAnnotation` 多一個選填的 `ctx.id`，方便測試。_
  - _Boundary: 標註的純函式_
- [x] 1.2 送出的純文字與換版本比對
  - 新增 `format.ts`、`relocate.ts`，與各自的測試
  - `withAnnotations` 接在原字後面；`escapeNote` 轉義開頭符號；超過 60000 字回「太長」
  - `relocate` 找得到換新位置、找不到標舊版，不改草稿
  - 可觀察完成狀態：測試用設計稿第二節的範例，輸出一字不差；「廠主說」底下沒有以 `>` 或 `#` 開頭的行；輸出沒有行號與衝突標記；沒有標註時回原字串；順序同文章；找不到原文的那一則 `stale` 為真且 `quote` 不變
  - _偏離原計畫：`escapeNote` 的數字加點轉成 `1\.`（反斜線在點前面），因為 `\1.` 在 Markdown 不是轉義；其他開頭符號照規格在前面加 `\`。_
  - _Requirements: 3.9, 5.1, 5.3, 5.8, 5.9, 5.10, 5.11, 6.3, 9.2, 9.3, 9.4, 9.5_
  - _Boundary: 標註的純函式_

- [x] 2. 草稿存放
- [x] 2.1 草稿存取與 hook
  - 新增 `store.ts`、`useAnnotations.ts`，與測試。鍵含任務編號、站、文章
  - 提供 `useAnnotations`（讀、加、改、刪、清）與 `useAnnotationCount`
  - 可觀察完成狀態：測試顯示不同任務、站、文章各自一份；重新掛載後草稿還在；刪光最後一則後鍵不存在；壞掉的 JSON 與不認得的版本當成沒有草稿；`localStorage` 丟錯時元件不倒；另一個分頁寫入後這邊讀得到；文章內容換了，草稿一則都不少；全程 `fetch` 呼叫為 0
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 9.1, 9.5_
  - _Boundary: 草稿存放_

- [x] 3. 退回帶字的 server
- [x] 3.1 `step-back` 多收 `body`
  - 改 `src/server/routes/actions.ts`；補 `src/server/routes/actions.test.ts`
  - _偏離原計畫：規格寫補 `src/server/routes/actions.test.ts`，但那個檔案不存在；`step-back` 既有的測試在 `src/server/routes.actions.test.ts`，所以測試補在那裡，不新開檔案。_
  - 有字先 `postComment`，成功才換標籤；沒帶或去空白後空，行為不變
  - 可觀察完成狀態：測試顯示沒帶 `body` 時只換標籤；有字時留言的呼叫早於換標籤；留言失敗時換標籤的呼叫次數為 0，回的是失敗；`body` 不是字串回失敗
  - _Requirements: 4.3, 4.4, 4.5_
  - _Boundary: 退回帶字的 server_

- [x] 4. 電腦選字與卡片
- [x] 4.1 `Text` 標原文行
  - 改 `src/web/Text.tsx`，多一個選填 prop，區塊元素帶 `data-src`（起訖行）；不開時輸出不變
  - 可觀察完成狀態：既有 `Text` 測試全綠；開了之後段落、清單項、標題、表格列、引用都帶正確的起訖行；沒開時 HTML 與以前相同
  - _Requirements: 1.1, 1.7_
  - _Boundary: 電腦選字與卡片_
- [x] 4.2 `AnnotatableText`、卡片與黃底
  - 新增 `AnnotatableText.tsx`、`AnnotationCard.tsx`、`highlights.ts`，與測試；樣式加進 `src/web/styles.css`
  - 選字浮出「加標註」，卡片有加上、取消、修改、刪掉；`Esc` 與點空白收起；黃底用 CSS Custom Highlight；標舊版的卡片寫「文章已更新，這一則標的是舊版」
  - `SHOWCASE` 時退回純 `Text`；沒有 `CSS.highlights` 時不倒
  - 可觀察完成狀態：測試顯示選字後有「加標註」；按下去卡片出現在那段字下面且游標在輸入框；沒寫字按「加上」不存；寫了字存下一則並收起卡片，馬上能再選；點黃底出現「修改」「刪掉」；刪掉後該則不在草稿；重新選取不改已存的標註；最上面說明與站名標題不在可選範圍；請求預算測試：整個流程 `fetch` 0 次、`localStorage` 只在加上與刪掉時寫
  - 驗證：沒有可操作的畫面，還沒接上五處；證據在 6.2
  - _偏離原計畫：卡片的按鈕與輸入框用 Mantine 的 `Button`、`Textarea`（`noDefaultControls` 測試不准直接寫預設控件），樣式只留卡片本身與黃底。文章換版後找不到原文的那幾則沒有黃底可點，所以在文章下面列「舊版的標註」按鈕，從那裡開卡片修改或刪掉。_
  - _Requirements: 1.2, 1.4, 1.5, 1.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 9.3, 9.4_
  - _Boundary: 電腦選字與卡片_

- [x] 5. 手機選句
- [x] 5.1 選句模式與固定的「加標註」
  - 新增 `useSentenceMode.ts`、`AnnotateBar.tsx`，與測試；樣式加進 `src/web/mobile/mobile.css`
  - 長按選整句、點選增減、點空白離開；選項在模式中不改答案；關系統選字與複製；卡片從底部出來跟著 `visualViewport`
  - 可觀察完成狀態：模擬觸控的測試顯示長按選整句並進入模式；點下一句選到中間所有句；點最後一句只取消那一句；點中間的句子從那句起往下取消；取消到沒有或點空白離開；移動超過 10 像素不算長按；模式中點單選不改答案，不在模式中照樣改；`copy`、`contextmenu`、`selectstart` 被攔；文章根元素 `user-select` 為 `none`
  - 驗證：沒有可操作的畫面，還沒接上五處；證據在 6.2
  - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 3.1_
  - _Boundary: 手機選句_

- [x] 6. 接上回答與規格退回
- [x] 6.1 送出鈕與擋住的規則
  - 新增 `src/web/article-annotate/submit.ts` 與測試：`submitState`、`approveBlock`
  - 可觀察完成狀態：測試顯示 `count` 為 0 時 `label` 是 `null`；有標註時寫「送出回答與 N 個標註」，N 等於草稿則數；卡片開著且有字時不能送出並寫「標註還沒寫完」；超過上限時寫「標註太長，請刪掉幾則」；`approveBlock` 在有標註時回要先退回或刪掉的字，刪光後回 `null`
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 7.4, 7.5_
  - _Boundary: 接上回答與規格退回_
- [x] 6.2 待補充、待裁決、手機回答
  - _偏離原計畫：①提問是文字段夾著選項分段畫的，`AnnotatableText` 多收選填的 `parts`，`Text` 多一個 `lineOffset`，整篇放進同一個可標範圍，行號對到整份提問；選項段包成帶 `data-src` 與 `data-annotate-option` 的區塊，所以選項也能標。②第 5 塊只做了 hook 與固定列，沒有接上 `AnnotatableText`；這一塊把 `useSentenceMode`、`AnnotateBar` 接進去（手機才啟用），卡片在手機改成固定在底部、跟著鍵盤。③「標註還沒寫完」要跨元件樹（文件在一邊，送出鈕在另一邊），所以不用 prop 傳，改由 `store.ts` 記哪幾份文章正在寫，新增 `useAnnotationSubmit` 給各送出處共用。_
  - 改 `src/web/actions/ArticleQuestion.tsx`、`Triage.tsx`、`src/web/mobile/MobileAnswer.tsx`：文字段用 `AnnotatableText`，送出組字接 `withAnnotations`
  - 可觀察完成狀態：測試顯示有標註時答案的 `body` 是原本的字加上「## 標註（共 N 個）」區塊；沒有標註時 `body` 與以前一樣；送出成功後該份草稿被清；送出失敗時顯示 GitHub 原文且草稿還在；提問的選項與「自己寫」輸入框行為不變
  - 驗證站證據：電腦錄選字、加上、黃底、點黃底修改與刪掉、送出；手機以模擬觸控錄長按、點選增減、固定的「加標註」、卡片隨鍵盤、送出。真手機由廠主看證據時確認
  - _Requirements: 1.1, 4.1, 4.6, 4.7, 4.8, 6.1, 6.2_
  - _Boundary: 接上回答與規格退回_
- [x] 6.3 規格三道
  - _偏離原計畫：任務頁與手機的拆單分頁用自己的清單檢視（`TasksView`、`TasksList`），行號對不到原文，所以那一個檢視不能選字；拆單的草稿鍵與擋核准、退回帶字都已接好，`SpecDocs` 用預設全文時拆單可以標。規格頁（`ApprovalBar` 的全文是純文字區塊）一樣不能選字，只擋核准、退回帶標註。_
  - 改 `src/web/docs/SpecDocs.tsx`、`src/web/specs/ApprovalBar.tsx`、`src/web/task/stations/SpecBar.tsx`、`src/web/mobile/MobileSpec.tsx`：文件用 `AnnotatableText`；退回的 `reason` 接標註；那一道有標註時核准停用並寫明
  - 可觀察完成狀態：測試顯示需求、設計、拆單各自一份草稿；退回的 `reason` 是原因加標註區塊，位置寫「需求／設計／拆單 › 標題」；某一道有標註時只有那一道的核准停用；刪光標註後核准回到原本條件；退回成功清那一道的草稿
  - 驗證站證據：電腦錄規格設計加標註、核准被擋、退回送出
  - _Requirements: 1.1, 4.2, 4.6, 4.7, 4.8, 5.7, 7.1, 7.4, 7.5_
  - _Boundary: 接上回答與規格退回_

- [x] 7. 接上審查與驗證
- [x] 7.1 審查
  - 改 `src/web/task/stations/Review.tsx`、`src/web/mobile/MobileReview.tsx`、`src/web/decide/Reviewed.tsx`：風險說明用 `AnnotatableText`，有標註擋「看過了」
  - 可觀察完成狀態：測試顯示風險說明可標註；有標註時「看過了」停用並寫明要先退回或刪掉；刪光後回原條件；一個 PR 一份草稿，鍵含 PR 編號
  - _Requirements: 1.1, 7.2, 7.4, 7.5_
  - _Boundary: 接上審查與驗證_
- [x] 7.2 驗證
  - 改 `src/web/task/stations/Verify.tsx`、`src/web/mobile/MobileVerify.tsx`、`src/web/actions/Merge.tsx`：證據全文用 `AnnotatableText`，有標註擋合併
  - 可觀察完成狀態：測試顯示證據全文可標註；有標註時合併鈕停用並寫明；刪光後回原條件；沒有標註時畫面與以前相同
  - _Requirements: 1.1, 7.3, 7.4, 7.5_
  - _Boundary: 接上審查與驗證_
- [x] 7.3 審查與驗證的退回帶字
  - _偏離原計畫：①只有最新一輪的風險說明與證據可標註，以前的輪次照舊只讀，不然同一個 PR 的草稿會對到不同版本的字。②退回的標註只帶那一站的：審查退回帶審查的，驗證退回帶驗證的；成功才兩站的草稿都清。③共用的草稿鍵與退回邏輯放在 `gateDoc.ts` 與 `useStepBackBody.ts`。_
  - 改 `src/web/actions/StepBack.tsx`、`src/web/mobile/MobileStepBack.tsx`：審查與驗證的狀態下多一個原因輸入框；退回時 `body` 是原因加標註；其他站不變
  - 可觀察完成狀態：測試顯示審查與驗證的退回請求帶 `body`，內容是原因加標註區塊；其他站的退回請求不帶 `body`；留言失敗時顯示 GitHub 原文、不顯示成功、草稿還在；成功清掉這一筆的審查與驗證草稿；一次只帶這一筆任務的草稿
  - 驗證站證據：電腦與手機各錄一次審查加標註、看過了被擋、退回送出
  - _Requirements: 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_
  - _Boundary: 接上審查與驗證_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #2176（`specs/mobile-diff-gate/` 與它的子任務） | 改的是同一批手機檔案（`MobileReview.tsx`、`MobileVerify.tsx`、`mobile.css`），加的不是同一個東西，不用等。塊 7 開工時看對方是否已合併，已合併就照合併後的檔案接 |
