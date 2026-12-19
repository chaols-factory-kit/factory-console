# 實作任務 — mobile-live-age

- [ ] 1. 手機這一格
- [ ] 1.1 放寬顯示條件
  - `src/web/App.tsx` 的 `liveShow` 去掉 `!isMobile`，其餘不動
  - 可觀察完成狀態：手機寬度下，待決定、產線、規格、答覆、審查、驗證六頁的 context `show` 為真；已完成、更多、任務頁、規格列表為假；展示版為假；電腦版各頁與改動前一樣。測試看得到
  - _Requirements: 1.1, 1.2, 1.3, 2.7_
  - _Boundary: 手機這一格_
- [ ] 1.2 手機頂端放這一格並寫樣式
  - `src/web/mobile/MobileShell.tsx` 的 `<header>` 裡，`<Bell>` 前面放 `<LiveAgeCell />`
  - `src/web/mobile/mobile.css` 加 `.m-header .live-age`（`flex: none`、不換行、小字、淡色）與警告外框，只掛在 `.m-header` 底下，不動電腦版樣式；`.m-repo` 與鈴鐺 44px 的規則不改
  - 可觀察完成狀態：手機頂端在平常、更新中、失敗警告三種 context 值下，鈴鐺左邊各出現對應文字（「N 秒前更新」、「更新中…」、「畫面停在 HH:MM，不是最新」）；沒有 Provider 時不畫；`mobile.css` 內 `.m-header .live-age` 是 `flex: none` 且 `white-space: nowrap`，`.m-repo` 仍可截斷，鈴鐺按鈕仍是 44px。測試看得到
  - 驗證站證據：360 與 320 兩種寬度、失敗警告時，錄到這一格與鈴鐺都在
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3_
  - _Boundary: 手機這一格_
- [ ] 1.3 請求預算測試
  - 假時鐘跑一分鐘，數 `fetch` 呼叫：手機這一格存在與否，次數都一樣；上限寫死，超過就紅
  - 可觀察完成狀態：這個測試在 `commands.test` 裡跑，故意多讀一次就會紅
  - _Requirements: 1.4_
  - _Boundary: 手機這一格_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #2057 | 都改 `src/web/mobile/mobile.css`，加的不是同一個東西，不用等 |
| #2066 | 都改 `MobileShell.tsx` 的 `<header>` 與 `mobile.css` 的 `.m-header`，加的不是同一個東西，不用等 |
