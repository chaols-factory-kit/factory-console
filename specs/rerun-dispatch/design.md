# 技術設計 — rerun-dispatch

## 1. Overview

分辨站工人失敗那一格（`triageScene` 的 `failed`）加一顆「重新派工」。按下去，控制台撕掉任務身上的 `fac-triage`，落成一個 GitHub 事件。派工下一次排任務時看到這一筆沒有狀態標籤，簽名從 `fac-triage` 變成 `（沒有）`，跟記下的不一樣，就再派一次分辨站。

不改派工的程式，不寫派工的狀態檔，不起工人。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `failed` 情境多「重新派工」 | 「判定不做」（#2269 已有按鈕列） |
| 新路由 `POST /api/tasks/:number/rerun` | 其他站的失敗 |
| 撕掉 `fac-triage` 一個事件 | 改 `.factory/dispatch.py` |
| 拿掉「要你動手」 | 次數上限、冷卻（派工已有） |

## 3. Boundary Commitments

| Boundary | 內容 | 可以獨立完成的理由 |
|---|---|---|
| A. 重新派工的後端 | writer 加撕狀態標籤、新路由、登記寫入權限 | 只加 server 與測試，沒有畫面，CI 照綠 |
| B. 中欄按鈕 | `failed` 的按鈕清單加「重新派工」，接上 A，拿掉「要你動手」 | 用到 A，排後面。按鈕列在 #2273 已合併 |

## 4. Architecture

```mermaid
flowchart LR
  F[failed 情境] --> BR[按鈕列]
  BR -->|重新派工| API[rerun 路由]
  API --> W[撕掉 fac-triage]
  W --> GH[GitHub 事件]
  GH -.下一次排任務.-> D[派工 再派分辨站]
```

| 元素 | 說明 |
|---|---|
| rerun 路由 | 新增。讀最新任務，確認還是分辨站，再撕標籤 |
| 為什麼是撕標籤 | 派工的簽名在這一站只有標籤。換成別的標籤再換回來，要派工剛好在中間排過一次才有用；撕掉是單一事件，簽名一定變。沒有狀態標籤的任務派工本來就交給分辨站（`NO_LABEL`），並先查 `task/<編號>` 有沒有 PR，沒有才派 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/server/events/writer.ts` | 加 `removeStatusLabel` | A |
| `src/server/routes/actions.ts` | 加 `/api/tasks/:number/rerun` | A |
| `src/server/app.ts` | 登記新路由的寫入權限清單 | A |
| `src/server/events/writer.test.ts` | 加測試 | A |
| `src/server/routes/actions.rerun.test.ts` | 新增 | A |
| `src/web/task/stations/TriageButtons.tsx` | `failed` 清單加「重新派工」（主要，在「判定不做」左邊） | B |
| `src/web/task/stations/Triage.tsx` | 失敗那一格拿掉「要你動手」 | B |
| `src/web/icons/index.ts` | 加重新整理圖示 | B |
| `src/web/task/stations.test.tsx`、`src/web/task/stations/TriageButtons.test.tsx` | 跟著改 | B |

## 6. Components & Interfaces

### 6.1 A. rerun 路由（Full Block）

`POST /api/tasks/:number/rerun`，body 帶 `seen`（畫面上的狀態標籤，跟 status 路由同一套過期檢查）。

| 步驟 | 做什麼 | 失敗時 |
|---|---|---|
| 1 | 沒有憑證：不送，回「沒有憑證，按鈕不會送出」 | 同左，與其他路由同一套 |
| 2 | 讀最新任務；已關掉、`seen` 對不上、狀態標籤不是剛好一個 `fac-triage` 就拒絕，訊息寫現在的狀態 | 不動任何東西 |
| 3 | 最新的 `waiting_note.code` 不是 `worker-failed`，或有工人在跑，就拒絕，訊息寫現在的狀態 | 不動任何東西 |
| 4 | 撕掉 `fac-triage`，不貼任何標籤 | 回 GitHub 的失敗原因，不顯示成功 |

| 邊界 | 規則 |
|---|---|
| 只作用在路徑上這一筆 | 不接收其他編號 |
| 只撕標籤 | 內文、留言、別的標籤一個字不動，類型、格、模式標籤都留著 |
| 重複按 | 第二次步驟 2 擋下，因為已經沒有 `fac-triage` |

事件走既有的事件寫入層，控制台不存狀態。

### 6.2 B. 按鈕（Summary Only）

`failed` 的清單從 `[判定不做]` 變成 `[重新派工（主要）, 判定不做]`，沿用 #2273 的按鈕列，一樣大、並排。按下去呼叫 A，成功之後重讀任務；送出期間按鈕停用，失敗顯示原因。

| 畫面欄位 | 從哪來 |
|---|---|
| 按鈕是否出現 | `triageScene` 回 `failed`（既有） |
| 失敗原因文字 | 路由回的 `error`（既有的 `EventResult`） |
| 沒有憑證的提示 | 既有的寫入層憑證檢查 |
| 重新整理圖示 | 新增，`src/web/icons/index.ts` |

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
  路由->>GitHub: 讀最新的任務
  路由->>GitHub: 撕掉 fac-triage
  路由-->>中欄: 成功或失敗
  派工->>GitHub: 下一次排任務，沒有狀態標籤
  派工->>派工: 沒有 PR，派分辨站
  中欄->>GitHub: 輪詢，離開工人失敗那一格
```

| 會被反覆叫的東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| rerun 路由 | 廠主按一次才叫一次 | 讀一次任務、撕一個標籤 |
| 中欄 | 不新增輪詢 | 沿用任務頁既有的輪詢 |

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| server | 成功只撕 `fac-triage`；過期的 `seen`；不是 `fac-triage`；已關掉；不是 `worker-failed`；有工人在跑；沒有憑證；GitHub 失敗不回成功；不碰別的標籤與內文 |
| 元件 | `failed` 有兩顆按鈕、順序與大小；別的情境沒有「重新派工」；沒有「要你動手」；送出中停用；失敗顯示原因 |
| 請求預算 | 在測試裡數：按一次只打一次 rerun 路由與一次重讀，不新增輪詢，超過寫死的上限就紅。跑在 `checks.json` 的 `commands.test` |

預覽沒有權杖，驗不到事件真的送出。證據只錄得到按鈕與「沒有憑證」的畫面，送出靠 server 測試。

## 10. Integration & Migration Notes

A 先，B 等 A。#2269 已關，按鈕列與 `failed` 情境都在 code 裡，不用等。B 合併之前畫面不變。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 再失敗一次 | 撕掉標籤後派工簽名記成 `（沒有）`。這一輪工人又失敗的話，任務身上沒有狀態標籤，中欄會照既有的「不正常」情境畫，而不是工人失敗，也就沒有第二次「重新派工」。要補的話是另一筆任務：讓失敗的分辨站工人把 `fac-triage` 貼回去，或讓中欄認得「沒有標籤、上一輪失敗」。**待廠主看** |
| 有 PR 的任務 | 派工對沒有標籤又有 `task/<編號>` PR 的任務補回 `fac-in-pr`，不派分辨站。分辨站失敗的任務沒有 PR，通常不會碰到 |
| 剛開出來的任務 | 派工對剛開出來幾秒的任務會等一下，失敗的任務早過了，不影響 |
| 派工的規則改了 | 派工改成不再派沒有標籤的任務，這個做法就失效。那時路由會成功、派工卻不動；中欄仍然停在失敗，不會顯示假的成功 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1–R1.4 按鈕出現與否、拿掉「要你動手」 | 6.2 |
| R1.5、R1.6 事件、只作用在這一筆 | 6.1 |
| R1.7 送出後狀態變了 | 6.1 步驟 2、3 |
| R1.8 沒有憑證 | 6.1 步驟 1 |
| R1.9 失敗不顯示成功 | 6.1 步驟 4、6.2 |
| R1.10 不改派工、不寫狀態檔、不起工人 | 4、6.1 |
| R2.1 派工再派 | 4、8 |
| R2.2 離開失敗那一格 | 8 |
| R2.3 派工不再派時照它的理由 | 11（派工既有規則，不新增） |

| 塊 | 對到的驗收條件 |
|---|---|
| 6.1 | R1.5–R1.10、R2.1 |
| 6.2 | R1.1–R1.4、R1.9、R2.2 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2199 media-annotate | 不是，只是改同一組檔案（`writer.ts`、`actions.ts`、`writer.test.ts`）。它加 `commitEvidenceMarks` 與 `step-back` 的 `images`，這一份加 `removeStatusLabel` 與 `rerun` 路由 | 不用等 |
| #2269 triage-middle-states | 不是，只是改同一組檔案（`actions.ts`、`app.ts`、`writer.ts`、`TriageButtons.tsx`）。它加 `start` 路由與按鈕列，這一份加 `rerun` 路由與一顆按鈕 | 不用等，它已經合併 |
