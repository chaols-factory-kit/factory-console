# 實作任務 — mobile-home-parity

- [x] 1. A. 手機重讀
- [x] 1.1 手機的待決定頁與產線頁啟動重讀
  - `App.tsx`：手機且 `rawRoute.page` 是 `m-home` 或 `m-line` 時，`usePoll` 的 `active` 為真；`useClock` 的 `polling` 與額度的 `active` 也跟著
  - 兩頁的 `tasks` 用 `pageTasks`，`now` 用 `clockNow`；底部「待決定」筆數用 `waitingCards(pageTasks).length`
  - 其他手機頁維持 `ready.tasks`，不接重讀
  - 可觀察完成狀態：測試停在 `m-home`、`m-line` 時每 10 秒打一次 `/api/poll`；停在 `m-done`、`m-answer`、`m-spec`、`m-specs`、`m-more` 時一次都不打；離開那兩頁後不再打；重讀成功後清單與底部筆數換成新的；重讀失敗後清單與筆數維持上一次
  - 可觀察完成狀態：請求預算測試，手機停在產線頁、假計時器走 60 秒，`/api/poll` 不超過 7 次，`/api/quota` 不超過 7 次，超過就紅
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: A. 手機重讀_

- [ ] 2. B. 手機橫幅
- [ ] 2.1 新增 MobileBanners 並放進兩頁
  - 新增 `MobileBanners.tsx`，照 `Home.tsx` 的順序畫 `CredentialBanner`、`QuotaBanner`、`LoadGapBanner`、`RetryBar`、`StaleBanner`
  - `MobileHome` 與 `MobileLine` 頂端放它；`MobileLine` 原本單獨的 `RetryBar` 移進來，同一頁只有一條
  - `App.tsx` 把額度、`stale`、`gaps`、`intervalMs`、`version`、`info` 傳下去
  - `mobile.css`：橫幅折行、不出橫向捲軸，按鈕 `min-height: 44px`
  - 可觀察完成狀態：同一組輸入餵 `Home` 與 `MobileBanners`，出現的橫幅文字與等級順序相同；重讀失敗後出現「畫面是上一次的結果」橫幅，下一次成功後消失；待決定頁在關聯讀取失敗時出現重試橫幅；產線頁只出現一條關聯橫幅；長文字的橫幅在手機寬度沒有橫向捲軸
  - 驗證站證據：手機寬度錄產線頁與待決定頁，各出現至少一條橫幅
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_
  - _Boundary: B. 手機橫幅_

- [ ] 3. C. 手機現況卡
- [ ] 3.1 新增 MobileStatusCards 並放在產線頁最上面
  - 新增 `MobileStatusCards.tsx`，呼叫 `computeCards`，只畫標題與數字，排成 2×2，不是連結也沒有點擊處理
  - `MobileLine` 在橫幅之後、產線圖之前放它；`MobileHome` 不放
  - `mobile.css`：兩欄兩列，每張 `min-height: 44px`
  - 可觀察完成狀態：測試看到四張依序是待決定、重大與重要、進行中、待派工與等待中；同一份 `tasks` 下數字等於 `StatusRow` 的；某張 `failed` 時寫「讀取失敗」、不寫 0；某張 0 筆時寫 0；卡片裡沒有 `<a>` 與 `<button>`；四位數與長標題不撐破版面；待決定頁沒有它
  - 驗證站證據：手機寬度錄產線頁，最上面是 2×2 四個數字
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_
  - _Boundary: C. 手機現況卡_

- [x] 4. D. 手機頁內提示
- [x] 4.1 手機頂端下面畫新關卡提示
  - `GateTip` 加 `hideDesktopAllow` 旗標，為真就不畫 `gate-tip-foot`
  - `MobileShell` 收 `toast`，在 `m-header` 與 `m-main` 之間畫 `GateTip`，傳 `hideDesktopAllow`；`App.tsx` 把 `watch.toast` 傳下去
  - `mobile.css`：叉與「還有 N 筆」`min-height: 44px`，標題折行
  - 可觀察完成狀態：測試在每一個 `m-*` 頁都畫得出提示；提示裡沒有「允許桌面通知」與「瀏覽器已拒絕桌面通知」；按叉後提示收起、任務不變、鈴鐺紅點照舊；電腦版的 `GateTip` 測試照舊全過
  - 驗證站證據：手機寬度錄有新關卡到的畫面，頂端下面出現提示
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_
  - _Boundary: D. 手機頁內提示_

## 跟別的規格重疊

`push-spec.sh` 沒有印出重疊的規格。塊之間的順序（A → B → C，A → D）見 `design.md` 第 3 節，開子任務時照它掛 blocked-by。
