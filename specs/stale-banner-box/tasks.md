# 實作任務 — stale-banner-box

- [ ] 1. 一律中級
- [ ] 1.1 橫幅元件拿掉級別，呼叫端不再傳級別
  - `StaleBanner` 拿掉 `level` 屬性與 `StaleBannerLevel` 型別，類別固定 `banner-medium`，更新註解
  - 刪除 `src/web/poll/staleLevel.ts` 與 `src/web/poll/staleLevel.test.tsx`
  - `Home.tsx`、`MobileBanners.tsx` 拿掉 `useStaleLevel`、`escalateAfterMs` 的 import 與呼叫，不傳 `level`
  - 可觀察完成狀態：畫出 `StaleBanner`，有 `banner-medium`、沒有 `banner-light`，有圖示、主句「重讀失敗，畫面停在 HH:MM」、次要「每 N 秒重試」，沒有問號與 `.help-button`；假時鐘走過 5 分鐘以上，類別不變，頁面上只有一個 `.stale-banner`；`src/` 搜尋不到 `staleLevel`、`StaleBannerLevel`、`STALE_ESCALATE_MS`
  - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.4, 4.1, 5.2, 5.3_
  - _Boundary: 一律中級_
- [ ] 1.2 拿掉網址參數、預覽情境與輕級樣式
  - `src/shared/poll.ts` 拿掉 `SEED_STALE_AFTER_PARAM`、`parseSeedStaleAfterMs` 與它的註解
  - `.factory/contract.json` 的 `preview.scenarios` 拿掉「重讀失敗滿 5 分鐘升級」那一列（任務內文要寫明「改 `contract.json` 的 `preview.scenarios`」）
  - `src/web/styles.css` 拿掉 `--banner-light-*` 色碼（亮暗各一組）、`.banner-light` 與它的 `.banner-main`、`.banner-sub` 規則，更新「橫幅三級」註解
  - 更新 `UpdatedAt.test.tsx`、`Home.banners.test.tsx`（刪升級與網址參數那三個測試，改成「一出現就是 `banner-medium`」、seed 模式帶不帶 `?seed-stale-after-ms` 結果相同）、`banner.test.ts`（`LEVELS` 拿掉 `light`）
  - 可觀察完成狀態：`contract.json` 是合法 JSON 且 `scenarios` 沒有「重讀失敗滿 5 分鐘升級」；`src/` 搜尋不到 `seed-stale-after-ms`、`banner-light`、`--banner-light`；`banner.test.ts` 重、中、額度用完三組亮暗各量，次要字對底色至少 4.5:1；其他五條橫幅的順序測試照舊綠。`npm test` 綠
  - _Requirements: 1.4, 1.5, 2.2, 2.3, 5.1_
  - _Boundary: 一律中級_
- 驗證站證據：桌面首頁、手機首頁、手機規格頁重讀失敗時橫幅是橘框淡橘底，亮暗兩種主題各一張

- [x] 2. 間距
- [x] 2.1 拿掉橫幅自己的 margin，手機規格頁補間距
  - `src/web/styles.css` 的 `.banner.stale-banner` 拿掉 `margin-bottom`，留下 `align-items: center`
  - `MobileSpec.tsx` 的 `StaleBanner` 外面包 `<div className="m-banners m-spec-banners">`
  - `src/web/mobile/mobile.css` 加 `.m-spec-banners { margin-bottom: 12px; }`
  - 可觀察完成狀態：`.banner.stale-banner` 的規則不含 `margin-bottom`；`MobileSpec` 重讀失敗時 `.stale-banner` 的父層帶 `m-spec-banners`，沒有重讀失敗時那個容器沒有內容（`:empty`，不占空間）；桌面與手機首頁的橫幅沒有任何自己的下方 margin，距離由 `Stack`、`.m-banners` 的間距決定。`npm test` 綠
  - _偏離原計畫：規格寫容器常駐、沒失敗時是空的。常駐的空容器會排在「‹ 待決定」前面，讓「第一個內容元素是連到 #/m 的連結」那條既有測試失敗。改成 `rereadStale` 不是 `null` 才畫容器，沒失敗時畫面上一樣沒有占位_
  - _Requirements: 3.1, 3.2, 4.2_
  - _Boundary: 間距_
- 驗證站證據：桌面首頁橫幅與狀態卡片的距離與其他相鄰區塊相同；手機規格頁橫幅與下面內容不黏在一起
