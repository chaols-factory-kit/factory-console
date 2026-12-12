# 技術設計 — settings-decide-mode

## 1. Overview

只改畫面與說法。`GateSettings`、`gates.json`、`factory.json` 的資料形狀不動，存的值照舊是 `stop`／`auto`。改的是 `SettingsContent.tsx` 的版面與開關方向、`LoosenDialog.tsx` 與 `GateCard.tsx` 的說法、`styles.css` 的階層樣式，以及 `CONTEXT.md` 加兩條詞。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 三個領域之間畫分隔線 | 改色彩、最大工人數量的功能與文字 |
| 決定模式區四層階層，開關打開是自動決定 | 改資料形狀、儲存流程、儲存列位置 |
| 規格一列加三個子關卡，含混合狀態 | 顯示暫停區 |
| 三處說法一致 | 動 `gates.json` 的格名（「站：格」） |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| A. 決定模式區 | `SettingsContent.tsx` 的版面、開關方向、規格開關、分隔線，以及 `styles.css` |
| B. 說法一致 | `SettingsContent.tsx` 模式排小字、`LoosenDialog.tsx`、`GateCard.tsx` |
| C. 詞彙 | `CONTEXT.md` 加「決定模式」「子關卡」 |

A 與 B 都改 `SettingsContent.tsx`，B 只動模式排那一行，排在 A 之後做（B `--blocked-by` A），避免同檔衝突。C 獨立。

## 4. Architecture

純前端元件改動。分組沿用 `stationOf(name)`：格名以全形冒號切出站名，站名「規格」底下三格是子關卡，「審查」「驗證」各一格。不新增資料來源，不新增 API。

```mermaid
flowchart TD
  A[決定模式 標題與副標] --> B[模式排]
  B --> C[規格 列]
  C --> D[子關卡 三格]
  B --> E[審查 列]
  B --> F[驗證 列]
```

| 層 | 字級／字重／色 | 縮排 |
|---|---|---|
| 決定模式（標題） | 最大、最粗、主色 | 0 |
| 模式 | 中、粗、主色 | 0 |
| 關卡 | 中、一般、主色 | 0 |
| 子關卡 | 小、一般、淡色，左邊細線 | 多一級 |

間距：子關卡之間與其上的關卡列小於關卡列與關卡列之間。

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/web/settings/SettingsContent.tsx` | 改：分隔線、標題、副標、說明、階層、開關方向、規格開關、拿掉開關旁文字 | A、B |
| `src/web/styles.css` | 改：階層樣式、分隔線、子關卡縮排 | A |
| `src/web/settings/LoosenDialog.tsx` | 改：「放掉」改「改成自動決定」 | B |
| `src/web/settings/GateCard.tsx` | 改：「自動」「停」改「自動決定」「人決定」 | B |
| `src/web/settings/SettingsContent.test.tsx` | 改：測試跟著新版面 | A、B |
| `src/web/settings/GateCard.test.tsx` | 改 | B |
| `src/web/nav/SettingsMenu.test.tsx` | 改：若斷言舊字樣 | A |
| `CONTEXT.md` | 改：「這個產品」加兩條 | C |

## 6. Components & Interfaces

### 6.1 決定模式區（Full Block）

畫的每個欄位與來源：

| 欄位 | 從哪來 |
|---|---|
| 標題「決定模式」、副標「開啟=自動決定」、一行說明 | 固定文字 |
| 模式排的模式名 | `GateSettings.presets[].name` |
| 模式排小字 | 由 `presets[].gates` 與 `gates` 算：`stop` 的數量 N |
| 站名、圖示 | `stationOf(g.name)` 的 `station`、`icon` |
| 子關卡名 | `stationOf(g.name).label`（需求與畫面、技術設計、拆任務） |
| 開關狀態 | `cells[g.id]`（`GateCell`：`stop`、`auto`、`unreadable`） |

規則：

- 一站只有一格（審查、驗證）：畫成一列「圖示、站名、開關」，不畫格名。開關 `aria-label` 用站名。
- 一站有多格（規格）：站列的開關狀態由底下各格算：全 `auto` 為打開，全 `stop` 為關掉，其餘 Mantine `Switch` 的 `indeterminate`。切換時三格一起設：混合或關掉切成 `auto`，全 `auto` 切成 `stop`。某一格是 `unreadable` 時，站列的開關不畫，寫「讀不懂」，子關卡各自照舊。
- 子關卡各一個開關：`checked = cells[id] === "auto"`；切換寫 `auto`（打開）或 `stop`（關掉）。
- `unreadable` 的格寫「讀不懂」不畫開關。
- 開關旁不放「停」「自動」。
- 不畫 `always_stop` 暫停區。`always_stop` 仍傳給 `LoosenDialog`（對話框的「照樣停的」不是設定畫面）。
- 領域之間用 `<hr>`（或 Mantine `Divider`）：最大工人數量與決定模式之間、色彩與最大工人數量之間；色彩區在 `SettingsMenu.tsx` 外層，分隔線放在外層與 `SettingsContent` 的接縫，實作時先讀 `SettingsMenu.tsx` 確認色彩區的位置。

邊界：`gates` 為空時決定模式區只畫標題與模式排。站名為空（格名沒有冒號）時，那一格照舊畫成沒有站標題的一列。

### 6.2 說法一致（Summary Only）

- 模式排小字：N 為 0 寫「全自動」，否則寫「N 關人決定」。
- `LoosenDialog`：標題與 `aria-label` 的「放掉」改「改成自動決定」。`costs.ts` 的 key 與內容不動。
- `GateCard`：`auto` 寫「自動決定」，`stop` 寫「人決定」，`unreadable` 照舊「讀不懂」。

### 6.3 詞彙（Summary Only）

`CONTEXT.md` 「這個產品」加兩條，文字照 requirements 的 Requirement 7。

## 7. Data Models

無變動。`GateCell` 仍是 `stop | auto | unreadable`。

## 8. System Flows

切開關：`onChange` → 更新 `cells` 狀態 → `touch()`。儲存時送出 `{ cells, parallel, sha }`，與現在相同。放鬆（`stop` 變 `auto`）的判斷 `released` 不變，所以切到打開仍會跳確認對話框。

這一塊沒有新增輪詢、計時器或請求，不排請求預算測試。畫面只在狀態改變時重畫。

## 9. Testing Strategy

| 測試 | 驗什麼 |
|---|---|
| `SettingsContent.test.tsx` | `auto` 的格開關是打開；切換存成正確值；規格開關三種狀態與一次切三格；混合切成全 `auto`；`unreadable` 寫「讀不懂」；審查、驗證沒有格名文字；開關旁沒有「停」「自動」；沒有暫停區文字；有副標與說明 |
| `SettingsContent.test.tsx` | 模式排小字「N 關人決定」「全自動」 |
| `LoosenDialog` 相關測試 | 標題文字 |
| `GateCard.test.tsx` | 「自動決定」「人決定」「讀不懂」 |
| `SettingsMenu.test.tsx` | 分隔線存在、三個領域順序 |
| 文件 | `CONTEXT.md` 含兩個新詞（以 grep 為準，不寫成測試） |

## 10. Integration & Migration Notes

順序：A，B，C 可並行但 B 等 A。無資料遷移。`ui/layout.html` 是畫面依據，實作站對照它。

## 11. Open Questions / Risks

- `SettingsMenu.tsx` 與色彩區的接縫位置還沒確認，實作站讀檔後決定分隔線放哪，不影響範圍。
- 實作站在樣式上有取捨的空間，層級的差異以 `ui/layout.html` 為準。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1018 | 不是，只是改同一個檔案（`GateCard.tsx`）。對方加的是旗標時不渲染，這裡改的是「自動」「停」的文字 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1 | 6.1 領域分隔線 |
| 2.1、2.2、2.3、2.4 | 6.1 標題、階層、說明；第 4 節層級表 |
| 3.1、3.2、3.3、3.4 | 6.1 一站一格與多格規則 |
| 4.1 | 6.1 副標 |
| 4.2、4.3、4.4 | 6.1 子關卡開關 |
| 4.5 | 6.1 開關旁不放文字 |
| 4.6、4.7 | 6.1 規格站列開關 |
| 4.8 | 6.1 `unreadable` |
| 5.1、5.2、5.3 | 6.2 |
| 6.1 | 6.1 不畫暫停區 |
| 7.1、7.2 | 6.3 |
