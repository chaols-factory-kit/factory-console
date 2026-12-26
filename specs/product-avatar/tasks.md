# 實作任務 — product-avatar

- [ ] 1. 算樣式與共用頭像元件
- [ ] 1.1 `productStyle` 純函式與固定測試
  - 新增 `src/web/avatar/productStyle.ts`：名稱進、樣式出。算法逐字照 `docs/design/product-avatar/mock.html`（FNV-1a 加最後混一次、底色、形狀、外圈色、花紋、字色、花紋色）
  - 新增 `src/web/avatar/productStyle.test.ts`：對照 README 的表，六個名稱各自斷言 `h`、底色、形狀、外圈、花紋、字色、縮寫
  - 可觀察完成狀態：測試通過；故意把算法改一個位元，六個名稱的測試會紅。`shop-admin` 是白字、`factory-console` 是黑字。黑字的花紋色是變淺的、白字的花紋色是變深的。名稱含非 ASCII 時照 UTF-8 位元組算
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.10, 3.1, 3.2, 3.3, 3.4_
  - _Boundary: 算樣式與共用頭像元件_
- [ ] 1.2 `ProductAvatar` 元件與共用樣式
  - 新增 `src/web/avatar/ProductAvatar.tsx`：收 `repo`、`size`、`ring`、`gap`、`fontSize`、`dot`；切出最後一個 `/` 之後的名稱；三層（外圈、縫、本體）都在容器之內；縮寫呼叫既有的 `repoInitials`，傳不含 org 的名稱；紅點、藍點壓在右上角外面留 2px 背景色縫；整顆 `aria-hidden`
  - 在 `src/web/styles.css` 加頭像三層、四種形狀、四種花紋、點的共用規則，亮暗用同一組顏色，縫的顏色跟背景色走
  - 新增 `src/web/avatar/ProductAvatar.test.tsx`
  - 可觀察完成狀態：測試看得到——`a/shop` 與 `b/shop` 輸出同樣的樣式；`chaols-factory-kit/shop-admin` 的縮寫是 SA；`repo` 是空字串或 `a/` 時畫灰圓、不算樣式；容器寬高等於 `size`，三層的 inset 是 0、`ring`、`ring + gap`；縮寫字體等於傳入的 `fontSize`，不隨 `size` 縮；`dot` 傳 `credential` 或 `new` 時各畫對應顏色的點。合併後沒有任何畫面用到它，畫面不變
  - _Requirements: 1.1, 1.2, 1.7, 2.1, 2.2, 2.3, 2.4, 4.4, 5.2, 6.1, 6.2_
  - _Boundary: 算樣式與共用頭像元件_
  - 驗證：沒有可操作的畫面

- [ ] 2. 電腦版接上
- [ ] 2.1 `RepoChip` 換成 `ProductAvatar`
  - `src/web/nav/RepoChip.tsx`：右上角按鈕內容換成 `ProductAvatar`（36px、外圈 2.5px、縫 1.5px、字 13px）；選單頭像換成 40px、字 14px。紅點優先的判斷、選單、`onOpenChange`、停用灰圓都不動
  - `src/web/styles.css`：拿掉右上角按鈕舊的圓框與 hover 灰底
  - 補 `src/web/nav/RepoChip.test.tsx`
  - 可觀察完成狀態：測試看得到——控制台指到 `factory-console` 時右上角是綠底點點、藍圈的水滴、黑字 FC；指到 `shop-admin` 時是紫底素面、綠圈的六角、白字 SA；右上角容器 36px、選單 40px；沒有資料時是灰圓；紅點優先的四種組合現有測試仍過；css 斷言按鈕 hover 規則沒有背景色
  - 驗證站證據：seed 模式預設的種子 repo（名稱由初始資料決定，不新造情境），電腦版右上角與點開後的選單，亮色與深色各一張
  - 驗證站證據：沒有憑證的紅點，與 `?seed-version=newer` 的藍點，各一張，覆蓋四種形狀的至少兩種
  - _Requirements: 1.8, 1.9, 2.4, 3.4, 4.1, 4.2, 4.4, 4.5, 5.2, 6.1, 6.2, 6.3_
  - _Boundary: 電腦版接上_

- [ ] 3. 手機版接上
- [ ] 3.1 `MobileAvatar` 換成 `ProductAvatar`
  - `src/web/mobile/MobileAvatar.tsx`：頂端按鈕仍是 44px × 44px 的可點範圍，裡面放 32px 的 `ProductAvatar`（外圈 2px、縫 1px、字 13px）；選單頭像 40px、字 14px。紅點與藍點、全螢幕選單、回上一頁關閉都不動
  - `src/web/mobile/mobile.css`：頂端可點範圍裡放 32px 頭像，拿掉舊的圓框與 hover 灰底；選單頭像 40px
  - 補 `src/web/mobile/MobileAvatar.test.tsx`
  - 可觀察完成狀態：測試看得到——頂端按鈕的可點範圍是 44px、頭像容器 32px、外圈 2px、縫 1px、縮寫字 13px；選單頭像 40px；控制台指到 `factory-console` 與 `shop-admin` 的樣子與電腦版相同；沒有資料時是灰圓；紅點優先的現有測試仍過
  - 驗證站證據：seed 模式預設的種子 repo（名稱由初始資料決定，不新造情境），手機頂端與點開後的選單，亮色與深色各一張
  - 驗證站證據：手機頂端寫 `WM` 的六角形在 32px 內縮寫不超出邊（R5.4）。種子名稱算不出 `WM` 與六角形時，以 `mobile-size.png` 為依據並在證據裡寫明，不自己造情境
  - _Requirements: 2.4, 4.3, 4.4, 5.1, 5.2, 5.3, 5.4, 6.1, 6.2, 6.3_
  - _Boundary: 手機版接上_
