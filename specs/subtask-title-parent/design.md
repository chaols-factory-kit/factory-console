# 技術設計 — subtask-title-parent

## 1. Overview

電腦版任務頁頂端（`ThreeColHead`）的子任務寫法換掉：主任務移到大標題上面另起一小行，大標題只留「#N 子任務標題」，標題下面那行「主任務：#M」拿掉。只改前端顯示，不動 server、GitHub、API。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 任務頁頂端多一小行「主任務 #M 主任務標題」，整行可點 | 決定頁、手機版、首頁、鈴鐺等其他地方（見 requirements 範圍不包含） |
| 任務頁大標題拿掉 `of #M 主任務標題` | 改 `subtaskView` 的規則 |
| 拿掉「主任務：#M」 | 新增路由、按鈕、初始資料欄位 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 任務頁頂端改版 | 新元件 `ParentLine`、`ThreeColHead` 改用它、拿掉舊的連結與 `parentNumber` 屬性、樣式、測試 |

只有一塊。三個檔案互相咬住，拆開任何一塊合併後都不是綠的（舊測試會紅）。

## 4. Architecture

標題行有兩處用：決定頁（`Header.tsx`）與任務頁（`ThreeColHead.tsx`），目前都用 `TitleLine`。決定頁照舊，所以 `TitleLine` 不動。任務頁改成：

- 大標題：直接用 `useSubtask` 拿 `shown` 與 `full`，自己寫 `#N　shown`，`title` 屬性放 `full`。
- 主任務那一行：`ParentLine`，同樣用 `useSubtask`，`view.of` 是 `null` 就不畫。

不是子任務、關係讀不到、主任務不在清單，`subtaskView` 都回 `of: null` 與原標題，所以 Requirement 1 第 7、8、9 條與 2 第 5 條由它保證，不另寫判斷。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/task/ParentLine.tsx` | 新增：主任務那一小行 |
| `src/web/task/ThreeColHead.tsx` | 改：大標題自己組，頂端放 `ParentLine`，拿掉 `parentNumber` 與「主任務：#M」 |
| `src/web/task/TaskPage.tsx` | 改：不再傳 `parentNumber` 給 `ThreeColHead`（`parentNumberOf` 其他地方還用，不動） |
| `src/web/styles.css` | 改：加 `.parent-line`，拿掉 `.task-head-parent` 若無人用 |
| `src/web/task/TaskPage.test.tsx` | 改：原本查 `.task-head-parent` 的兩個測試改查 `.parent-line`，補其他驗收條件 |
| `.factory/contract.json` | 改：`allowance` 加 `.parent-line` 並寫理由（關係分批讀回來，截圖時間點不同，同 `.of-parent`） |

## 6. Components & Interfaces

### 6.1 ParentLine（Full Block：碰判斷與連結）

```
ParentLine({ number, title }): ReactNode
```

內部 `useSubtask({ number, title })` 拿到 `SubtaskView`。

| 畫面欄位 | 從哪來 |
|---|---|
| 「主任務」三個字 | 寫死 |
| `#M` | `view.of.number`（`SubtaskView`，已有） |
| 主任務標題 | `view.of.title`（已有，`null` 表示讀不到全名） |
| 連結目標 | `#/task/${view.of.number}`（與 `OfParent` 同一個路由） |
| `title` 屬性 | `view.of.title`，為 `null` 就不放 |

規則：

| 情況 | 畫出什麼 |
|---|---|
| `view.of === null` | 回 `null`，什麼都不畫 |
| `view.of.title !== null` | `<a class="parent-line" href=…>主任務 #M 標題</a>` |
| `view.of.title === null` | `<a class="parent-line" href=…>主任務 #M</a>` |

標題一律當文字節點放（React 預設），不用 `dangerouslySetInnerHTML`。樣式：`display: block`、`font-size: 13px`、`color: var(--mantine-color-dimmed)`、`white-space: nowrap`、`overflow: hidden`、`text-overflow: ellipsis`、`min-width: 0`，所以長標題截斷、不撐開頂端；`title` 屬性給滑鼠停上去的完整標題。

### 6.2 ThreeColHead（Summary Only）

標題 `<h2>` 內改成 `#N　shown`，`title={view.full}`。不是子任務時 `shown` 等於原標題，字串與改之前逐字相同。`ParentLine` 放在 `<h2>` 前面。狀態按鈕與 GitHub 連結那一列不動，只拿掉最後那個「主任務：#M」`span`。

## 7. Data Models

沒有新的資料。

## 8. System Flows

畫面每次重畫跑一次 `subtaskView`（查 Map，O(1)）。多久被叫一次：任務頁開著時每秒重畫一次（既有的時鐘）。一次做多少事：一次 Map 查詢與一次字串前綴比對，不讀檔、不打請求。`ParentLine` 與標題各呼叫一次，共兩次，成本可忽略，不新增輪詢或網路請求。

## 9. Testing Strategy

| 測試 | 檔案 |
|---|---|
| 子任務：`.parent-line` 存在、文字「主任務 #M 標題」、`href` 是 `#/task/M`、`title` 是完整標題；大標題只有「#N　子任務標題」且不含 `of #` | `TaskPage.test.tsx` |
| 標題含 `foo 第 3 塊：` 前綴：大標題拿掉，`title` 屬性是原標題 | 同上 |
| 主任務標題讀不到：只寫「主任務 #M」，仍是連結 | 同上 |
| 不是子任務、關係 loading、failed、主任務不在清單：沒有 `.parent-line`，大標題逐字等於原標題 | 同上 |
| 沒有任何 `主任務：` 字樣（子任務與非子任務） | 同上 |
| 主任務標題含 `<script>`：`.parent-line` 內沒有 script 元素，文字原樣 | 同上 |
| 狀態按鈕與 GitHub 連結仍在 | 同上 |
| 決定頁標題行仍有 `of #M`（Requirement 3.5） | 既有決定頁測試，確認仍通過 |
| 請求預算：任務頁子任務情況下，重畫不增加對 `/api/` 的請求 | 沿用 #794 既有的重畫計數測試，確認仍通過 |

Requirement 4：`seed-subtask.test.ts` 已涵蓋長標題主任務與非子任務（#794），實作站只確認它仍通過，缺的才補。

## 10. Integration & Migration Notes

一塊、一個 PR。#1954 同樣改 `ThreeColHead` 的 GitHub 連結那一段，已合併進預設分支（見 deps：#1960）；這一筆只拿掉它旁邊的「主任務：#M」，不動 GitHub 連結。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 與 #1953（麵包屑）、#1956、#1957 也動頂端 | 同一個檔案可能有並行修改，見下節 |
| 手機版仍有「主任務：#M」 | 照建議走，見 requirements |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.2、1.3、1.4、1.5 | 6.1 ParentLine |
| 1.6 | 6.1 規則表 `title === null` |
| 1.7、1.8、1.9 | 4 Architecture（`subtaskView` 回 `of: null`）、6.1 |
| 1.10 | 6.1（文字節點） |
| 2.1、2.3、2.4、2.5 | 6.2 ThreeColHead、4 |
| 2.2 | 6.2（拿掉 span） |
| 2.6 | 6.2（不動那一列） |
| 3.1、3.2、3.3、3.4、3.5、3.6 | 全部只改前端顯示；3.5 靠決定頁不動 `TitleLine` |
| 3.7 | 6.1（有「主任務」三字，淡色） |
| 3.8 | 4（`useSubtask` 是同步查 context，不等關係） |
| 4.1、4.2、4.3 | 9（沿用 #794 的初始資料與既有 scenario） |

## 跟別的規格重疊

| 編號 | 怎麼辦 |
|---|---|
| #1049（`.factory/contract.json`） | 不是同一個東西：它改 `preview.up_command` 與 `preview.scenarios`，這一筆只在 `allowance` 加一條選擇器。不用等 |
| #1954（`ThreeColHead.tsx`） | 已合併，不用等 |
| #1953、#1956、#1957、#1958 | 若它們也改 `ThreeColHead.tsx` 或 `styles.css`：只是改同一個檔案，加的不是同一個東西，不用等，不掛 blocked-by |
