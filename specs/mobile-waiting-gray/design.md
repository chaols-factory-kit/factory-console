# 設計文件 — mobile-waiting-gray

## 1. Overview

手機版底部分頁列的「待決定」那一格，在待決定任務共 0 筆時灰掉、不能點，左右滑跳過它。打開手機版時，親自決定的任務至少 1 筆才落到待決定頁，否則落到產線頁。正在看待決定頁時最後一筆被處理掉，畫面不動；離開之後才灰掉。

改的是 `specs/mobile-nav/`、`specs/mobile-swipe-tabs/` 做出來的外殼與滑動換頁。不新增請求、不新增讀取：筆數用 App 已經算的那一份。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 灰掉的判斷只有一處，分頁列、滑動、落點共用 | 桌面版任何改動 |
| 滑動時藍線的移動量跟著跳過的格數走 | 紅泡泡算法（只算親自決定，不動） |
| 落點只在載入後第一次判斷 | 待決定頁本身的內容與分段 |
| | 其他四格灰掉 |

## 3. Boundary Commitments

| 塊 | 內容 |
|---|---|
| A. 灰掉與跳過 | 筆數從 App 傳進外殼；分頁列灰掉；`neighborsOf` 與 Pager 跳過灰掉的那一格；藍線拖動量照跳過的格數換算 |
| B. 打開時的落點 | App 在載入後第一次判斷：沒有親自決定就把網址換成產線 |

B 只用既有的 `pending`，不用 A 新增的 `waitingTotal`。兩塊都改 `App.tsx`，但改的是不同地方，不用等：B 不等 A。

## 4. Architecture

```mermaid
flowchart LR
  App[App 算筆數] -->|pending 親自| Shell[MobileShell]
  App -->|waitingTotal 全部| Shell
  Shell -->|gray| Pager
  Shell -->|gray| TabBar[分頁列]
  App -->|第一次落點| Hash[網址換成產線]
```

| 名稱 | 說明 |
|---|---|
| gray | `waitingTotal === 0` 而且目前所在的格不是待決定。只在外殼算一次，往下傳 |
| 目前格是待決定時不灰 | 這就是「不用跳走，離開後回不來」：沒有另外的狀態要存，離開待決定那一格的那一刻，條件自然成立 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/App.tsx` | 改。算 `waitingTotal` 傳給外殼；第一次落點的 effect | A、B |
| `src/web/mobile/MobileShell.tsx` | 改。新增 `waitingTotal` 屬性；算 gray；那一格加 `aria-disabled`、不能點；gray 傳給 Pager | A |
| `src/web/mobile/Pager.tsx` | 改。`neighborsOf` 與窗格排列支援略過一格；藍線拖動量換算 | A |
| `src/web/mobile/mobile.css` | 改。灰掉的樣式 | A |
| `src/web/mobile/Pager.test.tsx` | 改。跳過的測試 | A |
| `src/web/mobile/MobileShell.test.tsx` | 改。灰掉的測試 | A |
| `src/web/App.test.tsx` 或同層既有的 App 測試 | 改。落點的測試 | B |

## 6. Components & Interfaces

### 6.1 筆數（Full Block）

| 欄位 | 在畫面這一側從哪拿 |
|---|---|
| 紅泡泡數字 | 既有 `pending`（`countByHandling(decisionQueue(badgeTasks, reviewGate), badgeHandling).owner`），不動 |
| 是否灰掉 | 新增 `waitingTotal: number \| null`，App 用同一個 `countByHandling(...)` 的結果算 `owner + parked + auto`。讀取中或 tasks 失敗是 `null`，不當 0（R1.6） |
| 目前在哪一格 | 既有 `tabOf(route, closedTask)` |

介面：

- `MobileShell` 新增屬性 `waitingTotal?: number | null`，預設 `null`（不灰）。
- `gray = waitingTotal === 0 && current !== "waiting"`。
- `neighborsOf(tab, skipWaiting = false)`：`skipWaiting` 為真時 `TAB_ORDER` 去掉 `waiting` 再找隔壁。`Pager` 新增屬性 `skipWaiting`，傳進 `neighborsOf`、`useSwipePager` 的 `index` 與 `count`。
- Pager 窗格：略過的那一格不畫窗格，已掛過的也卸掉（R2.3）。灰掉只會發生在目前格不是待決定的時候，所以不會卸掉目前窗格。
- 藍線：`--m-swipe` 乘上目前格到隔壁格在 `TABS` 裡差幾格（跳過時是 2）。換頁完成網址換掉後歸 0 的行為不變。

灰掉的那一格（R1.2、R1.7、R1.8）：

- 標 `aria-disabled="true"`，點擊 `preventDefault`，不換網址；鍵盤 Enter 同樣。
- 不畫紅泡泡。灰掉時 `waitingTotal === 0`，`pending` 必為 0，本來就不畫；仍明寫在條件裡，不靠巧合。
- 樣式用淡色加 `cursor: not-allowed`。

邊界條件：

| 情況 | 結果 |
|---|---|
| `waitingTotal` 是 `null` | 不灰（R1.6） |
| 在待決定頁或它底下的規格頁、答覆頁、審查頁、驗證頁，最後一筆被處理掉 | `current` 仍是 `waiting`，不灰、不跳走（R4.1）。離開後下一次算就灰（R4.2） |
| 灰掉時用返回鍵或手動輸入 `#/m` | 路由是 `m-home`，`current` 是 `waiting`，不灰，顯示待決定頁的空狀態（R4.3 針對分頁列與滑動，R4.4 針對這一頁） |
| 灰掉時從產線往右滑 | 隔壁是已完成（R2.1、R2.2） |

### 6.2 打開時的落點（Full Block）

| | |
|---|---|
| 觸發 | App 掛上後第一次，同時符合：手機版、`rawRoute.page === "m-home"`、還沒決定過 |
| 等什麼 | `pending !== null`（tasks 讀完）且 `relationsSettled`。親自決定的判法要看關係，沒等關係會把親自的當成別種 |
| 讀取失敗（R3.4） | `tasksFailed` 為真時直接決定，不等關係 |
| 決定 | `pending > 0`：什麼都不做。否則 `window.location.replace("#/m/line")` |
| 只做一次（R3.3） | `useRef` 記「決定過」。決定過、或決定之前網址已經離開 `m-home`（使用者先自己點了別格），都記成決定過，不再導 |
| 為什麼用 `replace` | 不在歷史裡留一筆 `#/m`，返回鍵不會回到導走前的樣子又被導一次 |

等的期間顯示的是待決定頁自己的讀取畫面（`tasks` 為 `null` 時 `MobilePageSkel`），不會先閃出內容再跳走。

## 7. Data Models

沒有新的資料。新增的 `waitingTotal` 是從既有任務清單算出來的一個數字，不存。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant A as App
  participant S as MobileShell
  U->>A: 開 #/m
  A->>A: 讀 tasks 與關係
  A->>A: 親自決定 0 筆？
  A->>U: 換成 #/m/line
  Note over S: 之後每次重讀，S 照 waitingTotal 與目前格算 gray
```

| 量 | 數字 |
|---|---|
| 多久被叫一次 | 灰掉判斷跟著 App 每次渲染，不另起計時器；筆數跟著既有輪詢，不新增輪詢 |
| 一次做多少事 | 一次比較，用的是 App 這一輪本來就算好的 `countByHandling` 結果，不多掃一次任務清單 |
| 落點 effect | 只在依賴變化時跑；決定過就直接返回 |

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 灰掉條件：0 筆灰、1 筆不灰、`null` 不灰、自動決定與待開工算進去、在待決定頁 0 筆不灰 | `MobileShell.test.tsx`（R1.1 到 R1.8、R4.2、R4.3） |
| 灰掉那一格點了網址不變、`aria-disabled`、沒有紅泡泡 | `MobileShell.test.tsx` |
| `neighborsOf` 跳過、不跳過、兩端 | `Pager.test.tsx`（R2.1 到 R2.4） |
| 灰掉時不掛待決定窗格，原本掛過的卸掉 | `Pager.test.tsx` |
| 藍線拖動量跳過時是兩格 | `Pager.test.tsx` |
| 落點：有親自、只有自動與待開工、0 筆、讀取失敗、先自己點走、第二次回 `#/m` 不導 | App 層測試（R3.1 到 R3.4） |
| 請求預算 | 一條測試：換頁與重讀一輪，`/api/load` 與輪詢的請求數不比改之前多（沿用既有 `home-request-budget-slim` 的數法），上限寫死 |
| 看得到的手感 | 驗證站證據：視窗 390×844，預覽 `?seed-board=empty`（0 筆待決定，見 `contract.json` 的「整張產線圖沒有任務」）錄「待決定灰掉、點不動、產線往右滑直接到已完成、開 `#/m` 落到產線」。這一項要真瀏覽器，不用核取方塊 |
| 看得到的手感：正在看時最後一筆被處理掉 | 驗證站證據：預覽 `?seed-poll-ms=2000&seed-poll-script=change:clear`，停在待決定頁，輪詢後畫面不動，離開後那一格灰掉。要真瀏覽器，不用核取方塊 |

## 10. Integration & Migration Notes

A 與 B 可以任意順序上線。只上 A：分頁列灰掉與滑動跳過，打開仍是待決定頁。只上 B：打開落到產線，分頁列照舊。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 沒有「只有自動決定」的預覽情境 | 現有 seed 沒有「有待決定任務但沒有親自決定」的現成情境。這一種由單元測試與 App 層測試蓋，驗證站證據不含它。要加情境是另一筆任務（要改 seed 與 `contract.json`）|
| 落點等關係的時間 | 關係讀得慢，產線頁晚一點才出現。換來的是不會把親自的誤判成別種。關係讀失敗時 `relationsSettled` 仍為真，照目前判法走 |
| 灰掉那一格目前頁是「待決定」的子頁 | 子頁（規格頁等）的 `current` 是 `waiting`，所以處理完最後一筆後留在子頁、分頁列不灰。符合 R4.1 與 R4.2 的字面，也是照建議走的猜測 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、1.2、1.3、1.4、1.6 | 6.1 筆數與 gray 條件 |
| R1.5、1.8 | 6.1 灰掉的那一格（紅泡泡條件） |
| R1.7 | 6.1 灰掉的樣式 |
| R2.1、2.2、2.3、2.4 | 6.1 `neighborsOf` 與 Pager 窗格 |
| R3.1、3.2、3.3、3.4 | 6.2 打開時的落點 |
| R4.1、4.2、4.3 | 6.1 邊界條件（`current !== "waiting"`） |
| R4.4 | 不動待決定頁，既有空狀態；6.1 邊界條件說明何時會顯示 |

塊對不到驗收條件的：無。

## 跟別的規格重疊

`push-spec.sh` 若印出重疊的規格，在這一節補一列一個編號。目前沒有已知的重疊。
