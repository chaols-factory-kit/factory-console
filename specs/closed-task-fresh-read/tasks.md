# 實作任務 — closed-task-fresh-read

- [x] 1. A 讀取層
- [x] 1.1 快取層加 fresh 讀法、退回舊資料通知與 `updated_at` 條件
  - _偏離原計畫：「沒有 `updated_at` 就算變了」讓既有三份測試（`cached.test.ts`、`routes.relations.test.ts`、`relations-budget.test.ts`）的假任務沒帶 `updated_at`，一般讀不再命中快取，(i) 的「現有測試全綠」做不到。改成只在那幾份測試的假任務補 `updated_at`（1970 年，不晚於假時鐘），斷言與快取行為都沒動。_
  - `src/server/source/types.ts`：`ReadSource.getTimeline`、`getRelations` 加選填第二個參數 `opts`（`fresh`、`onStale`）
  - `src/server/source/cached.ts`：照 design 6.1 那張表實作；記一份 `updatedAt` map（來自 `listTasks`、`getTask`）；「變了」＝沒有 `updated_at`、讀不懂、或晚於那一筆快取的 `at`
  - 同一筆、同一種有 fresh 讀取在飛時，後來的 fresh 共用那一次
  - **不拿掉** `refreshTask`、`forced*`、`cachedAt`（B 才拿）
  - `src/server/source/cached.test.ts` 加測試，請求預算那一條上限寫死
  - 可觀察完成狀態：測試看得到：(a) fresh 成功後，一般讀回的是新內容；(b) fresh 失敗而有快取，`onStale` 收到快取的 `at` 轉成的 ISO 時間、快取內容沒變、沒有丟例外；(c) fresh 失敗而沒有快取，丟出原錯誤，而且之後那一筆沒有快取；(d) 一般讀、`updated_at` 沒晚於 `at`，`inner` 呼叫次數是 0；晚於 `at` 或缺值或讀不懂，`inner` 被呼叫一次；(e) 一般讀命中快取時 `onStale` 一次都沒被叫；(f) 兩個同時的 fresh 讀同一筆，`inner` 只被呼叫一次；(g) fresh 讀 n 時，`inner` 對別的編號呼叫次數是 0；(h) 假時鐘走 60 秒、每 30 秒對沒變的關掉的任務一般讀一次，`inner` 呼叫次數是 0；(i) 現有的 `cached.test.ts` 全綠（`refreshTask`、`cachedAt` 行為沒變）
  - 驗證：沒有可操作的畫面
  - _Requirements: 1.1, 1.3, 1.4, 2.1, 2.3, 2.4, 3.1, 3.3, 3.4_
  - _Boundary: A 讀取層_

- [x] 2. B 路由
- [x] 2.1 任務頁讀線上、`fresh=1`、拿掉 refresh 路由
  - _偏離原計畫：刪掉 `refresh.test.ts` 時，裡面與 refresh 無關的 `cached_at`（seed-cache、github 模式沒有、`contract.json` 登記）三條測試照舊保留，搬到新檔 `src/server/routes/cached-at.test.ts`。`CacheControl` 拿掉兩個方法後沒有成員，整個介面刪掉，`main.ts` 的 `buildReader` 只回 `reader`。_
  - 前置：動手前查一次 `src/` 與 `.factory/`，除了 `CacheNote.tsx` 與 `refresh.test.ts` 還有沒有別處呼叫 `/api/tasks/:number/refresh`。有就停下來回報，不自己改那個地方（Requirement 4 第 3 條）
  - `src/server/routes/task-load.ts`：時間線與關係用 `{ fresh: true, onStale }`，兩個 `onStale` 取較早的時間，有值才在 task 事件的 `cached_at` 帶上；預覽 `seed-cache` 照舊
  - `src/server/routes/read.ts`：`/api/relations` 加 `fresh=1`：一個編號用 fresh、兩個以上回 400 `fresh 只收一個編號`；`LineContext` 拿掉 `cachedAt`，`toTask` 不再自己帶 `cached_at`
  - `src/server/poll/light-read.ts`、`src/server/main.ts`：不再用 `cachedAt`
  - 刪 `src/server/routes/refresh.ts`、`src/server/routes/refresh.test.ts`；`src/server/app.ts` 不再註冊它、不再傳 `cache` 給它
  - `src/server/source/types.ts`、`src/server/source/cached.ts`：拿掉 `refreshTask`、`forcedTimeline`、`forcedRelations`、`forcedPulls`、`cachedAt`、`cachedAtMap`；`forcedTree` 留著
  - 改 `task-load.test.ts`、`routes.relations.test.ts`、`wiring.test.ts`、`cached.test.ts`
  - 可觀察完成狀態：測試看得到：(a) `/api/tasks/<n>/load` 讀關掉的任務，成功時 task 事件沒有 `cached_at` 這個鍵；(b) 假讀取來源讓時間線與關係都失敗而有快取，task 事件的 `cached_at` 是兩個時間裡較早的那一個；(c) 沒有快取時送出 `fail` 事件與原文，且沒有 task 事件；(d) 該次請求，假讀取來源對別的編號的時間線與關係呼叫次數是 0；(e) `GET /api/relations?numbers=1&fresh=1` 走 fresh，`numbers=1,2&fresh=1` 回 400；沒帶 `fresh` 時走一般路徑；(f) `POST /api/tasks/1/refresh` 回 404；`src/` 裡搜不到 `registerRefreshRoutes`、`refreshTask`、`cachedAt`；(g) `/api/tasks` 與 `/api/tasks/<n>` 的回應沒有 `cached_at`；(h) seed 模式帶 `?seed-cache=<n>` 時 `/api/tasks/<n>/load` 的 task 事件有 `cached_at`，github 模式帶同一個參數沒有；(i) `tsc` 與全部測試綠
  - 驗證：沒有可操作的畫面
  - _Requirements: 1.1, 1.2, 1.4, 3.1, 3.2, 3.3, 4.2, 4.3, 5.1, 5.3_
  - _Boundary: B 路由_
  - 依賴：A

- [ ] 3. C 畫面
- [ ] 3.1 拿掉更新按鈕、只在讀失敗時寫提示、單筆任務頁帶 `fresh=1`
  - `src/web/detail/CacheNote.tsx`：拿掉按鈕、`fetch`、`onReloaded`；`task.cached_at` 有值才寫「GitHub 讀不到，這是 N 分鐘前的資料」，沒有值什麼都不畫；`minutesAgo` 留著
  - `src/web/task/TaskPage.tsx`：拿掉 `fresh` 狀態與 `onReloaded`
  - `src/web/mobile/MobileTaskHead.tsx`：同一句同一個條件；平常不寫
  - `src/web/relations/useRelations.ts`：`useClosedRelations` 在一個編號且 key 是 `task:<n>` 時請求帶 `&fresh=1`；已完成頁、規格頁不帶
  - `.factory/contract.json`：**任務內文寫明「改 `contract.json` 的 `preview.scenarios`」**。只改 `seed-cache` 那一條的 `how`，寫成任務頁顯示讀不到、退回舊資料的提示；`from` 不動
  - 改 `CacheNote.test.tsx`、`MobileTaskHead.test.tsx`、`useRelations.test.tsx`、`showcase/actions.test.tsx`
  - 可觀察完成狀態：元件與 hook 測試看得到：(a) 桌面任務頁在 `cached_at` 有值時出現含「GitHub 讀不到」與經過分鐘數的字，沒有值時畫面上沒有「分鐘前」；(b) 桌面與手機都沒有按鈕、元件沒有呼叫 `fetch`；(c) 手機與桌面同一組輸入顯示同一句；(d) 單筆任務頁（key `task:7`）的請求網址含 `fresh=1`，key 是 `done` 或 `spec:` 開頭時不含；(e) `contract.json` 是合法 JSON，`seed-cache` 那一條的 `from` 仍是 `specs/github-read-cache/`，守它的既有測試仍綠；(f) 現有 Component 測試全綠
  - 驗證站證據：預覽用 `?seed-cache=<編號>` 開關掉的任務頁（桌面與手機），錄到提示出現、沒有「更新」按鈕；再開沒帶參數的另一筆，錄到沒有「分鐘前」的字
  - _Requirements: 1.1, 3.1, 3.2, 3.5, 4.1_
  - _Boundary: C 畫面_
  - 依賴：B

- [x] 4. D 舊規格
- [x] 4.1 `github-read-cache` 的手動 refresh 那一條改掉
  - `specs/github-read-cache/requirements.md`：Requirement 3 的標題與條件改成「重新整理頁面就是 refresh」，並加一行「見 #2103」；Requirement 6 與「已定的事」裡提到按鈕或 refresh 入口的字照改；只改這一份檔案
  - `design.md`、`tasks.md` 不改，它們是上線當時的記錄
  - 可觀察完成狀態：`specs/github-read-cache/requirements.md` 裡沒有「重新讀取」按鈕或 `POST …/refresh` 的要求；Requirement 3 含「重新整理頁面」與「#2103」；其他 Requirement 的文字沒有被動到
  - 驗證：沒有可操作的畫面
  - _Requirements: 4.4_
  - _Boundary: D 舊規格_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案（`.factory/contract.json`）。它改 `preview.up_command` 與加一條新情境；這一份只改 `seed-cache` 那一條既有情境的 `how` | 不用等 |
