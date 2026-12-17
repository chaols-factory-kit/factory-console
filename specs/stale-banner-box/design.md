# 設計文件 — stale-banner-box

## 1. Overview

「重讀失敗」橫幅現在有兩級：輕級（無框無底小字）與中級（橘框淡橘底，滿 5 分鐘才升）。這一筆拿掉輕級與升級，橫幅一出現就是中級的樣子。橫幅自己的下方 margin 拿掉。手機規格頁沒有上層的間距，改由包住橫幅的容器補。

橫幅的樣式本來就由 `.banner-medium` 提供，所以不新增任何樣式，只拿掉不用的。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 橫幅一律中級樣子 | 改橫幅文字 |
| 移除級別判斷、計時、升級、`seed-stale-after-ms` 參數與預覽情境 | 動其他五條橫幅的樣式與順序 |
| 拿掉橫幅自己的下方 margin | 改重試行為與間隔 |
| 手機規格頁橫幅與下面內容有間距 | 加問號、失敗原因、按鈕 |

## 3. Boundary Commitments

| # | Boundary | 內容 |
|---|---|---|
| 1 | 一律中級 | 橫幅元件不再有級別。移除升級計時、級別判斷、網址參數、預覽情境、輕級樣式與色碼。呼叫端（桌面首頁、手機橫幅）不再傳級別 |
| 2 | 間距 | 拿掉橫幅自己的 margin。手機規格頁用容器補間距 |

兩塊改的區域不同，互不依賴，可以並行。`src/web/styles.css` 兩塊都改，但改的是不同段落，照 5.5 寫「不用等」。

## 4. Architecture

沒有新增元件。橫幅的類別從 `banner-${level}` 固定成 `banner-medium`，其餘沿用既有的共用橫幅樣式與色碼。

首頁桌面與手機首頁的橫幅在容器的間距裡（桌面是 `Stack gap="md"`，手機是 `.m-banners` 的 `gap: 8px`），所以拿掉 margin 就等於其他相鄰區塊的距離。手機規格頁的橫幅直接放在 `<section>` 裡，沒有容器間距。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於哪一塊 |
|---|---|---|
| `src/web/poll/StaleBanner.tsx` | 拿掉 `level` 屬性與 `StaleBannerLevel` 型別，類別固定 `banner-medium`，更新註解 | 1 |
| `src/web/poll/staleLevel.ts` | 刪除 | 1 |
| `src/web/poll/staleLevel.test.tsx` | 刪除 | 1 |
| `src/web/Home.tsx` | 拿掉 `useStaleLevel`、`escalateAfterMs` 的 import 與呼叫，`StaleBanner` 不傳 `level`，更新註解 | 1 |
| `src/web/mobile/MobileBanners.tsx` | 同上 | 1 |
| `src/shared/poll.ts` | 拿掉 `SEED_STALE_AFTER_PARAM`、`parseSeedStaleAfterMs` 與它的註解 | 1 |
| `src/web/styles.css` | 第一塊：拿掉 `--banner-light-*` 色碼（亮暗各一組）、`.banner-light` 與其 `.banner-main`、`.banner-sub` 規則，更新「橫幅三級」註解。第二塊：拿掉 `.banner.stale-banner` 的 `margin-bottom` | 1、2 |
| `.factory/contract.json` | 拿掉 `preview.scenarios` 裡「重讀失敗滿 5 分鐘升級」那一列 | 1 |
| `src/web/poll/UpdatedAt.test.tsx` | `StaleBanner` 的測試改成只有一種樣子 | 1 |
| `src/web/Home.banners.test.tsx` | 刪掉升級與 `seed-stale-after-ms` 的三個測試與 `STALE_ESCALATE_MS` 的 import，改成「一出現就是 `banner-medium`」 | 1 |
| `src/web/banner/banner.test.ts` | `LEVELS` 拿掉 `light` | 1 |
| `src/web/mobile/MobileSpec.tsx` | `StaleBanner` 外面包一個容器 | 2 |
| `src/web/mobile/mobile.css` | 加那個容器的下方間距 | 2 |

## 6. Components & Interfaces

### 6.1 StaleBanner（Full Block）

深度：Full Block。它三處共用，介面改變會影響三個呼叫端。

| 項目 | 內容 |
|---|---|
| 屬性 | `stale: Stale \| null`、`intervalMs: number`。不再有 `level` |
| `stale` 是 `null` | 回 `null`，什麼都不畫 |
| 輸出 | 一個 `div`，類別 `stale-banner banner banner-medium`，`role="region"`、`aria-label="重讀失敗"` |
| 內容 | 圖示 `Warn`，主句 `staleMain(stale.at)`，次要 `staleSub(intervalMs)`，中間 ` · `。與現在相同 |

畫面上的每個欄位從哪來：

| 欄位 | 來源 |
|---|---|
| 圖示 | 既有的 `Warn`（`src/web/icons/index.ts`） |
| 主句「重讀失敗，畫面停在 12:16」 | 既有的 `staleMain(stale.at)`，`stale.at` 是 `Stale` 型別既有欄位 |
| 次要「每 10 秒重試」 | 既有的 `staleSub(intervalMs)` |
| 框、底色、字色、字級 | 既有的 `.banner-medium` 與 `.banner-main`、`.banner-sub` |

呼叫端：

| 呼叫端 | 改動 |
|---|---|
| `Home.tsx` | 不再算級別，只傳 `stale`、`intervalMs` |
| `MobileBanners.tsx` | 同上 |
| `MobileSpec.tsx` | 本來就不傳級別（預設輕級），現在自然變中級。外面包容器，見 6.2 |

### 6.2 手機規格頁的間距（Summary Only）

`MobileSpec.tsx` 的 `top` 裡，`StaleBanner` 外面包 `<div className="m-banners m-spec-banners">`。`.m-banners:empty` 已經設 `display: none`，橫幅是 `null` 時容器不占空間。`mobile.css` 加 `.m-spec-banners { margin-bottom: 12px; }`，距離與原本的 margin 相同，只是從橫幅移到容器。

### 6.3 其他（Summary Only）

- 輕級的色碼與規則、`useStaleLevel` 與相關常數：整段刪除。
- `.banner.stale-banner` 留下 `align-items: center`，拿掉 `margin-bottom`。

## 7. Data Models

沒有改動。`Stale`（`at`、`reason`）照舊。

## 8. System Flows

重讀失敗時 `usePoll` 給出 `stale`，橫幅畫出來。重讀成功 `stale` 變 `null`，橫幅消失。中間不再有計時。

這一筆移除了一個 timer（`useStaleLevel` 在失敗時排一個 setTimeout）。沒有新增任何輪詢、計時器或每次請求都跑的路由，所以沒有要寫的「多久一次 × 一次多貴」。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 一出現就是中級 | `UpdatedAt.test.tsx`：畫 `StaleBanner`，有 `banner-medium`、沒有 `banner-light`；有圖示、主句、次要，沒有問號與 `.help-button` |
| 不再升級 | `Home.banners.test.tsx`：掛上重讀失敗，用假時鐘走過 5 分鐘以上，類別仍是 `banner-medium`，只有一個 `.stale-banner` |
| 位置不變 | `Home.banners.test.tsx` 既有的順序測試：重讀失敗在其他橫幅之後、狀態列之前 |
| 網址參數不再有作用 | `Home.banners.test.tsx`：seed 模式帶 `?seed-stale-after-ms=3000` 與不帶，結果相同 |
| 色碼 | `banner.test.ts`：四組改三組（重、中、額度用完），對比仍至少 4.5:1，亮暗各量 |
| 沒有自己的 margin | `banner.test.ts` 或樣式測試：`.banner.stale-banner` 的規則不含 `margin-bottom` |
| 手機規格頁間距 | `mobile.css` 有 `.m-spec-banners` 的下方間距；`MobileSpec` 重讀失敗時橫幅外有那個容器，沒有失敗時沒有可見的占位 |
| 預覽情境 | `.factory/contract.json` 的 `preview.scenarios` 沒有「重讀失敗滿 5 分鐘升級」，且 JSON 仍然合法 |
| 不留殘餘 | 搜尋 `src/` 沒有 `staleLevel`、`StaleBannerLevel`、`STALE_ESCALATE_MS`、`seed-stale-after-ms`、`banner-light` |

本筆沒有新增輪詢或計時器，不排請求預算測試。

## 10. Integration & Migration Notes

兩塊沒有順序要求，各自合併後 CI 都綠：第一塊之後橫幅是橘框，仍帶舊的 margin；第二塊之後橫幅沒有 margin。兩塊都合併才是廠主要的畫面。

第一塊動 `.factory/contract.json`：任務內文要寫明「改 `contract.json` 的 `preview.scenarios`，拿掉重讀失敗滿 5 分鐘升級那一列」。

## 11. Open Questions / Risks

- 橫幅變成橘框之後，在手機首頁 `.m-banners` 裡與其他中級橫幅疊在一起時，會有多條橘框。這是一般情況（廠主要的就是一出現就像警告），不另處理。
- 預覽沒有了「滿 5 分鐘升級」的情境，之後修橫幅的驗證站只需要一般的重讀失敗情境（`seed-poll-script=...fail`），它在合約宣告裡本來就有。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。它改 `up_command` 並加情境；這一筆只拿掉「重讀失敗滿 5 分鐘升級」那一列 | 不用等 |
| #1744 implement-pr-body-files | 不是，只是改同一個檔案 `.factory/contract.json` 與 `src/web/styles.css`。它加一條情境與檔案清單、退回區塊的樣式；這一筆拿掉一列情境，並改橫幅那一段樣式 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 橘框淡橘底、字級 | 6.1 StaleBanner（類別固定 `banner-medium`） |
| R1.2 不論多久同一個樣子 | 6.1、第 8 節（無計時） |
| R1.3 圖示與文字照舊 | 6.1 |
| R1.4 亮暗都有框與底 | 6.1（沿用 `.banner-medium` 的亮暗色碼） |
| R1.5 窄螢幕不超出 | 6.1（沿用 `.banner` 的折行規則） |
| R2.1 沒有升級計時與級別判斷 | 6.3（刪 `staleLevel.ts`），Boundary 1 |
| R2.2 不讀 `seed-stale-after-ms` | 第 5 節 `src/shared/poll.ts`，Boundary 1 |
| R2.3 合約宣告不登記該情境 | 第 5 節 `.factory/contract.json`，Boundary 1 |
| R2.4 重讀成功橫幅消失 | 6.1（`stale` 為 `null` 回 `null`）、第 8 節 |
| R3.1 沒有自己的下方 margin | 6.3，Boundary 2 |
| R3.2 與狀態卡片距離等於其他區塊 | 第 4 節（交給 `Stack` 與 `.m-banners` 的間距），Boundary 2 |
| R4.1 手機三處同一個樣子 | 6.1 呼叫端表 |
| R4.2 手機規格頁與下面內容有間距 | 6.2，Boundary 2 |
| R5.1 其他五條橫幅不動 | 第 2 節 Non-Goals，第 5 節沒有動它們 |
| R5.2 位置不變 | 6.1 呼叫端（順序未動），第 9 節位置測試 |
| R5.3 不加問號、原因、按鈕 | 6.1 內容欄 |
