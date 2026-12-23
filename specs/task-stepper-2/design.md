# 技術設計 — task-stepper-2

## 1. Overview

任務頁中欄的 stepper 改第二版（畫面照廠主的設計稿 `docs/design/task-stepper-2/`，必須遵循，不重畫）。五件事：

1. 等廠主決定時，核准、退回、合併的按鈕放在內容那一步的底部，不再有「決定」那一步。
2. 決定之後才有「決定」那一步，自動過的也有。
3. 每一步靠右放時間與經過多久；每一輪的輪數那一行放開始到結束與共多久。
4. 中欄下面的「決定過的」整塊拿掉。
5. 骨架照 stepper 排。

右欄只改兩處：決定那一列的第二行、工人請廠主核准的留言不算決定。按鈕送出的事件、左欄不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 按鈕搬進內容那一步（規格、審查、驗證） | 按鈕送出的路徑與 body |
| 「決定」那一步的內容：你核准了、你退回了、自動核准 | 左欄、手機版的決定清單 |
| 時間與經過多久，含「等你 N 分」每秒更新 | 右欄其他部分 |
| 骨架、讀過的歷史留著 | 分辨站的「問題」（本來就同一步） |
| 右欄兩處 | 新增 GitHub 讀取、新增 API |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| S. 初始資料與情境 | `seed/` 補三筆任務，形狀像 #2468（兩輪、第 1 輪退回、第 2 輪對話裡核准有原話）、#2492（自動核准、右欄有工人請核准的留言）、一筆停在審查或驗證等廠主按；登記進 `contract.json` 的 `preview.scenarios` | 只加資料與登記。驗證站要錄的畫面都靠它，排最前 |
| A. 時間與骨架 | 時間算法與格式、`Stepper` 加時間欄與輪的時間行、「現在」的時鐘、`reveal`（讓右欄跳得到收合的步驟）、`StepperSkel` 元件、樣式 | 只加元件、純函式、樣式與測試，沒有接上任何站，CI 照綠。後面各站都依賴它 |
| B. 決定資料與右欄 | `Decision` 多兩個欄位（`gate`、`quote`）；decider 排除工人請廠主核准的留言、填兩個欄位；右欄第二行與跳轉的網址 | 只動 server 的判讀、型別與右欄，中欄沒動。跳轉在中欄換新版之前照舊找得到舊的那一塊 |
| C. 規格站 | `Spec` 的步驟：按鈕進內容、決定那一步、時間；`specSteps` 補時間與自動核准的決定 | 用到 A。需求與畫面、設計、拆單都在規格站，一塊做完 |
| D. 審查站 | `Review`：按鈕進風險說明、決定那一步、時間 | 用到 A，與 C、E 互不相依 |
| E. 驗證站 | `Verify`：按鈕進證據、決定那一步、時間 | 用到 A，與 C、D 互不相依 |
| F. 分辨、實作、上線的時間 | 這三站每一步與每一輪加時間。它們沒有「決定」那一步，不動按鈕 | 用到 A，只加時間欄 |
| G. 收尾 | `TaskPage` 拿掉每一站底下的「決定過的」並刪掉元件；切站再切回不再出現骨架；所有站的骨架換成新的 | 排最後：其他站的決定都已經在 stepper 裡，拿掉才不會少資訊 |

## 4. Architecture

```mermaid
flowchart LR
  T[Task 與輪列] --> Steps[各站的 steps 純函式]
  Steps --> Time[時間欄位 at 與 took]
  Steps --> Page[各站的畫面]
  Page --> Stepper[Stepper 骨架]
  Time --> Stepper
  Clock[useNow 時鐘] --> Stepper
  Dec[Decision gate quote] --> Page
  Dec --> Rail[右欄 DecisionRow]
  Rail -->|reveal| Stepper
```

| 元素 | 說明 |
|---|---|
| steps 純函式 | `specSteps`、`reviewSteps`、`verifySteps`、`triageSteps`、`implementSteps`、`shipSteps`。已存在。這一筆只讓它們多回時間，不改切輪與步驟的規則（除了「決定」那一步的出現條件） |
| 時間欄位 | 每一步一個 `StepTime`：開始（毫秒或讀不到）與一句「經過多久」。每一輪一個 `RoundTime`。純資料，不含現在的時間 |
| 時鐘 | `Stepper` 內只有一個小元件讀現在的時間，只重畫那幾格字。steps 不因為時鐘重算 |
| 決定的資料 | `Decision` 多 `gate`（規格那一道）與 `quote`（廠主原話）。server 的 decider 填 |

不新增 Docker 呼叫，不新增 GitHub 讀取，不新增 API。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `seed/issues.json` | 補三筆任務與它們的留言、輪列、規格歷史 | S |
| `.factory/contract.json` | `preview.scenarios` 加這一筆的情境 | S |
| `src/web/task/stepper/stepTime.ts` | 新增。算法與格式：經過多久、一小時以上不寫秒、開始時間「12-23 12:09」 | A |
| `src/web/task/stepper/stepTime.test.ts` | 新增 | A |
| `src/web/task/stepper/useNow.ts` | 新增。每秒一次的時鐘，沒有人用就不跑 | A |
| `src/web/task/stepper/useNow.test.tsx` | 新增 | A |
| `src/web/task/stepper/Stepper.tsx` | 改。步驟多 `time`、`decisionKey`，輪多 `time`，加 `reveal` | A |
| `src/web/task/stepper/Stepper.test.tsx` | 改 | A |
| `src/web/task/stepper/StepperSkel.tsx` | 新增。骨架 | A |
| `src/web/task/stepper/StepperSkel.test.tsx` | 新增 | A |
| `src/web/styles.css` | 加時間靠右、窄畫面換行、骨架、按鈕貼底的樣式 | A |
| `src/web/task/stepperStyles.test.ts` | 改 | A |
| `src/shared/model.ts` | `Decision` 加 `gate`、`quote` | B |
| `src/server/line/decider.ts` | 改。工人請核准或退回的留言不算；填 `gate`、`quote` | B |
| `src/server/line/decider.test.ts` | 改 | B |
| `src/web/task/decisionLine.ts` | 改。加右欄第二行的白話 | B |
| `src/web/task/decisionLine.test.ts` | 改 | B |
| `src/web/task/DecisionRow.tsx` | 改。第二行、跳轉網址 | B |
| `src/web/task/DecisionRow.test.tsx` | 改 | B |
| `src/web/task/stations/specSteps.ts` | 改。每一步與每一輪的時間；自動核准也回「決定」 | C |
| `src/web/task/stations/specSteps.test.ts` | 改 | C |
| `src/web/task/stations/Spec.tsx` | 改。按鈕進內容那一步、決定那一步 | C |
| `src/web/task/stations/SpecSteps.tsx` | 改。`DoneDecision` 的字 | C |
| `src/web/task/stations/SpecBar.tsx` | 改。拿掉「看這一道的全文」 | C |
| `src/web/task/stations/Spec.stepper.test.tsx` | 改 | C |
| `src/web/task/stations/Spec.test.tsx` | 改 | C |
| `src/web/task/stations/reviewSteps.ts` | 改。時間；「決定」只在決定之後 | D |
| `src/web/task/stations/reviewSteps.test.ts` | 改 | D |
| `src/web/task/stations/Review.tsx` | 改。按鈕進風險說明 | D |
| `src/web/task/stations/ReviewDecide.tsx` | 改。拆成按鈕與已決定兩個 | D |
| `src/web/task/stations/Review.major.test.tsx` | 改 | D |
| `src/web/task/stations/verifySteps.ts` | 改。時間；「決定」只在決定之後 | E |
| `src/web/task/stations/verifySteps.test.ts` | 改 | E |
| `src/web/task/stations/Verify.tsx` | 改。按鈕進證據 | E |
| `src/web/task/stations/VerifyDecide.tsx` | 改。拆成按鈕與已決定兩個 | E |
| `src/web/task/stations/triageSteps.ts` | 改。時間 | F |
| `src/web/task/stations/triageSteps.test.ts` | 改 | F |
| `src/web/task/stations/Triage.tsx` | 改。接時間 | F |
| `src/web/task/stations/implementSteps.ts` | 改。時間 | F |
| `src/web/task/stations/implementSteps.test.ts` | 改 | F |
| `src/web/task/stations/Implement.tsx` | 改。接時間 | F |
| `src/web/task/stations/shipSteps.ts` | 改。時間 | F |
| `src/web/task/stations/shipSteps.test.ts` | 改 | F |
| `src/web/task/stations/Ship.tsx` | 改。接時間 | F |
| `src/web/task/TaskPage.tsx` | 改。拿掉 `DecidedBlock`；右欄跳轉找得到收合的步驟；歷史快取放在這一層 | G |
| `src/web/task/stations/DecidedBlock.tsx` | 刪除 | G |
| `src/web/task/stations/DecidedBlock.test.tsx` | 刪除 | G |
| `src/web/task/stations/useSpecVersions.ts` | 改。快取由 `TaskPage` 傳進來，切站不丟 | G |
| `src/web/task/stations/useSpecVersions.test.tsx` | 改 | G |
| `src/web/task/gatePanels.test.tsx` | 改。不再找「決定過的」 | G |
| `src/web/task/stations.test.tsx` | 改 | G |
| `src/web/task/stations/stationSwitch.test.tsx` | 改 | G |
| `src/web/task/TaskPage.test.tsx` | 改 | G |

## 6. Components & Interfaces

### 6.1 A. 時間與骨架（Full Block）

共用介面，後面五塊都依賴，所以寫清楚。

```
StepSpec 多：
  time?: StepTime
  decisionKey?: string            右欄用來找這一步（只有「決定」那一步帶）
RoundSpec 多：
  time?: RoundTime
StepTime  = { at: number | null; note: TimeNote | null }
TimeNote  = { prefix: string; ms: number } | { prefix: string; since: number }
RoundTime = { from: number | null; to: number | null; running: boolean }
Stepper 多：
  reveal?: string | null          一個步驟的 key；那一步收著就展開一次
```

| 規則 | 說明 |
|---|---|
| 時間放哪 | 標題那一行靠右：開始時間（`12-23 12:09`）、經過多久。標題的字照舊固定 |
| `note.ms` | 做完的：固定的數字，例如待派工「18 秒」、決定「等了 23 分 4 秒」 |
| `note.since` | 還沒結束的：從 `since` 到現在，隨時鐘更新，例如「等你 26 分」「已經 28 分」 |
| 格式 | 不到 1 分寫「N 秒」；不到 1 小時寫「N 分 N 秒」，整分省略秒；一小時以上不寫秒，寫「N 小時 N 分」，整點省略分 |
| 讀不到 | `at` 是 null：開始時間空著；`note` 是 null：經過多久空著。不猜 |
| 輪的時間行 | 已結束：`<開始> → <結束>` 加「共 N」，結束與開始同一天只寫時間；還沒結束：`<開始> 開始` 加「已經 N」。`from` 讀不到就整行空著 |
| 窄畫面 | 容器寬度放不下時，時間換到標題下面一行。用容器查詢，不用視窗寬度，因為手機版與詳細頁共用，一起變 |
| `reveal` | 指到的步驟若是收著的，展開，並只做一次；廠主之後自己收合就照他的 |
| 時鐘 | `useNow`：只有畫面上有 `since` 的 note 才起計時器，每秒一次；元件卸載就停；一次只重畫帶 `since` 的那幾格字 |
| 骨架 | `StepperSkel`：一個輪數、四個步驟，每個有圓點、標題、靠右的時間、最後一步下面幾行長短不同的字，外層 `role="status"` 加 `aria-label="讀取中"`。窄畫面時間也換行，跟讀完的樣子一致 |

不碰網路。

### 6.2 B. 決定資料與右欄（Full Block）

碰「誰決定了什麼」的判讀，所以寫清楚。

| 欄位 | 怎麼來 |
|---|---|
| `Decision.gate` | 規格那一筆：第一行有 `` `requirements` ``、`` `design` ``、`` `tasks` `` 就是那一道，decider 現在已經找出來。沒有就不填 |
| `Decision.quote` | 留言裡「廠主原話：」下面的引文，去掉開頭的 `>`、去掉最後那一行「—— 廠主，…」的署名。沒有原話就不填 |
| 工人請廠主核准的留言 | 第一行含「核准或退回」，或含「請核准」：不算決定。現在只擋「請核准」，所以 #2492 那句「第二道 design 寫好了…核准或退回」被當成一筆 |

右欄：

| 項目 | 規則 |
|---|---|
| 第二行 | 規格那一筆有 `gate`：`requirements` 寫「需求與畫面」，`design` 寫「設計」，`tasks` 寫「拆單」。沒有 `gate` 的照舊寫 `result` |
| 點它 | 規格那一筆有 `gate`：到那一道的文件（`#/task/<n>/spec/<gate>`）並把 `reveal` 設成那一筆對到的「決定」那一步。沒有 `gate` 照舊到那一站 |
| 對到哪一輪 | 中欄的「決定」那一步帶 `decisionKey`（現有的 `d-<位置>`）。跳轉照舊用它找 |

`quote` 與 `gate` 是新欄位，舊的快取沒有就當沒有。手機版的決定清單不動，仍用 `result`。

### 6.3 C. 規格站（Full Block）

碰核准，所以寫清楚。

| 畫面欄位 | 從哪來 |
|---|---|
| 核准與退回放哪一份 | 現有的 `approvableGate(feature)` 是這一道。這一份的 `gateOf(tab)` 等於它，才在最後一輪的文件那一步底部畫 `SpecBar`；需求與畫面同一道，所以兩份都畫 |
| 沒有按鈕的份 | 其他道的文件、已經核准的道，不畫 |
| 沒有「決定」那一步 | `specSteps` 現在就是還在等時 `決定` 為 `current`；改成這一輪沒有 outcome 時不回「決定」 |
| 決定那一步 | 退回：`SpecSteps` 的 `DoneDecision` 寫「你退回了」，下面是退回原因全文（現有，取自規格站留言 `## 廠主：退回 <gate>`）。核准：「你核准了」，有 `Decision.quote`（落在這一輪的時間範圍、`who` 是 `owner`）就引用，沒有就不畫引用。自動：「自動核准」，不引用 |
| 自動核准要有步驟 | `specSteps` 現在 `else if (!done.auto)` 才回決定；改成一律回，並帶 `auto` |
| 時間 | 待派工：這一輪開始（`startAt`）到第一次起工人（輪列 `started_at`）。執行紀錄：輪列的 `started_at` 與 `duration_ms`。文件：那一版 `spec.json` 的時間。決定：決定的時間，等了＝決定減文件寫好 |
| 還在等 | 這一道正在等、文件那一步的 note 是 `{ prefix: "等你", since: 寫好的時間 }` |
| 輪的時間行 | 從這一輪開始到決定；還沒決定就是「已經」 |
| 「看這一道的全文」 | 拿掉。按鈕一定在那一份底下，用不到 |

讀不到的時間（輪列沒讀到、規格歷史讀不到）空著。

### 6.4 D. 審查站、E. 驗證站（Summary Only）

兩站同一個形狀。按鈕原樣從「決定」那一步搬到內容那一步底部：審查是 `Reviewed` 與 `DockStepBack`，驗證是 `VerifyGateActions`，送出的路徑與 body 不變。

| 項目 | 規則 |
|---|---|
| 按鈕出現 | 最後一輪、停在關卡（`審查關卡` 或 `驗證關卡`）、關卡設定是停。內容是風險說明或證據 |
| 決定那一步 | 只在決定之後。審查與驗證各自寫誰決定了什麼；關卡設定不是停，內容出來之後就是「自動核准」 |
| 欄位來源 | 已決定的人與結果：`Decision.who`、`Decision.result`，驗證站現有的 `step.decision`；審查站現有的 `decisionsFor(task, "review")` |
| 時間 | 待派工、執行紀錄照規格站同一套；內容：`risk_note.at` 或 `evidence.at`；決定：`Decision.at` |

### 6.5 F. 分辨、實作、上線（Summary Only）

只加時間，不改步驟。它們沒有「決定」那一步，也沒有在等廠主的按鈕要搬。讀不到的時間空著。分辨站的「問題」本來按鈕就在同一步，只加時間。

### 6.6 G. 收尾（Summary Only）

| 項目 | 規則 |
|---|---|
| 拿掉決定過的 | `TaskPage` 的 `Panel` 每一支路徑都不再放 `DecidedBlock`，連元件一起刪 |
| 骨架 | 中欄所有讀取中的畫面（規格 `SpecSkel`、`TaskPageSkel` 的中欄那一塊）換成 `StepperSkel` |
| 讀過的不再骨架 | `useSpecVersions` 現在把讀到的歷史放在元件裡，切站就丟。改成由 `TaskPage` 這一層持有快取，跟 `queueCache`、`detailCache` 同一個做法；一個任務一份，離開任務頁就丟 |
| 跳轉 | `TaskPage` 的跳轉在找不到時把 `reveal` 設起來，步驟展開後再找一次 |

## 7. Data Models

只有兩個新欄位：`Decision.gate`、`Decision.quote`，都可省略。沒有新的檔案與 API。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 輪詢 as 任務頁輪詢
  participant 步驟 as steps 純函式
  participant 骨架 as Stepper
  participant 時鐘 as useNow
  participant 廠主
  輪詢->>步驟: 新的 task 與輪列
  步驟->>骨架: 輪、步驟、時間
  時鐘->>骨架: 每秒一次，只有等中的那幾格
  廠主->>骨架: 在內容那一步按核准
  骨架->>輪詢: 照舊的寫入事件
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `useNow` 時鐘 | 畫面上有「等你」或「已經」時每秒一次；沒有就不跑 | 重畫帶 `since` 的那幾格字，不重算 steps，不打網路 |
| steps 純函式 | 任務或輪列變才算一次，沿用輪詢，每次最多一次 | 掃標籤事件、留言、輪列，各幾十筆 |
| 規格歷史 | 一份檔案讀一次，快取在任務頁這一層 | 沿用現有的一個請求，不新增 |
| decider 的 `quote` | 伺服器每次整理任務時 | 對每一則已經在判的留言多一次逐行掃描 |

時鐘與資料的時間分開：「現在」每秒變，「寫好的時間」「決定的時間」只在資料進來時變。`note.ms` 是資料算出來的固定數字，`note.since` 才吃時鐘。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元（A） | 格式：18 秒、1 分 7 秒、23 分 4 秒、一小時以上不寫秒、整分整點；讀不到不畫；輪的時間行三種（已結束同一天、跨天、還沒結束）；`reveal` 展開收著的步驟且只一次；骨架的形狀 |
| 單元（B） | decider：「核准或退回」不算決定；`quote` 取原話去署名；沒有原話不填；`gate` 三道。右欄第二行與網址 |
| 單元（C、D、E） | 還在等時沒有「決定」；按鈕只在正在等的那一份（需求與畫面兩份都有）；退回、核准有原話、核准沒原話、自動核准；#2468 的例子逐數字對：18 秒、1 分 7 秒、23 分 4 秒、共 24 分 24 秒 |
| 單元（F） | 三站有時間的步驟與讀不到的步驟 |
| 元件（G） | 每一站中欄沒有「決定過的」；切站再切回沒有骨架；右欄點一筆決定，中欄那一步展開並標示 |
| 寫入不變 | 核准、退回、合併送出的路徑與 body 跟現在一樣 |
| 請求預算 | 數：畫面開著一段時間，時鐘不帶來任何網路請求、不讀任何檔；切站再切回不再打規格歷史的請求。上限寫死，超過就紅。跑在 `checks.json` 的 `commands.test` |
| 樣式 | `stepperStyles.test.ts`：時間靠右、窄容器換行、骨架樣式存在 |

驗證站的證據項目（情境來自第 5 節的 `seed/`，名字登記在 `contract.json`）：等廠主核准的設計、決定過的需求兩輪、自動核准的設計、停在看證據後合併的驗證站、讀取中的骨架、390 寬一張。

## 10. Integration & Migration Notes

順序：S 先；A、B 與 S 並行；C、D、E、F 等 A（要錄畫面的等 S）；G 最後。

這一筆等 #2537、#2540 合併（兩筆都已合併，見 `.factory/tmp/deps-2553.md`），所以中欄現在的樣子是它們合併之後的。

這一筆改掉 `specs/middle-stepper/` 的兩條規則：標題不放時間（改為時間另外靠右放）、自動過的沒有「決定」。以這一份為準。

C、D、E、F 各自合併之後，那一站的「決定過的」仍由 G 才拿掉，中間會短暫重複顯示。這是為了每一塊合併後 CI 是綠的。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| `ActionDock` 在規格站 | `Panel` 的規格站還放了 `ActionDock`。實作時先確認它對規格站不畫核准列；若畫，C 要一起拿掉，否則兩處都有按鈕 |
| 對話裡的核准找不到原話 | `quote` 靠 approve-spec 留言的格式。格式變了就不畫引用，不壞，但 R2.2 的原話看不到 |
| 審查站沒有決定的紀錄 | decider 目前只判規格與驗證的決定。審查站關卡設定是停而廠主按了「看過了」之後，`Decision` 裡沒有那一筆時，「決定」那一步不出現。這一筆不補判讀，列為已知缺口 |
| 輪列沒讀到 | 執行紀錄的開始與跑多久讀不到，時間空著；待派工的結束時間也讀不到，空著 |
| 工人那句留言判不乾淨 | 用「核准或退回」判。工人換了說法就會再被當成決定，現象是右欄多一筆「（不知道誰）」 |
| 窄容器換行 | 用容器查詢。瀏覽器不支援時退回常駐靠右，不壞 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。它改 `up_command` 與展示版的情境，這一份加另一條情境 | 不用等 |
| #2468 dock-too-tall | 不是，只是改同一個檔案：`seed/issues.json`（它加一筆 30 題的任務，這一份加三筆別的）、`.factory/contract.json`（各登記各自的情境）、`src/web/styles.css`（它改固定列與目錄，這一份改時間與骨架）、`src/web/task/gatePanels.test.tsx`（各改各的測試） | 不用等 |
| #2473 chip-colors | 不是，只是改同一個檔案：`src/web/styles.css`（它加標籤顏色變數）、`src/web/task/DecisionRow.tsx`（它給站名標籤指定種類，這一份改第二行）、`src/web/task/stations/Triage.tsx`（它給標籤指定種類，這一份接時間） | 不用等。改 `DecisionRow.tsx` 與 `Triage.tsx` 時沿用它已指定的種類，不另外取名 |
| #2552 task-page-data-ready | 不是，只是改同一個檔案：`src/web/task/stations/Ship.tsx`、`src/web/task/TaskPage.tsx`。它改完成條件與三欄登記，這一份接時間與拿掉決定過的 | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2 | 6.3、6.4 |
| R1.3、R1.4 | 6.3 |
| R1.5 | 6.3、6.4 |
| R2.1、R2.2 | 6.2、6.3 |
| R2.3 | 6.3、6.4 |
| R2.4 | 6.3 |
| R3.1 | 6.6 |
| R3.2、R3.3 | 6.2 |
| R4.1、R4.5、R4.6、R4.7 | 6.1 |
| R4.2、R4.3 | 6.1、6.3、6.4、6.5 |
| R4.4 | 6.1、6.3 |
| R4.8 | 6.3（算法與例子，測試逐數字對） |
| R5.1 | 6.1、6.6 |
| R5.2 | 6.6 |
| R6.1、R6.2 | 第 5 節 S 與 6.3 |
| R6.3、R6.4 | 6.2 |
| R6.5 | 全部（寫入不變、左欄不動） |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 A | R4.1–R4.7、R5.1 |
| 6.2 B | R2.1、R2.2、R3.2、R3.3、R6.3、R6.4 |
| 6.3 C | R1.1、R1.3–R1.5、R2.1–R2.4、R4.2–R4.4、R4.8、R6.1、R6.2 |
| 6.4 D、E | R1.2、R1.5、R2.3、R4.2、R4.3 |
| 6.5 F | R4.2、R4.3 |
| 6.6 G | R3.1、R5.1、R5.2 |
| 第 5 節 S | R6.1、R6.2 |
