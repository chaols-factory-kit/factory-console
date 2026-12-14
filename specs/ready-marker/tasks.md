# 實作任務 — ready-marker

- [x] 1. 標記登記處與外殼
- [x] 1.1 登記處與兩個外殼放屬性
  - 新增 `src/web/ready/ReadyRegistry.tsx`：提供者（`routeKey` 變就重設）、`useReadyWhen`、`useReadyNow`、`useIsReady`、閂鎖
  - `src/web/Shell.tsx` 與 `src/web/mobile/MobileShell.tsx` 的 `main` 讀登記處，放 `data-ready="true"`，沒有時整個屬性不存在
  - `src/web/App.tsx` 掛提供者，`routeKey` 用路由的 page 加編號或名字
  - 可觀察完成狀態：登記處單元測試綠，涵蓋：沒登記不放；一項未完成不放；全部完成放；完成後某項變未完成仍放；`routeKey` 變了清掉；沒有登記時的 `main` 沒有 `data-ready` 屬性。兩個外殼的測試各驗一次。`npm test` 綠，預覽沒有任何看得見的變化
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 2.4, 3.1_
  - _Boundary: 標記登記處與外殼_

- [x] 2. 各頁登記讀取
- [x] 2.1 逐頁登記，最後填選擇器
  - 依 design 6.3 那張表，每一頁登記它「進來要讀的」：首頁與手機首頁、任務頁、決定頁、已完成頁（含手機）、規格列表與規格頁（含手機）、用量頁四區、前情知識（含手機）、手機更多、手機回答、手機產線
  - `src/web/relations/useRelations.ts` 的 `useClosedRelations` 回傳多 `settled`
  - 用量頁各區在 `active` 為假時也要讀第一次（design 第 11 節）
  - 最後才在 `.factory/contract.json` 填 `preview.ready_selector` 為 `main[data-ready="true"]`（任務內文要寫明「改 `contract.json` 的 `preview.ready_selector`」，實作站才准改那一份）
  - 可觀察完成狀態：逐頁元件測試（首頁、任務頁、決定頁、已完成、規格列表、規格頁、用量、前情知識、手機各一個）都驗到：讀取中沒有屬性；讀完有；讀失敗有；網址指向不存在的任務或規格，「找不到」顯示後有；從有標記的頁換頁，新頁讀完之前沒有；標記出現後模擬輪詢重讀與重試仍在。`src/web/home-request-budget.test.tsx` 加一條，標記上線後首頁打開那段的請求數不超過原本上限。`src/server/contract.test.ts` 加一條，`ready_selector` 等於 `main[data-ready="true"]`。`npm test` 綠
  - _Requirements: 1.3, 2.1, 2.2, 2.3, 2.5, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_
  - _Boundary: 各頁登記讀取_
  - _偏離原計畫：(1) 首頁等的 `tasks` 條件，設計寫「`load.lines` 的 tasks 是 done 或 fail」，實作改成「ready 事件到手或 tasks 那一行是 fail」。ready 本來就要擋住進入的四類都 done 才送，意思一樣，但不靠那一行的 done 事件。(2) 手機已完成多登記一項 `tasks`：不然 ready 之前 `closedToRead` 回 key 為 null，`closed` 會先判完成而搶先閂住。(3) 任務頁、決定頁多登記 `found`（編號不在清單時，重讀回來之前還是讀取中）；`full` 在任務頁由 `DetailPage` 自己登記。(4) 四個 usage 的 hook 舊測試「active 為假不讀」改成「第一次照讀，之後不再讀」，這是任務要的新行為。_
  - 驗證站證據：預覽首頁與任務頁，兩次截圖前驗證站等到 `main[data-ready="true"]`，兩張一致

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`，這一筆只改 `preview.ready_selector` | 不用等 |
| #1305 merge-queue-visible | 不是，只是改同一個檔案 `.factory/contract.json`，這一筆只改 `preview.ready_selector` | 不用等 |
