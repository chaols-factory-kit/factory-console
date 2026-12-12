# 實作任務 — showcase-snapshot

順序：1 快照核心 → 3 展示版前端 → 2 發布與排程。第 2 塊要把第 3 塊建出來的 `dist/showcase` 放進推出去的 commit，所以掛在第 3 塊後面。這與 design 第 10 節「2 最後上」一致，只改順序。

- [x] 1. 快照核心
- [x] 1.1 白名單、過濾與讀取
  - 新增 `scripts/showcase/allowlist.mjs`、`filter.mjs`、`snapshot.mjs`，照 design 6.1 規則表與欄位表
  - 讀取只用 `GET`，只連 `127.0.0.1`，帶 `If-None-Match`，不呼叫 GitHub API
  - 路徑與帳號改寫；log 與指令欄位命中機密樣式就只換成 `{"removed":"展示版不提供"}` 並記進 `removed`
  - 可觀察完成狀態：以 `seed/` 當輸入，輸出裡沒有 `/api/settings`、證據與 diff；路徑被改成 `<home>`、`<factory>`、`<worktree>`，帳號名成為 `<user>`；塞一個 `ghp_` 開頭字串的欄位被換成 `Removed` 且列在 `manifest.removed`
  - _Requirements: 1.1, 1.2, 1.3, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_
  - _Boundary: 快照核心_
  - _偏離原計畫：design 6.1 把 `/api/load` 當單一 JSON，實際是一行一個事件的 NDJSON（`application/x-ndjson`）。改成逐行過濾、寫回同樣的一行一事件格式，第 3 塊的 shim 原樣重放。_
  - _偏離原計畫：`/api/notifications` 要帶 `tab`，不帶回 400。改成只收 `/api/notifications?tab=all`（unread、count 看每個瀏覽器自己的已讀狀態，快照沒有）。manifest 的鍵是帶查詢字串的路徑。_
- [x] 1.2 輸出格式、錯誤處理與機密掃描
  - 寫出 `manifest.json` 與 `api/<編碼路徑>.json`，任務詳情與規格各自一檔
  - 新增 `scan.mjs`，對輸出目錄呼叫 `check-secrets.mjs` 的 `scanDir`，不改該檔
  - 任何一支讀取失敗就中止，不寫輸出目錄
  - 比對 sha256，`generated_at` 不參與
  - 可觀察完成狀態：一支 API 回 500 時輸出目錄沒有被寫入；兩輪相同輸入第二輪回報「沒變」；整份掃描命中時回傳失敗，且日誌文字不含命中的字串；一輪的請求數不超過 `N + 40`（測試數得到）；以 `seed/` 規模產出時，首頁讀的三個檔小於測試裡寫死的上限
  - _Requirements: 1.4, 1.5, 3.1, 3.2, 3.3, 3.4, 5.8_
  - _Boundary: 快照核心_
  - _偏離原計畫：design 8 節寫每筆任務一個詳情加「固定幾十支」，再加每筆任務的 containers，會到 2N。seed 規模（N=203）實測超過 N + 40。改成容器只讀開著的任務，預算（N + 40 減掉已用的）用完就不讀，跑中的先讀、其餘編號大的先讀；沒讀的展示版顯示「展示版不提供」。seed 實測 243 個請求，剛好 N + 40。_
- [x] 1.3 提供展示版前端可用的樣本快照
  - 新增一支測試工具腳本輸出 `seed/` 版快照到固定目錄，給第 3 塊建置與驗證用
  - 可觀察完成狀態：跑一行指令後該目錄有 `manifest.json` 與首頁用的三個檔
  - _Requirements: 5.5_
  - _Boundary: 快照核心_

- [x] 3. 展示版前端
- [x] 3.1 旗標、shim 與快照時間
  - `vite.config.ts` 加 `VITE_SHOWCASE` 輸出到 `dist/showcase` 與 `base`；新增 `flag.ts`、`shim.ts`、`SnapshotTime.tsx`、`Removed.tsx`；`main.tsx` 旗標時先裝 shim；`App.tsx` 頂端列放快照時間，旗標時不起輪詢計時器
  - `package.json` 加 `build:showcase`
  - 可觀察完成狀態：shim 對非 `GET` 丟錯且不發出請求；`GET` 找不到檔回 404 與 `Removed` 形狀，畫面顯示「展示版不提供」；不帶旗標的建置輸出不含 `shim`，既有測試全過
  - 驗證站證據：展示版頂端列每個畫面都看得到快照時間
  - _Requirements: 5.1, 5.3, 5.6, 5.7, 5.8_
  - _Boundary: 展示版前端_
  - _偏離原計畫：design 第 5 節寫 `base` 設為 repo 子路徑。實際用相對路徑 `./`：放在 Pages 的 repo 子路徑或本機任何目錄都找得到資產與快照，驗證站不用把預覽掛在固定子路徑。_
  - _偏離原計畫：快照時間放在 `TopBar.tsx`（每一頁同一條頂端），不在 `App.tsx`；`App.tsx` 沒改，不起計時器是在 `usePoll`、`useBellFeed`、`useGateWatch` 三個 hook 裡檢查旗標。快照時間存在 `snapshotTime.ts`，shim 與 `SnapshotTime.tsx` 都從那裡讀，這樣不帶旗標的建置不會把 shim 帶進來。_
  - _偏離原計畫：`main.tsx` 的動態載入直接寫 `import.meta.env.VITE_SHOWCASE === "1"`，不用 `SHOWCASE`，並在 `vite.config.ts` 用 `define` 把它內聯成字面值。跨模組的常數折不掉，shim 的 chunk 會留在一般建置裡。_
  - _偏離原計畫（退回一輪，併入 #1049）：預覽要看得到展示版，design 沒寫。改了三處。一，`.factory/contract.json` 的 `preview.up_command` 在 `npm run build` 後接 `npm run showcase:seed`、`npm run build:showcase`，再把 `.factory/tmp/showcase-seed/` 複製進 `dist/showcase/`（建置 `emptyOutDir` 會清掉輸出目錄，所以快照要建完才放），最後才起 seed server。二，server 在 seed 模式把 `dist/showcase` 掛在同一個位址的 `/showcase/` 底下（`createApp` 的 `showcaseRoot`，`/showcase` 轉到 `/showcase/`）；github 模式不送，生產行為不變。驗證站只連得到 `preview.address`，另開埠連不到，所以不另起一個靜態 server。三，`scenarios` 加一條「展示版」。_
- [x] 3.2 拿掉所有動作控制項
  - design 第 5 節列的元件在 `SHOWCASE` 為真時回傳 `null`：核准、退回、貼標籤、派工、重新整理、開任務、合併、審查按鈕
  - 可觀察完成狀態：以 `VITE_SHOWCASE=1` 渲染每一個列出的元件，斷言輸出為空；用 grep 式測試確認 `src/web/` 沒有第 5 節以外、直接發 `POST` 的元件漏掉旗標檢查
  - 驗證站證據：展示版四個畫面（產線地圖、站的抽屜、任務頁、動作紀錄頁）逐頁錄到沒有任何動作控制項
  - _Requirements: 5.2, 5.5_
  - _Boundary: 展示版前端_
  - _偏離原計畫：grep 式測試找出第 5 節沒列、但直接發 `POST` 的三處，一併加旗標：`SettingsContent.tsx`（設定存檔，展示版也沒有 `/api/settings`）、`MobileSpec.tsx`（手機規格頁的核准與退回，只拿掉「你的決定」那一段，文件全文照看）、`actions/common.tsx` 的 `useSend`。另外 `DispatchTrigger`、`DispatchView`、`DispatchDialog`、`NewTaskDialog`、`ReviewPanel` 也回傳 `null`。`MobileAnswer` 照第 5 節整頁回傳 `null`，所以展示版在手機寬度的 `#/m-answer` 是空白頁。_
- [x] 3.3 建置產物不含憑證與本機位址
  - 測試對 `dist/showcase` 跑 `check-secrets.mjs`，並掃 `127.0.0.1`、`localhost`、`/home/`
  - 可觀察完成狀態：樣本快照建出的 `dist/showcase` 掃描全過；塞一個 `ghp_` 字串時測試變紅
  - 驗證：沒有可操作的畫面（本項只有掃描測試）
  - _Requirements: 5.4_
  - _Boundary: 展示版前端_
  - _偏離原計畫：建置產物裡有一處 `localhost`，是相依套件（檔案網址轉路徑）的錯誤訊息文字 `"localhost" or empty`，不是位址。位址掃描只例外這一句；測試另外塞 `http://localhost:4870`、`127.0.0.1`、`/home/` 各一個，確認會變紅。測試用的樣本快照是測試自己寫的一份最小快照，不是 `showcase:seed` 的輸出（那個要先 `npm run build` 起 seed 控制台，`npm test` 在 build 之前跑）。_

- [x] 2. 發布與排程
- [x] 2.1 發布與頻率上限
  - 新增 `publish.mjs`、`run.mjs`：暫存目錄 `git init`，放快照與 `dist/showcase`，單一 commit，`git push --force` 到 `factory-console-snapshot` 的 `gh-pages`；推送用 `GIT_ASKPASS` 讀憑證檔，權杖不進命令列與 remote URL
  - 單一鎖；狀態檔 `~/.local/state/factory-console-snapshot/last.json`；一小時達 8 次就跳過；失敗只在本機日誌寫 `auth`、`network`、`rejected`、`other`，不更新狀態檔
  - `package.json` 加 `showcase:run`
  - 可觀察完成狀態：測試用假 remote，只推一個 commit 且只推到那一個 repo；假時鐘下一小時內第 9 次被跳過；上一輪還沒結束時這一輪被跳過；推送失敗後狀態檔不變；日誌與命令列不含權杖；掃描命中時 `publish` 沒被呼叫
  - _Requirements: 3.2, 3.4, 4.1, 4.2, 4.3, 4.5, 4.6_
  - _Boundary: 發布與排程_
- [x] 2.2 systemd timer 與權杖放置說明
  - 新增 `deploy/factory-console-snapshot.service`（`Type=oneshot`、`LoadCredential=`）與 `.timer`（`OnCalendar=*:0/15`、`Persistent=false`）；`deploy/README.md` 寫權杖放置與安裝
  - 可觀察完成狀態：`.timer` 與 `.service` 檔內容含上述設定；README 寫明權杖路徑 `~/.config/factory-console-snapshot/token`、權限 `600`，且 `factory-console` repo 裡沒有任何權杖檔
  - _偏離原計畫：既有測試 `scripts/auto-update/tech-spec.test.mjs` 規定 `deploy/README.md` 不含 token、secret、key=，與本項要寫權杖路徑 `~/.config/factory-console-snapshot/token` 衝突。選項：一，把權杖說明放到別的檔（不符合本項「README 寫明」）；二，測試排除「展示版快照」那一節，其餘照舊。選二。那一節只寫路徑與權限，沒有值。_
  - _Requirements: 1.2, 4.3, 4.4_
  - _Boundary: 發布與排程_
- 要有人補（不是完成狀態，實作站做不到）：廠主建公開 repo `factory-console-snapshot`、從 `gh-pages` 分支開 Pages、建只授權該 repo 且只有 Contents 寫入的 fine-grained 權杖並放到上述路徑。第 2 塊的 PR 內文寫明這件事沒做之前 timer 不要啟用。
- 要有人補：Requirement 4.7 已由廠主側在任務上對照過官方文件（2026-12-12）；實作不需再查。

## 跟別的規格重疊

實作前由 `push-spec.sh` 比對；有重疊的編號寫在這裡。
