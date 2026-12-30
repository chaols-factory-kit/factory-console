# 設計文件 — outer-loop-running-group

## 1. Overview

「工廠外迴圈」頁的六站那一排，在 `phase` 是 `finding` 時換一種畫法：前三站包成一組，框住，只寫一個「進行中」，三站不是按鈕。其他 `phase` 照舊。只改網頁這一側，資料、路由、預覽資料都不動。

這份取代 `specs/outer-loop-page/design.md` 第 11 節問題 2「三站一起標進行中」的畫法。那一份不改。

## 2. Goals / Non-Goals

**做：**

- 六站在 `finding` 時的分組、外觀、鍵盤與報讀器。
- 電腦、390 寬手機、淺色、深色。

**不做：**

- 顯示做到三站裡的哪一站。資料沒有，要先改腳手架。
- 標題、開始時間、那一站的內容、「以前改過的」。

## 3. Boundary Commitments

| Boundary | 包含什麼 |
|---|---|
| 六站分組 | `finding` 時的框、「進行中」、三站不能點、念法、手機與深色樣式、測試 |

只有一個。改的是同一個元件與它的樣式，拆開合併不出看得到的東西。

## 4. Architecture

`Stations` 收到的 `view` 不變。它看 `view.phase`，決定前三站是三顆按鈕，還是一組不能點的站。

```mermaid
flowchart LR
  A --> B
  B -->|1| C
  B -->|2| D
```

| 代號 | 是什麼 |
|---|---|
| A | `useOuterLoop` 讀到的 `OuterView` |
| B | `Stations` |
| C | 一組三站加後三顆按鈕 |
| D | 六顆按鈕，照現在 |
| 1 | `phase` 是 `finding` |
| 2 | 其他 `phase` |

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/web/outer/Stations.tsx` | `finding` 時把前三站包成一組 | 六站分組 |
| `src/web/outer/OuterLoopPage.module.css` | 框、「進行中」、組裡的站、手機與深色 | 六站分組 |
| `src/web/outer/OuterLoopPage.test.tsx` | 改「還在跑」那幾條，加分組的測試 | 六站分組 |

## 6. Components & Interfaces

### Boundary：六站分組（Summary Only）

`Stations` 的 props 不變。畫面照 `ui/running-group.html`。

**結構（只在 `finding`）：**

| 層 | 屬性 | 內容 |
|---|---|---|
| 外層 | `role="listitem"`，佔三站的寬 | 包下面那一組 |
| 那一組 | `role="group"`、`aria-label="找問題、查原因、分層級，進行中"`、`aria-current="step"` | 三站與「進行中」 |
| 三站的列 | `role="list"`，三個 `role="listitem"` | 圈加站名。不是按鈕，不帶 `aria-current`、`aria-pressed`，沒有 `tabindex` |
| 「進行中」 | `aria-hidden="true"` | 念法已經在那一組的名稱裡 |

後三站照現在的按鈕畫。`finding` 時 `reached` 只有前三站，所以它們是還沒走到、不能點。

組裡的三站保留 `data-station` 與 `data-state="now"`，讓測試照舊認得出。按鈕的藍圈與粗體只掛在按鈕的樣式上，組裡的站用自己的樣式，所以吃不到。

`aria-pressed` 原本為 `finding` 開的特例拿掉。

**樣式：**

| 部分 | 做法 |
|---|---|
| 框 | 畫在外圈，不推擠裡面，六個圈維持同一條水平線。2px、圓角 10px。淺色 `blue-3`，深色 `blue-8`。不攔滑鼠 |
| 組裡的站 | 排法與字大小跟按鈕相同（含手機那一組）。一般字色、一般字重、沒有底色。圈是灰框，號碼照舊 |
| 「進行中」 | 框裡、三個站名下面、置中。`blue-light` 底、`blue-light-color` 字、12px 粗體，前面一個圓點 |
| 兩站之間的線 | 現在只認「站接著站」。「開任務」前面變成那一組，要補上這一種，線才不會斷 |

顏色只用主題變數。深色照其他頁的寫法，用 `data-mantine-color-scheme` 的選擇器。

**畫面上的欄位與來源：**

| 畫面上的字或樣子 | 從哪裡來 |
|---|---|
| 要不要分組 | `OuterView.phase` 是 `finding` |
| 組裡是哪三站 | `OuterView.reached`，`finding` 時就是前三站 |
| 站名、號碼、順序 | `OUTER_STATIONS` |
| 站的圖示 | `OuterStationIcon` |
| 「進行中」、那一組的名稱 | 固定的字加三個站名 |
| 後三站能不能點、打不打勾 | `OuterView.reached`、`OuterView.station`，照現在 |

## 7. Data Models

不改。

## 8. System Flows

沒有新的請求。`useOuterLoop` 照舊每 10 秒讀一次。`phase` 從 `finding` 變成 `deciding` 的那一次讀取，框消失，前面的站打勾、點得開，「決定」是選中的。這是現在就有的行為。

沒有新增輪詢或計時器。

## 9. Testing Strategy

| 驗什麼 | 怎麼看 |
|---|---|
| `running` 有且只有一組，名稱對，「進行中」只出現一次 | 測試 |
| `running` 六站沒有一個點得下去；三站不是按鈕，組裡沒有可聚焦的東西 | 測試。現有判斷「能不能點」的小工具要一起改，不然不是按鈕的站會被算成能點 |
| `running` 只有那一組帶 `aria-current`，沒有任何一站帶 `aria-pressed="true"` | 測試 |
| `waiting`、`decide`、`done`、`nothing`、`failed`、`closed` 等沒有那一組，六站跟現在一樣 | 測試。現有的狀態表照舊要綠 |
| `decide` 前四站打勾、點得開，「決定」選中 | 現有測試 |
| 框、顏色、390 寬不重疊不左右捲、深色讀得清楚 | 驗證站證據。測試看不到版面 |

畫面證據用登記的情境「外迴圈頁：各種狀態」：`?seed-outer=running` 與 `?seed-outer=decide`。不用新增情境。

## 10. Integration & Migration Notes

一筆子任務做完即可上線。沒有資料要搬。

## 11. Open Questions / Risks

沒有要廠主答的。

| 風險 | 說明 |
|---|---|
| 沒有用真的報讀器聽過 | 測試只看得到屬性。各家報讀器念分組的方式可能不同 |
| 線跨過框 | 「分層級」到「開任務」的線會穿過藍框右緣，照方案畫 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 用一個框圈住前三站 | 六站分組 |
| 1.2 只寫一個藍色的「進行中」 | 六站分組 |
| 1.3 沒有底色、藍圈、粗體 | 六站分組 |
| 1.4 不能點 | 六站分組 |
| 1.5 後三站不在框裡、是還沒走到的樣子 | 六站分組 |
| 1.6 停在「決定」不畫框 | 六站分組 |
| 1.7 前面的站打勾 | 六站分組（照現在，不能弄壞） |
| 1.8 前面的站點得開 | 六站分組（照現在，不能弄壞） |
| 1.9 「決定」是選中的 | 六站分組（照現在，不能弄壞） |
| 1.10 其他狀態不變 | 六站分組 |
| 2.1 焦點不停在三站 | 六站分組 |
| 2.2 念得出這一組正在進行 | 六站分組 |
| 2.3 只有那一組是目前步驟 | 六站分組 |
| 3.1 手機照 1 與 2 畫 | 六站分組 |
| 3.2 390 寬不重疊 | 六站分組 |
| 3.3 390 寬沒有橫向捲軸 | 六站分組 |
| 3.4 深色讀得清楚 | 六站分組 |
