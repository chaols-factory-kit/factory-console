# 實作任務 — nav-slide-indicator

- [x] 1. A. 桌面圓角底色滑動
- [x] 1.1 量位置的 hook
  - 新增 `src/web/nav/useSlideIndicator.ts`，回傳 `style`、`visible`、`instant`
  - 只在現在那一格、待決定筆數、容器或那一格的尺寸變了才量，不在每次 render 量
  - 可觀察完成狀態：單元測試用寫死的 `offset*` 假值，換 `current` 後 `--ind-x`、`--ind-y`、`--ind-w`、`--ind-h` 是新那一格的值；`current` 為 null 時 `visible` 為 false；從 null 回來、第一次量到、新位置 `offsetTop` 不同三種情況 `instant` 為 true，同一行內為 false；`MainNav` 用相同 props 連續重畫 50 次，量位置的次數不增加
  - _偏離原計畫：`--nav-slide-ms` 放在 `styles.css` 檔尾的 `:root`，不放第一個 `:root`，因為 contrast、state 兩支測試取檔裡第一個 `:root` 數變數。_
  - _Requirements: 1.1, 1.4, 1.5, 1.6, 1.7_
  - _Boundary: A. 桌面圓角底色滑動_
- [x] 1.2 標示元素與樣式
  - `MainNav` 畫 `aria-hidden` 的標示元素，容器量到之後掛 `data-slide="on"`
  - `styles.css`：標示的樣式、約 0.2 秒 transition（時間用共用變數 `--nav-slide-ms`）、淡入淡出、`data-instant` 只留淡入、reduced-motion 關掉 transition；量到之後現在那一格自己的底色與 hover 底色改成透明
  - 可觀察完成狀態：測試看得到標示元素是 `aria-hidden`、不是連結；換頁後只有現在那一格有 `aria-current="page"`，換頁當下就是新的；沒量到時沒有 `data-slide="on"`，現在那一格保留自己的底色 class；CSS 斷言 reduced-motion 底下 `transition` 為 `none`；現有 `NavBar.test.tsx`、`TopBar.test.tsx` 照樣通過
  - 驗證站證據：桌面錄「按相鄰一格、按隔很遠一格、連按兩格、點進任務頁再回來、窄到換行」，各錄一次減少動態效果
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 4.1, 4.4, 5.1, 5.2, 5.3, 5.4_
  - _Boundary: A. 桌面圓角底色滑動_

- [x] 2. B. 手機藍線滑動
- [x] 2.1 分頁列的藍線元素
  - `MobileShell` 在分頁列加 `aria-hidden` 的藍線元素，把現在那一格對到 0–4 寫進 `--m-idx`；`current` 為 null 時 `--m-idx` 保持最後一格，藍線淡出；從 null 回來那一次加 `data-instant`
  - `mobile.css`：藍線絕對定位、寬度是分頁列的五分之一、貼著上緣、約 0.2 秒 transition（沿用 `--nav-slide-ms`）、reduced-motion 關掉；`aria-current` 那一格不再自己畫上緣藍線
  - 可觀察完成狀態：測試看得到點任一格後 `--m-idx` 等於那一格，隔幾格都一樣；`current` 為 null 時藍線 `opacity` 為 0 且 `--m-idx` 不變；CSS 斷言藍線不佔 grid 格、寬度是五分之一、reduced-motion 底下 `transition` 為 `none`；換頁後只有現在那一格有 `aria-current="page"`；筆數標出現或消失時藍線寬度與位置不變；現有 `MobileShell.test.tsx` 照樣通過
  - 驗證站證據：手機視窗 390×844 錄「按分頁列相鄰一格、隔很遠一格、連按兩格、點進任務頁再回來」，再錄一次減少動態效果
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 4.2, 4.4, 5.1, 5.2, 5.3, 5.4_
  - _Boundary: B. 手機藍線滑動_

- [x] 3. C. 藍線跟著手指
- [x] 3.1 Pager 把拖動量交給分頁列
  - `Pager` 用 `useLayoutEffect` 對最近的 `.m-shell` 寫 `--m-swipe`（拖動中 = `-dragX / 一頁寬`，放手換頁 = ±1，其餘 = 0）與 `data-dragging`；`mobile.css` 讓拖動中的藍線不套 transition
  - 不改 `swipe.ts`、`useSwipePager.ts` 的任何判斷
  - _偏離原計畫：拖動量用 `translate` 疊在藍線原本的 `transform` 上，不改 `transform` 的算式，因為 `MobileShell.test.tsx` 的現有斷言鎖住那個算式。_
  - 可觀察完成狀態：測試模擬 pointer 拖動，`--m-swipe` 隨拖動量變、`data-dragging` 為 true；放手換頁後先是 ±1 再在網址換掉後歸 0；放手彈回歸 0；第一頁往右拖或最後一頁往左拖，`--m-swipe` 的絕對值不超過 24px 對應的格數；減少動態效果時拖動仍會變、放手後 transition 為 `none`；拖動 200 次移動事件，`fetch` 為 0，`setProperty` 最多 200 次（寫死在測試裡）；現有 `swipe.test.ts`、`Pager.test.tsx` 照樣通過，沒有改手勢判斷
  - 驗證站證據：手機視窗 390×844 用觸控模擬錄「慢拖看到藍線跟著走、拖過三分之一換頁、拖不夠彈回、第一頁往右拖盡頭」，再錄一次減少動態效果
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.3, 5.5, 5.6, 5.7_
  - _Boundary: C. 藍線跟著手指_
