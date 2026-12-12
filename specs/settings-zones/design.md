# 技術設計 — settings-zones

## 1. Overview

設定選單的三個領域（外觀、工人數、決定模式）各管各的。畫面這一半：改名、工人數輸入框縮窄、規格那一列拿掉開關、開關裡寫字並靠右、兩組各自的還原與儲存。伺服器那一半：存設定的事件原本一次改 `dispatch.gates` 與 `dispatch.parallel`，改成可以只改其中一個。

不動資料形狀（`factory.json`、`gates.json`、`GateSettings`）。不動讀設定的路徑。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | Requirement 1 到 7 |
| Non-Goals | 占位本身（#1106）；`LoosenDialog` 的文字；`GateCard.tsx` 與其他頁的說法；派工讀設定的方式；外觀的功能 |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 設定分開存（server） | `commitFactoryJson` 與 `patch` 可以只改五格、或只改工人數；路由收兩種請求 |
| 2 | 外觀改名 | 「色彩」改「外觀」，`SPEC.md` 與 `docs/tech-spec.md` 的「最大工人數量」改「工人數」 |
| 3 | 設定內容版面與各自存檔 | `SettingsContent` 與樣式：工人數、決定模式兩區各自的草稿、還原、儲存；開關寫字、靠右；拿掉副標、說明、規格列開關 |
| 4 | 占位對齊 | 讀取中的占位與 3 的版面一致。等 #1106 的設定占位合併才做 |

順序：1 與 2 互不相干，可並行。3 等 1（要打新的請求形狀）。4 等 3 與 #1106。

## 4. Architecture

```mermaid
flowchart LR
  A[SettingsContent] -->|只送五格 + sha| R[POST /api/settings]
  B[SettingsContent] -->|只送工人數 + sha| R
  R --> W[commitFactoryJson]
  W --> P[patch]
  P --> F[factory.json 的 dispatch.gates 或 dispatch.parallel]
```

| 步 | 說明 |
|---|---|
| 兩區各一份草稿 | 工人數的草稿（`parallelText`）與決定模式的草稿（`cells`）本來就是兩個 state，只差儲存時合送。改成各送各的 |
| 存完 | 只讀回 `settings`（拿新的 `factory_sha` 與已存值），只把**剛存的那一區**的草稿換成已存值；另一區草稿不動 |
| 選單關掉 | `SettingsMenu` 關掉就卸載 `SettingsContent`，草稿隨之消失。再打開重讀。Requirement 5 靠這個，不另寫還原邏輯，只加測試鎖住 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/server/events/factoryJson.ts` | 改：`patch` 的 `cells`、`parallel` 各自可省略，至少一個 | 1 |
| `src/server/events/factoryJson.test.ts` | 改：只改一個欄位時另一個一字不動 | 1 |
| `src/server/events/factoryJson.event.test.ts` | 改：commit 訊息與只送一個欄位的事件 | 1 |
| `src/server/events/writer.ts` | 改：`commitFactoryJson` 的參數可省略其中一個，驗值只驗有送的；commit 訊息照改了哪個寫 | 1 |
| `src/server/routes/actions.ts` | 改：`/api/settings` 收「只有五格」或「只有工人數」，兩個都沒有才失敗 | 1 |
| `src/server/settings/gates.test.ts` | 改：若測到存設定的請求 | 1 |
| `src/web/nav/SettingsMenu.tsx` | 改：「色彩」改「外觀」；底部的 `saveSlot` 拿掉 | 2、3 |
| `src/web/nav/ThemeMenu.tsx` | 改：`aria-label` | 2 |
| `src/web/nav/ThemeSwitch.tsx` | 改：`aria-label` | 2 |
| `src/web/nav/SettingsMenu.test.tsx` | 改：字與分隔線 | 2、3 |
| `src/web/nav/ThemeMenu.test.tsx` | 改：`aria-label` | 2 |
| `src/web/mobile/MobileShell.test.tsx` | 改：`aria-label` | 2 |
| `SPEC.md` | 改：第 54、98 行，不動不變量 | 2 |
| `docs/tech-spec.md` | 改：第 138 行「最大工人數量」 | 2 |
| `src/shared/model.ts` | 改：註解裡的名稱 | 2 |
| `src/web/settings/SettingsContent.tsx` | 改：見第 6 節 | 3 |
| `src/web/settings/SettingsContent.test.tsx` | 改 | 3 |
| `src/web/settings/gateTestKit.tsx` | 改：若測試工具寫死舊請求形狀 | 3 |
| `src/web/styles.css` | 改：`.settings-parallel`、`.settings-switch`、`.settings-subgates`、`.settings-save`，加兩組存檔列樣式 | 3 |
| `src/web/settings/SettingsContent.tsx`（讀取中分支） | 改 | 4 |
| `src/web/settings/SettingsContent.test.tsx`（占位） | 改 | 4 |

不改 `.factory/contract.json`：沒有新的造情境方法。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1094（`loading-placeholder`，它的第 3 塊是 #1106） | 不是，只是改同一個檔案：`SettingsContent.tsx`、`SettingsContent.test.tsx`、`styles.css`。它改讀取中分支並加 `.skel` 樣式，這邊改讀好之後的內容 | 不用等。只有 Boundary 4（占位對齊）`--blocked-by` #1106 本身，因為它的占位還沒在 code 裡 |

## 6. Components & Interfaces

### 6.1 設定分開存（Full Block）

碰設定與寫預設分支，寫清楚。

| 項 | 內容 |
|---|---|
| 請求（五格） | `{ cells, sha }`。沒有 `parallel` |
| 請求（工人數） | `{ parallel, sha }`。沒有 `cells` |
| 兩個都送 | 照舊收，兩個都改（舊行為，不拿掉） |
| 兩個都沒有 | 失敗：「缺少五格或工人數」 |
| 驗值 | 有送的才驗：五格名字恰好等於 `gates.json` 的 id、值只能 `stop` 或 `auto`；工人數 1 到 32 的整數。沒送的不驗 |
| `patch` | 沒送的欄位，原文一字不動。重新解析後與「原檔只改有送的欄位」深度比對，不相等就失敗。`dispatch.autopilot` 等其他地方照舊不能動 |
| 沒送的欄位檔案裡本來就沒有 | 不新增。只在有送的欄位缺時才新增 |
| sha | 照舊：打開時的 `factory_sha` 與預設分支現在的比，不同就回「別人先改了」。**先存一區之後，另一區要用新的 sha**，所以存完一定重讀 |
| commit 訊息 | 只改五格：「控制台更新 dispatch.gates」；只改工人數：「控制台更新 dispatch.parallel」；兩個：照舊 |
| 邊界 | 兩區連續存，第二次的 sha 要是第一次存完之後讀回來的。前端在重讀完成之前不開放另一區的儲存（`pending` 涵蓋重讀） |

### 6.2 外觀改名（Summary Only）

純字串。`SettingsMenu` 頂端 `settings-row-label`、`ThemeMenu`、`ThemeSwitch` 的 `aria-label`。

### 6.3 設定內容（Full Block）

碰設定的畫面，且是三區各自存檔的核心，寫清楚。

**畫面每一個欄位從哪裡來**（都是既有的，沒有新增欄位）：

| 畫面上的 | 來源 |
|---|---|
| 工人數的值、空白時 | `GateSettings.parallel`（`number \| null`）；`null` 畫空白 |
| 工人數能不能存 | `parseParallel`（既有，空白的原因字改成「請填工人數，1 到 32 的整數」）與 `GateSettings.saveable` |
| 模式那一排、「n 關自動」 | `GateSettings.presets[].gates`，數值為 `auto` 的個數；5 個全 `auto` 是「全自動」，全 `stop` 是「全親自」。注意這跟舊的「n 關人決定」數的是相反的那一邊 |
| 五格的值、開關開關 | `GateSettings.cells`（草稿 `cells`） |
| 站分組、站名 | `stationOf`（既有）與 `GateSettings.gates` |
| 改鬆確認 | `GateSettings.always_stop`、`LoosenDialog`（既有，不改） |

**狀態：**

| 草稿 | 已存值 | 這一區髒了的條件 |
|---|---|---|
| `parallelText` | `settings.parallel` 轉字串，`null` 是 `""` | 去空白後的文字不等於已存值 |
| `cells` | `settings.cells` | 任一格不同 |

兩區各有 `pending`、`error`、`done`。一區在送的時候另一區的儲存也不開放（避免 sha 競爭）。

**版面：**

| 區 | 內容 |
|---|---|
| 外觀 | 在 `SettingsMenu` 的頂端，沒有存檔 |
| 工人數 | 一列：標題「工人數」＋靠右的兩位數寬輸入框。髒了才在輸入框正下方出現小一號的「還原」「儲存」（靠右）。原因字放在輸入框旁 |
| 決定模式 | 標題與「自訂」徽章；沒有副標與說明；模式那一排；站分組。規格那一列只有圖示與站名，它底下三個子關卡各一列；審查、驗證各一列（沒有子關卡的站，一列「圖示、站名、開關」，照舊）。髒了才在區內底部出現一條存檔列：虛線、「決定模式有改動，還沒存」、較大的「還原」「儲存」 |
| 開關 | 全部同一個大小（寬 52、高 24），Mantine `Switch` 的 `onLabel`「自動」、`offLabel`「親自」。每一列用 flex，左邊文字、右邊固定寬度的開關欄，右緣在同一條線上。子關卡的縮排只在左邊 |
| 讀不懂 | 該格不畫開關，照舊寫「讀不懂」，放在開關欄同一個位置 |

**拿掉的**：站列開關與它的混合狀態（`data-mixed`、`aria-checked="mixed"`）；`saveSlot` 屬性與 `createPortal`（存檔列不再掛在外框底部）；`.settings-popover-foot`。

**存的行為：**

| 區 | 儲存 |
|---|---|
| 工人數 | `save({ parallel, sha })`，成功後讀回，只換 `parallelText` |
| 決定模式 | 有放寬（`stop` 變 `auto`）先 `LoosenDialog`，確認後 `save({ cells, sha })`，成功後讀回，只換 `cells` |
| 失敗 | 錯誤字出在那一區的存檔列旁；含「別人先改了」就重讀，那一區草稿換成新的已存值，**另一區草稿不動** |

### 6.4 占位對齊（Summary Only）

等 #1106 的設定占位在 code 裡，把它的結構對齊 6.3：一列工人數、一排四個模式、站分組 `[3, 1, 1]`（規格 1 列標題＋3 個子關卡；審查、驗證各一列），開關欄同大小同位置，規格標題列沒有開關。**#1106 先合併**，這一塊做對齊；**這一筆先合併**，#1106 的 Boundary 3 後做，由它對齊，這一塊就不用做（那時回報在關任務的留言）。

## 7. Data Models

不新增。`GateSettings`（`src/shared/model.ts`）不變。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 廠主
  participant UI as SettingsContent
  participant S as /api/settings
  participant G as GitHub
  廠主->>UI: 改工人數，按儲存
  UI->>S: parallel + sha
  S->>G: 讀 factory.json，比 sha
  S->>G: 只改 dispatch.parallel，commit
  S-->>UI: ok
  UI->>S: GET 重讀
  UI->>UI: 只換工人數草稿，決定模式草稿留著
```

**請求預算（4.6）：** 沒有新增輪詢、計時器或每次請求都跑的路由。多久被叫一次：廠主按一次儲存一次。一次做多少事：一次讀 `gates.json`（只在送五格時需要）、一次讀 `factory.json`、一次寫、之後前端一次讀 `/api/settings`。比舊的合送沒有多，連存兩區才多一輪。

## 9. Testing Strategy

| 測什麼 | 在哪 |
|---|---|
| `patch` 只給五格：`parallel` 與 `autopilot` 原文不動；只給工人數：`gates` 不動；都不給：失敗 | `factoryJson.test.ts` |
| 事件只送一個欄位時的請求內容與 commit 訊息 | `factoryJson.event.test.ts` |
| 路由：只有 `parallel`、只有 `cells`、兩者都沒有 | `src/server/routes` 下對應測試（沒有就加在 `factoryJson.event.test.ts`） |
| 存工人數：請求 body 沒有 `cells`；存決定模式：沒有 `parallel` | `SettingsContent.test.tsx` |
| 兩區都改了，存一區，另一區草稿還在、另一區的存檔列還在 | `SettingsContent.test.tsx` |
| 改鬆才跳對話框；工人數儲存不跳 | `SettingsContent.test.tsx` |
| 沒改不畫還原儲存；改了才畫，工人數的在輸入框正下方、決定模式的在區內底部且有「決定模式有改動，還沒存」 | `SettingsContent.test.tsx` |
| 「n 關自動」、「全自動」、「全親自」 | `SettingsContent.test.tsx` |
| 規格列沒有開關、三個子關卡各一個；開關的 `onLabel`／`offLabel`；`讀不懂` 不畫開關 | `SettingsContent.test.tsx` |
| 沒有「開啟=自動決定」「任務貼了模式的標籤」「最大工人數量」「沒有設定」「色彩」 | `SettingsContent.test.tsx`、`SettingsMenu.test.tsx` |
| 空白不能存且寫原因；33、0、小數都不能存 | `SettingsContent.test.tsx` |
| 改了沒存關掉選單再打開：是已存值 | `SettingsMenu.test.tsx` |
| 開關同大小、右緣同一條線：樣式檢查（`.settings-switch` 寬高、右側固定欄）。真實排版由驗證站錄 | `SettingsMenu.test.tsx`（樣式字串）；驗證站證據 |
| 占位與版面一致 | `SettingsContent.test.tsx`（Boundary 4） |

## 10. Integration & Migration Notes

1 與 2 先合併，3 再合併（3 打新請求形狀；舊的合送請求 server 仍收，所以 1 先上線不影響還沒改的前端）。沒有資料遷移。

## 11. Open Questions / Risks

| | |
|---|---|
| 兩區連續存的 sha | 6.1 邊界：重讀完成前不開放另一區的儲存。猜錯的後果是廠主看到一次「別人先改了」，重讀後再存即可，不會寫錯 |
| 開關寫字的 `Switch` 在窄螢幕 | 寬 52 在手機版夠放兩個字，不另開手機版方案。要改在 3 的完成狀態看驗證站證據 |
| 占位誰先合併 | 6.4。兩邊都有寫誰負責對齊 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| 1.1、1.2 | 6.2 |
| 2.1、2.2、2.3 | 6.3（工人數） |
| 2.4 | 6.3（`parseParallel`、狀態）、6.1（server 也驗） |
| 3.1、3.2 | 6.3（「n 關自動」） |
| 3.3 | 6.3（拿掉的） |
| 3.4 | 6.3（版面、拿掉的） |
| 3.5、3.6、3.7 | 6.3（開關） |
| 3.8 | 6.3（讀不懂） |
| 4.1、4.2、4.3、4.4 | 6.3（版面、狀態） |
| 4.5、4.6 | 6.1 |
| 4.7 | 4（存完）、6.3（存的行為） |
| 4.8 | 6.3（存的行為） |
| 4.9 | 6.3（外觀區） |
| 5.1、5.2 | 4（選單關掉）、9 |
| 6.1、6.2、6.3 | 6.4 |
| 7.1、7.2、7.3 | 6.2 |
