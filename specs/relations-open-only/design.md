# 設計文件 — relations-open-only

## 1. Overview

現在 `/api/relations` 每一輪讀全部任務（`reader.listTasks()`），再逐筆讀關係。這次改成兩條路：

- **輪詢那一條**（不帶參數）：用 `listOpenTasks` 取開著的清單，只讀它們的關係。
- **打開頁面那一條**（帶 `numbers`）：已完成頁、任務頁、規格頁打開時，向 server 讀它要看的已關任務的關係。

畫面手上的關係變成三個來源合起來：`/api/load` 打開時那一份、每一輪輪詢換掉開著的那幾筆、頁面打開時補上已關的那幾筆。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 每一輪只讀開著的任務的關係 | 改 `/api/load` 的關係讀取 |
| 開著的任務的 `parent`、`children`、`blocked_by`、`mentioned_by` 與現在一致 | 改 `cached.ts` 的已關快取 |
| 已關任務的關係在頁面打開時讀 | 改輪詢間隔或重讀時機 |
| 請求預算測試 | 只重讀 `updated_at` 有變的任務 |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 伺服器只讀開著的 | `relate` 多一個「只有一部分任務在清單裡」的模式；`/api/relations` 不帶參數走 `listOpenTasks`，帶 `numbers` 讀指定的幾筆 |
| 2 | 畫面合併與頁面打開時讀 | 輪詢結果只換掉開著的那幾筆；三個頁面打開時讀已關的 |
| 3 | 請求預算測試 | 數輪詢那一條的 GitHub 請求，已關從 496 增到 2000 不增加 |

順序：1 → 2 → 3。2 要用 1 的 `numbers` 參數。3 要量 1 的請求數，也要驗 2 的打開時才讀，所以等 1 與 2。

## 4. Architecture

```mermaid
flowchart LR
  load["/api/load（打開時一次）"] --> held["畫面手上的關係"]
  poll["輪詢：/api/relations"] --> open["listOpenTasks → 開著的關係"]
  open --> held
  page["已完成頁、任務頁、規格頁打開"] --> byNum["/api/relations?numbers=…"]
  byNum --> closed["已關的關係（走已關快取）"]
  closed --> held
  held --> screens["各畫面 relationOf"]
```

| 方塊 | 說明 |
|---|---|
| 輪詢 | 清單來自 `listOpenTasks`，與 #1051 的 `/api/poll` 同一個來源層方法 |
| `numbers` | 只讀指定的編號，不讀清單。已關且已快取的不打 GitHub |
| 手上的關係 | 以編號為鍵。輪詢回來的編號換掉舊的，沒回來的（已關）留著 |

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/server/relations/relate.ts` | 加 `partial` 選項：清單外的參照照樣算「有」 |
| `src/server/routes/read.ts` | `/api/relations` 不帶參數用 `listOpenTasks`；解析 `numbers`；`readRelations` 多收 `partial` |
| `src/web/relations/useRelations.ts` | 輪詢結果合併進手上那一份；新增 `useClosedRelations`；`loadRelations` 可帶編號 |
| `src/web/App.tsx` | 三個頁面打開時呼叫 `useClosedRelations`，把要讀的已關編號傳進去 |
| `src/server/relations/relate.test.ts` | 加 partial 的案例 |
| `src/server/routes.relations.test.ts` | 加兩條路的案例 |
| `src/web/relations/useRelations.test.ts` | 新增。合併與打開時讀 |
| `src/server/relations/relations-budget.test.ts` | 新增。請求預算 |

`src/server/routes/load.ts` 不動：它呼叫 `readRelations(reader, issues, …)`，不傳 `partial`，行為不變。

## 6. Components & Interfaces

### 6.1 伺服器只讀開著的 — Full Block

**`relate(tasks, results, opts?)`**

| 項目 | 說明 |
|---|---|
| `opts.partial` | `true` 時，`tasks` 只是全部任務的一部分。參照到清單外的編號，照樣放進 `parent`、`children`、`blocked_by`、`mentioned_by`，`blocked_by_unlisted` 一律是空的 |
| 不給 `partial` | 與現在完全一樣（`/api/load` 用這一條） |
| `blocks` | 只從清單內讀成功的任務的 `blocked_by` 反推，與現在的演算法一樣，所以只有開著的任務之間會有（Requirement 2.3） |
| `mentioned_by` 去重 | 兩筆之間已有拆分或先後就不標提到：只在清單內比對，與現在的演算法一樣 |

為什麼 partial 可以把清單外的參照當成「有」：GitHub 讀來的 `sub_issues`、`blocked_by` 都過了 `sameRepo`，`mentioned_by` 排掉了 PR，所以它們是同一個 repo 的 issue。開著的任務指到的、又不在開著清單裡的，就是已關的。（Requirement 2.1、2.2、2.4）

**`readRelations(reader, issues, onProgress?, opts?)`**：多收 `opts.partial`，原樣交給 `relate`。

**`/api/relations`**

| 請求 | 做什麼 |
|---|---|
| 不帶參數 | 沒有 reader 照舊回 `no-credential`；seed 的 `seed-fail=relations` 照舊；用 `reader.listOpenTasks()` 取清單，失敗整個 502（Requirement 1.4）；`readRelations(…, { partial: true })` |
| `?numbers=1,2,3` | 解析成去重、正整數、`Number.isSafeInteger` 的編號，最多 200 個，超過的與不合格的丟掉。不讀任何清單，直接對每個編號 `getRelations`（`readRelations` 的 `issues` 參數放 `numbers.map((number) => ({ number }))`）。一筆失敗只標那一筆（Requirement 1.5） |
| `?numbers=` 解析後是空的 | 回 `{ status: "ok", relations: {} }`，不讀任何東西 |

`numbers` 路徑不看這些編號是開著還是已關：它只是「讀這幾筆」。已關且已快取的，由 `cached.ts` 的 `readPerTask` 擋掉，不打 GitHub（Requirement 3.7）。開著的被誤帶也只是多讀，不壞。

`numbers` 路徑的 `blocks`：`partial` 且清單只有被問的那幾筆，所以 `blocks` 只算得出那幾筆之間的。這是已知的缺口，見第 11 節 #1，畫面端的處理在 6.2。

邊界：

| 情況 | 結果 |
|---|---|
| 沒有任何開著的任務 | `relations: {}`，不發任何關係請求 |
| 開著 10 筆、已關 2000 筆 | 輪詢那一條只對 10 筆讀關係，加清單的請求 |
| `listOpenTasks` 失敗 | 502，與現在清單失敗一樣 |

### 6.2 畫面合併與頁面打開時讀 — Full Block

**合併（輪詢）**：`useRelationsFollowPoll` 收到新的一份時，不再整份換掉。規則：

| 規則 | 說明 |
|---|---|
| 新的有的編號 | 換掉手上那一筆 |
| 手上有、新的沒有的編號 | 留著（已關任務） |
| 手上是 `loading` 或 `failed` | 沒有東西可以留，直接用新的 |
| 整個請求失敗 | 與現在一樣：留著手上的，標 `refreshFailed` |
| 最上層 `no-credential` | 用新的，不合併 |

**頁面打開時讀（`useClosedRelations`）**

| 項目 | 說明 |
|---|---|
| 輸入 | 這一頁要看的已關任務編號、一個「這一頁」的鍵（路由） |
| 時機 | 鍵變成這一頁時讀一次。輪詢不觸發它（Requirement 3.6） |
| 請求 | 編號每 200 個一批，一批一個 `/api/relations?numbers=…`，批與批依序發 |
| 成功 | 換進手上的關係。`blocks` 保留手上那一筆原本的（沒有就空的），因為 `numbers` 路徑算不出完整的 `blocks`（第 11 節 #1） |
| 讀取中 | 手上沒有那一筆就是 `loading`，與現在一樣（Requirement 3.4） |
| 失敗 | 手上沒有那一筆就讀不到，並接上既有的重試（`RelationsRetry`）。手上有就留著（Requirement 3.5） |

三個頁面要讀哪些編號：

| 頁面 | 編號 | 在哪裡取 |
|---|---|---|
| 任務頁、決定頁 | 路由的編號，且那一筆在任務清單裡 `state === "closed"` | `App.tsx` 的 `route.number` 與 `pageTasks` |
| 已完成頁（含手機 `m-done`） | 任務清單裡全部 `state === "closed"` 的編號 | `App.tsx` 的 `ready.tasks` |
| 規格頁（手機 `m-spec`） | 規格對到的那一筆（`feature.issue`），且它在任務清單裡已關 | `MobileSpec` 目前自己知道 `feature.issue`，所以由 `MobileSpec` 內呼叫 |

畫面上每一個欄位從哪裡來：沒有新增欄位。各畫面照舊用 `relationOf(state, number)`，`Relations` 型別不變。

### 6.3 請求預算測試 — Summary Only

用 `seed` 或假 `ReadSource` 計數：已關 496 與 2000 筆、開著 10 筆。數輪詢那一條對來源層的呼叫與 GitHub 請求，驗不隨已關增加、沒有呼叫 `listTasks`；再驗 `numbers` 路徑對已關且已快取的不再讀來源。

## 7. Data Models

沒有新的型別。`RelationsResponse`、`Relations` 不變。`blocked_by_unlisted` 在輪詢那一條永遠是空的。

## 8. System Flows

輪詢一輪：

```mermaid
sequenceDiagram
  participant W as 畫面
  participant S as 伺服器
  participant G as GitHub
  W->>S: GET /api/relations
  S->>G: 開著的任務清單
  S->>G: 開著的每一筆的關係（各 4 個請求）
  S-->>W: 開著的關係
  W->>W: 換掉手上開著的那幾筆
```

打開已完成頁：

```mermaid
sequenceDiagram
  participant W as 畫面
  participant S as 伺服器
  W->>S: GET /api/relations?numbers=…（每 200 個一批）
  S->>S: 已關且已快取：讀快取
  S-->>W: 已關的關係
  W->>W: 換進手上那幾筆
```

**多久被叫一次 × 一次多貴**

| | 多久一次 | 一次做多少事 |
|---|---|---|
| 輪詢 `/api/relations` | 畫面開著，每次 `/api/poll` 成功之後一次（約每 10 秒） | 開著的清單 1 到數頁；開著的每一筆 4 個請求，限流同時在飛不超過 `MAX_RELATION_INFLIGHT`。與已關筆數無關。現在是全部任務清單 5 頁（496 筆）加每一筆的讀取（已關的讀快取） |
| `numbers` | 每打開一次那三種頁面一次 | 每批 200 個，已關且已快取的只讀記憶體；沒快取的一筆 4 個請求，第一次才有 |

開著 10 筆時每一輪約 1 + 40 = 41 個請求，每小時 360 輪約 14,760 個。這比 GitHub 每小時 5,000 個認證請求還多，所以這個數字要看 304 不計與限流器實際行為，是估算不是實測，列進第 11 節 #2。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| 輪詢只讀開著的 | 假來源：開著 10、已關 496。數 `getRelations` 呼叫：只有 10 次；`listTasks` 零次。（Requirement 1.1、1.2、4.3） |
| 不隨已關增加 | 已關 496 → 2000：呼叫數與 GitHub 請求數相同。（Requirement 1.3、4.2） |
| 上限 | 寫死上限，超過就紅並印出實際與上限。（Requirement 4.1） |
| 清單失敗 | `listOpenTasks` 丟例外：502。（Requirement 1.4） |
| 一筆失敗 | 開著的一筆 `getRelations` 丟例外：只那一筆 `unreadable`。（Requirement 1.5） |
| 內容不變 | 同一組資料，用 `listTasks` 的舊讀法與 `listOpenTasks` 加 `partial` 的新讀法，開著的任務的 `parent`、`children`、`blocked_by`、`mentioned_by` 相同；指向已關的算「有」，不在 `blocked_by_unlisted`。（Requirement 2.1、2.2、2.4） |
| `blocks` | 開著的 A 被已關的 B 擋住：A 的 `blocked_by` 有 B；B 不在輸出。（Requirement 2.3、2.4） |
| 頁面打開時讀 | 畫面測試：打開已完成頁，打一次帶全部已關編號的 `numbers`；打開已關任務的任務頁，打那一筆；輪詢一輪之後不再打。（Requirement 3.1、3.2、3.3、3.6、4.4） |
| 讀取中與失敗 | 請求未回：`loading`；回 502：讀不到、重試按鈕在。（Requirement 3.4、3.5） |
| 快取 | `numbers` 路徑第二次讀同一批已關：來源層 `getRelations` 的內層呼叫為零。（Requirement 3.7） |

測試都放進 `commands.test` 跑得到的位置，CI 擋得到。（Requirement 4.1）

## 10. Integration & Migration Notes

- 一次上線，不需要資料搬移。
- 兩塊各自合併都不能壞畫面。Boundary 1 合併時，畫面還是整份換掉：輪詢現在只回開著的，已關的會從手上消失。**所以 Boundary 1 的輪詢路徑要等 Boundary 2 的合併才算數**：Boundary 1 先加 `numbers` 與 `partial`，輪詢那一條照舊讀全部；Boundary 2 加合併與頁面打開時讀，並在同一塊把輪詢那一條切到 `listOpenTasks`。
- 這一筆依賴 #1051（`listOpenTasks` 已在來源層，不用等它的其他部分）。

## 11. Open Questions / Risks

| # | 事 | 目前的做法 |
|---|---|---|
| 1 | `numbers` 路徑算不出完整的 `blocks`（只在被問的那幾筆之間反推） | 畫面合併時保留手上原本的 `blocks`。已關任務被誰擋住只在打開時那一份有，之後不更新；已關任務的 `blocks` 很少再變 |
| 2 | 開著的任務多時，每一輪約 41 個請求的估算沒有實測，每小時 5,000 個的額度可能不夠 | 實作站完成後用請求計數測試的實際數字取代。不夠就另開一筆降頻 |
| 3 | 開著的任務指向已刪除或轉走的 issue，現在算「清單外」，改了之後算「有」 | 接受。GitHub 回來的 `sub_issues`、`blocked_by` 幾乎不會指到刪除的；畫面顯示的差別是多一筆找不到標題的編號 |
| 4 | 已完成頁第一次打開時，已關的關係大多已被 `/api/load` 讀進伺服器快取，所以 `numbers` 多是讀快取。伺服器重啟又沒有磁碟快取時，會一次讀到 496 筆 × 4 個請求 | 由 `disk-store` 的快取擋；沒擋到的第一次會慢，之後都快 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1018 showcase-snapshot | 不是，只是改同一個檔案：它在 `src/web/App.tsx` 頂端列放 `SnapshotTime`、旗標時不起輪詢計時器；我在同一個檔案呼叫 `useClosedRelations` | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.5 只讀開著的 | 6.1 |
| R2.1–R2.4 開著的內容不變 | 6.1（`partial`） |
| R3.1–R3.3 頁面打開時讀 | 6.2 |
| R3.4–R3.5 讀取中與失敗 | 6.2 |
| R3.6 不在每一輪重讀 | 6.2（時機）、第 10 節 |
| R3.7 已關已快取不打請求 | 6.1（`numbers` 路徑走既有快取） |
| R4.1–R4.4 預算測試 | 6.3、第 9 節 |

沒有塊對不到驗收條件。
