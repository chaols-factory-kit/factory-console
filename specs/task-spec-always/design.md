# 技術設計 — task-spec-always

## 1. Overview

任務頁的規格站現在只在任務停在規格關卡時才讀規格。這一筆讓讀規格的鉤子對任何有編號的任務都讀，規格站在任何狀態都畫文件區。核准與退回照舊只在規格關卡出現。

改的是前端三處與初始資料，沒有新的伺服器介面：沿用 `GET /api/specs`（列表，每筆帶 `issue`）與 `GET /api/specs/<名稱>`（全文）。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 任何狀態、已關掉的任務，規格站都讀得到有規格的文件 | 三欄版面（#1746） |
| 沒有規格時寫明沒有，與讀取失敗分開 | 子任務顯示主任務的規格 |
| 規格關卡以外唯讀 | 新的文件區樣子、目錄、排版（#1747） |
| 初始資料補一筆開著、不在規格關卡、有規格的任務 | 新增預覽方法（`preview.scenarios`） |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 讀規格 | `useSpec` 對任何任務讀；`SpecState` 多一個 `none` |
| 2 | 初始資料 | 補一筆開著、在規格關卡以外、有規格的任務 |
| 3 | 規格站顯示 | `Spec.tsx` 在任何狀態畫文件區、讀取中、讀不到、沒有規格 |

第 3 塊用第 1 塊新增的 `none`，也要第 2 塊的資料才錄得到畫面，所以等兩塊。第 1、2 塊互不依賴，可以並行。

## 4. Architecture

現在：`useSpec` 的 `wanted` 只有任務的 `place.box === "規格關卡"` 才有值，其他一律 `idle`；規格站見 `feature === null` 就寫「規格文件沒有讀」。

之後：

| 狀況 | `useSpec` 的 `wanted` | 重讀 |
|---|---|---|
| 任務在規格關卡 | 任務編號 | 每次輪詢時間戳換了就重讀，同現在 |
| 任務在別處、或已關掉 | 任務編號 | 只在打開那一次讀，**不跟輪詢重讀** |
| 沒有任務 | `null`，`idle` | — |

對應方式不變：列表裡找 `issue === 任務編號` 的那一筆。已關掉的任務不用帶規格名稱，規格檔在預設分支上，列表讀得到。實際讀不讀得到由下面第 11 節的查證負責。

找不到對應的規格：

| 任務在 | 結果 |
|---|---|
| 規格關卡 | 維持現在的 `failed`「找不到 #N 的規格」。規格關卡沒有規格是異常，要讓廠主看到 |
| 其他 | 新的 `none`，不是錯誤 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/detail/useSpec.ts` | 改：`wanted` 放寬、`none`、重讀只限規格關卡 | 1 |
| `src/web/detail/Now.tsx` | 改：`SpecState` 加 `{ phase: "none" }`；`SpecGate` 不處理它（只在規格關卡用，那裡不會有 `none`） | 1 |
| `src/web/App.tsx` | 改：`specPending` 的判斷維持，`none` 算完成 | 1 |
| `seed/issues.json` | 改：加一筆開著的任務，標籤是 `fac-in-pr` | 2 |
| `seed/specs/<新名稱>/` | 新增：`spec.json`（`issue` 指向新任務）、`requirements.md`、`design.md`、`tasks.md` | 2 |
| `src/web/task/stations/Spec.tsx` | 改：任何狀態畫文件區；非等待時也寫讀取中、讀不到、沒有規格 | 3 |

## 6. Components & Interfaces

### 6.1 讀規格（Full Block）

`SpecState` 加一格：

```
{ phase: "none" }
```

`useSpec(task, stamp, seedQuery)` 簽名不變。行為：

| 條件 | 行為 |
|---|---|
| `task` 沒有 | `idle` |
| 有任務 | 先 `loading`，讀完 `loaded`；失敗 `failed`；列表裡沒有且任務不在規格關卡 → `none` |
| 在規格關卡 | effect 依賴 `stamp`，同現在 |
| 不在規格關卡 | effect 的依賴把 `stamp` 換成固定值，只讀打開那一次 |
| 任務從別處搬進規格關卡（輪詢之後換框） | 依賴改變，重讀並開始跟著輪詢；已經 `loaded` 的不回 `loading` |

邊界條件：

| 情況 | 結果 |
|---|---|
| 列表讀失敗（HTTP 錯誤） | `failed` 與原因，不是 `none` |
| 列表讀到了而沒有這一筆 | 規格關卡：`failed`；其他：`none` |
| 全文 404（規格剛被搬走） | 重讀列表一次，同現在 |
| 主任務有規格而子任務沒有 | 子任務是 `none`。比對只用 `issue === 這一筆`，不往上找主任務 |

`App.tsx` 的 `specPending`：`loading` 算未完成；`idle` 且在規格關卡算未完成（同現在）；`none` 算完成。

### 6.2 初始資料（Summary Only）

加一筆開著、帶 `fac-in-pr`、有規格的任務與它的規格目錄，四份文件都寫（讓畫面看得到四個分頁）。規格的 `phase` 是 `done` 前一格不重要，寫 `implementing` 即可。新任務編號取 9100 以後沒用過的一個。

已有的可以直接用：已關掉有規格的 #113（`gamma`）、#9100（`plan-demo`）；沒有規格的 #112。所以只缺「開著、不在規格關卡、有規格」這一種。

要查：初始資料有沒有被別處數筆數（產線圖框、首頁卡片、展示版快照的測試）。加一筆任務若讓那些期望值變了，同一塊一起改。

### 6.3 規格站顯示（Full Block）

`Spec` 元件的欄位來源：

| 畫面上的東西 | 從哪裡來 |
|---|---|
| 文件區 | `SpecDocs`（既有），餵 `spec.feature`（`SpecState` 的 `loaded`） |
| 還沒寫的那一份不能點 | `SpecDocs` 既有行為，不改 |
| 讀取中 | `spec.phase === "loading"` 或 `"idle"` |
| 讀不到與原因 | `spec.phase === "failed"` 的 `spec.reason` |
| 沒有規格 | `spec.phase === "none"`，新字串：「這筆任務沒有規格。」 |
| 核准與退回 | `SpecBar`，只在 `waiting` 且 `feature !== null` 時，同現在 |
| 預設開哪一份 | `defaultTab(feature)`，不改 |

行為：

| 狀況 | 畫什麼 |
|---|---|
| `waiting`（任務在規格關卡等廠主） | 同現在，不動 |
| 非 `waiting`，`loaded` | 文件區，沒有 `SpecBar` |
| 非 `waiting`，`loading`／`idle` | 「讀取規格中」 |
| 非 `waiting`，`failed` | 「讀不到規格：<原因>」，`role="alert"` |
| 非 `waiting`，`none` | 「這筆任務沒有規格。」，不用 alert |

移除「規格文件沒有讀（任務不在規格關卡）」那串字。

`AnnotateEntry`（畫面方案的標註）現在在文件區內，唯讀情況下也會出現。標註是寫入動作，所以**非 `waiting` 時不畫 `AnnotateEntry`**，只留檔名清單。

## 7. Data Models

沒有新的資料。`SpecState` 多 `none` 一格。

## 8. System Flows

打開任務頁 → `useSpec` 讀 `/api/specs`（列表）→ 找 `issue` 對得上的 → 讀 `/api/specs/<名稱>`（全文）→ `loaded`。

多久叫一次 × 一次多貴：

| | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 非規格關卡 | 打開任務頁一次，加上任務換編號時一次 | 讀一次列表、一份全文 |
| 規格關卡 | 打開一次，加上每次首頁輪詢成功一次（同現在） | 同上 |

首頁與其他頁不讀（`useSpec` 只在任務頁的 `App.tsx` 裡呼叫）。後端有既有的讀取快取，不在這一筆改。

沒有輪詢也沒有計時器是新增的。

## 9. Testing Strategy

| 測試 | 驗什麼 | 對到 |
|---|---|---|
| `useSpec`：不在規格關卡、有規格 | `loaded`，不再 `idle` | R1.1、R1.3 |
| `useSpec`：已關掉的任務 | `loaded` | R1.2 |
| `useSpec`：不在規格關卡、列表沒有這一筆 | `none`，不是 `failed` | R3.1、R3.2 |
| `useSpec`：規格關卡、列表沒有這一筆 | 仍 `failed` | 維持現狀 |
| `useSpec`：子任務、主任務有規格 | `none` | R3.3 |
| `useSpec`：列表 HTTP 錯誤 | `failed` 與原因 | R1.5 |
| **請求預算**：不在規格關卡，輪詢時間戳換 5 次 | 對 `/api/specs` 與 `/api/specs/*` 的 fetch 合計不超過 2 次（打開那一次）；規格關卡同樣條件下超過 2 次也要符合既有行為 | R4.1、R4.3 |
| `Spec` 元件：非 `waiting` 三種狀態 | 文件區、讀取中、讀不到、沒有規格各自的字；沒有核准與退回；沒有「規格文件沒有讀」 | R1.4、R1.5、R2.2、R3.1 |
| `Spec` 元件：`waiting` | 預設分頁、`SpecBar` 不變 | R2.3 |
| `Spec` 元件：未寫的文件 | 不能點 | R2.1 |
| 初始資料：三筆任務各自讀到 `loaded`／`none` | 開著有規格、已關有規格、沒有規格 | R5 |

請求預算測試放在 `commands.test` 跑得到的地方，超過上限就紅。

## 10. Integration & Migration Notes

順序：第 1、2 塊可並行，第 3 塊最後。第 1 塊合併之後規格站還寫「沒有讀」，因為畫面還沒改；`none` 沒人用不影響 CI。

第 3 塊合併前，非規格關卡的任務頁已經在背景讀規格，只是畫面還沒用。這一段沒有可見的壞處。

## 11. Open Questions / Risks

| 項目 | 風險 | 怎麼處理 |
|---|---|---|
| 已關掉的任務列表讀得到嗎 | 列表來源若只讀還開著的任務的分支，已關的規格會 `none` | 規格檔在預設分支（`specs/<名稱>/`）上，列表讀的是目錄。第 1 塊寫測試時用已關掉的 #113 確認，讀不到就停下來回規格站 |
| 初始資料加一筆任務 | 別處的測試數筆數會變 | 第 2 塊一併改，見 6.2 |
| 規格關卡以外也畫 `SpecDocs` | 文件區裡原有的寫入入口誤出現 | 6.3 已排除 `AnnotateEntry`；`SpecBar` 本來就只在 `waiting` |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 | 6.1（放寬 `wanted`）、6.3（畫文件區） |
| R1.2 | 6.1（已關掉也讀）、6.2（#113、#9100） |
| R1.3 | 6.3（移除那串字） |
| R1.4 | 6.1（`loading`）、6.3（非 `waiting` 也寫讀取中） |
| R1.5 | 6.1（`failed`）、6.3 |
| R2.1 | 6.3（`SpecDocs` 既有行為） |
| R2.2 | 6.3（`SpecBar` 只在 `waiting`；不畫 `AnnotateEntry`） |
| R2.3 | 6.3（`waiting` 路徑不動） |
| R3.1 | 6.1（`none`）、6.3 |
| R3.2 | 6.1（`none` 不是 `failed`） |
| R3.3 | 6.1（只比對 `issue === 這一筆`） |
| R4.1 | 第 4、8 節；第 9 節請求預算測試 |
| R4.2 | 第 8 節（只有任務頁呼叫） |
| R4.3 | 6.1（不在規格關卡不跟 `stamp`） |
| R5.1 | 6.2（#113、#9100 已有） |
| R5.2 | 6.2（新增一筆） |
| R5.3 | 6.2（#112 已有） |

塊對驗收條件：第 1 塊對 R1、R3、R4；第 2 塊對 R5；第 3 塊對 R1、R2、R3。
