# 設計文件 — rerun-all-stations

## 1. Overview

`specs/rerun-dispatch/` 已有 `POST /api/tasks/:number/rerun`：只認分辨站，撕掉 `fac-triage`，派工看到沒有狀態標籤才再派分辨站。別的站撕標籤會被派工當成沒有標籤、改派分辨站，所以那條路只對一站有用。

腳手架 #326 做完、升級 PR #2748 已合併：派工多認一個標籤 `fac-gate-rerun`。任務帶它，派工就再派同一站一次，用掉就撕。連續被砍掉、同一站起滿次數而被換成 `fac-needs-decision` 的，派工自己換回原標籤再派。工人自己貼 `fac-needs-decision` 問廠主的不算。標籤名稱讀 `.factory/gates.json` 的 `rerun_label`。

所以事件只有一種：**在這一筆任務上貼 `rerun_label`。** 不先換別的標籤。分辨站原本撕 `fac-triage` 的做法一起併進來，六站同一條路。按鈕接在 #2656 做好的「要你做什麼」那一格後面（#2656 已關閉）。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 一條路由、一個事件，六站四種情況都走它 | 改 `.factory/dispatch.py`（共用零件，腳手架已改好） |
| 按鈕在四種情況都出現，一顆、同樣子 | 次數上限、冷卻（派工已有） |
| 分辨站原本撕 `fac-triage` 的做法併進同一個事件 | 待裁決、待補充的畫面 |
| 沿用寫入層、不存狀態 | 把標籤名稱寫死在 code 裡 |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 貼標籤事件與路由 | writer 新增「貼 rerun 標籤」事件，`rerun` 路由改認六站四種情況並用它，拿掉撕標籤那一個事件 | 只動 server 與測試，沒有畫面，CI 照綠 |
| B. 中欄按鈕 | 四種情況在「要你做什麼」後面畫出按鈕，接上 A | 用到 A，也用到 #2656 已有的那一格 |

## 4. Architecture

```mermaid
flowchart LR
  S[四種停下來的情況] --> BTN[重新派工按鈕]
  BTN --> API[rerun 路由]
  API --> CHK[讀最新任務 確認情況]
  CHK --> EV[貼 rerun 標籤]
  EV -.下一次排任務.-> D[派工 再派同一站 用掉就撕]
```

| 元素 | 說明 |
|---|---|
| 四種情況 | 既有的 `stoppedKind(task)`（`src/shared/stoppedKind.ts`）：`failed`、`stopped`、`stuck`、`cut`。它對分辨站回 `null`，分辨站工人失敗另外照 `waiting_note.code === "worker-failed"` 認（`rerun-dispatch` 原本的條件） |
| 事件 | 在任務上貼 `gates.json` 的 `rerun_label`（目前是 `fac-gate-rerun`） |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/server/events/writer.ts` | 新增貼 rerun 標籤的事件；拿掉 `removeStatusLabel`（只有 rerun 路由用它）；檔頭的事件數註解跟著改 | A |
| `src/server/events/writer.test.ts` | 跟著改 | A |
| `src/server/routes/actions.ts` | `rerun` 路由：認四種情況、改用新事件 | A |
| `src/server/routes/actions.rerun.test.ts` | 跟著改 | A |
| `src/web/task/stopped/RerunButton.tsx` | 新增，四種情況共用的一顆 | B |
| `src/web/task/stopped/RerunButton.test.tsx` | 新增 | B |
| `src/web/task/stopped/StoppedScene.tsx` | 在 `Todo` 後面放 `RerunButton` | B |
| `src/web/task/stopped/StoppedScene.test.tsx` | 跟著改 | B |

分辨站失敗那一種的按鈕留在 `src/web/task/stations/TriageButtons.tsx`，它已經打 `/api/tasks/:number/rerun`，路由改了它不用動。

## 6. Components & Interfaces

### 6.1 A. rerun 路由與事件（Full Block）

`POST /api/tasks/:number/rerun`，body 帶 `seen`（畫面上的狀態標籤）。

| 步驟 | 做什麼 | 失敗時 |
|---|---|---|
| 1 | 沒有憑證：回「沒有憑證，按鈕不會送出」 | 同 `rerun-dispatch` |
| 2 | 讀最新任務（`freshTask`）；`seen` 對不上、已關掉就拒絕，訊息寫現在的狀態 | 不動任何東西 |
| 3 | 不是四種情況（`stoppedKind` 為 `null`，而且不是「分辨站、單一 `fac-triage`、`worker-failed`」），或有工人在跑，拒絕，訊息寫現在的狀態 | 不動任何東西 |
| 4 | 呼叫新事件 | 回 GitHub 的失敗原因，不顯示成功 |

新事件（writer）：

| 項目 | 規則 |
|---|---|
| 標籤名稱 | 從預設分支的 `.factory/gates.json` 讀 `rerun_label`。讀不到、不是非空字串就回失敗，不猜，不寫死 |
| 送出前重讀 | 任務已關掉：失敗。狀態標籤跟 `seen` 不同：失敗（`STALE`）。已經帶著 rerun 標籤：失敗，訊息寫「已經按過，等派工再派」，不貼第二次 |
| 送出 | 只貼那一個標籤（`POST .../labels`），不撕任何標籤，不動內文、留言、類型、格、模式標籤 |

| 邊界 | 規則 |
|---|---|
| 只作用在路徑上這一筆 | 不接收其他編號 |
| 重複按 | 標籤還在時事件擋下第二次（R3.5）；派工用掉並撕了，才會再按得動 |
| 連續被砍掉 | 控制台不先換回原標籤，派工自己換 |

### 6.2 B. 按鈕（Summary Only）

一顆，用 `StationName` 寫站名，樣子照 `ui/rerun-button.html`，放在 `StoppedScene` 的 `Todo` 後面。

| 畫面欄位 | 從哪來 |
|---|---|
| 按鈕是否出現 | `StoppedScene` 本身只在 `stoppedKind` 不是 `null` 時才畫（既有）；再加有工人在跑就不畫（`runningTasks`，既有）；已關掉不會進 `StoppedScene`（`stoppedKind` 回 `null`） |
| 站名 | `sourceWord(task)`（既有，`StoppedScene` 已用） |
| 失敗原因文字 | 路由回的 `error`（既有的 `EventResult`） |
| 沒有憑證提示 | 既有寫入層憑證檢查 |
| 送出中、已送出 | 既有的動作回饋（`send`，`TriageButtons` 同一套） |
| 重新整理圖示 | 既有 `Rerun`（`src/web/icons/index.ts`） |

## 7. Data Models

沒有新的資料。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 廠主
  participant 中欄
  participant 路由
  participant GitHub
  participant 派工
  廠主->>中欄: 按重新派工
  中欄->>路由: rerun，帶 seen
  路由->>GitHub: 讀最新任務與 gates.json
  路由->>GitHub: 貼 rerun 標籤
  路由-->>中欄: 成功或失敗
  派工->>GitHub: 下一次排任務
  派工->>派工: 看到標籤，再派同一站，撕掉標籤
  中欄->>GitHub: 輪詢，離開停下來的畫面
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| rerun 路由 | 廠主按一次才叫一次 | 讀一次任務、讀一次 `gates.json`、貼一個標籤 |
| 中欄 | 不新增輪詢 | 沿用任務頁既有的輪詢 |

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| server 事件 | 貼的是 `gates.json` 讀到的名稱；讀不到名稱失敗不貼；已關掉、`seen` 過期、已帶標籤都不貼；GitHub 失敗不回成功；成功只打一次貼標籤，沒有撕標籤、沒有改內文 |
| server 路由 | 四種情況各成功一次（含分辨站 `worker-failed`）；不是四種情況；有工人在跑；沒有憑證；重複按擋下 |
| 元件 | 四種情況有按鈕、別的情境沒有；送出中停用；失敗與沒有憑證顯示原因；有工人在跑不畫 |
| 請求預算 | 數：按一次只打一次 rerun 路由、路由內只讀一次任務與一次 `gates.json`、貼一次標籤，不新增輪詢，超過寫死的上限就紅，跑在 `commands.test` |

預覽沒有權杖，事件真的送出驗不到。預覽情境用既有的：`stopped-failed`、`stopped-quiet`、`stopped-stuck`、`stopped-cut`（四種都出按鈕），`stopped-still-waiting`（不出）。送出後的狀態用 `預覽造動作結果`（`?seed-action=ok｜fail｜slow`）。

## 10. Integration & Migration Notes

A 先，B 等 A。#2656 已關閉，「要你做什麼」那一格已在 code 裡。腳手架 #326 已升級進來，派工已認 `fac-gate-rerun`，不用再等。

## 11. Open Questions / Risks

上一版的問題（各站怎麼再派同一站）已定：選 A，改派工，事件是貼 `rerun_label`。

| 風險 | 說明 |
|---|---|
| 派工的規則再改 | 派工改了標籤名稱，名稱讀 `gates.json`，不會壞；改了行為，路由會成功、派工卻不動，中欄仍停著，不會顯示假的成功 |
| 標籤在 GitHub 上不存在 | 貼不存在的標籤，GitHub 會自動建。名稱來自 `gates.json`，工廠已建好，不另處理 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.5 按鈕出現與否、六站同樣子、被砍掉也可按、已關掉不畫 | 6.2 |
| R2.1、R2.2 事件、只作用在這一筆 | 6.1 |
| R2.3 不先換別站的標籤 | 6.1 事件「送出」 |
| R2.4 不改派工、不寫狀態檔、不起工人 | 4、6.1 |
| R2.5、R2.6 離開畫面、照派工寫的理由畫 | 8、6.2 |
| R3.1 狀態已變不送 | 6.1 步驟 2、3，事件「送出前重讀」 |
| R3.2 沒有憑證 | 6.1 步驟 1 |
| R3.3 失敗不顯示成功 | 6.1 步驟 4、6.2 |
| R3.4 送出中停用 | 6.2 |
| R3.5 不落第二個事件 | 6.1 事件「送出前重讀」、邊界 |

| Boundary | 對到的驗收條件 |
|---|---|
| 6.1 | R2.1–R2.4、R3.1–R3.3、R3.5 |
| 6.2 | R1.1–R1.5、R2.5、R2.6、R3.3、R3.4 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| `specs/rerun-dispatch/`（已合併） | 不是同一個東西，是改它已有的路由，並拿掉它加的 `removeStatusLabel`。舊的那一份不動 | 不用等，它已經在 code 裡 |
| `specs/stopped-label-unchanged/`（#2656，已合併） | 不是同一個東西，只在它的 `StoppedScene` 後面加一顆按鈕 | 不用等，它已經在 code 裡 |
