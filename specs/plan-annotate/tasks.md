# 實作任務 — plan-annotate

順序 1 → 2 → 3 → 4。每一塊合併之後 CI 都是綠的：1 只加方案 port 與型別，沒有前端入口；2 加截圖模組，還沒人呼叫；3 加路由，還沒有畫面；4 接上畫面。

- [x] 1. 方案伺服器與標註 script
- [x] 1.1 共用型別與訊息解析
  - 新增 `src/shared/annotate.ts`：`Rect`、`Annotation`、`AttachedImage`、`SubmitBody`、限制常數、`parseMessage`
  - 可觀察完成狀態：測試餵缺欄位、型別錯、字串過長、rect 含 NaN 的訊息，`parseMessage` 都回 `null`；合法的四種訊息回解析後的物件
  - _Requirements: 6.4, 2.2_
  - _Boundary: 方案伺服器與標註 script_
- [x] 1.2 方案清單與方案 port
  - 新增 `src/server/annotate/plans.ts`、`plan-server.ts`；`config.ts` 加 `annotate_port`（預設 4871）；`main.ts` 再起一個只綁 `127.0.0.1` 的 listener；`guard.ts` 的控制台 CSP 加 `frame-src` 方案 port 兩個 origin
  - 可觀察完成狀態：`GET /plan/<feature>/<name>.html` 回該方案的 HTML；`../`、`ui/ref/` 底下的檔、非 `.html`、不在清單的名稱都回 404；Host 不是本機的回 403；非 GET 回 405；回應沒有 `Set-Cookie`；CSP 標頭是設計第 6 節 B1 寫的那一串；`listSpecFiles` 丟錯時回 502 並含原文；控制台回應的 CSP 含 `frame-src` 且只含方案 port 兩個 origin
  - _Requirements: 1.4, 1.5, 6.1, 6.5, 6.7, 6.9_
  - _Boundary: 方案伺服器與標註 script_
- [x] 1.3 注入的標註 script
  - 新增 `src/server/annotate/inject-script.ts`，由 `plan-server.ts` 注入
  - 可觀察完成狀態：有 `</head>` 時 script 在它前面；沒有 `</head>` 時在 `<body>` 前；兩個都沒有時在最前面；jsdom 測試：標註模式是 element 時點一個元素送出 `annotate:pick`（含 selector、截到 200 字的文字、rect、viewport），空白頁點到的是 `body`；region 模式拖出小於 8 × 8 的框不送訊息；收到 `annotate:pins` 後畫出同編號的釘與框；`postMessage` 的目標 origin 是寫死的控制台 origin、不是 `*`；方案自己的 click 處理在標註模式開著時不被觸發
  - _Requirements: 1.3, 2.1, 2.2, 2.5, 6.3, 6.4_
  - _Boundary: 方案伺服器與標註 script_
- [x] 1.4 預覽用的初始資料
  - 在 `seed/` 加一個帶 `ui/*.html` 的規格（兩個方案；一個含很長的文字，一個是空白頁），`npm run seed:verify` 涵蓋它
  - 可觀察完成狀態：`npm run seed:verify` 綠；`plans.ts` 對 seed 來源列出那兩個檔；`seed-consistency` 相關測試不因新增規格而紅
  - _Requirements: 1.1, 1.5_
  - _Boundary: 方案伺服器與標註 script_
  - 驗證：沒有可操作的畫面

- [x] 2. 截圖
- [x] 2.1 `Screenshotter` 與 Playwright 實作
  - 新增 `src/server/annotate/screenshot.ts`；`package.json` 加 `playwright` 依賴並更新 `package-lock.json`
  - 可觀察完成狀態：假的 `Screenshotter` 可注入；真實作開的網址是方案 port 的 `/plan/<feature>/<name>`；用 `route` 擋掉非方案 port 的請求（測試：頁面含外部 `<img>`，該請求被擋）；元素標註 selector 找不到時改用送來的 rect；Chromium 沒裝時回 `{ok: false}`，error 含 `npx playwright install chromium`；逾時 30 秒回 `{ok: false}`；一次送出結束後 browser 已關；整合測試在找不到 Chromium 時跳過並印原因
  - _Requirements: 5.3, 5.4, 6.6, 6.9_
  - _Boundary: 截圖_

- [ ] 3. 送出
- [ ] 3.1 `commitFeedback`
  - 在 `src/server/events/writer.ts` 新增，用 Git Data API 一個 commit 放多個檔
  - 可觀察完成狀態：路徑不符 `specs/<feature>/feedback/<yyyymmdd-hhmmss>/<檔名>.(png|jpe?g|gif|webp)` 的一律不送（含 `ui/`、`..`、別的 feature）；落點永遠是 `spec/<issue>`；`locateSpecBranch` 回 `merged` 時拒絕；ref 更新失敗時回 GitHub 原文、不重試；成功時只發一次建 commit
  - _Requirements: 5.1, 5.6_
  - _Boundary: 送出_
- [ ] 3.2 驗證、命名、整理留言與送出路由
  - 新增 `src/server/annotate/submit.ts`；`routes/actions.ts` 加 `POST /api/specs/:feature/annotate`；`routes/read.ts` 加 `GET /api/specs/:feature/plans`（回每個方案的 `ok`／`error` 與方案 port 的 `origin`）
  - 可觀察完成狀態：請求驗證擋下不在清單的方案檔名、第六張圖、5 MB 加一位元組、SVG 與檔頭對不上的圖、body 超過 60 MB（413）、沒標註又沒選的請求；步驟順序是重查 → 截圖 → `commitFeedback` → `returnGate`：截圖失敗時假的 `ctx.request` 一個請求都沒收到；commit 失敗時沒有留言；退回失敗時訊息含「圖已 commit，退回沒成」與原文；成功時 `spec.json` 的 requirements 變 `generated: false`、`phase` 退回，留言含選哪一個（或「都不對，照標註重畫」）、每個標註的方案檔、selector 與文字或框座標、截圖路徑、意見原文、參考圖路徑；意見原文逐字出現；`sha` 對不上回 `STALE`；`GET /plans` 在方案沒有 `.html` 時回空清單；測試數 `listSpecFiles` 的呼叫：`GET /plans` 一次、送出不超過兩次
  - _Requirements: 3.3, 4.3, 4.4, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 1.2, 1.4_
  - _Boundary: 送出_
  - 驗證：沒有可操作的畫面

- [ ] 4. 標註畫面
- [ ] 4.1 入口與方案分頁
  - 新增 `src/web/specs/annotate/AnnotatePage.tsx`、`useFrameMessages.ts`；`SpecPage.tsx` 加入口；`api.ts` 加 `getPlans`、`submitAnnotations`
  - 可觀察完成狀態：requirements 在等核准且 `plans` 非空時有「標註畫面方案」按鈕，`plans` 為空時沒有；每個方案一個分頁，讀不到的分頁標紅並寫原因；iframe 的 `sandbox` 屬性剛好是 `allow-scripts`；`useFrameMessages` 只接受 `event.source === iframe.contentWindow` 且 `parseMessage` 通過的訊息，其他丟掉
  - _Requirements: 1.1, 1.2, 1.4, 6.2, 6.4_
  - _Boundary: 標註畫面_
- [ ] 4.2 標註清單、參考圖與送出
  - 新增 `AnnotationList.tsx`
  - 可觀察完成狀態：收到 `annotate:pick` 或 `annotate:region` 多一個標註並送 `annotate:pins`；刪掉一個後編號重排並重送 `annotate:pins`；清單的 selector 與文字截斷且 Tooltip 看得到全文；意見欄貼上圖片與選檔都能附上；第六張、超過 5 MB、非圖片檔被拒並在該標註下寫出原因；已附的圖可移除；「選這個」單選，再按同一個取消；沒有標註且沒選時送出鈕停用並寫原因；只選方案、沒有標註可以送；送出中停用，成功顯示連結，失敗顯示 GitHub 原文；每個標註的資料量用「沒有、一筆、很多筆、很長的字」各一個測試；樣式照 `docs/design-system.md`
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.4, 5.6_
  - _Boundary: 標註畫面_
  - 驗證站證據：在預覽打開 seed 的那個規格，點一個元素、框一塊區域、附一張圖、選一個方案，錄到標註清單與釘；送出在預覽（seed 模式只讀）不會真的送，錄到失敗訊息而不是成功

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1305 merge-queue-visible | 不是，只是改同一個檔案 `writer.ts`、`actions.ts`、`read.ts` | 不用等 |
| #1343 stop-if-ui | 不是，只是改同一個檔案 `writer.ts` | 不用等 |
