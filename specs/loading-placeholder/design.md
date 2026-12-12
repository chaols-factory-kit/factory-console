# 設計文件 — loading-placeholder

## 1. Overview

鈴鐺與設定選單讀取中的占位，改成照讀好之後的版面畫 skeleton 區塊，並帶同一種由左向右的亮光動畫。新增一組共用的 skeleton 區塊（元件與樣式），兩個選單各自用它拼出自己的版面。不動資料流程：鈴鐺打開本來就重設成讀取中再重讀（`useBellFeed.open`），設定本來就在掛上時讀。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 占位有形狀、有動畫；打開前後版面不跳；減少動態時不動；輔助工具只讀到一次「讀取中」 |
| Non-Goals | 改資料讀取；讓占位至少顯示一段時間；鈴鐺「讀更多」那一列；其他讀取中的畫面；改設定選單關卡區的排版（#1095） |

## 3. Boundary Commitments

| # | Boundary | 做什麼 |
|---|---|---|
| 1 | 共用 skeleton | `Skel` 區塊元件與 `.skel` 樣式、亮光動畫、減少動態處理 |
| 2 | 鈴鐺占位 | 把 `bell-skeleton` 換成照 `BellRow` 版面的 5 列 |
| 3 | 設定占位 | 把「讀取設定中」換成照設定版面的占位 |

順序：1 先做，2 與 3 各自等 1。**3 還要等 #1095 的設定選單那一塊**，因為占位的結構要跟它改完的版面一致。

## 4. Architecture

```mermaid
flowchart LR
  S[Skel 區塊與 .skel 樣式] --> B[Bell List 讀取中]
  S --> T[SettingsContent 讀取中]
```

| 節點 | 說明 |
|---|---|
| Skel 區塊與 .skel 樣式 | 一個無文字的區塊，帶圓角、淡色底、亮光動畫 |
| Bell List 讀取中 | `state.phase === "loading"` 時畫 |
| SettingsContent 讀取中 | `settings === null` 且沒有 `loadError` 時畫 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/skeleton/Skel.tsx` | 新增 | 1 |
| `src/web/styles.css` | 改：加 `.skel` 與動畫；換掉 `.bell-skel-row` 的樣式；加設定占位的間距 | 1、2、3 |
| `src/web/notify/Bell.tsx` | 改：loading 分支 | 2 |
| `src/web/notify/Bell.test.tsx` | 改：占位的測試 | 2 |
| `src/web/settings/SettingsContent.tsx` | 改：讀取中分支 | 3 |
| `src/web/settings/SettingsContent.test.tsx` | 改：占位的測試（檔案不在就新增） | 3 |

樣式放檔尾。`loadingStyles.test.ts` 取檔裡第一條 `prefers-reduced-motion`，新的減少動態規則不要排在它前面。

## 6. Components & Interfaces

### 6.1 Skel（Summary Only）

一個 `<span className="skel" aria-hidden="true">`，接 `w`、`h`、`round` 三個選用屬性決定大小與圓角，沒有資料來源。外層由使用者放 `role="status"` 與 `aria-label="讀取中"`。

### 6.2 鈴鐺占位（Summary Only）

沿用 `SKELETON_ROWS = 5` 與外層 `bell-skeleton`（`role="status"`、`aria-label="讀取中"`）。每列高度仍是 `--bell-row-h`，列內依 `BellRow` 的 `bell-kind`、`bell-mid`（上行路線兩塊、下行標題一塊）、`bell-end`（時間一塊）放 `Skel`。不畫未讀點與日期標題。

畫面上的每一塊從哪裡來：

| 塊 | 來源 |
|---|---|
| 圖示、路線、標題、時間 | 沒有資料。位置與大小照 `BellRow.tsx` 既有的 class（`bell-kind`、`bell-route`、`bell-line`、`bell-time`） |

### 6.3 設定占位（Full Block）

碰設定選單的版面，且要與 #1095 一致，所以寫清楚。

| 項目 | 規定 |
|---|---|
| 外層 | `<div className="settings-content" role="status" aria-label="讀取中">`，沿用 `settings-content`、`settings-row`、`settings-station` 的 class，間距與讀好之後同一套 |
| 最大工人數量 | 一列：標籤塊加一塊寬 120 的輸入框（對應 `NumberInput w={120}`） |
| 模式 | 4 塊等寬，排滿一排（對應 `SegmentedControl fullWidth`、預設 4 個模式） |
| 站分組 | 3 組，各一塊站名加 3、1、1 列；每列左邊標籤塊、右邊開關塊 |
| 資料來源 | 無。數量寫死為常數，不讀 `settings` |
| 失敗 | `loadError !== null` 先判，畫既有的失敗訊息，不畫占位 |
| `settings.status !== "ok"` | 資料已經回來，照既有的失敗訊息，不畫占位 |
| #1095 | 它改關卡區的排版時，占位的站分組結構與 class 一起對齊。#1095 沒有規格檔，照它任務內文的階層寫；它先合併，這一塊才開工 |

邊界條件：`save` 列（`saveSlot`）在讀取中不畫，與現在一致。

## 7. Data Models

沒有新資料。常數：鈴鐺 5 列；設定 1 列、4 格、站分組 `[3, 1, 1]`。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant M as 選單
  participant S as 伺服器
  U->>M: 打開
  M->>M: 畫占位
  M->>S: 讀取
  S-->>M: 回來
  M->>M: 換成內容
```

被叫的頻率：占位是純畫面，沒有計時器、沒有請求、不讀檔。動畫是 CSS，不經過 JavaScript。多久被叫一次：只在選單打開且資料未回來時；一次做多少事：渲染約 40 個 span。不新增輪詢，所以不排請求預算測試。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 鈴鐺 loading：5 列、每列有 4 種位置的塊、外層 `role="status"`、塊 `aria-hidden` | `Bell.test.tsx` |
| 鈴鐺失敗不畫占位；第一頁回來換成列 | `Bell.test.tsx` |
| 設定 loading：1 列工人數、4 塊模式、3 組 3／1／1、沒有「讀取設定中」字樣 | `SettingsContent.test.tsx` |
| 設定失敗不畫占位；回來換成內容 | `SettingsContent.test.tsx` |
| 減少動態：`.skel` 的動畫為 none | 比照 `loadingStyles.test.ts` 讀 CSS |
| 動畫存在：`.skel` 帶 keyframes | 同上 |

## 10. Integration & Migration Notes

順序：Boundary 1，然後 2；3 等 1 與 #1095 的設定選單那一塊。三塊各自合併後 CI 都綠：1 只加樣式與元件，沒有人用它也不紅。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| #1095 版面還沒定 | 設定占位的結構可能要跟著調。已用「等 #1095」處理 |
| 模式數量固定 4 | 讀好之後的模式數來自 `settings.presets`，數量變了占位會差一格。可接受，只差一閃 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1095 | 不是，只是改同一個檔案：`styles.css`（它加階層樣式，這邊加 `.skel` 與占位間距）、`SettingsContent.tsx`（它改讀好之後的內容，這邊改讀取中分支）、`SettingsContent.test.tsx` | Boundary 1、2 不用等。Boundary 3 的占位結構要跟它改完的版面一致，所以 Boundary 3 `--blocked-by` #1095 本身（它的設定選單那一塊還沒開出來） |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1 第 1、4、5、6 條 | 6.2（沿用 `state.phase` 分支，不改） |
| Requirement 1 第 2、3 條 | 6.2 |
| Requirement 2 第 1、5、6 條 | 6.3 |
| Requirement 2 第 2、3 條 | 6.3 |
| Requirement 2 第 4 條 | 6.3「#1095」列 |
| Requirement 3 第 1、2、4 條 | 6.1 |
| Requirement 3 第 3 條 | 6.2、6.3 外層 |
