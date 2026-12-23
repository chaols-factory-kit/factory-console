# 技術設計 — task-stepper-spec

## 1. Overview

任務頁規格站的中欄（`src/web/task/stations/Spec.tsx`）現在只放左欄點到的那一份文件的最新一版。這一筆把它改成：點需求、畫面、設計或拆單，中欄就是那一份自己的 stepper，照它走過的輪由上往下排，每一輪是「待派工 → 執行紀錄 → 該份文件 → 決定」。

骨架直接用 #2486 已經合併的 `Stepper`（`src/web/task/stepper/Stepper.tsx`），不重做。畫面照廠主的設計稿 `docs/design/task-stepper/`（必須遵循），不重畫。右欄、左欄、其他站的中欄不動。

要新增的只有兩樣：一個純函式把規格站的標籤事件、留言、決定與輪列推成每份文件的輪；一條讀「這份文件在歷史上的每一版」的路由，因為現在只讀得到最新一版。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 四份文件各一條 stepper，輪與步驟照歷史排 | 重做共同規則、改 `Stepper` 骨架（#2486 的事） |
| 每一輪的文件步驟展開那一輪的那一版全文 | 其他站的中欄 |
| 「決定」：等核准時的按鈕與退回原因框；做完之後是誰決定了什麼 | 右欄、左欄、手機版、詳細頁 |
| 自動過的關卡沒有「決定」 | 改核准與退回的寫入動作 |
| 新增讀歷史版本的路由 | 新增任何寫入的路由 |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 規格站歷史 | 純函式 `specSteps(task, doc, rows, versions)`：回這份文件的「輪 → 步驟」與每一步的狀態 | 只加純函式與測試，沒有畫面，CI 照綠 |
| B. 歷史版本讀取 | 新增唯讀路由 `GET /api/specs/:feature/versions/:file`，回這份檔案在 `spec/<任務編號>` 分支（或預設分支）上每一版的 commit 時間與全文；加前端的讀取 hook | 只加路由、hook 與測試，沒有接上畫面 |
| C. 規格站接上 | `Spec.tsx` 中欄用 `Stepper` 與 A、B；四種步驟的內容元件；初始資料補「退回過一次」的規格 | 用到 A 與 B，排最後 |

## 4. Architecture

```mermaid
flowchart LR
  T[Task 與規格站資料] --> A[specSteps]
  R[輪列 runRows] --> A
  V[歷史版本 versions 路由] --> B[useSpecVersions]
  B --> A
  A --> C[Spec 中欄]
  C --> S[Stepper 骨架 #2486]
  C --> X[各步驟內容]
  X --> OLD[既有的 SpecDocs 核准與退回按鈕 動作清單]
```

| 元素 | 說明 |
|---|---|
| `specSteps` | 純函式，不碰網路。輸入規格站的 `label_events`、`comments`、`task.decisions` 裡 `station === "spec"` 的紀錄、規格站的輪列、這份文件的歷史版本 |
| `useSpecVersions` | 只在中欄展開某一輪的文件步驟時才讀那一份檔案的歷史，一份檔案一次，快取 |
| 各步驟內容 | 沿用既有的 `SpecDocs`（文件全文）、`SpecBar`（核准與退回）、`RunCalls` 與 `pickLog`（動作清單），不重寫 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/task/stations/specSteps.ts` | 新增。輪與步驟的推導 | A |
| `src/web/task/stations/specSteps.test.ts` | 新增 | A |
| `src/server/specs/versions.ts` | 新增。讀一份檔案的歷史版本 | B |
| `src/server/specs/versions.test.ts` | 新增 | B |
| `src/server/routes/read.ts` | 加唯讀路由 | B |
| `src/server/source/github.ts` | 加讀 commit 清單與 blob 的方法 | B |
| `src/server/source/seed.ts` | 加歷史版本的假資料讀法 | B |
| `src/shared/model.ts` | 加 `SpecVersion` 型別 | B |
| `src/web/task/stations/useSpecVersions.ts` | 新增 | B |
| `src/web/task/stations/useSpecVersions.test.tsx` | 新增 | B |
| `src/web/task/stations/Spec.tsx` | 改。中欄換成 stepper | C |
| `src/web/task/stations/SpecSteps.tsx` | 新增。四種步驟的內容 | C |
| `src/web/task/stations/Spec.test.tsx` | 跟著改 | C |
| `src/web/task/stations/Spec.live.test.tsx` | 跟著改 | C |
| `src/web/task/stations/stationSwitch.test.tsx` | 跟著改 | C |
| `seed/issues.json` | 補：規格需求被退回一次的任務 | C |
| `scripts/seed-verify.mjs` | 改：檢查涵蓋這個情況 | C |

另一份規格也改到 `Spec.tsx`、`read.ts` 或 `seed/issues.json` 時，照最後一節。

## 6. Components & Interfaces

### 6.1 A. 規格站歷史（Full Block）

```
specSteps(task, doc, rows, versions): { rounds: SpecRound[]; }
doc: "requirements" | "screen" | "design" | "tasks"
SpecStep: { key, title: "待派工" | "執行紀錄" | "需求" | "畫面" | "設計" | "拆單" | "決定", state: "done" | "current", versionIndex?, runN? }
```

**怎麼切輪。** 一份文件的一輪是「寫這份文件的一次工人」到「廠主對它的核准或退回」。

| 規則 | 說明 |
|---|---|
| 輪的開頭 | 規格站起了工人去寫這一份：規格站的輪列，依 `spec.json` 歷史版本把輪對到文件（那一版把這份的 `generated` 由 false 改成 true 的 commit，就是這一輪的產出） |
| 一輪的結尾 | 廠主核准（`approved` 轉 true）或退回（`generated` 改回 false）。預先核准或 autopilot 自動過的，沒有結尾的決定 |
| 新的一輪 | 退回之後規格站再寫同一份 |
| 畫面 | 跟需求共用同一道關卡，輪與決定同需求；產出那一步叫「畫面」，內容是 `ui/` 的方案 |

**一輪裡的步驟。** 由舊到新，只畫發生過的：

| 步驟 | 什麼時候有 | 狀態 |
|---|---|---|
| 待派工 | 退回或開始之後到起工人之間有等待；現在在規格站、沒在跑時一定有 | 現在在這一步是 `current`，否則 `done` |
| 執行紀錄 | 這一輪有輪列，或現在正在寫 | 正在跑或失敗是 `current`，否則 `done` |
| 需求／畫面／設計／拆單 | 這一輪有產出那一版 | `done`；若這一輪是最後一輪、這一份還在寫，不畫 |
| 決定 | 這一輪等核准中（`current`），或廠主核准或退回過（`done`）。自動過的不畫 | 同左 |

**決定做完之後展開什麼。** 誰決定了什麼：`task.decisions` 裡 `station === "spec"`、對到這一份的那一筆的 `result`，廠主退回的原文來自規格站留言；派工的 autopilot 那一則照舊只在有的時候放。`task.decisions` 每站只留最近 20 筆，擠掉時只寫「已退回」或「已核准」，原文那一行不畫（見第 11 節）。

### 6.2 B. 歷史版本讀取（Full Block）

碰資料，而且是新的讀取，所以寫清楚。

```
GET /api/specs/:feature/versions/:file
  → { versions: { at: string; sha: string; content: string }[] }   由舊到新
```

| 規則 | 說明 |
|---|---|
| 唯讀 | 只有 GET，沒有寫入。不新增憑證，不進前端；跟既有的 `/api/specs/:feature/files/:file` 同一個 server 側讀取 |
| `:file` | 只准 `requirements.md`、`design.md`、`tasks.md`、`spec.json`。其他回 404。`ui/` 底下的檔不在這一條，畫面方案用最新一版 |
| 範圍 | 該功能 `spec/<任務編號>` 分支（未合併）或預設分支上，動過這個路徑的 commit，最多 20 版，超過取最近 20 版 |
| 內容 | 每一版是那個 commit 當下這個檔案的全文，用 blob sha 讀，同一個 sha 只讀一次 |
| 讀不到 | 回空清單與一個原因，不丟例外。畫面對那一輪寫「讀不到這一版」，不擋其他步驟 |
| 種子資料 | 預覽與種子模式用 `seed/` 裡寫死的版本，不碰 GitHub |

前端 `useSpecVersions(feature, file, enabled)`：`enabled` 只有在廠主展開文件步驟時為 true；收合與沒展開時不讀。

### 6.3 C. 規格站接上（Summary Only，欄位照 4.4 列）

`Spec.tsx` 中欄：點需求、畫面、設計或拆單，`specSteps` 排出那一份的輪，交給 `Stepper`。`writing` 時（正在寫這一份）最後一輪的執行紀錄是 `current`，沿用 `WritingLog` 的動作清單。核准與退回按鈕改放在「決定」步驟裡，`waiting` 時最後一輪的「決定」是 `current` 並預設展開，沿用 `SpecBar` 的按鈕與送出路徑。

| 畫面欄位 | 從哪來 |
|---|---|
| 待派工的原因 | `waitReason(task)`，來自 `task.waiting_note.code`，沿用 `triageScene.ts` |
| 平常跑多久、token | `useStationRuns` 的中位數；`sumTokens(record)` |
| 動作清單 | 既有的 `share.live`（右欄已讀）與 `useRunRecord`；沿用 `pickLog`、`RunCalls` |
| 這一輪的文件全文 | 新增 `useSpecVersions` 的 `versions[versionIndex].content`，經 `SpecDocs` 的既有顯示；最後一輪還沒有歷史時用 `feature.files` 的最新一版 |
| 畫面那一份的方案 | 既有的 `SpecPlans`，最新一版 |
| 「需求與畫面：待核准」、退回原因框、核准與退回 | 既有的 `SpecBar`；`approvableGate(feature)` 判斷哪一道在等 |
| 廠主退回的原文 | 規格站 `comments` 裡退回那一則；`task.decisions` 的 `result` |
| 決定的誰與什麼 | `task.decisions` 裡 `station === "spec"`；`decider.ts` 已經產生 |
| 圖示 | 待派工 `StateDispatchWait`、執行紀錄 `StateRunning`；文件與決定用既有的 `BoxIcon` |

要新增的欄位：只有第 6.2 的 `SpecVersion`。**不新增任何寫入欄位。**

## 7. Data Models

| 型別 | 欄位 |
|---|---|
| `SpecVersion`（新，`src/shared/model.ts`） | `at: string`、`sha: string`、`content: string` |
| `SpecStep`、`SpecRound`（新，控制台程式內） | 見 6.1 |

## 8. System Flows

```mermaid
sequenceDiagram
  participant 廠主
  participant 中欄 as Spec 中欄
  participant 歷史 as specSteps
  participant 版本 as versions 路由
  廠主->>中欄: 點左欄的設計
  中欄->>歷史: task 與輪列
  歷史->>中欄: 輪與步驟
  廠主->>中欄: 展開第 1 輪的設計
  中欄->>版本: 讀 design.md 的歷史（一次）
  版本->>中欄: 各版全文
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| `specSteps` | 每次 `task` 或輪列變就算一次，任務頁輪詢每次最多一次 | 掃規格站的標籤事件、留言、決定，各約幾十筆；不打網路 |
| 歷史版本路由 | 只有廠主展開文件步驟時一次，之後用快取，不輪詢 | 一次列最多 20 個 commit，讀最多 20 個 blob；同 sha 只讀一次 |
| 正在寫的動作清單 | 沿用任務頁既有的輪詢，每次最多一次 | 讀 `share.live`，與右欄同一份，不另外請求 |
| 平常跑多久 | 沿用 `useStationRuns`，不新增請求 | 讀一個快取 |

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 單元（A） | `specSteps`：#2468 需求的第 1 輪四步（決定是退回）與第 2 輪四步停在決定；預先核准的那一道沒有決定；畫面與需求共用輪；設計與拆單各自只排自己的輪；沒有規格站資料時回空；第 3 輪 |
| 單元（B） | 路由：只准四個檔名；版本由舊到新；超過 20 版取最近；同 sha 只讀一次；讀不到回空清單與原因；非 GET 不存在 |
| 元件（C） | 預設只展開最後一輪的最後一步；等核准時「決定」展開有退回原因框與兩顆按鈕；第 1 輪展開決定看得到退回原文；展開第 1 輪的需求是第 1 版全文、第 2 輪是第 2 版；點左欄換成那一份的 stepper；右欄不變；按鈕送出的路徑與 body 與改動前相同 |
| 請求預算 | 在測試裡數：沒有展開文件步驟時，中欄一段時間內打歷史版本路由的次數為 0；展開後同一份檔案最多 1 次；超過寫死的上限就紅。跑在 `checks.json` 的 `commands.test` |

## 10. Integration & Migration Notes

順序：A 與 B 可以並行，C 等兩者。C 合併之前畫面不變。#2486 已經合併，`Stepper` 已在預設分支上，不用等。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 現在讀不到歷史版本 | 控制台只讀每份檔案的最新一版，所以「那一輪的那一版」要新增路由 B。不新增就只能顯示最新一版，驗收條件 R2.2 做不到。路由是唯讀、server 側讀取，不碰前端憑證規則 |
| 切輪靠 `spec.json` 歷史與決定推，不是紀錄 | 人手改過 `spec.json` 或標籤時，輪可能切錯。照舊排，不壞 |
| `task.decisions` 只留最近 20 筆 | 第 1 輪的回答被擠掉時，只寫「已退回」，原文那一行不畫。不為這個新增資料 |
| 待派工沒有結束時間 | 做完的「待派工」沒有存當時的原因，內容照現在的 `waiting_note` |
| 預先核准的關卡 | 沒有「決定」，輪在文件那一步結束。若 autopilot 的留言存在，不另外畫 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 每份文件一條、第 N 輪 | 6.1、6.3 |
| R1.2 四步順序 | 6.1 |
| R1.3 #2468 需求兩輪、只展開第 2 輪的決定 | 6.1、6.3 |
| R1.4 等核准時的展開內容 | 6.3 |
| R2.1 第 1 輪決定顯示退回原文 | 6.1、6.3 |
| R2.2 每一輪的那一版全文 | 6.2、6.3 |
| R2.3 自動過的沒有決定 | 6.1 |
| R3.1 點左欄換成那一份 | 6.3 |
| R3.2 只排自己的輪 | 6.1 |
| R4.1 右欄不變 | 6.3（只改中欄） |
| R4.2 其他站不變 | 6.3（只改 `Spec.tsx`） |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1.1、R1.2、R1.3、R2.1、R2.3、R3.2 |
| 6.2 | R2.2 |
| 6.3 | R1.1、R1.3、R1.4、R2.1、R2.2、R3.1、R4.1、R4.2 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| `middle-stepper`（#2486，已合併） | 不是。這一份用它的 `Stepper`，不改它 | 不用等 |
| #2491 task-stepper-review | 不是，只是改同一個檔案（`seed/issues.json`、`scripts/seed-verify.mjs`）。它補審查站的任務，這一份補規格站退回過一次的任務，不是同一個東西 | 不用等，補初始資料時各用不同的任務編號 |
| #2490、#2492、#2493（其他站的 stepper） | 不是，各自加自己站的推導 | 不用等 |
