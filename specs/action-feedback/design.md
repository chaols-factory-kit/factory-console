# 技術設計 — action-feedback

## 1. Overview

現在每個動作按鈕自己用 `useSend`（`src/web/actions/common.tsx`）管送出中與失敗，成功就 `window.location.reload()`。右上角的 `GateTip` 只放關卡通知。

這一筆做三件事：

1. 一個前端的「送出紀錄」（`SendFeed`），所有動作按鈕送出時都登記進去。它只活在這個分頁的記憶體裡，不存任何東西。
2. 按鈕的四種狀態與同一排鎖住，由一個共用的 hook 管。
3. `GateTip` 長成一張兩段的卡：「你送出的」讀 `SendFeed`，「工廠來的」是現在的內容。

server 不改。動作怎麼送、落成哪種 GitHub 事件都不動（不變量第 3 條）。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 31 個動作按鈕統一：已送出、鎖住、成功、失敗 | 送出後關分頁還看得到結果（沒有地方記，見 requirements 不包含） |
| 成功只重抓這一筆任務 | server 先回收到、背景再做 |
| 失敗回到按鈕再按一次 | 失敗進鈴鐺 |
| 桌面與手機同一套 | 改動作本身做什麼 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| A. 送出紀錄與共用 hook | `SendFeed`（紀錄）、`useSend` 改寫、同一排鎖住、固定的失敗前綴、守門測試 |
| B. 右上角那張卡 | `GateTip` 長成兩段，桌面與手機同一個元件，手機的位置與寬度 |
| C. 按鈕外觀 | 「✓ 已送出」、成功字樣、同一排變灰的樣式，圖示 |
| D. 成功後只重抓這一筆 | 單筆重抓，取代 `reloadPage` |
| E. 失敗連結回到按鈕 | 連結、捲動、閃兩下、按鈕不在的處理 |
| F1. 桌面的按鈕換過去 | 桌面的各個送出點改用 A 的 hook；「跑派工」立刻鎖住 |
| F2. 手機的按鈕換過去 | 手機的各個送出點改用 A 的 hook；拿掉「回待決定」連結、回答頁送出後不重開、合併標「已進佇列」；加全站守門測試 |
| G. 預覽造動作結果 | 預覽（seed 模式）沒有憑證，動作一律失敗，造不出成功，也造不出慢。加網址參數 `seed-action=ok｜fail｜slow`，並登記進 `contract.json` 的 `preview.scenarios`（見 4.5） |

## 4. Architecture

```mermaid
flowchart LR
  Btn[動作按鈕] --> Hook[useSend]
  Hook --> Feed[SendFeed]
  Hook --> Api[sendAction]
  Api --> Hook
  Feed --> Card[右上角卡 你送出的]
  Feed --> Btn
  Hook --> Refresh[單筆重抓]
  Card --> Link[回到按鈕的連結]
  Link --> Btn
```

| 元件 | 說明 |
|---|---|
| `SendFeed` | React context 加 reducer。一列一次送出：`id`、任務編號、`actionKey`、白話動作名、`status`（`sent`、`ok`、`fail`）、失敗原因、送出時間 |
| `useSend` | 按下去先寫一列 `sent`，再呼叫 `sendAction`，結果回來改成 `ok` 或 `fail` |
| 卡 | 讀 `SendFeed` 與既有的關卡通知批 |
| 單筆重抓 | 重用 `/api/tasks/:number/load`（`src/server/routes/task-load.ts`）的 `task` 事件，不新增路由 |

**資安：** 不碰憑證與資料。`SendFeed` 只在記憶體，不進 `localStorage`。失敗原因是 server 回的 `EventResult.error` 原樣顯示，照現在的規則當資料，不執行。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/feedback/SendFeed.tsx` | 新增。context、reducer、`useSendFeed` |
| `src/web/feedback/SendFeed.test.tsx` | 新增 |
| `src/web/feedback/SendRows.tsx` | 新增。「你送出的」那一段 |
| `src/web/feedback/SendRows.module.css` | 新增。樣式 |
| `src/web/feedback/ActionButton.tsx` | 新增。按鈕的四種狀態，包 Mantine `Button` |
| `src/web/feedback/useRowLock.ts` | 新增。同一排鎖住 |
| `src/web/feedback/focusAction.ts` | 新增。捲到按鈕、閃兩下 |
| `src/web/feedback/guard.test.ts` | 新增。全站守門：呼叫 `sendAction` 的檔案都要走 `useSend` |
| `src/web/actions/common.tsx` | 改。`useSend` 改寫，`SendStatus` 不再畫「送出中」 |
| `src/web/api.ts` | 不改介面。`sendAction` 在網址有 `seed-action` 時把它帶給 server（G） |
| `src/server/routes/actions.ts`、`src/server/routes/dispatch.ts`、`src/server/app.ts` | 改（G）。只在 seed 模式讀 `seed-action`，GitHub 模式連看都不看；`ok` 回成功不送任何事件，`fail` 回失敗，`slow` 先等 3 秒再回成功 |
| `.factory/contract.json` | 改（G）。`preview.scenarios` 多一條 |
| `src/web/notify/GateTip.tsx` | 改。兩段 |
| `src/web/Shell.tsx` | 改。沒有關卡通知時卡也要能因為送出而出現 |
| `src/web/mobile/MobileShell.tsx` | 改。同上 |
| `src/web/App.tsx` | 改。提供 `SendFeed`、單筆重抓 |
| `src/web/detail/useFullTask.ts` | 改。多一個 `refresh` |
| `src/web/detail/useDirectTask.ts` | 改。多一個 `refresh` |
| `src/web/task/TaskPage.tsx` | 改。`reloadPage` 換成單筆重抓 |
| `src/web/taskDrawer/DrawerTask.tsx` | 改。`onReread` 同上 |
| `src/web/actions/Merge.tsx`、`Triage.tsx`、`StepBack.tsx`、`Review.tsx`、`WontDo.tsx`、`NewTask.tsx` | 改。換 hook |
| `src/web/actions/AnswerBar.tsx`、`ChoiceQuestions.tsx`、`ArticleQuestion.tsx` | 改。換 hook（回答送出） |
| `src/web/decide/Reviewed.tsx`、`src/web/task/ActionDock.tsx`、`src/web/task/stations/SpecBar.tsx`、`src/web/task/stations/TriageButtons.tsx`、`src/web/specs/ApprovalBar.tsx` | 改 |
| `src/web/settings/GateCard.tsx`、`src/web/settings/SettingsContent.tsx` | 改 |
| `src/web/dispatch/DispatchButton.tsx` | 改。按下去立刻鎖住 |
| `src/web/mobile/MobileAnswer.tsx`、`MobileGatePage.tsx`、`MobileNewTask.tsx`、`MobileReview.tsx`、`MobileStepBack.tsx`、`MobileVerify.tsx` | 改 |
| `src/web/specs/annotate/AnnotatePage.tsx` | 改。送出標註 |
| `src/web/styles.css`、`src/web/mobile/mobile.css` | 改。拿掉 `.gate-tip` 在手機的舊位置；改到哪一塊再搬進 module |
| `src/web/help/` 底下對應說明 | 改。通知卡有新一段，`coverage.test.ts` 會擋 |

## 6. Components & Interfaces

### 6.1 SendFeed — Full Block

```ts
type SendStatus = "sent" | "ok" | "fail";
interface SendEntry {
  id: number;            // 遞增，這個分頁內不重複
  task: number | null;   // 沒有任務的動作（跑派工、設定）是 null
  actionKey: string;     // 同一個畫面裡這個按鈕的名字，見下
  label: string;         // 白話動作名，「核准 requirements」
  status: SendStatus;
  reason?: string;       // fail 才有，EventResult.error 原樣
  at: number;            // performance.now()，只用來排序與計時
}
```

| 介面 | 行為 |
|---|---|
| `begin(task, actionKey, label)` | 加一列 `sent`，回 `id` |
| `settle(id, result)` | `result.ok` 改成 `ok`，否則改成 `fail` 並記原因。`ok` 的那一列 5 秒後移除 |
| `dismiss(id)` | 只移除這一列。只給 `fail` 用 |
| `rows()` | 給卡用：`fail` 在最上面，其餘新的在上 |

- `ok` 5 秒的計時放在 `settle`，不放在卡裡。卡沒掛上也照樣移除。
- 邊界：`sent` 的列不進卡。卡只畫 `ok` 與 `fail`；按下去那一刻的回應在按鈕上。
- `fail` 的列不會自己消失，直到 `dismiss` 或再按同一個 `actionKey` 並成功。
- 同一個 `actionKey` 再送出時，舊的 `fail` 列被新的取代，不留兩列。

`actionKey` 的格式：`<任務編號或 "-">:<動作名>[:<PR 編號>]`，例如 `2598:approve-requirements`、`2598:merge:2601`。同一個畫面同一個按鈕永遠同一個字串；它也寫進按鈕的 `data-action-key`，E 用它找按鈕。

### 6.2 useSend — Full Block

簽名不變：`useSend(onDone?)` 回 `{ pending, error, send }`，既有呼叫端不用改型別；多接一個選填的第三個參數 `meta: { task: number | null; actionKey: string; label: string }`。

| 行為 | 說明 |
|---|---|
| 按下 `send` | 先 `begin`，同一個同步的 tick 內 `pending` 變 true（按鈕立刻是「✓ 已送出」），再 `sendAction` |
| 成功 | `settle(ok)`，呼叫 `onDone`。`onDone` 預設是單筆重抓，**不再是 `reloadPage`** |
| 失敗 | `settle(fail)`，`pending` 回 false，不呼叫 `onDone` |
| 沒給 `meta` | 型別不允許。守門測試擋，見 9 |
| `SHOWCASE` | 照舊直接不送 |

`SendStatus` 元件保留給呼叫端，但不再畫「送出中」，也不再畫失敗文字（失敗在卡裡）。**成功字樣（「✓ 已核准」）在結果回來之前不出現**（Requirement 1 第 4 條）：按鈕的文字只有「✓ 已送出」，結果字樣在 `settle(ok)` 之後才換上。

### 6.3 同一排鎖住 — Full Block

`useRowLock(group: string)`：同一個 `group` 底下，任何一個按鈕 `sent`，其他按鈕 `disabled`。

- `group` 的取法：一個決定區塊一個，例如 `ActionDock` 的整排用 `dock:<任務編號>`；`SpecBar` 用 `spec:<任務編號>`；手機的一頁用 `m:<頁>:<任務編號>`。
- 鎖住的樣子是變灰，不顯示文字。
- 結果回來（`ok` 或 `fail`）就解鎖。`ok` 之後按鈕列換成下一站，所以解鎖看不到。
- 邊界：結果一直不回來（網路掛住）時，鎖到 `sendAction` 回傳為止；它的 `fetch` 失敗會回 `{ ok: false }`，所以不會永遠鎖。

### 6.4 卡（B）— Full Block

`GateTip` 的屬性多一個來源：除了 `toast`，也讀 `useSendFeed()`。

| 規則 | 實作 |
|---|---|
| 一張卡 | 開著的條件：`rows().length > 0` 或原本的 `open`。兩邊都沒有就回 `null` |
| 上段 | `SendRows`。標題「你送出的」。那一段沒有列就不畫標題 |
| 下段 | 原本的 `BellRow` 清單，標題「工廠來的」。沒有關卡通知就不畫 |
| 最多三列 | 取 `rows().slice(0, 3)`，剩下 N 筆畫成「還有 N 則」按鈕，點了展開全部 |
| 叉 | 失敗列各一個，呼叫 `dismiss(id)`。右上角的叉關整張：`setDismissed(toast)` 並對 `SendFeed` 呼叫 `dismissAll()`（清掉 `ok` 與 `fail`） |
| 自動關閉 | 原本 5 秒計時只管「工廠來的」。有 `fail` 列在卡上時**不自動關整張卡**；只有送出的 `ok` 列時，最後一列移除卡就收掉 |
| 游標在卡上 | 原本的暫停規則照舊，只管「工廠來的」。`ok` 列的 5 秒不暫停（單純倒數） |
| 右上角 | 手機改成右上角，`position` 左右各 8px，寬度撐滿。拿掉現在手機版的位置規則 |
| 「允許桌面通知」 | 只在「工廠來的」那一段有內容時才出現，手機照舊不出現 |

`Shell.tsx` 與 `MobileShell.tsx` 現在在 `toast` 為 null 時不渲染 `GateTip`。改成永遠渲染，由 `GateTip` 自己判斷開不開。`feed` 沒給（`Shell` 的選填）時，下段不畫，上段照常。

### 6.5 單筆重抓（D）— Full Block

`refreshTask(number): Promise<void>`，由 `App` 提供，透過 context 給 `useSend` 的預設 `onDone`。

| 步驟 | 說明 |
|---|---|
| 1 | 讀 `taskLoadUrl(number, search)`（`useFullTask.ts`），用 `readEvents` 讀到 `task` 事件 |
| 2 | 把那一筆換進 `App` 手上的任務清單，以及 `useDirectTask` 手上的那一筆；其他任務與其他頁不動 |
| 3 | 讀失敗或沒有 `task` 事件：不換，不報錯成失敗（動作本身已成功）。下一次輪詢會補上 |
| 4 | 目前路由不是這一筆的任務頁（廠主已換頁）：**不重抓**，直接結束（Requirement 2 第 4 條）。判斷用 `useRoute()` 現在的值，不用按下去那一刻的值 |

- 按鈕先顯示「✓ 已核准」（結果字樣），重抓完成後按鈕列換成下一站的樣子（Requirement 2 第 6 條）。結果字樣停留到重抓完成為止，重抓失敗就停留 2 秒後回到按鈕原本的標籤。
- `reloadPage` 與 `window.location.reload()` 在 `src/web/actions/common.tsx` 保留匯出，給還沒有單筆資料的頁（`RepoChip` 換 repo、`MobileAvatar`）用；動作按鈕不再用它。
- `useFullTask` 與 `useDirectTask` 是任務資料的兩個入口，各加一個 `refresh`。**兩邊都要接**，否則從首頁進與直接開網址進行為不同。

### 6.6 回到按鈕（E）— Full Block

失敗列的連結是「回到 #N 再按一次」，`href` 是 `#/task/<N>` 加 `?focus=<actionKey>`（手機是 `#/m/task/<N>`，沿用 `route.ts` 的寫法）。

| 步驟 | 說明 |
|---|---|
| 1 | 路由到那一筆任務頁 |
| 2 | `focusAction(actionKey)`：頁面 `ready`（`useIsReady`）之後，找 `[data-action-key="<key>"]` |
| 3 | 找得到：`scrollIntoView({ block: "center" })`，加一個 `data-flash` 屬性 700 毫秒 × 兩次的動畫，結束後拿掉 |
| 4 | 找不到（按鈕已被推走）：停在任務頁最上面，不顯示錯誤，不寫 console 錯誤 |
| 5 | 按鈕本來就是打開的：失敗當下 `pending` 已回 false（6.2），所以回來時可以直接再按 |

- 動畫尊重 `prefers-reduced-motion`：減少動態時只換底色，不閃。
- `focus` 參數用完就從網址拿掉（`history.replaceState`），重新整理不會再閃。
- 邊界：`actionKey` 對到多個（不應該發生）時取第一個。

### 6.7 其他

| 塊 | 深度 | 說明 |
|---|---|---|
| `ActionButton`（C） | Summary Only | 包 Mantine `Button`，吃 `state`（`idle`、`sent`、`ok`、`locked`）。`sent` 是綠底「✓ 已送出」，`ok` 顯示結果字，`locked` 變灰。樣式依 `docs/design/action-feedback/mock.html`，寫在 `*.module.css` |
| 失敗前綴（Requirement 5 第 2 條） | Summary Only | 失敗列標題固定寫 `送出失敗：<動作名>`。動作名在 `meta.label`，不在呼叫端各寫各的 |
| 手機回答頁（5 第 4 條） | Summary Only | `MobileAnswer` 成功後 `sent` 狀態不放開，按鈕保持「✓ 已送出」直到離開這一頁 |
| 手機合併（5 第 5 條） | Summary Only | `MobileVerify` 的合併改走 `Merge.tsx` 同一段（`queuedLocal.ts` 的「已進佇列」標記），不再自己 `sendAction` |
| 跑派工（5 第 6 條） | Summary Only | `useDispatch().onRun` 按下去先把本地的「送出」旗標設成 true，輪詢回報 `running` 之前就鎖住；結果也進 `SendFeed` |

### 6.8 畫面上的每一個欄位從哪裡來

| 畫面欄位 | 從哪裡拿 |
|---|---|
| 「你送出的」每一列的動作名 | `SendEntry.label`，由呼叫端的 `meta.label` 給 |
| 任務編號（失敗列的連結與 `#N`） | `SendEntry.task`；呼叫端手上的 `Task.number`。沒有任務的動作不畫連結，只畫原因 |
| 失敗原因 | `EventResult` 的 `error`（`src/shared/model.ts`），原樣 |
| 成功列的「做了什麼」（例如「已核准 #2598 requirements」） | `meta.label` 組出的成功句：`SendEntry.label` 加「已」的過去式由 `meta.doneLabel` 給，呼叫端提供；沒給就用 `label` 加「完成」 |
| 「還有 N 則」的 N | `rows().length - 3` |
| 按鈕鎖住與否 | `useRowLock` 的 `group`，來源是呼叫端傳入 |
| 「回到按鈕」的位置 | `data-action-key`，值是 `SendEntry.actionKey` |

所以 `meta` 的完整型別是 `{ task, actionKey, label, doneLabel? }`。這些都是前端已有的資料，不需要新增 server 欄位或介面。

## 7. Data Models

只有 6.1 的 `SendEntry`。不進 `src/shared/`，因為 server 不用。不存、不送出去。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant B as 按鈕
  participant H as useSend
  participant F as SendFeed
  participant S as server
  U->>B: 按下
  B->>H: send
  H->>F: begin
  H-->>B: 已送出 同排鎖住
  H->>S: POST
  S-->>H: EventResult
  H->>F: settle
  F-->>U: 右上角出現一列
  H->>H: 成功 且人還在這頁 則單筆重抓
```

| 路徑 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| `SendFeed` 的 reducer | 每次按下、結果回來各一次，加上 `ok` 列的 5 秒計時一次 | 改一個小陣列，最多幾列 |
| 單筆重抓 | 只在動作成功且人還在那一頁時，一次 | 讀 `/api/tasks/:number/load` 一次（它本來就是開任務頁時的讀取） |
| 卡的重畫 | 只在 `SendFeed` 變時 | 畫最多三列 |
| 計時器 | 每一列 `ok` 一個 5 秒的 `setTimeout`，不是輪詢 | 移除一列 |

**沒有新增輪詢，沒有每次請求都跑的路由。** 4.6 的兩個數字：單筆重抓取代整頁重新載入，反而少讀了整個 `/api/load`。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元 | `SendFeed` reducer：排序（失敗在上）、`ok` 5 秒移除（用假計時器）、同一個 `actionKey` 取代舊的失敗列、`dismiss` 只移一列 |
| 元件 | `useSend`：按下去同一個 tick 就是「✓ 已送出」、結果回來之前沒有結果字樣、失敗後回到可按、同排其他按鈕 `disabled` |
| 元件 | 卡：只有送出時沒有「工廠來的」；只有關卡通知時沒有「你送出的」；兩段同時有；右上角的叉關整張；失敗列的叉只關那一列；超過三列出現「還有 N 則」並可展開 |
| 元件 | 單筆重抓：成功且還在那一頁會抓一次；已換頁不抓；抓失敗不報錯 |
| 元件 | 回到按鈕：按鈕在就捲到並加 `data-flash`；按鈕不在就停在最上面、沒有錯誤 |
| 守門 | `src/web/feedback/guard.test.ts`：列出 `src/web/` 底下所有呼叫 `sendAction(` 的非測試檔（`api.ts` 除外），每一個都要在允許清單裡且帶 `meta`，或檔案用了 `useSend`。新增一個直接 `sendAction` 的按鈕會紅。這是全站守門，跟 `noDefaultControls.test.ts` 同一類 |
| 請求預算 | 在測試裡數：一次成功的動作，打了幾次請求。上限 2（一次 POST、一次單筆重抓），沒有 `/api/load`、沒有輪詢。超過就紅。放在 `src/web/feedback/SendFeed.test.tsx` |
| 全站守門 | 開 PR 前跑 `mergeSlim.test.tsx`、`noDefaultControls.test.ts`、`help/coverage.test.ts`、`icons/guard.test.ts`（見 `docs/tech-spec.md`） |

驗證站證據（情境用 `.factory/contract.json` 的 `preview.scenarios` 既有的 `name`；實作站要在做每一塊時確認有哪些，沒有的由造情境那一塊登記）：

- 按下去那一刻的按鈕、同排鎖住
- 換頁後右上角出現成功列與它自己消失
- 失敗列、連結回到按鈕、閃兩下
- 手機同一組

## 10. Integration & Migration Notes

上線順序：G（預覽造動作結果）與 A（紀錄與 hook）先，兩者互不等 → B（卡，等 G 與 A）、C（按鈕外觀）、D（單筆重抓）可以並行，C 與 D 等 A → E（連結）等 G、A、B、C → F1（桌面換按鈕）等前面全部 → F2（手機換按鈕與守門測試）等 F1。

A 合併時，既有按鈕還是舊樣子（hook 的 `meta` 先選填），CI 保持綠。F2 才把 `meta` 變成必填並開守門測試。見 `tasks.md`。

沒有 server 改動，沒有資料遷移，部署照舊。

## 11. Open Questions / Risks

| 風險 | 處理 |
|---|---|
| `App` 手上的任務清單怎麼換掉一筆：`usePoll` 有自己的 `known` Map，`useFullTask` 與 `useDirectTask` 各一份 | 6.5 要求兩個入口都接 `refresh`。實作站要先讀出 `mergePoll.ts` 怎麼處理單筆，換進去要過 `mergeSlim.test.tsx`。做不到單筆換、只能整份換時，在 PR 內文寫明並停下來問 |
| 31 這個數字是廠主數的 | 以守門測試列出的清單為準，實作站在 F 的第一個子項把清單列在 PR 內文，差幾個就寫差幾個 |
| 規格站的核准（`SpecBar`、`ApprovalBar`）成功後現在整頁重讀，可能依賴整頁重讀才拿到新的規格檔 | 單筆重抓的 `specs` 項目要包含規格檔。`task-load.ts` 已讀 `listSpecFiles`，所以拿得到 |
| 分頁在送出中被關掉 | 不包含（requirements）。動作照樣做完 |
| 手機的 `Pager`（`useSwipePager`）換頁時卡的位置 | 卡在 `m-shell` 底下、`m-main` 之外，不受影響。驗證站在手機錄一次 |

沒有需要廠主先答的題目。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案 `.factory/contract.json`。它改 `preview.up_command` 並加一條 `scenarios`；這一筆只在 `scenarios` 多加一條 `seed-action` | 不用等 |
| #2602 | 不是，只是改同一個檔案 `src/web/App.tsx`。#2602 把任務清單過 `usePlacedTasks`；這一筆在 `App.tsx` 加 `SendFeed` 的提供者與單筆重抓 | 不用等。單筆重抓換進去的那一筆，要走 #2602 之後的清單（沒合併就走現在的清單），實作站合併時對一次 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| 1.1、1.4 | 6.2 useSend、6.7 ActionButton |
| 1.2 | 6.3 同一排鎖住 |
| 1.3 | 6.2（不阻擋換頁，`send` 是非同步）、6.5 第 4 步 |
| 1.5 | 6.2 失敗路徑 |
| 2.1、2.2 | 6.1 `settle`、6.4 上段 |
| 2.3、2.4、2.6 | 6.5 單筆重抓 |
| 2.5、3.2 | 6.1（`SendFeed` 不進鈴鐺的資料來源 `useBellFeed`） |
| 3.1 | 6.1 排序、6.4 上段 |
| 3.3、3.4、3.5、3.6 | 6.6 回到按鈕 |
| 4.1、4.2、4.3 | 6.4 卡 |
| 4.4 | 6.4 叉 |
| 4.5 | 6.4 自動關閉 |
| 4.6 | 6.4 最多三列 |
| 4.7 | 6.1 `rows()` |
| 5.1 | 6.7 全部按鈕換過去、9 守門測試 |
| 5.2 | 6.7 失敗前綴 |
| 5.3 | 6.4 右上角、6.7 |
| 5.4 | 6.7 手機回答頁 |
| 5.5 | 6.7 手機合併 |
| 5.6 | 6.7 跑派工 |

每一塊（6.1 到 6.7）都至少對到一條驗收條件。G（預覽造動作結果）不對到某一條，它是驗證站錄 1.1、2.1、3.1 的前提；沒有它預覽造不出成功與慢。
