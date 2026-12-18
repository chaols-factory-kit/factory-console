# 實作任務 — live-data-age

- [x] 1. 名詞
- [x] 1.1 `CONTEXT.md` 加「即時資料」
  - 在「這個產品」一節、「重讀」附近加一條「即時資料」
  - 定義：控制台定時從 GitHub 讀到的整份工廠狀態，包括每一筆任務在哪一站、帶什麼標籤、PR 與證據
  - 寫明產線、任務頁、用量三頁共用同一份，每 10 秒重讀一次
  - `_避免_`：總資料、現況、快照；並註明「快照」已經用在展示版
  - 可觀察完成狀態：`CONTEXT.md` 的「這個產品」一節有「即時資料」一條，內文含上述定義、每 10 秒、`_避免_` 的三個詞與展示版的註明；「工廠運作」那一節一個字沒動；測試讀 `CONTEXT.md` 斷言這幾項
  - _Requirements: 3.1, 3.2, 3.3, 3.4_
  - _Boundary: 名詞_

- [x] 2. 顯示格
- [x] 2.1 時間文字函式
  - 新增 `src/web/poll/liveAge.ts` 的 `liveAgeText(now, lastOk)`
  - 小於 60 秒寫「N 秒前更新」，60 秒到不滿 1 小時「N 分前更新」，1 小時以上「N 時前更新」
  - 時間讀不懂回 `null`；`lastOk` 比 `now` 晚當 0 秒
  - 可觀察完成狀態：`liveAge.test.ts` 通過，涵蓋 0、59、60、3599、3600 秒、`lastOk` 晚於 `now`、讀不懂回 `null`
  - _Requirements: 2.1, 2.2_
  - _Boundary: 顯示格_
- [x] 2.2 Context 與頂端那一格
  - 新增 `LiveAgeContext.tsx`（`show`、`now`、`lastOk`、`reading`、`stale`；沒有 Provider 時 `show` 是 false）
  - 新增 `LiveAgeCell.tsx`：依序判斷不畫、警告、更新中、平常；警告沿用 `staleMain`；數字用等寬數字；只在狀態變時才設 `aria-live`
  - `TopBar.tsx` 在鈴鐺前面放 `LiveAgeCell`
  - 加這一格的樣式，深色與淺色都有
  - 可觀察完成狀態：`LiveAgeCell.test.tsx` 通過。平常寫「N 秒前更新」且時間推進後文字跟著變；`reading` 寫「更新中…」且有讀取圖示；`stale` 不為空時是警告、文字含「畫面停在 HH:MM，不是最新」，且 `stale` 與 `reading` 同時為真時仍是警告；`show` 為 false 時整格不在 DOM；數字的元素帶等寬數字的 class；沒有 Provider 的既有 TopBar 測試不用改就過
  - _Requirements: 1.1, 1.3, 2.3, 2.4, 2.5, 2.6, 2.8, 2.10_
  - _Boundary: 顯示格_
- [x] 2.3 App 接線與請求預算
  - `App.tsx` 用 `useMemo` 組 context 值，`show` 是 `polling && !SHOWCASE && !isMobile`；`lastOk` 取 `poll.lastOk`，`now` 取 `clockNow`；包上 `LiveAgeProvider`
  - 不改 `usePoll`、不改重讀頻率、原本的失敗橫幅不動
  - 加一條請求預算測試：用假時鐘跑一分鐘，數 `fetch` 次數，有沒有這一格次數都一樣，上限寫死
  - 可觀察完成狀態：測試顯示產線、任務頁、用量三頁頂端有這一格，設定等其他頁、展示版、手機版沒有；失敗時頂端是警告且原本橫幅仍在，下一次重讀成功後兩者一起消失；還沒有重讀成功時用打開頁面的時間算秒數；請求預算測試在 `commands.test` 裡、超過上限就紅；`git diff` 裡 `src/web/poll/usePoll.ts` 沒有變動
  - 驗證站證據：預覽裡錄到產線頁頂端的這一格，秒數在走、重讀時出現「更新中…」、用 `seed-fail` 造失敗時變警告；切到設定頁這一格消失
  - _Requirements: 1.2, 1.4, 1.5, 2.7, 2.9_
  - _Boundary: 顯示格_
  - _偏離原計畫：請求預算測試沒有「有這一格／沒有這一格」兩次對照（App 沒有開關可關），改成一分鐘內總請求數寫死上限 22（量到的值），重讀上限 7。窄視窗收成只剩圖示與數字沒有做，方案檔本來也沒有畫窄版。_
  - _偏離原計畫：展示版與手機版的「不畫」只由 `show` 的條件把關，沒有各自的 App 測試。_

## 跟別的規格重疊

`push-spec.sh` 沒有印出重疊的規格。`TopBar.tsx` 與 `App.tsx` 只加一行與一個 Provider，沒有跟別的規格加同一個東西，不用等。
