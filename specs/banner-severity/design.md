# 設計文件 — banner-severity

## 1. Overview

首頁六條橫幅改成重、中、輕三級，每一條裡面分主句與次要的字。首頁把五條橫幅放在狀態列之上，依重、中、輕排。「重讀失敗」連續 5 分鐘沒好，升成中級。

只動前端：`src/web/` 與樣式。server、資料模型、GitHub 事件都不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 三級的框、底色、字級、字重，亮暗兩種主題 | 改橫幅文字 |
| 主句與次要的字分開 | 改按鈕與互動 |
| 首頁排序，「關聯讀取失敗」搬到狀態列之上 | 其他頁搬位置 |
| 重讀失敗滿 5 分鐘升級 | 用量頁區塊裡的紅字 |
| 中、輕兩級的框線與底色共用一組值 | 改設計規範 `docs/design-system.md` |

## 3. Boundary Commitments

| Boundary | 內容 | 依賴 |
|---|---|---|
| 共用橫幅樣式 | 一組橫幅的色彩值（框、底、主句色、次要色，亮暗各一）、三級的 class、主句與次要的 class、對比測試。還沒有任何元件用它 | 無 |
| 五條橫幅換上三級 | 憑證、額度、資料沒讀到、關聯讀取失敗、重讀失敗五個元件改用共用樣式並分主次，文字不變 | 共用橫幅樣式 |
| 首頁排序與升級 | 重讀失敗的橫幅從 `Shell` 搬進 `Home`；`Home` 依級排列；滿 5 分鐘升級；預覽情境 | 五條橫幅換上三級 |

## 4. Architecture

```mermaid
flowchart LR
  App --> Home
  App --> Shell
  Home --> Cred[憑證]
  Home --> Quota[額度]
  Home --> Gap[資料沒讀到]
  Home --> Retry[關聯讀取失敗]
  Home --> Stale[重讀失敗]
  Stale --> Level[升級判斷]
  Cred --> Tokens[共用橫幅樣式]
  Quota --> Tokens
  Gap --> Tokens
  Retry --> Tokens
  Stale --> Tokens
```

| 形狀 | 說明 |
|---|---|
| App 到 Home | `App` 把 `poll.stale` 與 `poll.intervalMs` 多傳給 `Home` |
| Home 到五個橫幅 | `Home` 決定順序；每條橫幅自己決定要不要渲染 |
| 升級判斷 | 一個純函式加一個 hook，只管「這一筆 stale 現在是輕還是中」 |
| 共用橫幅樣式 | 純 CSS。元件用 class 名，不在元件裡寫色碼 |

排序放在 `Home`，不放在橫幅元件。橫幅元件不知道別的橫幅存不存在。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/styles.css` | 新增橫幅色彩值與三級 class；`.retry-bar`、`.cred-banner`、`.load-gap`、`.stale-banner`、`.stale-line` 改用它 | 共用橫幅樣式、五條橫幅換上三級 |
| `src/web/banner/banner.test.ts` | 新增。讀 `styles.css` 的橫幅色彩值，量次要字對底色的對比，亮暗各一 | 共用橫幅樣式 |
| `src/web/credential/CredentialBanner.tsx` | 改。標題與說明分主次 | 五條橫幅換上三級 |
| `src/web/quota/QuotaBanner.tsx` | 改。標題與內文分主次，不再用 Mantine `Alert` 的顏色 | 五條橫幅換上三級 |
| `src/web/load/LoadGapBanner.tsx` | 改。主句與次要的字分開 | 五條橫幅換上三級 |
| `src/web/retry/RetryBar.tsx` | 改。主句與次要的字分開，按鈕不動 | 五條橫幅換上三級 |
| `src/web/poll/StaleBanner.tsx` | 改。接受級別，輕與中兩種長相；文字照舊 | 五條橫幅換上三級 |
| `src/web/poll/staleLevel.ts` | 新增。`staleLevel` 純函式與 `useStaleLevel` hook | 首頁排序與升級 |
| `src/web/poll/staleLevel.test.ts` | 新增 | 首頁排序與升級 |
| `src/web/Home.tsx` | 改。接 `stale`、`intervalMs`，依級排橫幅，放在狀態列之上 | 首頁排序與升級 |
| `src/web/Shell.tsx` | 改。拿掉 `StaleBanner` 與 `poll` 屬性 | 首頁排序與升級 |
| `src/web/App.tsx` | 改。首頁的 `Shell` 不再傳 `poll`，`Home` 多傳 `stale` 與 `intervalMs` | 首頁排序與升級 |
| `src/shared/poll.ts` | 改。新增 `SEED_STALE_AFTER_PARAM` 與解析，只在 seed 模式讀 | 首頁排序與升級 |
| `.factory/contract.json` | 改。`preview.scenarios` 加一條 | 首頁排序與升級 |

既有測試（`Home.test.tsx`、`App.poll.test.tsx`、`credential.test.tsx`、`quota.test.tsx`、`LoadGapBanner.test.tsx`）照新結構改，由動到那個元件的那一塊負責。

## 6. Components & Interfaces

### 6.1 共用橫幅樣式（Summary Only）

一組 CSS 自訂屬性：三級各自的框色、底色、主句色、次要色，亮與暗各一組。底色用實色，不用 `color-mix`，這樣對比測試量得到。中、輕兩級的框線與底色只在這一組定義一次（Requirement 1 第 6 條）。主句與次要的字是兩個 class，字級與字重在那裡定。

### 6.2 升級判斷（Full Block）

| 項目 | 內容 |
|---|---|
| `STALE_ESCALATE_MS` | `300000`。5 分鐘 |
| `staleLevel(at, nowMs, afterMs)` | 回 `"light"` 或 `"medium"`。`at` 是 `Stale.at`（ISO 字串）。`nowMs - Date.parse(at) >= afterMs` 才是 `medium` |
| `at` 是空字串或解析不了 | 回 `light`。沒有起算點，不升級 |
| `useStaleLevel(stale, afterMs)` | `stale` 是 `null` 回 `null`。否則回 `staleLevel` 的結果，並只排**一個** `setTimeout`，在 `at + afterMs` 那一刻重算。`stale.at` 或 `stale` 變了就清掉重排，卸載時清掉 |
| 起算 | `Stale.at` 是最後一次成功重讀的時間，失敗期間不變，所以計時不會因為又一次失敗而重來。成功時 `stale` 變 `null`，橫幅消失，下一次失敗是新的起點 |
| 時鐘 | 用 `Date.now()`。「畫面上的現在」（`clockNow`）是 server 給的，失敗時不動，不能拿來算 |
| `afterMs` | 預設 `STALE_ESCALATE_MS`。seed 模式網址有 `?seed-stale-after-ms=<數字>` 時用那個數字；GitHub 模式不讀這個參數 |

邊界：`at` 已經超過 5 分鐘時，第一次渲染就是 `medium`，不排 timer。

### 6.3 五條橫幅（Summary Only，各一段）

| 橫幅 | 級 | 欄位來源 |
|---|---|---|
| `CredentialBanner` | 重 | 文字已在元件裡，只加主次的 class。「複製給 agent」按鈕不動 |
| `QuotaBanner` | 中 | `Quota.state`（`low` 或 `out`）、`remaining`、`reset_at`、`readAt`。`out` 用紅，`low` 用橘。文字不變 |
| `LoadGapBanner` | 中 | `LoadGap[]` 的長度。展開收起照舊 |
| `RetryBar` | 中 | `useRelationsRetry()` 的 `failed`、`retrying`、`retry`。按鈕照舊 |
| `StaleBanner` | 輕或中 | `Stale.at`、`intervalMs`、`staleText`（文字照舊，在 `UpdatedAt.tsx`）。新增 `level` 屬性 |

`staleText` 的文字是「重讀失敗，畫面停在 12:16 · 每 10 秒重試」一整串。主句與次要的字要分開，所以 `staleText` 拆成兩個函式，各回一半；原來的 `staleText` 保留，回兩半接起來的結果，`UpdatedAt` 不受影響。

### 6.4 Home 的排列（Full Block）

`Home` 在狀態列之上依序渲染：

| 順序 | 橫幅 | 級 |
|---|---|---|
| 1 | 沒有憑證 | 重 |
| 2 | 額度 | 中 |
| 3 | 資料沒讀到 | 中 |
| 4 | 關聯讀取失敗 | 中 |
| 5 | 重讀失敗（`medium` 時） | 中，排在其他中級之後 |
| 6 | 重讀失敗（`light` 時） | 輕 |

重讀失敗只渲染一次，依 `useStaleLevel` 的結果落在第 5 或第 6 格。原本的 `RetryBar` 在狀態列之下，搬到第 4 格。

其他頁沒有這幾條橫幅，不受影響。已完成頁、手機版只吃樣式。

## 7. Data Models

不新增。`Stale`（`at`、`reason`）照舊。`stale.reason` 不顯示，照舊。

## 8. System Flows

```mermaid
flowchart TD
  A[輪詢失敗] --> B[stale 有值，at 不變]
  B --> C{at 距現在 5 分鐘以上}
  C -- 否 --> D[輕級，排一個 timer]
  D --> C
  C -- 是 --> E[中級]
  B --> F[輪詢成功]
  F --> G[stale 變 null，橫幅消失，timer 清掉]
```

### 成本

| | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `useStaleLevel` | 每一次 `stale` 變動排一個 timer，最多一次觸發。失敗期間每 10 秒的重試不改 `stale.at`，不重排 | 一次 `Date.parse` 與一次 `Date.now()` |
| 五條橫幅 | 跟著首頁渲染 | 不讀檔、不打請求 |

沒有每秒計時。整個功能不新增任何請求與讀檔。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 對比 | `banner.test.ts` 讀 `styles.css`，取橫幅的次要字色與底色，亮暗各量，低於 4.5 就紅 |
| 升級 | `staleLevel.test.ts`：剛好 5 分鐘是中、差一毫秒是輕、`at` 為空是輕。用假時鐘讓 timer 觸發，確認升級；`stale` 變 `null` 確認 timer 被清掉 |
| 重新起算 | 同一個 `at` 連續多次失敗，timer 只排一次 |
| 順序 | `Home.test.tsx`：六條同時出現，檢查 DOM 順序；重讀失敗升級後排在其他中級之後 |
| 主次 | 每條橫幅的測試檢查主句與次要的字分在兩個元素，文字內容與原本一樣 |
| 行為不動 | 既有的複製、重試、展開收起測試照過 |
| 請求預算 | 升級測試數 `setTimeout` 排了幾次（上限 1）與 `fetch` 呼叫（0）；超過就紅。跑在 `npm test` 裡 |
| 窄螢幕與長文字 | 預覽情境給驗證站錄；不用核取方塊 |

## 10. Integration & Migration Notes

三塊依序合併。第一塊只加樣式與測試，CI 綠。第二塊讓元件用它。第三塊搬位置與升級。

第三塊把 `Shell` 的 `poll` 屬性拿掉，`App` 與既有測試一起改。這三處同一塊做完，不拆。

新預覽情境：`?seed-stale-after-ms=3000` 加 `?seed-poll-ms=2000&seed-poll-script=change:change,fail,fail,fail`。第一次輪詢之後失敗，3 秒後升成中級。登記在 `.factory/contract.json` 的 `preview.scenarios`，任務內文寫明「改 `contract.json` 的 `preview.scenarios`」。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| `stale.at` 空字串 | 沒有成功過就失敗，沒有起算點，永遠是輕級。這是照 requirements 的建議（從 `stale.at` 起算）的副作用，罕見。要改成「第一次失敗起算」就要多記一個時間 |
| Mantine `Alert` | `QuotaBanner` 目前用 `Alert`。換成自己的 class 後，既有測試若查 Mantine 的 class 要改 |
| 對比 | 次要字色亮暗各一組實色，色碼由實作站依 4.5:1 挑；`ui/banners.html` 的色碼是起點 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。它改 `preview.up_command` 並加一條 `4871` 的 scenario；這一筆只加一條 `seed-stale-after-ms` 的 scenario | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| R1.1 三級分法 | 6.3 五條橫幅、6.4 Home 的排列 |
| R1.2 重級 | 6.1 共用橫幅樣式、6.3 `CredentialBanner` |
| R1.3 中級 | 6.1、6.3 `QuotaBanner`、`LoadGapBanner`、`RetryBar` |
| R1.4 輕級 | 6.1、6.3 `StaleBanner` |
| R1.5 圖示加文字 | 6.3 五條橫幅 |
| R1.6 共用的值 | 6.1 共用橫幅樣式 |
| R2.1 主次的字級字重 | 6.1、6.3 |
| R2.2 切法對照表 | 6.3 五條橫幅，`staleText` 拆兩半 |
| R2.3 對比 4.5:1 | 6.1，第 9 節對比測試 |
| R3.1 重中輕由上往下 | 6.4 Home 的排列 |
| R3.2 同級順序 | 6.4 Home 的排列 |
| R4.1 滿 5 分鐘換中級 | 6.2 升級判斷、6.3 `StaleBanner` |
| R4.2 成功就消失 | 6.2 升級判斷、第 8 節流程 |
| R4.3 排在其他中級之後 | 6.4 Home 的排列 |
| R4.4 不到 5 分鐘維持輕級 | 6.2 升級判斷 |
| R5.1 按鈕與互動不動 | 6.3 五條橫幅 |
| R5.2 用量頁紅字不動 | 6.3（不碰用量頁） |
| R5.3 窄螢幕與長文字 | 6.1 共用橫幅樣式 |

| 塊 | 對到哪一條 |
|---|---|
| 6.1 共用橫幅樣式 | R1.2 到 R1.6、R2.1、R2.3、R5.3 |
| 6.2 升級判斷 | R4.1 到 R4.4 |
| 6.3 五條橫幅 | R1.1 到 R1.5、R2.1、R2.2、R5.1、R5.2 |
| 6.4 Home 的排列 | R1.1、R3.1、R3.2、R4.3 |
