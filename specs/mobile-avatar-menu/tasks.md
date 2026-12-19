# 實作任務 — mobile-avatar-menu

- [x] 1. 手機頭像與選單
- [x] 1.1 新增 `MobileAvatar` 元件
  - 新增 `src/web/mobile/MobileAvatar.tsx`：頭像按鈕，點了開蓋滿畫面的選單，內容照 design 6.1
  - 選單開著掛 `useBackCloses(true, close, true)`，右上叉叉，Escape 也關
  - 選單開關回報 `useUsageMenuContext().onOpenChange`，關閉與卸載都回報 false
  - 重新整理只呼叫 `window.location.reload()`，不送任何請求
  - 可觀察完成狀態：`MobileAvatar.test.tsx` 看得到：資料沒到或 repo 是空字串時是停用按鈕、點了不開；有資料時點了出現 `role="dialog"`，裡面有名稱、帳號、在 GitHub 開的連結、即時用量、版本；沒憑證時有「GitHub 未登入」與紅點，有憑證而有新版本時有新版本點與「重新整理」，兩者都有時只畫紅點；回上一頁後 dialog 消失且 `history.state` 回到原樣；按叉叉後 dialog 消失且 `history.length` 沒有比開之前多；重新整理的測試沒有任何 fetch；長名稱的元素有 `title` 全文
  - _Requirements: 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.10_
  - _Boundary: 手機頭像與選單_
- [x] 1.2 頂端接上頭像與樣式
  - `src/web/mobile/MobileShell.tsx` 的 `<header>` 裡，`<Bell>` 後面放 `<MobileAvatar info={info} />`
  - `src/web/mobile/mobile.css` 加頭像按鈕與選單的樣式：按鈕 44px × 44px；選單固定蓋滿畫面，層級高過頂端與底部分頁列；長文單行截斷
  - 可觀察完成狀態：`MobileShell.test.tsx` 看得到頭像在鈴鐺之後；沒給 `info` 時是停用灰圓；`mobile.css` 內頭像按鈕的寬與高都是 44px，選單是 `position: fixed` 且四邊為 0
  - _Requirements: 1.1, 1.5, 2.3_
  - _Boundary: 手機頭像與選單_
- [x] 1.3 用量只在選單開著時讀的測試
  - 在 `src/web/mobile/MobileUsageBudget.test.tsx` 加：沒開選單，停在任何手機頁 60 秒內用量請求 0 次（「更多」頁除外，第 2 塊才改）；開選單後立刻 1 次、60 秒內不超過 7 次；關選單後 60 秒內不再增加，進行中的讀取被 abort
  - 可觀察完成狀態：上述三個測試都在 `commands.test` 裡跑，超過上限就紅
  - _Requirements: 2.9_
  - _Boundary: 手機頭像與選單_

- [x] 2. 「更多」頁搬家
- [x] 2.1 「更多」頁拿掉三項
  - `src/web/mobile/MobileMore.tsx` 拿掉即時用量、版本、新版本與重新整理、`onReload`、已用不到的 import 與 context
  - `src/web/mobile/mobile.test.tsx` 與其他用到 `MobileMore` 的測試跟著改
  - 可觀察完成狀態：測試看得到「更多」頁沒有「即時用量」、「版本」、「新版本」、「重新整理」，仍有「新任務」、「跑派工」、「前情知識」、「亮暗切換」、「電腦版」；`MobileMore.tsx` 不再 import `MobileUsageSection`、`useUsageMenuContext`、`useVersionContext`
  - _Requirements: 3.1, 3.2, 3.3_
  - _Boundary: 「更多」頁搬家_
- [x] 2.2 用量讀取條件只剩選單開著
  - `src/web/App.tsx` 的 `useUsage(menuOpen || (isMobile && rawRoute.page === "m-more"))` 改成 `useUsage(menuOpen)`
  - `src/web/mobile/MobileUsageBudget.test.tsx` 把「停在更多頁才讀」那幾個測試改成「停在更多頁不讀」
  - 可觀察完成狀態：測試看得到停在 `#/m/more` 而沒開選單時 60 秒內用量請求 0 次；開了選單照第 1 塊的預算
  - _Requirements: 2.9, 3.2_
  - _Boundary: 「更多」頁搬家_
- 驗證站證據：手機寬度下點頭像開出蓋滿畫面的選單、回上一頁關掉；「更多」頁沒有重複的三項

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2057 | 不是，只是改同一個檔案（`mobile.css`） | 不用等 |
| #2062 | 不是，只是改同一個檔案（`MobileShell.tsx`、`mobile.css`、`App.tsx`、`mobile.test.tsx`），加在不同的行 | 不用等。廠主已說不等它 |
