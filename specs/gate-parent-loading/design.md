# 設計文件 — gate-parent-loading

## 1. Overview

任務頁審查站與驗證站的「決定」那一步，現在用 `effective(task, settings, parent)` 算這一筆的關卡設定。`parent` 在主任務還沒讀到時是 `null`，跟「真的沒有主任務」分不開，所以用了整座工廠的預設，預設是自動就先寫「自動核准」。

這一筆把「主任務讀到了沒」變成明確的三態：已知、讀取中、讀不到。不是已知就不算關卡設定，「決定」那一步寫讀取中或讀不到，不畫按鈕。手機版同樣處理，並補上它沒有把主任務交給審查站與驗證站的缺口。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 還不知道時不寫「自動核准」、不畫按鈕。讀到了換成該有的畫面。讀不到寫明。桌面與手機、審查與驗證一致 |
| Non-Goals | 不改讀取速度。不改待決定清單與首頁卡片的算法。不動規格站。不改 `effective` 本身與關卡設定的預設 |

## 3. Boundary Commitments

| Boundary | 一句話 | 可獨立完成 |
|---|---|---|
| B1 預覽情境 | 預覽造得出「關聯慢」，並有一筆子任務停在驗證關卡、主任務帶工程師模式 | 是 |
| B2 判斷與步驟 | 純函式：算出主任務三態；兩個 steps 函式吃三態，吐出「讀取中／讀不到」的決定那一步 | 是 |
| B3 桌面畫面 | 任務頁把三態交給審查站與驗證站，畫讀取中與讀不到，不畫按鈕 | 等 B2 |
| B4 手機畫面 | 手機任務頁的審查站與驗證站、手機審查關卡頁，同樣處理，並拿到主任務 | 等 B2 |

## 4. Architecture

```mermaid
flowchart LR
  R[關聯 relations] --> G[parentGateOf]
  T[任務清單 tasks] --> G
  G --> S[verifySteps／reviewSteps]
  G --> M[手機審查關卡頁]
  S --> D[桌面 Verify／Review]
  S --> N[手機 StepContent]
```

| 節點 | 說明 |
|---|---|
| parentGateOf | 新的純函式，B2。輸入這一筆的關聯與任務清單，輸出三態 |
| steps | 兩個既有函式，B2 改。三態不是已知就不算 `gateAuto`、不給 `awaiting` |
| 畫面 | B3、B4 讀三態，傳給 steps，畫決定那一步 |

## 5. File Structure Plan

| 檔案 | 改什麼 | Boundary |
|---|---|---|
| `src/server/routes/read.ts` | `/api/relations` 加 `seed-relations-slow`（只有 seed 模式讀） | B1 |
| `src/server/source/seed-data.ts` | 加一筆停在驗證關卡的子任務與它的主任務（工程師模式） | B1 |
| `.factory/contract.json` | `preview.scenarios` 登記新情境 | B1 |
| `src/web/task/parentGate.ts` | 新增：`ParentGate` 型別與 `parentGateOf` | B2 |
| `src/web/task/stations/verifySteps.ts` | 吃 `parentGate`，決定那一步多 `unknown` | B2 |
| `src/web/task/stations/reviewSteps.ts` | 同上 | B2 |
| `src/web/task/stations/Verify.tsx` | 收 `parentGate`，傳給 steps，畫決定那一步 | B3 |
| `src/web/task/stations/Review.tsx` | 同上 | B3 |
| `src/web/task/stations/VerifyDecide.tsx` | `VerifyDecided` 多一個 `unknown` 的畫法 | B3 |
| `src/web/task/stations/ReviewDecide.tsx` | `ReviewDecided` 多一個 `unknown` 的畫法 | B3 |
| `src/web/task/TaskPage.tsx` | 用 `parentGateOf` 算三態，傳給 `Review`、`Verify` | B3 |
| `src/web/mobile/MobileStepper.tsx` | `StepContent` 算三態與 parent，傳給 `Review`、`Verify` | B4 |
| `src/web/mobile/MobileGatePage.tsx` | 收三態，不是已知就不給 `MobileReview` 可按的「看過了」 | B4 |
| `src/web/mobile/MobileReview.tsx` | 收三態，不是已知時不畫「看過了」，寫讀取中或讀不到 | B4 |
| `src/web/App.tsx` | 手機關卡頁多傳三態 | B4 |

## 6. Components & Interfaces

### B1 預覽情境（Full Block）

- `GET /api/relations?seed-relations-slow=<毫秒>`：只在 seed 模式讀。整數，夾在 0 到 5000，不是整數就當沒有。回應前等這麼久。github 模式連看都不看。
- 初始資料：一筆子任務 X，帶 `fac-evidence`、在驗證關卡、有證據；它的主任務 Y 帶 `fac-gate-engineer`，Y 在任務清單裡。X 不帶模式標籤。
- 登記進 `contract.json` 的 `preview.scenarios`：「驗證站：主任務還沒讀到」（用 X、加 `?seed-relations-slow=4000`）。「一筆任務的關係讀不到」與「關聯讀取失敗而有憑證」兩條既有情境直接拿來造「讀不到」；審查站用既有 `#9151`（主任務 `#9150` 工程師模式）。

### B2 判斷與步驟（Full Block）

```
type ParentGate =
  | { state: "known"; parent: Task | null }
  | { state: "loading" }
  | { state: "failed" }
```

`parentGateOf(taskNumber, relations, relation, tasks): ParentGate`，規則照順序：

| 條件 | 結果 |
|---|---|
| `relations` 是 `failed`，或 `loaded` 而 `status` 不是 `ok` | failed |
| `relations` 沒給，或是 `loading` | loading |
| 這一筆的 `relation` 是 `{status:"loading"}`、沒有，或這一筆在 `relations` 裡還沒有項目（分批讀） | loading |
| 這一筆的 `relation.status` 不是 `ok` | failed |
| 讀到了，沒有主任務 | known，parent 是 null |
| 讀到了，有主任務，主任務在 `tasks` 裡 | known，parent 是那一筆 |
| 讀到了，有主任務，主任務不在 `tasks` 裡 | loading |

`verifySteps`、`reviewSteps` 多收第五個參數 `parentGate: "known" | "loading" | "failed" = "known"`（預設已知，舊呼叫不變）。

| 行為 | 說明 |
|---|---|
| 不是 known | `gateAuto` 當 false，`awaitingNow`／`waiting` 當 false，`auto` 當 false |
| 不是 known，而且最後一輪有證據（風險說明）、沒有決定紀錄、`settings.status` 是 ok | 多推一步「決定」，`state: "current"`，`unknown: "loading" \| "failed"` |
| 已有決定紀錄 | 照舊寫決定，不受三態影響 |
| `settings` 讀不到 | 照舊（原本就當關卡是停的） |

邊界：三態從 loading 變 known 時，同一個 step 的 `key` 不變（`<輪>-決定`），畫面原地換內容。

### B3 桌面畫面（Full Block）

| 欄位 | 從哪來 |
|---|---|
| `Verify`、`Review` 的 `parentGate` | 新增 prop，預設 `"known"`。`TaskPage` 傳 `parentGateOf` 的 `state`；`parent` 照舊傳 `known` 時的 parent |
| 決定那一步的 `unknown` | 新增，B2 的 step 欄位 |
| 讀取中的字 | 「讀取中」。放在 `.decided-block` 裡，`data-part` 照站名，加 `data-unknown="loading"` |
| 讀不到的字 | 「讀不到主任務的資料」。`data-unknown="failed"` |
| 按鈕 | `step.awaiting` 為 true 才畫（驗證）。審查的按鈕同一個條件。B2 已保證不是 known 時不為 true |

`VerifyDecided`／`ReviewDecided` 新增可選 prop `unknown?: "loading" | "failed"`。有 `unknown` 時不寫「自動核准」，也不畫引用。

### B4 手機畫面（Full Block）

| 欄位 | 從哪來 |
|---|---|
| `StepContent` 的三態與 parent | 已有 `task`、`tasks`、`relation`、`relations`，用 `parentGateOf` 算；手機版目前沒有給 `Review`、`Verify` 的 parent 與三態，這裡補上 |
| `MobileGatePage` 的 `parentGate` | 新增 prop；App 用 `parentGateOf` 算，取代只給 `parentOf` |
| `MobileReview` | 新增 prop `parentGate`；不是 known 時 `canMark` 為 false，寫讀取中或讀不到 |
| `MobileVerify` | 不改：它沒有用關卡設定判「自動核准」。要是實作時查到有，照 B3 同一套 |

## 7. Data Models

沒有新資料。`ParentGate` 只在前端記憶體，不存、不送。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 廠主
  participant 頁面
  participant 關聯
  廠主->>頁面: 打開子任務網址
  頁面->>頁面: 三態是讀取中，決定那一步寫讀取中
  關聯-->>頁面: 讀到主任務
  頁面->>頁面: 三態是已知，換成按鈕或自動核准
```

多久被叫一次 × 一次做多少事：`parentGateOf` 只在畫面算一次的時候跑，每次畫面重算跑一次，工作量是在記憶體裡查一個 map 與一次 `tasks.find`，不讀檔不發請求。沒有新增輪詢、計時器、路由。`seed-relations-slow` 只等一次，只在預覽。

## 9. Testing Strategy

| 測試 | 內容 |
|---|---|
| `parentGate.test.ts` | 上面那張表每一列各一個案例 |
| `verifySteps.test.ts`、`reviewSteps.test.ts` | 三態各一個：loading 時決定那一步有 `unknown: "loading"`、沒有 `auto`、沒有 `awaiting`；failed 同理；known 時與舊行為相同 |
| 畫面測試 | 桌面與手機：loading 寫「讀取中」、沒有「自動核准」、沒有按鈕；換成 known 後出現按鈕；failed 寫讀不到；沒有主任務整座自動寫「自動核准」 |
| 請求預算 | 不新增請求。沿用 `parentStations.budget.test.tsx`，確認這一筆沒有讓請求變多（已有就跑過，沒有就不新增） |
| 預覽 | 見 tasks.md 的驗證站證據 |

## 10. Integration & Migration Notes

順序：B1 先（預覽有情境可錄），B2，之後 B3 與 B4 可並行。舊呼叫 `verifySteps(task, rows, settings, parent)` 不變，第五個參數有預設值。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| `relations` prop 沒給 | 照 B2 規則算 loading。已有的畫面測試如果沒給 `relations` 又期待「自動核准」，實作時要補 `relations`，不是放寬規則 |
| `Relations` 型別 | B2 表格裡「這一筆 `relation.status` 不是 `ok`」要對照 `useRelations.ts` 的 `Relations` 實際欄位，實作時確認，只改寫法不改行為 |
| 讀到主任務要等 35 秒 | 已在 requirements 排除，不處理 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2670 | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/task/stations/Verify.tsx`） | 不用等 |
| #2743 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2806 | 不是，只是改同一個檔案（`.factory/contract.json`、`src/web/App.tsx`） | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| Requirement 1 第 1、2、3 條 | B2、B3 |
| Requirement 2 第 1、4 條 | B2、B3 |
| Requirement 2 第 2、3 條 | B2、B3 |
| Requirement 3 第 1、2 條 | B2 |
| Requirement 4 第 1、2、3 條 | B2、B3 |
| Requirement 5 第 1 條 | B2、B3（審查站同一套） |
| Requirement 6 第 1 條 | B4 |
| Requirement 6 第 2 條 | B4 |
| 預覽造得出情境（支撐 Requirement 1 第 3 條與 Requirement 2 的證據） | B1 |
