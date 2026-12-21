# 技術設計 — triage-running-log

## 1. Overview

分辨站「正在跑」那一格，中欄現在的程式（`src/web/task/stations/Triage.tsx` 的 `Running`）是一句話加「最近 5 個動作」，而且廠主看到的是整段空白。這一筆做兩件事：一，查出為什麼整段沒畫並修掉，框一定畫出來；二，把「最近的動作」換成整份執行紀錄，共用右欄已經在輪詢的那一份，不多發請求。成本太重就退回最近的動作，門檻在第 9 節。

改 `specs/triage-middle-states/` 與 `docs/design/triage-middle-states/README.md`「正在跑」一格的定案。左右欄不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 正在跑時中欄放整份執行紀錄，新動作接在後面 | 規格站中欄（#2287，做法對齊，不在這裡做） |
| 框一定畫：沒動作、讀取中、讀取失敗各自有字 | 左欄、右欄、輪詢頻率 |
| 查出「整段沒畫」的原因並修 | 失敗那一格 |
| 成本超過門檻就退回最近的動作 | 其他站的中欄 |
| 改定案文件 | 新增任何 API 或請求 |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 查出整段沒畫並修，框一定畫出來 | 重現、修判斷、讓正在跑的框在讀取中、沒動作、失敗三種都有字 | 只動情境判斷與 `Running` 的外框，畫面仍是「一句話加最近的動作」，CI 照綠 |
| B. 整份執行紀錄與成本門檻 | `Running` 改放整份紀錄，加成本量測測試與退回開關 | 用到 A 修好的框，排在 A 之後 |
| C. 定案文件 | 改 README「正在跑」一列與 `triage-middle-states` 的規格文字、畫面稿一致 | 只改文件；內容要等 B 判定放整份或退回，所以排最後 |

## 4. Architecture

```mermaid
flowchart LR
  RR[右欄 RunRail] -->|每 5 秒讀一次| U[useRunningRecord]
  U -->|share.live| M[中欄 Running]
  M --> F{成本超過門檻}
  F -->|否| FULL[整份紀錄 RunCalls]
  F -->|是| RECENT[最近 5 個動作]
```

| 元素 | 說明 |
|---|---|
| `share.live` | 右欄已經有的：正在跑那一輪的紀錄與狀態。中欄只讀它，不另外請求 |
| `Running` | 中欄正在跑的畫法。上面一句話，下面放框；框裡依 `live` 的狀態畫整份、讀取中、沒動作、失敗 |
| 退回開關 | 一個純函式，吃動作總數，回「整份」或「最近的動作」。門檻寫在同一個檔案的常數 |

整份紀錄沿用既有的 `RunCalls`（右欄點那一輪打開的就是它），所以「內容與右欄點開的一樣」不是另外做一份。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/stations/Triage.tsx` | 改 `Running`：框一定畫；放整份或最近的動作 | A、B |
| `src/web/task/stations/triageScene.ts` | 視重現的結果修判斷 | A |
| `src/web/task/stations/triageScene.test.ts` | 加正在跑的案例 | A |
| `src/web/task/stations.test.tsx` | 跟著改：讀取中、沒動作、失敗、整份 | A、B |
| `src/web/task/stations/runningLog.ts` | 新增。退回開關與門檻常數 | B |
| `src/web/task/stations/runningLog.test.ts` | 新增。門檻判斷 | B |
| `src/web/task/stations/runningLog.cost.test.tsx` | 新增。成本量測與請求預算 | B |
| `src/web/task/run/RunCalls.tsx` | 只在量測證明重畫太慢時，才加不重畫舊動作的處理 | B |
| `docs/design/triage-middle-states/README.md` | 改「正在跑」一列 | C |
| `docs/design/triage-middle-states/` 底下對應的畫面稿 | 跟著改 | C |
| `specs/triage-middle-states/requirements.md`、`design.md` | 「正在跑」一格的文字跟著改 | C |

## 6. Components & Interfaces

### 6.1 A. 找出整段沒畫（Full Block）

廠主說什麼都沒看到。程式裡 `Running` 其實有畫，所以問題在它之前。三個可能，依序重現，找到就修，沒有在其中的在 PR 內文寫實際原因：

| 可能 | 怎麼查 | 修法 |
|---|---|---|
| `task.place.state` 不是 `running`，`triageScene` 判到 `waiting` 之類 | 用 `seed/` 做一筆分辨站正在跑的任務，看 `triageScene` 回什麼 | 修判斷，並在 `seed/` 補這一種情況（`seed:verify` 要涵蓋） |
| 右欄還沒把 `share` 交給中欄（`onShare` 在 effect 裡才送，第一次畫是 `null`） | 看第一次畫與右欄收起來（窄視窗）時中欄畫什麼 | `share` 為 `null` 時畫框與「讀取中」，不回 `null` |
| 右欄不在畫面上，`useRunningRecord` 不讀，`live` 一直停在讀取中 | 窄視窗重現 | 框寫「讀取中」，並照 8 節說明這一種情況為什麼不多發請求 |

框的狀態，欄位來源：

| 畫面欄位 | 從哪來 |
|---|---|
| 框的狀態：讀取中、沒動作、失敗、有動作 | `share.live.state.phase`（`loading`、`failed`、`no-record`、`unreadable`、`loaded`），`RunningState`，既有 |
| 失敗的原因文字 | `RunningState` 的 `reason`，既有 |
| 沒動作 | `record.steps` 全部沒有 `calls`，既有 |
| 平常跑 N 分鐘 | `useStationRuns` 的 `typical["分辨"]`，既有 |
| 到目前為止用了多少 token | `sumTokens(record)`，既有 |

### 6.2 B. 整份紀錄與退回開關（Full Block）

| 項目 | 規則 |
|---|---|
| 放什麼 | 動作總數不超過門檻：放 `RunCalls`，內容與右欄點開一樣。超過：放最近 5 個動作 |
| 新動作 | `RunCalls` 用步驟與動作的索引當 key，新讀回來的只多出尾端，已畫出來的不重畫（`useRunningRecord` 的註解已寫） |
| 按鈕 | 正在跑不放按鈕。`RunCalls` 自帶的「只看失敗」勾選是檢視用的，不是動作，保留 |
| 捲動 | 清單固定高度在框裡捲，用既有的 `run-calls-scroll` 區塊，不讓整頁變長 |
| 退回開關 | `runningLogMode(callCount)` 回 `"full"` 或 `"recent"`，門檻是同一個檔案的常數 |

**門檻與量測。** 這份 design 沒有在瀏覽器裡量過，下面是要由 B 的測試量出來的東西與暫定的門檻，不是已經量到的數字：

| 量什麼 | 暫定門檻 | 超過怎麼辦 |
|---|---|---|
| 300 個動作時，接上 1 個新動作那一次重畫的時間（測試環境） | 100 毫秒 | 改成最近的動作，門檻常數往下調 |
| 一次讀回來的 record 大小，300 個動作 | 1 MB | 同上 |
| 動作總數的退回線 | 起點 300 | 量到前兩項超過，就把這個數字往下調到剛好不超過 |

B 的測試把量到的數字印出來，並把實際使用的退回線寫進 PR 內文。**量到整份在 300 個動作就超過門檻、而且調低到不實用（低於 50）**，就整個放最近的動作，並把「整份」留給點進右欄看。這是 Requirement 3 的退回，不用再問廠主。

### 6.3 C. 定案文件（Summary Only）

README 的「正在跑」一列與畫面稿改成 B 實際放的東西；`triage-middle-states` 兩份規格的「正在跑」文字照改。三處互相一致，用 `grep` 式的測試或人工對照在 PR 內文列出。

## 7. Data Models

沒有新的資料。不新增 API 欄位。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 右欄
  participant 路由
  participant 中欄
  右欄->>路由: 每 5 秒讀一次正在跑那一輪的 record
  路由-->>右欄: record
  右欄-->>中欄: share.live
  中欄->>中欄: 依狀態畫框，新動作接在後面
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 讀正在跑的 record | 右欄既有的，每 5 秒一次，中欄不多發 | 讀一輪的整份 record（見 6.2 的大小門檻） |
| 中欄重畫整份紀錄 | 每次 `share.live` 變，最多每 5 秒一次 | 只多畫尾端新增的動作；舊的因 key 不變不重畫 |
| 平常跑多久 | 沿用既有的 `useStationRuns` | 讀一個快取 |

右欄不在畫面上時 `useRunningRecord` 不讀，中欄寫「讀取中」。這一種情況中欄不多發請求去補，因為「不為中欄多發任何請求」是需求（R2.1）；窄視窗看不到右欄時，要不要中欄自己讀，是另一件事。

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元 | `triageScene` 正在跑的案例；`runningLogMode` 的門檻邊界 |
| 元件 | 正在跑時：整份、讀取中、沒動作、讀取失敗各自的字；沒有按鈕；跑完照跑完的情境畫；新動作接在後面、舊動作的 DOM 節點不被換掉 |
| 請求預算 | 在測試裡數：正在跑時中欄掛上去之後，`fetchRunRecord` 在一段時間內被叫的次數，等於右欄一個人讀的次數，超過寫死的上限就紅。跑在 `checks.json` 的 `commands.test` |
| 成本量測 | 300 個動作的 record，量接上 1 個新動作的重畫時間與 JSON 大小，超過 6.2 的門檻就紅，並把數字印出來 |
| 驗證站證據 | 驗證站用 `seed/` 的正在跑任務錄中欄；操作錄影是驗證站的證據項目，不是實作站的完成狀態 |

## 10. Integration & Migration Notes

順序：A，然後 B，然後 C。A 合併之後畫面是「框一定畫、一句話加最近的動作」，已經解決廠主「什麼都沒看到」。B 合併之後換成整份。C 只改文件。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 沒有在瀏覽器裡量過 | 6.2 的數字是暫定。猜錯就是退回線調低，後果是中欄放最近的動作，不是壞掉 |
| 整段沒畫的原因未知 | 6.1 列三個可能，實際原因要 A 重現才知道；都不是的話 A 的 PR 內文寫實際原因，並照原因補測試 |
| 窄視窗右欄收起來 | 中欄只能寫「讀取中」，見 8 節 |
| 與 #2287 對齊 | 它做規格站同一件事。兩邊的 `Running` 外框長得像，但這一份不等它 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.4、R1.5 | 6.2 |
| R1.3 | 6.1 欄位表（平常跑、token） |
| R2.1 | 4、8 |
| R2.2–R2.5 | 6.1 |
| R3.1、R3.2、R3.3 | 6.2 |
| R4.1、R4.2 | 6.3 |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1.3、R2.2、R2.3、R2.4、R2.5 |
| 6.2 | R1.1、R1.2、R1.4、R1.5、R3.1、R3.2、R3.3 |
| 6.3 | R4.1、R4.2 |
| 4、8 | R2.1 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| 其他改 `src/web/task/stations/Triage.tsx` 的規格（例如 `specs/triage-middle-states/`，已經 `done`） | 不是，那份已經做完，這一份是在它的 `Running` 上改 | 不用等 |
| #2287（規格站中欄放整份紀錄） | 不是同一個檔案的同一個值；它改規格站的中欄 | 不用等 |
