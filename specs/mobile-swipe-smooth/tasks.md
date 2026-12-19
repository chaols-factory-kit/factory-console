# 實作任務 — mobile-swipe-smooth

- [x] 1. A. 拖動不重畫
- [x] 1.1 手勢位置不進 React，橫帶與藍線直接寫 DOM
  - _偏離原計畫：`Pager.test.tsx` 要「照舊通過」，但藍線量照規格搬到 `.m-tab-bar`、拖動中改成每幀才寫，所以它讀值的地方改了：選取器從 `.m-shell` 換成 `.m-tab-bar`，拖動中的幾條先等一幀再讀。斷言的數值不變。`mobile.css` 不用改：`.m-tab-bar` 本來就讀 `var(--m-swipe)`，值寫在它自己身上它就讀得到_
  - 先寫 `src/web/mobile/PagerDrag.test.tsx`，在現況上跑出紅，再改 code
  - `src/web/mobile/useSwipePager.ts`：新增 `onDrag` 選項，鎖橫之後每個動畫幀最多呼叫一次；回傳拿掉 `dragX`；`edge` 只在值變了才設；放手與取消時先用最後位置呼叫一次 `onDrag`，卸載時取消排隊的幀
  - `src/web/mobile/Pager.tsx`：橫帶 `transform` 改用 ref 寫入，不再放進 `style` prop；放手時先寫放手位置，再切到有 transition 的目標位置；`--m-swipe` 寫在 `.m-tab-bar` 自己身上，不寫 `.m-shell`
  - `src/web/mobile/mobile.css`：`.m-tab-bar` 讀自己身上的 `--m-swipe`；`data-dragging` 仍在 `.m-shell`
  - 不改 `swipe.ts`、`swipe.test.ts`、`App.tsx`、`ReadyRegistry.tsx`
  - 可觀察完成狀態：`PagerDrag.test.tsx` 看得到「鎖橫後送 200 次移動事件並推 60 幀：`renderTab` 呼叫次數增加 0、隔壁頁與目前頁 render 次數增加 0、`Pager` render 次數增加不超過 2，上限寫死在測試裡」「移動到 `dx = -120` 推一幀後橫帶 inline `transform` 含 `-120px`，連續移動後是最後一個位置」「放手那一刻橫帶 inline `transform` 是放手位置，之後才是目標位置，不經過起點」「拖動中 `.m-shell` 的 `style` 沒有 `--m-swipe`，`.m-tab-bar` 有」；`swipe.test.ts`、`Pager.test.tsx`、`PagerPreload.test.tsx` 照舊通過；`npm run build` 型別檢查過
  - 驗證站證據：手機尺寸加模擬觸控，錄五個分頁各拖一次、拖到一半放開彈回、過三分之一放手換頁；藍線跟著手指走；第一頁往右拖出細線；沒有橫向捲軸
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 3.1, 3.3, 4.1, 4.2, 4.3_
  - _Boundary: A. 拖動不重畫_

- [x] 2. B. 換頁不閃
- [x] 2.1 換頁那一幀就是靜止位置，換頁前後同一頁不重掛
  - _測試結果：換頁那一幀的測試在現況上是紅的（原因 3 成立）；不重掛、捲動與展開保留、隔壁讀取中三條在現況上是綠的（原因 4 不成立），所以目前窗格那一段不改_
  - 等 A 合併。先寫 `src/web/mobile/PagerSettle.test.tsx`，在現況上跑，看紅或綠；結果寫進 PR 內文
  - `src/web/mobile/Pager.tsx`：`settling` 改成帶出處分頁的物件，`from === tab` 才算數，判斷在 render 裡做；`useLayoutEffect` 只做清理
  - 測試證實隔壁頁與目前頁不同型（隔壁頁換成目前頁時重掛）時，才改成目前窗格有給 `renderTab` 就也走 `renderTab(tab)`；測試是綠的就不改這一段
  - 不改 `App.tsx`、`ReadyRegistry.tsx`
  - 可觀察完成狀態：`PagerSettle.test.tsx` 看得到「放手、推 200ms、網址換掉之後，隔壁頁的掛載計數元件 mount 仍是 1、unmount 是 0」「網址換掉的同一次 render，橫帶沒有 `data-settling`、位移是 −100%」「隔壁窗格內已展開的元件與 `scrollTop` 換頁後是同一個節點、值不變」「隔壁頁讀取中時換頁，目前窗格第一個畫面是讀取畫面，不是空的」；A 的測試與既有測試照舊通過；`npm run build` 型別檢查過
  - 驗證站證據：換頁前後逐幀截圖，看得出沒有白畫面、沒有先空再出現；五個分頁各換一次，含隔壁還在讀取中的那一頁
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.2, 3.3, 4.1, 4.2_
  - _Boundary: B. 換頁不閃_

## 跟別的規格重疊

這一份不新增跨規格共用的名字。B 與 A 都改 `Pager.tsx`，兩塊之間的順序（B 等 A）已掛在子任務的 blocked-by 上。沒有跟別的進行中規格重疊。
