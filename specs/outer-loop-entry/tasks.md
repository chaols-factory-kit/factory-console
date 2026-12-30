# 實作任務 — outer-loop-entry

順序：1 → 2 → 3。介面、判斷表與檔案清單見 `design.md`。畫面照原稿 `docs/design/outer-loop-entry/`，效力是必須遵循。先讀它的 `README.md`。

- [x] 1. 外迴圈狀況
  - _Depends: none_
- [x] 1.1 從畫面資料算出 icon 的狀況
  - `src/shared/outer-loop.ts` 加型別 `OuterStatus` 與純函式 `outerStatus`，照 `design.md` 第 6 節 A 的判斷表
  - 說明字照 `requirements.md` Requirement 4 底下那張表
  - 可觀察完成狀態：`outerStatus` 的表格測試通過。每一種 `phase` 各一列，另有：建議等廠主決定 2 個時角標是 `2`；`deciding` 而沒有等決定的建議是藍色；`different` 與 `blocked` 選完與沒選完各一列；失敗的站名認不得時說明字寫「—」；`never` 的 `ran` 是 `false`，其他是 `true`
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.9, 3.10, 5.3_
  - _Boundary: 外迴圈狀況_
- [x] 1.2 讀狀況的共用程式
  - 新增 `src/server/outer/status.ts`：`createOuterStatus` 與 `outerViewOf`，照 `design.md` 第 6 節 A
  - `src/server/routes/outer.ts` 改用同一支 `outerViewOf`，回應不變
  - 狀態檔照舊走 `src/server/outer/state.ts` 讀
  - 可觀察完成狀態：測試看得到：同一時間兩次 `shared.listOpenTasks()` 只讀一次；1 秒內再叫回複本，超過就重讀；讀失敗不記住；清單丟例外與狀態檔壞掉時 `status()` 各回 `{ ok: false }`，不丟例外；剛啟動、清單裡還沒有的那一筆算得到灰色。`/api/outer-loop` 既有的測試不改而通過
  - _Requirements: 3.8, 3.10, 3.12, 3.13_
  - _Boundary: 外迴圈狀況_
- [x] 1.3 通知那一支帶上狀況
  - `src/shared/notify-watch.ts` 加選填欄位 `outer` 與型別 `OuterOnlyResponse`
  - `src/server/routes/notify-watch.ts`：回應帶 `outer`，認 `?only=outer`。背景重讀任務改用 `shared`，跟 `status()` 同時發
  - `src/server/app.ts`：`createStartedOuter` 提前建，傳給通知那一支與外迴圈路由
  - `src/server/routes/notify-watch.test.ts`：「`/api/poll` 讀完，10 秒內打 `/api/notify-watch` 沒有新增讀取」改成只有 `listOpenTasks` 可以多 1 次，PR、時間線、規格照舊 0 次
  - `docs/tech-spec.md` 的「工廠外迴圈」那一節加一列
  - 可觀察完成狀態：路由測試看得到：回應帶 `outer`；狀態檔改了，下一次回應就變；`?only=outer` 只回 `{ now, outer }`；任務讀取失敗照舊 502，沒有讀取來源照舊 404。請求預算測試：60 秒、3 個分頁每 10 秒同時各打一次，`listOpenTasks` 不超過 8 次；3 個分頁錯開打，不超過 19 次
  - _Requirements: 3.12, 3.13_
  - _Boundary: 外迴圈狀況_

- [ ] 2. 頁首 icon
  - _Depends: 1_
- [ ] 2.1 前端讀到狀況
  - 新增 `src/web/outer/OuterStatusContext.tsx`：`useOuterStatus` 與 context，照 `design.md` 第 6 節 B
  - `src/web/notify/useGateWatch.ts` 把每次讀到的 `outer` 或「讀不到」交出去
  - `src/web/App.tsx` 建 `useOuterStatus`、包 context、接到 `useGateWatch`
  - `src/web/outer/useOuterStart.ts` 與 `useOuterSend.ts` 送出成功後叫 `refresh`
  - 可觀察完成狀態：測試看得到：還沒讀到是 `null`；開頁讀一次 `?only=outer`，之後跟著通知那一支每 10 秒套用；HTTP 錯誤、連不上、讀不懂各變成 `{ ok: false }`，下一次讀到就恢復；回應沒有 `outer` 不動；比較早開始的讀取晚回來不蓋新的；啟動與決定送出成功各馬上讀一次；展示版不讀。首頁以外的頁 60 秒內 `/api/notify-watch` 不超過 7 次，`/api/outer-loop` 0 次
  - _Requirements: 3.6, 3.8, 3.11, 3.12, 3.13, 3.14_
  - _Boundary: 頁首 icon_
- [ ] 2.2 畫出 icon
  - 新增 `src/web/outer/OuterBadge.tsx`、`OuterBadge.module.css` 與 `src/web/icons/InfinityMark.tsx`
  - `src/web/nav/TopBar.tsx` 與 `src/web/mobile/MobileShell.tsx`：放在更新時間與鈴鐺之間
  - 寬 1100 到 1200 右邊那一組放不下一行，就把那一段寬度的間距收窄
  - `.factory/contract.json` 的 `allowance` 加 `[data-outer-badge][data-tone="station"]`，`allowance_why` 一起改
  - 可觀察完成狀態：元件測試看得到：每一種狀況的 `data-tone`、角標、`aria-label`（就是說明字）與連結（電腦 `#/outer-loop`，手機 `#/m/outer-loop`）；讀不到是紅色「!」、說明字「讀不到外迴圈的狀態」；沒有 `badge` 時什麼都不畫，空格子也沒有；電腦版有浮出的說明，手機版沒有。樣式檔裡顏色只用 `--chip-*`、圓是 36px、手機可按範圍 44px、有 `prefers-reduced-motion: reduce` 停掉跑動的規則
  - 驗證站證據：電腦與寬 390 手機，灰色（情境「外迴圈頁：各種狀態」`?seed-outer=waiting`）、藍色而且線在跑動（`running`，要錄影）、紫色加數字（`decide`）、紫色加「!」（`different`、`blocked`）、紅色失敗（`failed`）、紅色讀不到（`unreadable`）。跟原稿並排
  - 驗證站證據：不顯示 icon：同一個情境的 `done`、`nothing`、`closed`，以及不帶 `seed-outer`
  - 驗證站證據：在首頁、已完成頁與手機「更多」各看一次 icon 在更新時間與鈴鐺之間；按下去到外迴圈頁，電腦與手機各一次（情境「外迴圈頁：各種狀態」`?seed-outer=decide`）
  - 驗證站證據：電腦版滑鼠停上去、用鍵盤選到，各看得到說明字（`?seed-outer=decide`）
  - 驗證站證據：亮色與暗色各看一次（`?seed-outer=failed`、`running`）；系統設定成減少動態時線不跑動、仍是藍色（`?seed-outer=running`）
  - 驗證站證據：寬 1280 與 1100，有 icon（`?seed-outer=decide`）與沒有 icon（不帶參數）的導覽左右位置一樣，頂端的高度也看一次；寬 390 有 icon 時不左右捲動
  - 驗證站證據：預覽的版本如果已經有固定在最上面的頁首（#3465），往下捲之後 icon 還在、按得到（`?seed-outer=decide`）；還沒有就寫明沒有
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.14, 4.1, 4.2, 4.3, 4.4, 7.1, 7.2, 7.3, 7.4, 7.5_
  - _Boundary: 頁首 icon_

- [ ] 3. 入口與路徑
  - _Depends: 2_
- [ ] 3.1 入口、路徑與亮哪一格
  - `src/web/nav/NavBar.tsx` 的「外迴圈」指到 `#/outer-loop-log`；`src/web/mobile/MobileMore.tsx` 指到 `#/m/outer-loop-log`。名字不改
  - `src/web/nav/navModel.ts`：電腦版三頁的路徑照 `design.md` 第 6 節 C
  - `src/web/factorylog/FactoryLogPage.tsx`、`src/web/outer/OuterLoopPage.tsx`、`src/web/scaffold/ScaffoldDiffPage.tsx`：手機路徑
  - `src/web/mobile/MobileShell.tsx` 的 `tabOf`：`m-factory-log` 與 `m-scaffold-diff` 改亮「更多」
  - 既有測試裡寫舊入口、舊路徑、舊亮格的斷言一起改
  - 可觀察完成狀態：測試看得到：兩個入口的網址；電腦紀錄頁沒有路徑；外迴圈頁是「產線 / 外迴圈紀錄 / 最近一次」、差異頁是「產線 / 外迴圈紀錄 / 與腳手架差異」，中段連到紀錄頁；手機紀錄頁是「產線 / 外迴圈紀錄」；三頁在電腦版只亮「外迴圈」、手機版只亮「更多」；啟動送出成功照舊打開外迴圈頁
  - 驗證站證據：電腦按導覽的「外迴圈」、寬 390 手機按「更多」→「外迴圈」，都到紀錄頁，看路徑與亮哪一格（情境「外迴圈紀錄：預設」）
  - 驗證站證據：外迴圈頁的路徑，按「外迴圈紀錄」回紀錄頁，電腦與手機各一次（情境「外迴圈頁：各種狀態」`?seed-outer=running`）
  - 驗證站證據：「與腳手架差異」頁的路徑與亮哪一格，電腦與手機各一次（情境「腳手架差異：有新版」）
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 6.1, 6.2, 6.3, 6.4, 6.5_
  - _Boundary: 入口與路徑_
- [ ] 3.2 「看最近一次外迴圈」
  - `src/web/factorylog/FactoryLogPage.tsx` 與 `FactoryLogPage.module.css`：標題下的說明下面、腳手架入口前面放「看最近一次外迴圈 ›」
  - 顯不顯示照 `useOuterStatus` 的 `status`：`null` 不畫；`ok: false` 照畫；`ok: true` 看 `ran`
  - 可觀察完成狀態：測試看得到：上面四種情況各一個；電腦連到 `#/outer-loop`、手機連到 `#/m/outer-loop`；位置在腳手架入口前面；樣式檔裡手機的可按高度至少 44px
  - 驗證站證據：有這一行，按下去到外迴圈頁，電腦與寬 390 手機各一次（情境「外迴圈頁：各種狀態」`?seed-outer=running`）
  - 驗證站證據：讀不到時這一行照樣在（`?seed-outer=unreadable`）
  - 驗證站證據：從來沒跑過時沒有這一行（情境「外迴圈紀錄：預設」，不帶 `seed-outer`）
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_
  - _Boundary: 入口與路徑_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案。它加預覽的啟動指令與情境，這一份加 `allowance` 一條 | 不用等 |
| #3435 | 不是，只是改同一個檔案。它加任務的欄位與已完成頁，這一份加外迴圈狀況 | 不用等 |
