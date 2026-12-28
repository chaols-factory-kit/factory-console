# 設計文件 — next-decision-all-sends

## 1. Overview

親自決定的任務，任何一種送出之後，那一條出現在原本按鈕的位置。改的是 `specs/next-decision/` 做好的那一條。

三種缺口：

| 缺口 | 原因 |
|---|---|
| 審查、驗證的那一條在畫面外 | stepper 裡的按鈕沒有包 `NextBar`，由 `NextBarOrphan` 畫在中欄最底下，不貼底 |
| 重新派工、分辨站工人失敗沒有那一條 | 按鈕沒有包 `NextBar`。重新派工也沒有記成已送出 |
| 清單沒讀完就寫「都決定完了」 | 沒讀完時給的是空清單 |

廠主在任務上的決定（2026-12-28）改了 requirements 一處：重新派工已送出，**從 GitHub 的 `fac-gate-rerun` 標籤讀**，不靠記憶體。第 11 節寫出哪一句被蓋過。

## 2. Goals / Non-Goals

| | |
|---|---|
| 做 | 每一種送出都在原處出現那一條；重新派工已送出從標籤讀；清單沒讀完的字；手機不處理的決定頁 |
| 不做 | 下一筆怎麼挑；改派工或 `gates.json`；新增送出事件；右欄「改判類型」與關卡模式；改 `SPEC.md` |

## 3. Boundary Commitments

| Boundary | 一句話 | 深度 |
|---|---|---|
| A 那一條畫在哪 | 一筆任務有好幾排按鈕時，只在按的那一排畫 | Full Block |
| B 重新派工已送出 | 從標籤判斷，任務改算待派工 | Full Block |
| C 清單狀態 | 正在找、讀不到、真的沒有，三種分開 | Summary Only |
| D 每一種送出接上 | 審查、驗證、重新派工、判定不做、關掉、送回分辨、右欄兩顆 | Full Block |
| E 重新派工的灰卡 | 產線圖與右側視窗看得到、標「已送出」 | Summary Only |
| F 手機版 | 手機每一種送出；不處理的決定頁 | Full Block |
| G 預覽情境 | 驗證站造得出要拍的狀態 | Summary Only |

## 4. Architecture

```mermaid
flowchart LR
  btn[D 各排按鈕] --> send[useSend]
  send --> store[已送出的決定]
  store --> bar[A 那一條]
  list[C 清單與狀態] --> bar
  gh[任務上的標籤] --> rerun[B 重新派工已送出]
  rerun --> list
  rerun --> card[E 灰卡]
```

| 圖上的 | 說明 |
|---|---|
| 各排按鈕 | 中欄、右欄、手機。每一排有自己的位置名 |
| 已送出的決定 | 現有的 `src/web/actions/sentDecision.ts`，只在記憶體 |
| 任務上的標籤 | 現有的 `Task.gate_labels`，不新增請求 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/actions/sentDecision.ts` | 改：紀錄多 `anchor` | A |
| `src/web/actions/common.tsx` | 改：`UseSendMeta` 多 `anchor` | A |
| `src/web/task/NextBar.tsx` | 改：`anchor`、接手的位置、清單三種狀態 | A、C |
| `src/shared/rerun-queued.ts` | 新增 | B |
| `src/shared/model.ts` | 改：`GateSettings.rerun_label`、`Task.rerun_queued` | B |
| `src/server/settings/gates.ts` | 改：讀 `rerun_label` | B |
| `src/web/state/useHandlingCtx.ts` | 改：`usePlacedTasks` 接 B | B |
| `src/web/decide/queue.ts` | 改：`rerun_queued` 的不進待決定 | B |
| `src/web/task/stopped/RerunButton.tsx` | 改：記成已送出、包 `NextBar`、已送出時不能按 | B、D |
| `src/web/task/DecisionQueueContext.tsx` | 改：多清單狀態 | C |
| `src/web/App.tsx` | 改：給清單狀態 | C |
| `src/web/load/useLoad.ts` | 改：`SEED_FAIL_VALUES` 多 `tasks` | G |
| `src/server/routes/load.ts` | 改：`SEED_FAIL_KEYS` 多 `tasks` | G |
| `src/web/task/stations/ReviewDecide.tsx` | 改：`ReviewButtons` 包 `NextBar` | D |
| `src/web/task/stations/VerifyDecide.tsx` | 改：`VerifyButtons` 包 `NextBar` | D |
| `src/web/task/stations/Triage.tsx` | 改：工人失敗那一排包 `NextBar` | D |
| `src/web/task/stations/TriageButtons.tsx` | 改：重新派工已送出時不能按 | D |
| `src/web/task/OtherActions.tsx` | 改：右欄三個位置包 `NextBar`，加右欄的接手 | D |
| `src/web/actions/WontDo.tsx` | 改：meta 帶 `anchor` | D |
| `src/web/actions/StepBack.tsx` | 改：親自決定才記成已送出 | D |
| `src/web/actions/Triage.tsx` | 改：右欄「改判狀態」同上 | D |
| `src/web/task/TaskPage.tsx` | 改：中欄接手改成貼底規則 | A |
| `src/web/styles.css` | 改：右欄與中欄那一條的樣式 | D |
| `src/web/map/MapCard.tsx` | 改：`rerun_queued` 畫灰卡 | E |
| `src/web/map/StationDrawer.tsx` | 改：右側視窗的卡同上 | E |
| `src/web/mobile/MobileWontDo.tsx` | 新增 | F |
| `src/web/mobile/MobileHome.tsx` | 改：不處理的卡連到新決定頁 | F |
| `src/web/route.ts` | 改：`#/m/wont-do/<編號>` | F |
| `src/web/App.tsx` | 改：接新路由 | F |
| `src/web/mobile/MobileGatePage.tsx` | 改：接手的那一條貼底 | F |
| `src/web/mobile/MobileTask.tsx` | 改：加接手的那一條 | F |
| `src/web/mobile/MobileAnswer.tsx` | 改：親自決定的「改判」也記成已送出 | F |
| `src/web/mobile/mobile.css` | 改：新決定頁與那一條 | F |
| `seed/issues/9950.json` | 新增：停下來而且帶 `fac-gate-rerun` | G |
| `seed/issues/9951.json` | 新增：分辨站工人失敗 | G |
| `seed/dispatch-waiting.json` | 改：上面兩筆的等待紀錄 | G |
| `.factory/contract.json` | 改：登記 `preview.scenarios` | G |

## 6. Components & Interfaces

### A 那一條畫在哪（Full Block）

```
Sent 多一欄 anchor: string        // 沒給是 "main"
UseSendMeta 多一欄 anchor?: string
NextBar({ task, anchor = "main", flow, show, children })
NextBarOrphan({ task, zone = "main", flow })
```

| 位置名 | 哪一排 |
|---|---|
| `main` | 中欄與手機的決定按鈕、重新派工、工人失敗那一排 |
| `rail:wontdo` | 右欄「關掉」「送回分辨」 |
| `rail:stepback` | 右欄「退回上一個標籤」 |
| `rail:retriage` | 右欄「改判狀態」 |

| 規則 | 說明 |
|---|---|
| 畫條 | 紀錄的 `anchor` 跟自己一樣才畫。不一樣就照原樣畫按鈕，不藏 |
| 一次一條 | 一筆任務一筆紀錄，紀錄只有一個 `anchor`。同一個 `anchor` 同時最多掛一個 `NextBar` |
| 手機審查、驗證 | 上下兩區都是 `main`，照現在的 `show` 分 |
| 接手 | 掛著的登記改用「任務＋位置」。那個位置沒有人掛著，同一區的 `NextBarOrphan` 才畫 |
| 接手的區 | `main` 一個（任務頁中欄、手機頁尾），`rail` 一個（右欄最上面） |
| 貼底 | 接手的那一條照最後一次畫它的那一排：原本貼底的貼底，跟在題目後面的照舊。不知道就貼底 |

貼底是長內容看得到的關鍵：成功後讀回新資料，按鈕那一排整個卸掉，現在接手的那一條不貼底，就掉到畫面外。

### B 重新派工已送出（Full Block）

```
applyRerunQueued(tasks: Task[], settings: GateSettings | null): Task[]
```

成立條件，全部要：

| 條件 | 為什麼 |
|---|---|
| 任務開著，`place` 不是空的 | 關掉的沒有東西可等 |
| `settings.rerun_label` 不是空字串，而且在 `task.gate_labels` 裡 | 名稱只從 `gates.json` 讀，不寫死 |
| `place.state` 不是 `running` | 工人已經接走 |
| `place.ship` 沒有值 | 上線中的不動 |

成立就回 `{ ...task, rerun_queued: true, place: { ...task.place, state: "queued" } }`。`box` 不動。其他回原物件。

| 介面 | 說明 |
|---|---|
| `GateSettings.rerun_label` | `parseGatesFile` 讀 `rerun_label`。沒有就是空字串，**不讓整份設定變成讀不懂** |
| 接在哪 | `usePlacedTasks`，排在 `applyReviewStop` 後面 |
| `waitingOnOwner` | 審查那一格會把任務加回待決定。`rerun_queued` 的要排除 |
| `RerunButton` 與 `TriageButtons` 的重新派工 | `rerun_queued` 就停用，寫「已重新派工」。原本的說明那一行改寫「已送出，等派工接走」 |

改成 `queued` 之後自動成立的：不在待決定列表、不算「還有 N 筆」、不當下一筆、產線圖「N 筆等你」不算它。重新整理與換手機看都一樣。這符合不變量第 4 條。

記憶體只補「按下去、還沒讀到標籤」那一段：`RerunButton` 的 meta 加 `decision: true` 與 `seenAt`。`reconcile` 不改。標籤一讀到，這一筆離開待決定清單，紀錄照現有規則放手；人還在那一頁，那一條移到留著的那一份，超過 2 分鐘也在。

| 邊界 | 行為 |
|---|---|
| 派工接走 | 派工撕掉標籤。之後照任務的新資料畫。又停下來就回到待決定 |
| 派工沒在跑 | 標籤一直在，任務一直是「已送出」。產線圖與任務頁看得到 |
| 成功了但 2 分鐘都沒讀到標籤 | 照現有的上限放手。下一次讀到標籤就又是已送出 |
| 設定讀不到 | 當成沒有標籤。這時送出也會失敗（server 讀同一份 `gates.json`） |
| 廠主在 GitHub 上自己貼標籤 | 一樣算已送出 |

標籤什麼時候撕是派工的事（`dispatch.py`），這一筆只讀。

### C 清單狀態（Summary Only）

`DecisionQueueValue` 多 `status: "loading" | "failed" | "ready"`。`App.tsx` 照現有的資料給：任務清單讀失敗（`tasksFailed`）是 `failed`；任務清單還沒讀到（`ready` 是空的），或關係還在讀（沒有它判不出子任務沿用哪個模式），是 `loading`。`OpenBar` 在 `loading` 寫結果字與「正在找下一筆」，只給「留在這裡」；`failed` 寫「讀不到下一筆」，一樣只給「留在這裡」；`ready` 照現在。沒有 provider 的預設是 `ready`。

### D 每一種送出接上（Full Block）

| 送出 | 改哪裡 | 位置名 |
|---|---|---|
| 審查「看過了」「退回」 | `ReviewButtons` 包 `NextBar` | `main` |
| 驗證「合併」「退回」 | `VerifyButtons` 包 `NextBar` | `main` |
| 停下來「重新派工」 | `RerunButton` 自己包 `NextBar`，按鈕與兩行說明一起收 | `main` |
| 分辨站工人失敗「重新派工」「判定不做」 | `Failed` 把 `TriageButtons` 包 `NextBar` | `main` |
| 「關掉」「送回分辨」 | `OtherActions` 包 `NextBar`，把 `anchor` 傳給 `WontDoActions` | `rail:wontdo` |
| 「退回上一個標籤」 | `OtherActions` 包 `NextBar`，把 `anchor` 傳給 `StepBack` | `rail:stepback` |
| 右欄「改判狀態」 | `actions/Triage.tsx` 的 `Retriage` 包 `NextBar`，只有 `part="other"` 那一份 | `rail:retriage` |

「改判類型」不包、不藏。沒有傳 `anchor` 的地方照現在。

`OtherActions` 在任務關掉時現在什麼都不畫。改成：右欄的接手照樣畫，關掉成功後那一條還在右欄。

**親自決定才算。** `StepBack` 與兩個「改判狀態」的 meta：

```
decision = 按下那一刻 taskHandling(task, ctx) === "owner" 而且任務在待決定清單裡
```

不是的話照現在：不出現那一條、不灰卡、不鎖鈕。其他送出本來就只出現在要廠主動手的地方，照現有的 `decision: true`。

| 邊界 | 行為 |
|---|---|
| 失敗，人還在 | 現有的 `settleDecision(false)`：那一條收掉，按鈕回來。包起來的按鈕只是藏著，草稿與原因都在 |
| 「重新派工」失敗 | 紅字照現在寫在按鈕下面 |
| 成功後那一區消失 | 同一區的接手畫它 |
| 「留在這裡」之後 | 審查與驗證照 #3097 的按鈕鎖（`useButtonLock`），不改。重新派工靠 B |
| 連按兩下 | 現有的 `GO_GUARD_MS` |

### E 重新派工的灰卡（Summary Only）

用 #3127 做好的灰卡：`MapCard` 的 `sent` 參數、`.map-card-sent` 與 `.station-card-sent`。不另做一套樣式。

`task.rerun_queued` 成立，或 #3127 的判斷已經說是已送出，兩者任一就傳 `sent`。`rerun_queued` 不看記憶體紀錄放手了沒：它讀的是標籤。原本的第三行（例如「工人失敗，看留言」）不寫。灰卡能不能點，照 #3127 的做法。

#3127 的子任務 2（#3167）先合併，這一塊才做。

### F 手機版（Full Block）

手機審查與驗證已經有 `NextBar`。停下來與工人失敗那兩排跟電腦版是同一個元件，D 做完就有。

| 要補的 | 做法 |
|---|---|
| 手機任務頁成功後那一排卸掉 | `MobileTask` 加 `NextBarOrphan`，貼底 |
| 手機審查、驗證成功後那一排卸掉 | `MobileGatePage` 的接手改成貼底 |
| 手機「改判」（待補充） | 親自決定時不再送 `decision: false`，判法同 D。照手機版預設一起改 |
| 按下去看不看得到 | 那一條要在畫面內，不用捲。長在原地會掉出畫面的，改用現有的貼底版（`mobile.css` 的 `.next-bar:not([data-flow])`） |

不處理的決定頁：

| 項目 | 內容 |
|---|---|
| 網址 | `#/m/wont-do/<編號>` |
| 樣子 | `ui/mobile-wont-do.html`，上面加跟其他決定頁一樣的「‹ 待決定」 |
| 內容 | `WontDoActions` 的同一組內容與順序：理由、輸入框、「關掉」、「送回分辨」 |
| 入口 | 待決定列表的不處理卡；下一筆不會是它 |
| 這筆現在不是不處理 | 寫「這筆現在不在不處理」，附回待決定 |

畫面上的欄位：

| 欄位 | 從哪裡拿 |
|---|---|
| 編號、標題 | `Task.number`、`Task.title`，經 `useSubtask` |
| 理由 | `wontDoReason(task)`，讀 `task.line.stations[].comments[].body`。`null` 寫「沒有寫理由」 |
| 輸入框 | `useDraft("wontdo-reason")` |
| 按鈕狀態 | `useSend` 的 `stateOf()` |
| 下一筆那一條 | 現有的 `OpenBar` |

手機的「退回上一個標籤」「改判狀態」不新增按鈕。

### G 預覽情境（Summary Only）

| 要拍的 | 用哪一個情境 |
|---|---|
| 審查長內容（要捲） | 現有初始資料 `#/task/2472/review`，視窗高 420；手機 `#/m/review/2472` |
| 驗證長內容（要捲） | 現有「按鈕列貼底：長內文的驗證頁」`#/task/9726/verify`；手機 `#/m/verify/9726` |
| 停下來的重新派工 | 現有 `stopped-failed` `#/task/9200` |
| 分辨站工人失敗 | 新增 `#9951` |
| 關掉、送回分辨 | 現有初始資料 `#/task/106`；手機 `#/m/wont-do/106` |
| 右欄退回、改判 | 現有 `#/task/263` |
| 成功、失敗、慢 | 現有「預覽造動作結果」`seed-action` |
| 清單還沒讀完 | 現有「整座工廠讀得慢」`seed-load-slow=5000` |
| 清單讀取失敗 | 新增：`?seed-fail=tasks`，直接開任務網址 |
| 重新派工已送出（重新整理後） | 新增 `#9950`：帶 `fac-gate-rerun`。預覽不寫資料，所以要一筆本來就帶標籤的 |

`seed-fail=tasks` 讓整座工廠的任務清單讀取失敗，單筆讀取照舊。新情境登記進 `preview.scenarios`。

## 7. Data Models

沒有新的持久資料。

| 欄位 | 在哪 | 誰填 |
|---|---|---|
| `GateSettings.rerun_label: string` | server 算 | `parseGatesFile` |
| `Task.rerun_queued?: true` | 只在前端 | `applyRerunQueued` |
| `Sent.anchor: string` | 只在記憶體 | `beginDecision` |

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant S as useSend
  participant G as GitHub
  participant P as 重讀
  participant D as 派工
  U->>S: 按重新派工
  S->>U: 那一條
  S->>G: 貼 fac-gate-rerun
  P->>G: 讀標籤
  P->>U: 已送出，離開待決定
  D->>G: 撕標籤，起工人
  P->>U: 照新資料
```

| 項目 | 數字 |
|---|---|
| `applyRerunQueued` 多久叫一次 | 任務清單或設定變的時候，約每 10 秒一次 |
| 一次做多少事 | 掃清單一遍。沒有一筆帶標籤就回原物件 |
| `taskHandling`（D） | 按鈕所在的元件重畫時算一筆，不掃清單 |
| 新增請求 | 0 |

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| A | 兩個位置同時掛著只出現一條；位置卸掉由同一區接手；接手照原本貼不貼底 |
| B | 單元：各條件；`box` 不動；沒有標籤回原物件；審查關卡帶標籤不被加回；`rerun_label` 缺了設定仍讀得懂 |
| C | 元件：`loading`、`failed`、`ready` 沒有下一筆 |
| D | 元件：第 6 節 D 每一列按一次，成功、失敗各一；不是親自決定的不出現 |
| E | 元件：帶 `rerun_queued` 的卡是灰的、有「已送出」 |
| F | 元件：新決定頁的欄位、沒有理由、不是不處理；手機每一種送出 |
| 請求預算 | 在 `commands.test` 裡：按一次重新派工後跑 10 輪清單更新，數 `fetch`，除了送出與那一次單筆重抓，新增上限 0 |

## 10. Integration & Migration Notes

順序：G、A 先。B、C 等 G（要用它的情境才錄得到）。D 等 G、A、B。F 等 C、D。E 等 B 與 #3167。

`gates.json` 已經有 `rerun_label`，不用改工廠零件。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| requirements 被蓋過的一句 | 「不包含」寫重新整理之後「重新派工」會再出現。廠主在任務上改了：照 GitHub 的標籤，重新整理之後仍是已送出。以這一份為準，requirements 不改（已核准） |
| requirements 4.1 到 4.5 | 照樣成立，做法比原本多一層：重新整理後也成立 |
| requirements 3.4、3.5、10.1、10.2 | 成功讀回新資料後右欄那一排會消失，那一條移到右欄最上面，不在原來的高度 |
| 派工撕標籤與寫等待紀錄之間 | 有幾秒可能又顯示停下來、按鈕回來。再按一次只會再貼一次標籤。不處理 |
| 派工不撕標籤的情況 | 廠主手動貼在工人自己問的待裁決上，派工不會撕，這一筆會一直算已送出。撕掉標籤就回來 |
| `rail` 位置在窄畫面 | 右欄是抽屜。按的時候抽屜開著；關掉抽屜就看不到那一條 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 到 1.5 | D |
| 1.6 到 1.10 | A（現有的 `OpenBar`，不改樣子） |
| 1.11、1.12 | A |
| 1.13 | A、D |
| 2.1、2.2 | D |
| 2.3、2.4 | A |
| 3.1 到 3.6 | D |
| 3.7 | A |
| 4.1、4.2 | B、D |
| 4.3、4.4、4.5 | B |
| 5.1 到 5.5 | D |
| 5.6 | A |
| 6.1 到 6.4 | C |
| 6.5、6.6 | C（沿用現有的 `pickNext`，不改） |
| 7.1、7.2、7.3 | F |
| 8.1 到 8.4 | F |
| 9.1 | E |
| 9.2 | D |
| 10.1 到 10.3 | D |
| （驗證用） | G |

G 沒有驗收條件：它是證據的前置。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #3063 | 不是，只是改同一個檔案（`TaskPage.tsx`、`MobileTask.tsx`、`mobile.css`、`contract.json`） | 不用等 |
| #3071 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #3076 | 不是，只是改同一個檔案（`TaskPage.tsx`、`contract.json`） | 不用等 |
| #3079 | 不是，只是改同一個檔案。它加的是網址的 `at` 段，這一筆加的是 `#/m/wont-do/<編號>` | 不用等 |
| #3080 | 不是，只是改同一個檔案（`App.tsx`、`route.ts`、`contract.json`） | 不用等 |
| #3086 | 不是，只是改同一個檔案（`styles.css`、`contract.json`） | 不用等 |
| #3127 | 是：產線圖與右側視窗的灰卡（`MapCard` 的 `sent` 參數、`.map-card-sent`、`.station-card-sent`） | 沿用它的名字。#3127 先加，E 那一筆子任務 `--blocked-by` #3167 |
| #3127 | 不是：`sentDecision.ts` 它加 `Signature.state`、`heldPhase`、`useHeld`，這一筆加 `Sent.anchor`。`MobileHome.tsx` 它改灰卡，這一筆改不處理卡的連結 | 不用等。後做的那一筆保留對方加的 |
