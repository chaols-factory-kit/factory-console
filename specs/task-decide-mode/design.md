# 設計文件 — task-decide-mode

## Overview

**要你判斷的：** 能不能照這份設計拆任務。下面四件跟需求不完全一樣，或需求沒寫。核准設計等於接受；不接受的那一件，退回時寫號碼。

1. 需求那一關之外的一個例外：PR 有新的 commit 但改的內容一樣時，派工不會再停在審查，視窗仍可能寫「正在等你」。偏嚴。
2. 舊式全自動設定只套用在某些標籤的工廠，控制台不照它算。今天就是這樣，這座工廠不是那種設定。
3. 需求沒寫、這裡多做的：你看提醒的那段時間狀況變了（例如剛好開始等你看證據），按「我了解」不會送出，請你再看一次。
4. 需求沒寫、這裡定的：只換「照預設／這筆另外設」、五關沒變，也可以存。往後預設改了，兩者結果會不同。

任務頁加一列「決定模式」，點開是跟設定選單同一個元件的視窗。控制台改成看得懂一關一關的關卡標籤，判法照派工。每一關過了沒、工人在不在跑、影響哪幾筆子任務，由一個新的唯讀路由讀出來。能不能存、要不要提醒，是前後端同一份純函式。寫入仍然只改這一筆任務的關卡標籤。

## Goals / Non-Goals

**做：**
- 任務頁的列與視窗，電腦版與手機版
- 一關一關的標籤：讀、算、寫
- 設定選單與任務頁共用同一個元件
- 預覽的初始資料與情境

**不做：**
- 改派工與 `.factory/gates.json`：共用檔，腳手架 #382 已經做完
- 往主任務的上面再找一層：需求寫的是這一筆與主任務兩層，規格站只開一層子任務
- 舊的 `dispatch.autopilot` 只套用在某些標籤（`when` 是清單）那一種的判讀：控制台今天就沒有算它，這座工廠用的是 `dispatch.gates`
- 定時重讀關卡狀態：見第 8 節

## Boundary Commitments

| Boundary | 管什麼 | 深度 |
|---|---|---|
| 初始資料 | 預覽造得出每一種情況，登記情境 | Summary Only |
| 關卡判法 | 一筆任務實際用的五格，跟派工同一套 | Full Block |
| 共用元件 | 畫模式與五關的元件、改鬆提醒 | Summary Only |
| 狀態與儲存 | 每一關的狀態、能不能存、改哪些標籤、照什麼順序 | Full Block |
| 任務頁看 | 右欄與手機的那一列、只能看的視窗 | Summary Only |
| 任務頁改 | 開關、儲存列、提示、改鬆提醒、子任務清單 | Summary Only |

## Architecture

```mermaid
flowchart LR
  A[任務頁] --> B[列]
  B --> C[視窗]
  C --> D[讀關卡狀態的路由]
  C --> E[純函式]
  C --> F[儲存的路由]
  F --> D
  F --> E
  F --> G[事件送出層]
  G --> H[GitHub 標籤]
```

| 圖上的框 | 說明 |
|---|---|
| 列 | 只用畫面已經有的資料：任務標籤、工廠設定、主任務。不多發請求 |
| 視窗 | 打開才讀一次關卡狀態 |
| 讀關卡狀態的路由 | `GET /api/tasks/:number/gate-state`，唯讀 |
| 純函式 | 每一關的狀態、能不能存、要不要提醒。前後端同一份 |
| 儲存的路由 | `POST /api/tasks/:number/gate`。自己重讀一次再判，不信畫面 |
| 事件送出層 | `events/writer.ts`，只改這一筆的關卡設定標籤 |

## File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `seed/issues/` | 新增 #9340 到 #9353 | 初始資料 |
| `seed/pulls/` | 上面幾筆要的 PR 與證據 | 初始資料 |
| `seed/specs/` | 上面幾筆要的 `spec.json` | 初始資料 |
| `seed/dispatch-running.json` | 加在跑的那兩筆 | 初始資料 |
| `seed/merge-queue.json` | 加排進合併的那一筆 | 初始資料 |
| `seed/factory/gates.json` | 補 `gate_label`，「一般人」的需求改成 `stop-if-ui`，跟真的一樣 | 初始資料 |
| `seed/factory/factory-broken.json` | 新增：`dispatch` 不是物件，造「設定讀不到」 | 初始資料 |
| `.factory/scenarios/` | 新增 `3289-*.json`，一個情境一個檔 | 初始資料 |
| `src/shared/effective.ts` | 認逐關標籤，回每一格的出處與讀不懂 | 關卡判法 |
| `src/shared/gate-labels.ts` | 新增：標籤名稱的拼法與認法、要寫哪些標籤、撕的順序 | 關卡判法 |
| `src/shared/model.ts` | `GateSettings` 加兩欄，新增關卡狀態的型別 | 關卡判法、狀態與儲存 |
| `src/shared/handling.ts` | 沒有畫面放行那一條改看驗證那一格的出處 | 關卡判法 |
| `src/server/settings/gates.ts` | 讀 `gate_label`，算任務用的預設 | 關卡判法 |
| `src/web/settings/GateCard.tsx` | 刪掉（連測試）。沒有頁面在用 | 關卡判法 |
| `src/web/settings/DecideModeFields.tsx` | 新增：從設定選單抽出來的模式與五關 | 共用元件 |
| `src/web/settings/SettingsContent.tsx` | 改用抽出來的元件，樣子與行為不變 | 共用元件 |
| `src/web/settings/LoosenDialog.tsx` | 標題、多出的句子、子任務清單改成可傳入 | 共用元件 |
| `src/web/settings/LoosenDialog.module.css` | 新增：放不下時可以捲 | 共用元件 |
| `src/shared/gate-states.ts` | 新增：五關各是什麼狀態 | 狀態與儲存 |
| `src/shared/gate-change.ts` | 新增：能不能存、提示、要不要提醒 | 狀態與儲存 |
| `src/server/gate-state/load.ts` | 新增：讀齊一筆任務的關卡事實 | 狀態與儲存 |
| `src/server/routes/gate-state.ts` | 新增：唯讀路由 | 狀態與儲存 |
| `src/server/app.ts` | 掛上路由，把派工在跑清單的路徑交給它 | 狀態與儲存 |
| `src/server/main.ts` | 同上 | 狀態與儲存 |
| `src/server/routes/actions.ts` | `/gate` 改收新的內容，重讀後用同一份判法 | 狀態與儲存 |
| `src/server/events/writer.ts` | `setGateLabel` 換成一次貼、一張一張撕 | 狀態與儲存 |
| `src/web/task/gate-mode/` | 新增：列、視窗、讀狀態的 hook、樣式 | 任務頁看、任務頁改 |
| `src/web/task/InfoRail.tsx` | 「誰處理」下面加那一列 | 任務頁看 |
| `src/web/mobile/MobileTaskHead.tsx` | 加那一列，視窗內容在下面展開 | 任務頁看 |
| `src/web/nav/SettingsMenu.tsx` | 下拉的寬度抽成兩邊共用的值 | 任務頁看 |
| `CONTEXT.md` | 「這個產品」的「決定模式」定義與區塊說明 | 任務頁看 |

## Components & Interfaces

### 初始資料

| 任務 | 情況 | 預設用哪一份工廠設定 |
|---|---|---|
| #9340 | 剛開：待寫規格，沒有另外設 | `preset`（PM） |
| #9341 | 規格三道已經先核准 | 不帶參數（全自動） |
| #9342 | 工人在跑，自己貼 PM | `preset` |
| #9343 | 正在等看證據，自己貼 PM | `preset` |
| #9344 | 已排進合併 | `preset` |
| #9345 | 子任務，沿用 #9346，工人沒在跑 | `preset` |
| #9346 | 主任務，貼 PM，子任務是 #9345、#9347、#9348、#9349 | `preset` |
| #9347 | 子任務，沿用，工人在跑，標題很長 | `preset` |
| #9348 | 子任務，自己貼工程師 | `preset` |
| #9349 | 子任務，沿用，正在等看證據 | `preset` |
| #9350 | 已關掉 | `preset` |
| #9351 | 重大，正在等看證據 | `preset` |
| #9352 | 只帶一張逐關標籤 `fac-gate-verify-auto`，停在看證據 | `preset` |
| #9353 | 同一格兩個值 | `preset` |

設定讀不到用 #9340 加 `?seed-factory=broken`。號碼撞到別人先用的就往後挪，情境一起改。

情境登記的檔名、名稱與用哪幾筆見第 9 節。

### 關卡判法

`effective(task, settings, parent)` 的呼叫方式不變，回傳改成：

```ts
interface EffectiveGates {
  cells: Record<string, GateCell>;
  source: "own" | "parent" | "default";          // 右欄的來源字
  from: Record<string, "own" | "parent" | "default">; // 每一格的出處
  unread: string | null;                         // 讀不懂的原因
}
```

| 規則 | 內容 |
|---|---|
| 順序 | 每一格分開找：這一筆的逐關標籤、這一筆的模式、主任務的逐關、主任務的模式、任務用的預設 |
| 兩個模式 | 同一層每一格取嚴的：`stop` 嚴於 `stop-if-ui` 嚴於 `auto` |
| 讀不懂 | 查到的那一層裡，同一格兩個值，或開頭像逐關標籤而值不認得：五格全停，`unread` 寫原因 |
| 提早停 | 五格在這一筆就找齊了，不看主任務。主任務寫壞不影響它 |
| `source` | 這一筆帶了任何一張設定標籤是 `own`；否則主任務帶了是 `parent`；都沒有是 `default` |
| 不算設定標籤 | `reviewed_label`、`rerun_label`、舊的 `fac-gate-upto-*` |

拿掉 `multiple`。原本靠 `source === "parent"` 判斷的「沒有畫面放行」，改成 `from.verify === "parent"`。派工看的就是驗證那一格從哪裡來。

`GateSettings` 加兩欄：

| 欄位 | 內容 |
|---|---|
| `gate_label` | `gates.json` 的樣板。沒有這一欄是空字串：不認逐關標籤，也存不了「自訂」 |
| `task_default` | 一筆任務沒有任何標籤時派工用的五格。有 `dispatch.gates` 或全部 autopilot 時等於 `cells`；兩者都沒有時，審查那一格是 `auto`（派工的舊預設） |

`cells` 照舊給設定選單用，設定選單的顯示不變。

`gate-labels.ts`：

```ts
parseGateLabel(name, settings): { gate: string; value: GateValue } | "bad" | null
gateSettingLabels(labels, settings): string[]   // 模式、逐關、寫錯的逐關
targetLabels(cells | null, settings): string[] | null
planRemovals(remove: string[], settings): string[]
```

`targetLabels`：`null`（照預設）回空清單；等於四個模式之一回那一張；否則回五張逐關。要寫自訂而沒有 `gate_label`，回 `null`。

`planRemovals`：先撕模式標籤，再撕逐關標籤，兩組都由鬆到嚴；寫錯的最後撕。

### 共用元件

`DecideModeFields` 是設定選單現在畫的「標題、問號、自訂標記、四個模式、規格／審查／驗證分組」。

```ts
interface DecideModeFieldsProps {
  gates: GateSettings["gates"];
  presets: GateSettings["presets"];
  value: Record<string, GateCell>;
  onChange: (next: Record<string, GateCell>) => void;
  disabled?: boolean;
  head?: ReactNode;                                  // 標題下面、模式上面：任務頁放來源
  row?: (gateId: string) => { note?: ReactNode; control: boolean } | undefined;
}
```

不給 `head` 與 `row` 就是設定選單現在的樣子。`control: false` 時那一列只畫 `note`。

`LoosenDialog` 加選填的 `title`、`extra`（照樣停的下面那一段）。不給就是現在的樣子。內容超過畫面高度時可以捲，兩顆鈕捲得到。

### 狀態與儲存

**路由回傳：**

```ts
type GateStateResponse =
  | { ok: false; reason: string }
  | {
      ok: true;
      settings: GateSettings;
      task: GateFacts;
      parent: { number: number; gate_labels: string[] } | null | "unreadable";
      children: GateChild[] | "unreadable"; // 開著、PR 沒合併的子任務
    };

interface GateFacts {
  number: number;
  state: "open" | "closed";
  status: string | null;              // 待補充、待裁決時給上一個狀態
  gate_labels: string[];
  major: boolean;
  running: false | { station: Station } | "unreadable";
  queue: "queued" | "no" | "unreadable";
  pull: "none" | "open" | "merged";
  spec: "none" | "unreadable" | { approvals: Approvals; preapproved: boolean; hold: boolean; has_ui: boolean };
  review_passed: boolean;
  nothing_to_see: boolean;
}

type GateChild = GateFacts & { title: string };
```

`load.ts` 的來源：

| 欄位 | 從哪裡 |
|---|---|
| 任務、狀態、上一個狀態、PR、重大、`nothing_to_see` | `loadTask` |
| `running` | `readRuns`。檔案壞掉是 `unreadable`，不用 `line.runningTasks`（它把壞掉當成沒人在跑） |
| `queue` | `readQueueInput` |
| `spec` | `listSpecFiles` 裡 `issue` 是這一筆的 `spec.json`，`ui/` 看路徑 |
| `review_passed` | 帶 `reviewed_label`；或狀態是 `fac-evidence`；或驗證站正在跑；或 `dispatch-outcome.json` 的 `review_gate.<編號>.passed` 等於 PR 的 head |
| 主任務、子任務 | `getRelations`，儲存時帶 `fresh` |

子任務的欄位從同一次的任務清單與 PR 清單算，不逐筆讀時間線。

**每一關的狀態**（`gate-states.ts`）：

| 狀態 | 畫面的字 | 有開關 |
|---|---|---|
| `open` | 無 | 有 |
| `waiting` | 正在等你 | 有 |
| `passed` | 已經過了 | 無 |
| `preapproved` | 已經先核准，不會停 | 無 |
| `round-passed` | 這一輪過了 | 無 |
| `queued` | 已排進合併，不會停 | 無 |
| `no-spec` | 不寫規格，不會停 | 無 |

由上到下取第一個符合的：

| 關 | 條件 | 狀態 |
|---|---|---|
| 規格三關 | 是子任務 | `passed` |
| 規格三關 | 那一道 `generated` 而沒 `approved` | `waiting` |
| 規格三關 | 有 `preapproved`（需求那一格是 `stop-if-ui` 而還沒核准的除外） | `preapproved` |
| 規格三關 | 那一道 `approved` | `passed` |
| 規格三關 | 沒有規格，而狀態是 `fac-ready`、`fac-in-pr`、審查或驗證的標籤，或已經有 PR | `no-spec` |
| 規格三關 | 其他（含規格讀不到，改鬆由下面第 4 條擋） | `open` |
| 審查 | PR 已合併 | `passed` |
| 審查 | PR 已排隊，或 `review_passed` | `round-passed` |
| 審查 | 狀態是 `fac-review-*`、這一格是停、工人沒在跑 | `waiting` |
| 審查 | 其他 | `open` |
| 驗證 | PR 已合併 | `passed` |
| 驗證 | PR 已排隊 | `queued` |
| 驗證 | 狀態是 `fac-evidence`、這一格是停、工人沒在跑、不是沒有畫面放行 | `waiting` |
| 驗證 | 其他 | `open` |

**能不能存**（`gate-change.ts`）：

```ts
judge(response, draft: Record<string, GateCell> | null): {
  dirty: boolean;
  canSave: boolean;
  tip: string | null;
  warn: boolean;
  confirm: null | { released: string[]; merge: boolean; proceed: boolean; children: AffectedChild[]; ack: string };
}
```

名詞：

| 名詞 | 意思 |
|---|---|
| 改之前、改之後 | 用 `effective` 各算一次的五格 |
| 改鬆、改嚴 | 改之後比改之前鬆、嚴的那幾格 |
| 還用得到 | 狀態是 `open`、`waiting`，審查再加 `round-passed` |
| 受影響的子任務 | 用主任務的新舊標籤各算一次，審查或驗證有變的那幾筆 |

由上到下取第一個符合的：

| 順序 | 條件 | 結果 |
|---|---|---|
| 1 | 任務已經關掉 | 只能看，「任務已經關掉，不能改。」 |
| 2 | 草稿沒改 | 不能存 |
| 3 | 要寫自訂而沒有 `gate_label` | 不能存，寫這座工廠的設定不支援一關一關設 |
| 4 | 有改鬆，而工人、佇列、規格、子任務清單、子任務的工人任一讀不到 | 不能存，寫讀不到哪一項 |
| 5 | 有改鬆，而這一筆的工人在跑 | 不能存，「工人正在跑，現在不能改鬆。等這一輪跑完再改。」 |
| 6 | 沒有受影響的子任務，而且驗證是 `queued` 或 `passed`，或五關都用不到 | 不能存，「每一關都過了，改了沒有效果。要重做請用「退回」。」 |
| 7 | 重大、驗證是 `waiting`、唯一的變化是驗證改成自動、沒有受影響的子任務 | 不能存，寫難撤銷又大範圍照樣停 |
| 8 | 有格子改了，但改的全部用不到，沒有受影響的子任務 | 不能存，寫哪幾關過了，要重做請用「退回」 |
| 9 | 其他 | 可以存 |

可以存時的提示：

| 條件 | 提示 |
|---|---|
| 改嚴的有一部分用不到 | 「X會停。Y已經過了，這次不會停。」 |
| 改嚴了 `round-passed` 的審查 | 寫審查這次不會停 |
| 放掉的那一道規格帶 `hold` 而正在等 | 寫規格站要你親自答，這一道照樣停 |

只換來源、五格沒變的改動可以存：往後預設改了，它會跟著變。第 6 條照樣擋。

**要不要提醒：**

| 欄位 | 內容 |
|---|---|
| `released` | 這一筆改鬆而且還用得到的格，加上受影響子任務放掉的審查與驗證。空的就不跳提醒 |
| `merge` | 放掉的驗證正在等，而且不是重大 |
| `proceed` | 放掉的其他格正在等，而且不帶 `hold`、不是有畫面的 `stop-if-ui` |
| `children` | 受影響而且變鬆的子任務：編號、標題、工人正在跑、正在等你 |
| `ack` | 上面四項組成的字串 |

**儲存的路由：**

```ts
POST /api/tasks/:number/gate
{ seen: string[]; cells: Record<string, GateCell> | null; ack: string | null }
```

| 步驟 | 做什麼 |
|---|---|
| 1 | 照舊檢查憑證、任務開著、不是外迴圈任務 |
| 2 | `load.ts` 重讀，跑同一支 `judge` |
| 3 | 不能存就回它的提示 |
| 4 | 需要提醒而 `ack` 對不上，回「狀況變了，請再看一次」。畫面重讀 |
| 5 | 交給 `writer.setGateLabels` |

`setGateLabels(ctx, { issue, seen, add })`：

| 步驟 | 做什麼 |
|---|---|
| 1 | 直接問 GitHub 現在的標籤。設定標籤跟 `seen` 不同回「別人先改了」 |
| 2 | 要貼的一次全部貼上（一個請求） |
| 3 | 舊的照 `planRemovals` 一張一張撕 |
| 4 | 撕到一半失敗，回「只改了一半」加原文 |

這個順序讓中途任何一刻，每一格都不比改之前與改之後兩者都鬆。先貼再撕：撕掉舊的時候新的已經在。兩個模式並存時派工取嚴的，同一格兩個值時派工五格都停。撕的時候由鬆到嚴，剩下的永遠是較嚴的那些。

### 任務頁看

右欄在「誰處理」下面加一列。值是模式名稱的標籤加向下箭頭，旁邊是來源字。手機在頂端那幾列裡加同一列，視窗內容在那幾列下面用滿寬度展開，不用浮層。

電腦版的視窗浮在那一列下面，寬度跟設定選單一樣，點外面或按 Esc 關掉。提醒開著時，點提醒不算點外面。視窗打開才讀路由。展示版不讀路由，只畫模式與五關的值。

每一個欄位從哪裡來：

| 畫面上的欄位 | 來源 |
|---|---|
| 模式名稱、「自訂」 | `effective().cells` 對 `settings.presets`。`settings` 是 `useGateSettingsContext` |
| 來源字與主任務編號 | `effective().source`、`parentGateOf().parent.number` |
| 那一列的「讀取中」「讀不到」 | `settings.status`、`parentGateOf().state`。主任務讀不到而這一筆的逐關標籤不滿五格時寫讀不到 |
| 關卡標籤讀不懂 | `effective().unread` |
| 來源那兩段的字 | 路由的 `parent`：有主任務寫「沿用主任務」 |
| 四個模式與幾關自動 | 路由的 `settings.presets`、`settings.gates` |
| 每一關的字與值 | `gateStates(路由的 task, 五格)` |
| 「只套用在沒有另外設的子任務」 | 路由的 `children` 不是空的 |

「決定模式」的區塊說明改成兩句：「整座工廠的預設在設定裡改，單一任務在任務頁另外設。難撤銷 × 大範圍、待補充、待裁決、工人失敗，即使選自動照樣會停。」

### 任務頁改

草稿是 `null`（照預設）或五格。直接動開關或按模式，草稿變成五格，來源自然切到「這筆另外設」。「還原」回到打開時的樣子。儲存列、提示、提醒全部照 `judge` 畫，畫面不自己判。

| 畫面上的欄位 | 來源 |
|---|---|
| 「有改動，還沒存」、儲存能不能按、提示 | `judge().dirty`、`canSave`、`tip`、`warn` |
| 提醒的關卡與代價 | `confirm.released`、`settings.gates` 的名稱、`costOf` |
| 照樣停的 | `settings.always_stop` |
| 直接合併、直接往下走 | `confirm.merge`、`confirm.proceed` |
| 子任務清單的編號、標題、兩個標記 | `confirm.children` |
| 「已儲存，下一次派工起生效。」與失敗 | `useSend` 的結果 |

手機的提醒蓋滿畫面，用 `useBackCloses`：回上一頁只關提醒。

## Data Models

沒有新的儲存。新的狀態只有 GitHub 上的逐關標籤，名稱照 `gates.json` 的 `gate_label`。型別見第 6 節。

## System Flows

```mermaid
sequenceDiagram
  participant P as 視窗
  participant S as 路由
  participant G as GitHub
  P->>S: 打開時讀關卡狀態
  S->>G: 任務、PR、規格、佇列、關係
  S-->>P: 事實
  P->>P: judge 畫出提示
  P->>S: 儲存，帶 seen、五格、ack
  S->>G: 重讀
  S->>S: 同一支 judge
  S->>G: 一次貼上新標籤
  S->>G: 舊標籤一張一張撕
  S-->>P: 成功或失敗
```

## Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 判法跟派工一樣 | 單元測試列出案例：逐關、模式、主任務、兩個模式、兩個值、寫錯、只帶一部分、舊預設。期望值照 `gates_for` 寫 |
| 撕的順序 | 窮舉「舊的標籤組合 × 新的目標」，每一步算一次五格，斷言沒有一格比前後兩者都鬆 |
| `gateStates`、`judge` | 兩張表一列至少一個測試 |
| 路由 | 用 seed 來源測回傳；讀取丟錯時回 `unreadable`；儲存時狀態變了會擋 |
| 寫入 | 貼與撕的請求順序；撕失敗回「只改了一半」；`seen` 不同回「別人先改了」 |
| 請求預算 | 視窗打開讀一次；開著 60 秒、資料沒變，不再讀；沒打開一次都不讀 |
| 設定選單不變 | 既有的 `SettingsContent` 測試不改期望值 |

預覽裡存不出真的標籤。「已儲存」用 `?seed-action=ok` 錄。「別人先改了」「只改一半」只靠測試。

登記的情境，每一個一個檔案，`from` 是 `specs/task-decide-mode/`。`how` 的網址是 `/?seed-tasks=<清單>#/task/<編號>`，手機換成 `#/m/task/<編號>`，要換工廠設定的在 `#` 前面加 `&seed-factory=<種類>`。

| 檔名 `.factory/scenarios/3289-*.json` | 名稱 | 任務 |
|---|---|---|
| `new` | 決定模式：剛開 | 9340 |
| `preapproved` | 決定模式：規格已先核准 | 9341 |
| `running` | 決定模式：工人在跑 | 9342 |
| `waiting` | 決定模式：正在等看證據 | 9343 |
| `queued` | 決定模式：已排進合併 | 9344 |
| `subtask` | 決定模式：子任務 | 9345、9346 |
| `parent` | 決定模式：主任務改鬆與子任務清單 | 9346、9345、9347、9348、9349 |
| `closed` | 決定模式：任務已關掉 | 9350 |
| `broken` | 決定模式：設定讀不到 | 9340 |
| `major` | 決定模式：重大等看證據 | 9351 |
| `labels` | 決定模式：逐關標籤與讀不懂 | 9352、9353 |

## Integration & Migration Notes

上線順序：初始資料、關卡判法、共用元件、狀態與儲存、任務頁看、任務頁改。判法要等初始資料才有得錄。共用元件不等任何一個。

- 沒有資料要搬。現有的模式標籤照舊認得。
- 舊的 `/gate` 內容（`add`）直接換掉。只有 `GateCard` 在用，它先刪。
- 「任務頁看」上線後視窗只能看，下一步才能改。中間狀態不會改到任何東西。

## Open Questions / Risks

| 風險 | 影響 | 怎麼處理 |
|---|---|---|
| 控制台的判法是照派工重寫的一份 | 腳手架改了派工，兩邊會分歧 | 測試的期望值照 `gates_for` 寫，註明出處 |
| 「審查這一輪過了」有一種情況是派工比對改動內容（head 變了、改的一樣） | 視窗寫「正在等你」，派工其實不用等 | 偏嚴，接受 |
| 重大看的是任務的等級標籤，派工合併時看風險說明的格 | 兩者不同時，第 7 條或 `merge` 那一句會不準 | 審查站會把標籤改成一致，接受 |
| 工人在跑清單讀完到標籤寫完之間，工人剛好起來 | 改鬆照樣寫進去 | 派工在工人結束後會把它撕回去並留言（派工既有的保護） |
| 從主任務改鬆會連帶影響子任務 | 一個按鈕影響多筆的行為 | 只寫主任務的標籤，不變量 5 不受影響。提醒逐筆列出 |

## Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.6 | 任務頁看 |
| 1.2、1.3、1.4、1.5 | 關卡判法、任務頁看 |
| 2.1、2.3、2.5、2.8、2.9、2.10 | 共用元件 |
| 2.2、2.4、2.6、2.7、2.12、2.13、2.17 | 任務頁看 |
| 2.11、2.14、2.15、2.16 | 任務頁改 |
| 3.1 到 3.10 | 狀態與儲存（判）、任務頁看（畫） |
| 4.1、4.2、4.3、4.4、4.5、4.7、4.10 | 狀態與儲存 |
| 4.6、4.8、4.9 | 任務頁改 |
| 5.1、5.9 | 狀態與儲存 |
| 5.2、5.3、5.4 | 共用元件、任務頁改 |
| 5.5、5.6、5.7、5.8 | 任務頁改 |
| 6.1 到 6.10 | 狀態與儲存（判）、任務頁改（畫） |
| 7.1、7.2、7.3、7.4、7.5 | 任務頁看 |
| 8.1、8.2、8.3、8.4、8.5 | 關卡判法 |
| 9.1、9.2、9.3、9.4 | 任務頁看 |
| 9.5、9.6 | 任務頁改 |
| 10.1、10.2 | 初始資料 |
| 11.1、11.2、11.4、11.5、11.6、11.7、11.12、11.13 | 狀態與儲存 |
| 11.3、11.8、11.9、11.10、11.11、11.14 | 任務頁改 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3081 | 不是。它加外迴圈的位置、路由與事件，這裡加關卡狀態與逐關標籤 | 不用等 |
| #3082 | 不是。它加升級的路由與事件，只是改同一個檔案 | 不用等 |
| #3272 | 不是。它改設定選單的工人數，這裡抽出決定模式那一區 | 不用等 |
| #3300 | 不是。只是同一個 `app.ts`、`main.ts` | 不用等 |
| #3310 | 不是。它重排右欄與手機頂端，明寫「決定模式」那一列不做 | 不用等。後合併的照先合併的樣子接 |
| #3311 | 不是。它換「程式檢查結果」的字，只是同一個 `gates.ts`、`model.ts` | 不用等 |
