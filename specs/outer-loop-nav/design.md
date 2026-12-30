# 設計文件 — outer-loop-nav

## Overview

電腦版主導覽多一格「外迴圈」，「動作」選單拿掉那一項，介面上的「工廠外迴圈」一律改成「外迴圈」。只改畫面與 server 回給畫面的字。不改網址、不改資料、不改任何寫到 GitHub 的動作。

## Goals / Non-Goals

**Goals：**

- 主導覽依序是產線、已完成、更新日誌、外迴圈、用量。
- 外迴圈、外迴圈紀錄、與腳手架差異三頁亮「外迴圈」。
- `src/` 底下不再有「工廠外迴圈」這五個字，程式註解與測試也一起改。

**Non-Goals：**

- 手機版底部分頁列與它亮哪一格：照現在。
- 網址、頁面的內部代號 `outer-loop`、開頁次數記的種類、API：照現在。
- 「啟動外迴圈」的名稱、位置與行為：照現在。
- `docs/` 底下的字與以前寫下的紀錄：是當時的紀錄。
- 樣式：主導覽與頂端那一條本來就會換行。

## Boundary Commitments

只有一個 Boundary：**外迴圈入口與名稱**。

改名與加主導覽改的是同一批檔案。拆成兩筆會互相等，廠主也要多看一次證據。

## Architecture

**框名直接改值。** `Box` 與 `GateName` 的「工廠外迴圈」既是程式裡的值，也是畫面上印的字。兩個型別的值改成「外迴圈」。

| 做法 | 取捨 |
|---|---|
| 改值（採用） | 漏改的地方型別檢查會紅 |
| 值不動，畫面上另外換字 | 印框名的地方散在卡片、鈴鐺、桌面通知等處。漏一處型別檢查看不出來 |

改值不影響存下來的東西：

| 存下來的 | 有沒有框名 |
|---|---|
| 磁碟上的 GitHub 快取 | 沒有。任務停在哪一框是每次讀取時算的 |
| 鈴鐺的已讀紀錄 | 沒有。通知編號由任務編號、種類代號、時間組成 |
| 新到提醒記過哪幾筆 | 只在分頁的記憶體 |
| 開頁次數 | 記種類代號 `outer-loop`，名稱是顯示時才查 |

**主導覽只加一格。** 導覽鍵多一個 `outer`。展示版在畫主導覽時濾掉它。展示版打外迴圈三頁的網址本來就轉到別頁，所以不會出現「該亮的那一格沒畫」。

## File Structure Plan

| 檔案 | 改什麼 |
|---|---|
| `src/shared/model.ts` | `Box` 的值改名 |
| `src/shared/gate-notify.ts` | `GateName` 的值改名 |
| `src/shared/page-opens.ts` | `outer-loop` 那一種的顯示名稱 |
| `src/shared/outer-loop.ts` | 註解 |
| `src/server/routes/read.ts` | 外迴圈任務的框名 |
| `src/server/notify/derive.ts` | 通知的框名與註解 |
| `src/server/routes/actions.ts` | 被擋下的訊息 |
| `src/server/app.ts` | 註解 |
| `src/server/routes/outer.ts` | 註解 |
| `src/server/routes/outer-actions.ts` | 註解 |
| `src/web/nav/navModel.ts` | 導覽鍵多 `outer`，三頁亮它，路徑改字，外迴圈頁沒有路徑 |
| `src/web/nav/NavBar.tsx` | 主導覽多一格，展示版濾掉 |
| `src/web/nav/ActionMenu.tsx` | 拿掉打開外迴圈頁那一項 |
| `src/web/icons/index.ts` | 框名對圖示的鍵改名，拿掉沒人用的 `ActionOuterPage` |
| `src/web/task/chipKind.ts` | 框名對種類的鍵改名 |
| `src/web/taskDrawer/DrawerTask.tsx` | 抽屜的連結改字 |
| `src/web/outer/OuterLoopPage.tsx` | 頁面標題、手機版路徑、註解 |
| `src/web/outer/OuterLoopPage.module.css` | 註解 |
| `src/web/factorylog/FactoryLogPage.tsx` | 手機版路徑中段 |
| `src/web/scaffold/ScaffoldDiffPage.tsx` | 手機版路徑中段 |
| `src/web/mobile/MobileHome.tsx` | 手機版待決定卡的框名 |
| `src/web/mobile/MobileMore.tsx` | 「更多」那一項的字 |
| `src/web/App.tsx` | 註解 |
| `src/web/route.ts` | 註解 |
| `src/web/map/taskHref.ts` | 註解 |
| `src/shared/page-opens.test.ts` | 改名稱 |
| `src/server/notify/outer.test.ts` | 改框名 |
| `src/server/outer-tasks.test.ts` | 改框名 |
| `src/server/routes/actions.outer.test.ts` | 改訊息 |
| `src/web/nav/navModel.test.ts` | 改亮哪一格與路徑 |
| `src/web/nav/NavBar.test.tsx` | 四格改五格 |
| `src/web/nav/NavBar.showcase.test.tsx` | 新增：展示版主導覽四格 |
| `src/web/nav/TopBar.test.tsx` | 四格改五格，選單三項 |
| `src/web/nav/ActionMenu.test.tsx` | 選單三項 |
| `src/web/nav/ActionMenu.outer.test.tsx` | 選單沒有那一項，「更多」改字 |
| `src/web/nav/ActionMenu.outer.showcase.test.tsx` | 改字 |
| `src/web/task/taskRoute.test.tsx` | 四格改五格 |
| `src/web/task/chipKind.test.ts` | 改框名 |
| `src/web/mobile/MobileShell.test.tsx` | 「更多」那一項的字 |
| `src/web/factorylog/FactoryLogPage.test.tsx` | 改路徑與亮哪一格 |
| `src/web/outer/OuterLoopPage.test.tsx` | 改標題與路徑 |
| `src/web/outer/OuterDecide.test.tsx` | 改字 |
| `src/web/outer/OuterLoop.showcase.test.tsx` | 改字 |
| `src/web/outer/outerTask.test.tsx` | 改卡片與抽屜的字 |
| `src/web/scaffold/ScaffoldDiffPage.test.tsx` | 改路徑 |
| `src/web/scaffold/ScaffoldDiffPage.app.test.tsx` | 改字 |
| `src/web/route.test.ts` | 測試名稱改字 |
| `src/web/load/pageNeeds.test.ts` | 測試名稱改字 |
| `src/web/notify/desktop.test.ts` | 加一條：標題寫「到了外迴圈」 |

## Components & Interfaces

### 外迴圈入口與名稱（Summary Only）

型別兩處改值，一處多一個值：

| 型別 | 改動 |
|---|---|
| `Box` | 「工廠外迴圈」改「外迴圈」 |
| `GateName` | 「工廠外迴圈」改「外迴圈」 |
| `NavKey` | 多一個 `outer` |

`navModel` 只改電腦版那三條路徑。`m-` 開頭的路由照舊，手機外殼用自己的分頁對照，不讀它。

| 路由 | 亮哪一格 | 路徑 |
|---|---|---|
| `outer-loop` | `outer` | 空的 |
| `factory-log` | `outer` | 產線 / 外迴圈 / 外迴圈紀錄 |
| `scaffold-diff` | `outer` | 產線 / 外迴圈 / 與腳手架差異 |

主導覽新的一格是 `{ key: "outer", label: "外迴圈", href: "#/outer-loop" }`，排在更新日誌與用量之間。沒有圖示，沒有筆數。

畫面上每一個字從哪裡來：

| 畫面上的地方 | 來源 |
|---|---|
| 主導覽那一格的字與網址 | `MainNav` 裡寫死的清單 |
| 主導覽亮哪一格 | `navModel(route).current` |
| 電腦版路徑 | `navModel(route).crumbs` |
| 手機版路徑 | 三個頁面各自寫死的 `MOBILE_CRUMBS` |
| 外迴圈頁還沒讀到、讀取失敗的標題 | `OuterLoopPage` 寫死 |
| 電腦版待決定卡的框名 | `task.place.box`（`Box`） |
| 手機版待決定卡的框名 | `MobileHome` 的 `kindText` 寫死 |
| 鈴鐺與新到提示的框名 | 通知的 `from.box`、`to.box`（`Box`） |
| 桌面通知的標題 | `PendingGate.gate`（`GateName`） |
| 抽屜的連結 | `DrawerTask` 寫死 |
| 每一頁被打開幾次 | `src/shared/page-opens.ts` 的名稱表 |
| 被擋下的訊息 | `OUTER_TASK` |
| 手機版「更多」那一項 | `MobileMore` 寫死 |

全部是現有的來源，不加欄位、不加介面。

## Data Models

不改。

## System Flows

主導覽的「外迴圈」是一般連結，只換網址的 `#` 後面那一段。不重新載入，不打新的請求，不送任何事件。沒有新的輪詢或計時器。

## Testing Strategy

測試驗全部驗收條件的字與亮起哪一格，改的是上表那些測試檔。另外要有：

- 展示版主導覽只有四格，沒有「外迴圈」。
- 桌面通知的標題寫「到了外迴圈」。
- `src/` 底下找不到「工廠外迴圈」。

預覽錄得到與錄不到的：

| 要看的 | 怎麼造 |
|---|---|
| 主導覽、「動作」選單、手機版「更多」與底部分頁列 | 預設的初始資料 |
| 外迴圈頁亮哪一格、沒有路徑 | 情境「外迴圈頁：各種狀態」，`?seed-outer=decide` |
| 待決定卡與鈴鐺寫「外迴圈」 | 同上。那一筆外迴圈任務是 #9960 |
| 外迴圈紀錄頁的路徑 | 預設的初始資料，網址 `#/outer-loop-log` |
| 與腳手架差異頁的路徑 | 情境「腳手架差異：有新版」，網址 `#/scaffold-diff` |
| 每一頁被打開幾次 | 情境「每一頁：預設」 |
| 窄視窗換行、沒有橫向捲軸 | 寬 640 開首頁 |

只靠測試的：抽屜的連結、桌面通知、被擋下的訊息、標題讀取失敗、展示版。預覽沒有走得到它們的路。

## Integration & Migration Notes

一個 PR，沒有上線順序。沒有資料要搬。

## Open Questions / Risks

沒有要廠主回答的。

| 風險 | 影響 | 處理 |
|---|---|---|
| 上線當下還開著的舊分頁，讀到新框名對不到圖示 | 剛好有外迴圈任務在等廠主時，那個分頁可能變空白 | 重新整理就好。不另外做相容 |
| 電腦版視窗很窄時，五格會換行 | 頂端那一條變高 | 需求寫的就是換行 |

## Requirements Traceability

| 驗收條件 | Boundary | 做在哪裡 |
|---|---|---|
| 1.1 主導覽五格與順序 | 外迴圈入口與名稱 | `NavBar.tsx` |
| 1.2 按了打開外迴圈頁 | 外迴圈入口與名稱 | `NavBar.tsx` |
| 1.3 三頁只亮「外迴圈」 | 外迴圈入口與名稱 | `navModel.ts` |
| 1.4 網址不變 | 外迴圈入口與名稱 | 不改路由，現有路由測試守著 |
| 1.5 展示版不顯示 | 外迴圈入口與名稱 | `NavBar.tsx` |
| 1.6 窄視窗換行 | 外迴圈入口與名稱 | 現有樣式 |
| 2.1 選單不列那一項 | 外迴圈入口與名稱 | `ActionMenu.tsx` |
| 2.2 選單三項 | 外迴圈入口與名稱 | `ActionMenu.tsx` |
| 2.3 手機照舊列「啟動外迴圈」 | 外迴圈入口與名稱 | `MobileMore.tsx` 不動那一項 |
| 3.1 介面一律寫「外迴圈」 | 外迴圈入口與名稱 | 上面的字來源表 |
| 3.2 讀取中與失敗的標題 | 外迴圈入口與名稱 | `OuterLoopPage.tsx` |
| 3.3 待決定的卡 | 外迴圈入口與名稱 | `read.ts`、`MobileHome.tsx` |
| 3.4 鈴鐺與桌面通知 | 外迴圈入口與名稱 | `derive.ts`、`gate-notify.ts` |
| 3.5 抽屜的連結 | 外迴圈入口與名稱 | `DrawerTask.tsx` |
| 3.6 每一頁被打開幾次 | 外迴圈入口與名稱 | `page-opens.ts` |
| 3.7 被擋下的訊息 | 外迴圈入口與名稱 | `actions.ts` |
| 4.1 外迴圈頁沒有路徑 | 外迴圈入口與名稱 | `navModel.ts` |
| 4.2 紀錄頁的路徑 | 外迴圈入口與名稱 | `navModel.ts` |
| 4.3 差異頁的路徑 | 外迴圈入口與名稱 | `navModel.ts` |
| 4.4 中段連回外迴圈頁 | 外迴圈入口與名稱 | `navModel.ts` |
| 4.5 手機版外迴圈頁的路徑 | 外迴圈入口與名稱 | `OuterLoopPage.tsx` |
| 4.6 手機版另兩頁的中段 | 外迴圈入口與名稱 | `FactoryLogPage.tsx`、`ScaffoldDiffPage.tsx` |
| 5.1 「更多」那一項的字 | 外迴圈入口與名稱 | `MobileMore.tsx` |
| 5.2 按了打開手機版外迴圈頁 | 外迴圈入口與名稱 | `MobileMore.tsx` 連結不動 |
| 5.3 底部五格 | 外迴圈入口與名稱 | 不改 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3435 | 不是，只是改同一個檔案。它給 `Task` 加 `wont_do`，這一筆改框名的值與畫面上的字 | 不用等 |
