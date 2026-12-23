# 技術設計 — task-page-data-ready

## 1. Overview

電腦版任務頁放不上 `main[data-ready="true"]`。標記由外殼讀登記處決定（`src/web/ready/ReadyRegistry.tsx`）：頁面登記自己欠的項目，數量至少一項且全部完成才放，放了就閂住。

任務頁一次登記了這幾項：

| 項目 | 登記處 | 完成條件 |
|---|---|---|
| `load:specs`、`load:traces`、`load:relations` | `src/web/App.tsx` 的 `taskBody` | 該類讀取畫面那一列是 done 或 fail |
| `closed` | 同上 | 已關任務關係讀完 |
| `spec`、`full` | `src/web/task/TaskRoute.tsx` | 規格不在讀取中、完整版不在讀取中 |
| `found` | `src/web/task/TaskPage.tsx` | 找得到任務，或重讀已結束 |
| `queue` | `src/web/task/stations/Ship.tsx` | 合併佇列讀到 |

這一輪只從 code 縮小到這幾項，沒有重現。所以實作的第一步是**先寫一個會紅的測試重現，再修**，不先猜。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 任務頁在 seed 模式讀完就放標記 | 讓任務頁讀得更快（#2399、#2400） |
| 標記出現時三欄都不是骨架 | 改首頁與手機版的登記 |
| 讀失敗也算讀完 | 改登記處的閂鎖規則（它被首頁與手機版共用） |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| A. 重現並修沒報完成的項目 | 在任務頁的三個 seed 任務上重現「等不到標記」，找出沒報完的那一項並修好。對到 Requirement 1 |
| B. 三欄讀完才放標記 | 左欄、中欄、右欄各自登記一項，讀完（含失敗）才算完成。對到 Requirement 2。Requirement 3 靠不動別的頁來滿足，由 A、B 的測試一起守 |

B 在 A 之後：A 讓標記放得上，B 才能驗它放得對。

## 4. Architecture

不新增機制。沿用 `useReadyWhen(key, done)`。修正落在「某一項的完成條件」或「登記的時間點」，不在登記處本身。

任務連結抽屜用自己的 `ReadyRegistry`（`src/web/taskDrawer/DrawerTask.tsx`），共用 `TaskRoute`。所以改 `TaskRoute` 的登記時，抽屜那一份也會跟著變，只是登記到它自己的處，不影響底下那一頁。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/ready/ReadyPages.test.tsx` | 加三個 seed 任務的重現測試與三欄測試 |
| `src/web/task/TaskRoute.tsx` | 可能改：`spec`、`full` 的完成條件 |
| `src/web/task/TaskPage.tsx` | 可能改：`found`；三欄登記 |
| `src/web/task/stations/Ship.tsx` | 可能改：`queue` 的完成條件 |
| `src/web/App.tsx` | 可能改：`taskBody` 裡的外層登記 |

「可能改」的意思：哪一支要改，要等重現之後才知道。實作站在 PR 內文寫出實際改了哪幾支與原因，不在清單裡的檔案不動。

## 6. Components & Interfaces

### 6.1 找出沒報完成的項目（Full Block）

做法：測試把任務頁掛在 `ReadyRegistry` 底下，seed 模式讀 `#/task/112`、`#/task/113`、`#/task/9111`，在上限時間後列出「已登記而未完成」的項目名稱。名稱就是答案。

修正只准是下面三種，依查到的原因選：

| 原因 | 修法 |
|---|---|
| 完成條件有一個永遠不成立的狀態（例如 `idle` 一直停著） | 改條件，讓那個狀態算完成或會往下走 |
| 登記晚於閂鎖：項目在別的項目全完成之後才登記 | 讓它在第一次繪製就登記，不在子元件或 effect 之後 |
| 讀失敗沒有轉成完成 | 失敗轉成完成，並畫出失敗說明（Requirement 2 第 3 條） |

**不准**：把登記拿掉讓標記更容易放上。那會讓標記在三欄沒讀完時就出現，違反 Requirement 2。

邊界條件：已關任務（`closed`）、規格關卡的任務（`spec` 在 effect 跑之前是 idle）、尚未上線的任務（`Ship` 沒有掛 `Steps`，所以不登記 `queue`）。三個 seed 任務至少各涵蓋其中一種，測試名稱寫出涵蓋哪一種。

### 6.2 三欄登記（Full Block）

左欄、中欄、右欄各登記一項：`col-left`、`col-middle`、`col-right`。

| 欄位 | 畫的東西從哪來 | 完成條件 |
|---|---|---|
| 左欄 | 已有：`TaskPageBody` 收到的 `tasks`、`relations`、`spec` | 它用到的那幾類不是 loading |
| 中欄 | 已有：站的內容，依選中的站；各站自己的讀取（規格、PR 詳細、佇列） | 選中那一站的讀取不是 loading；沒讀取的站直接完成 |
| 右欄 | 已有：待決定、關係 | 關係不是 loading |

具體每一欄的完成條件，要對照該欄現在顯示骨架的條件，**同一個旗標驅動兩邊**：骨架在就是未完成，骨架不在就是完成。不另寫第二份判斷，免得兩份對不上。這就是 Requirement 2 第 2 條。

沒有新的資料來源，不新增欄位，不加請求。

### 6.3 抽屜與其他頁（Summary Only）

抽屜保持自己的登記處；首頁與手機版不動。以測試守住，不改它們的程式。

## 7. Data Models

沒有。

## 8. System Flows

| 步驟 | 說明 |
|---|---|
| 1 | 開網址，`App` 依路由把 `routeKey` 交給 `ReadyRegistry` |
| 2 | 任務頁掛上，各項登記，完成條件隨讀取變化 |
| 3 | 全部完成，登記處放 `ready`，閂住 |
| 4 | `Shell` 把 `main` 加上 `data-ready="true"` |

多久被叫一次：登記只在掛上與完成條件變化時各一次，沒有輪詢，沒有計時器。一次做多少事：一次 reducer 更新，不讀資料、不發請求。這一筆不新增反覆被叫的東西，所以不排請求預算測試。

## 9. Testing Strategy

全部放 `src/web/ready/ReadyPages.test.tsx`，跑在 `checks.json` 的 `commands.test`。

| 測試 | 對到 |
|---|---|
| seed 模式 `#/task/112`、`#/task/113`、`#/task/9111` 各一個：在上限內 `main` 帶 `data-ready="true"` | Requirement 1 |
| 標記出現的那一刻，三欄都沒有 `role="status"` 的骨架 | Requirement 2 第 1、2 條 |
| 讓某一欄讀取失敗：標記照樣出現，欄內有失敗說明 | Requirement 2 第 3 條 |
| 首頁與手機版既有的標記測試維持綠 | Requirement 3 第 1、2 條 |
| 抽屜開著時，底下那一頁的標記不被抽屜的登記改變 | Requirement 3 第 3 條 |

驗證站的證據用 `.factory/contract.json` 的 `preview.scenarios` 裡已有的情境，都造得出來，不用新增：

| 要錄的 | 情境 |
|---|---|
| 直接開任務頁，標記放上，三欄讀完 | 「整座工廠讀得慢」，開 `#/task/112` |
| 一欄讀取失敗，標記照樣放上 | 「一類資料讀取失敗：規格」，開 `#/task/112` |

等 `main[data-ready="true"]` 之後截圖。#113 與 #9111 靠第 9 節的測試守，不另錄。

## 10. Integration & Migration Notes

單一 PR 內兩塊依序做。沒有資料遷移，沒有設定改動，沒有 `contract.json` 改動。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 根因未知 | 候選有七八個，沒有重現。若重現後發現原因在登記處本身，而不是某一項的完成條件，要停下來回報，因為登記處被首頁與手機版共用 |
| 三個 seed 任務可能不是同一個原因 | 每一個各自重現，各自記錄 |
| 6.2 的完成條件要跟骨架同一個旗標 | 若某一欄的骨架不是由單一旗標驅動，要先把旗標收成一個，這會多動那一欄的檔案，實作站在 `_偏離原計畫_` 寫明 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2492 | 不是，只是改同一個檔案 `src/web/task/TaskPage.tsx`。對方改驗證站的底部列，這一份加三欄登記 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| Requirement 1 第 1、2、3 條 | 6.1 找出沒報完成的項目 |
| Requirement 2 第 1、2 條 | 6.2 三欄登記 |
| Requirement 2 第 3 條 | 6.1 的第三種修法與 6.2 的完成條件 |
| Requirement 3 第 1、2 條 | 6.3，由第 9 節的既有測試守 |
| Requirement 3 第 3 條 | 6.3，由第 9 節的抽屜測試守 |

每一塊都對得到驗收條件，每條驗收條件都對得到一塊。
