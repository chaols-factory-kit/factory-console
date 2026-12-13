# 實作任務 — poll-countdown-bar

- [ ] 1. 橫幅文字
- [ ] 1.1 `staleText` 改成「資料於 HH:MM 更新」
  - 改 `src/web/poll/UpdatedAt.tsx` 的 `staleText`，圖示與框線不動
  - 改 `UpdatedAt.test.tsx`、`App.poll.test.tsx` 裡舊文字的斷言
  - 可觀察完成狀態：`staleText("<ISO 時間>")` 回傳 `資料於 <HH:MM> 更新`；重讀失敗時 `StaleBanner` 的標題含這句與警告圖示；整個程式碼與測試裡找不到「讀不到，顯示的是」
  - _Requirements: 5.1, 5.2, 5.3_
  - _Boundary: 橫幅文字_

- [ ] 2. 倒數進度條
- [ ] 2.1 `PollBar` 元件與樣式
  - 新增 `src/web/poll/PollBar.tsx`：`PollBar({ status, intervalMs })`，輪次用 `status` 離開 `reading` 計數當 key，背景時暫停，展示版與 `off` 回 `null`
  - `src/web/styles.css` 加 `.poll-bar` 與填色動畫，顏色用主題變數；減少動態的規則放檔尾
  - 可觀察完成狀態：`PollBar` 在 `fresh` 時填色元素的 `animationDuration` 等於 `intervalMs`；`reading` 時沒有動畫而且是空的；`reading` → `fresh` 與 `reading` → `stale` 都換成新的元素；`off` 與展示版回 `null`；元素 `aria-hidden="true"` 而且沒有文字；`styles.css` 裡 `.poll-bar` 在 `prefers-reduced-motion: reduce` 是 `display: none`，而且那一條不是檔裡第一條 `prefers-reduced-motion`
  - 驗證站證據：首頁錄一輪倒數（滿 → 空 → 停住 → 回應後重新填滿），用預覽的 `seed-poll-ms` 縮短間隔
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 4.1, 1.3_
  - _Boundary: 倒數進度條_

- [ ] 2.2 `Shell` 在首頁畫它
  - `src/web/nav/TopBar.tsx` 的 `PollView` 加 `status: PollStatus`
  - `src/web/App.tsx` 傳給首頁 `Shell` 的 `poll` 加 `status: poll.status`
  - `src/web/Shell.tsx` 在首頁而且有 `poll` 時，`TopBar` 後面畫 `PollBar`
  - 可觀察完成狀態：首頁的 `Shell` 在 `header.top-bar` 後面有 `.poll-bar`；任務頁、決定頁、已完成頁、規格頁、用量頁的 `Shell` 沒有；`App.poll.test.tsx` 用假時鐘跑 3 輪，`/api/poll` 恰好被打 3 次，加進度條之前與之後一樣；`npm test`、`npm run build`、`npm run check:secrets`、`npm run seed:verify` 通過
  - _Requirements: 1.1, 1.2, 6.1, 6.2, 6.3, 6.4_
  - _Boundary: 倒數進度條_

## 跟別的規格重疊

（`push-spec.sh` 列出重疊時，在這裡逐筆處理。）
