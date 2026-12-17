# 技術設計 — decide-bottom-bar

## 1. Overview

#1746 已經把任務頁改成三欄：中間欄（`three-col-mid`）、右欄（`InfoRail`）。現況是六站的決定按鈕兩套做法並存：

- 規格、審查、驗證三站：`ActionDock`（審查、驗證）與 `SpecBar`（規格）已固定在中間欄底部，`Ask` 在最上面。
- 分辨、實作、上線三站：`TaskPage.tsx` 的 `Panel` 把 `Now` 夾在內容與 `StationFoot` 之間（`.station-decide`），按鈕、`StepBack`、改判全擠在一起。
- 右欄「其他動作」目前只列哪幾站有動作紀錄，沒有放任何動作。
- 很少用的動作（`StepBack`、改判狀態、改判類型、不處理的「關掉」「送回分辨」）散在 `Now` 與 `ActionDock` 的摺疊裡。

這一筆：三站改用 `ActionDock`，`Now` 不再被任務頁用；`Ask` 六站都放最上面；很少用的動作搬到右欄「其他動作」。按鈕送出的 API 與內容不動。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 六站決定的按鈕一律在中間欄底部（`ActionDock`／`SpecBar`） | 新增任何改 GitHub 狀態的按鈕（驗證站的「退回」設計稿有畫，不做） |
| 六站最上面都有「問你什麼」（`Ask`） | 改合併、核准的流程與 API |
| 很少用的動作搬到右欄「其他動作」 | 手機版（`src/web/mobile/`）一個字不動 |
| 有退回按鈕的站，退回要先填原因 | 改 `送回分辨` 的理由欄是否必填（見第 11 節） |

## 3. Boundary Commitments

| 塊 | 內容 | 深度 |
|---|---|---|
| B1 右欄其他動作 | 右欄「其他動作」放進那幾個動作，`ActionDock` 不再放 | Full Block |
| B2 三站用底部按鈕列 | 分辨、實作、上線改用 `ActionDock` 與 `Ask`，拿掉 `Now` 的用法與 `.station-decide` | Full Block |
| B3 退回要填原因的鎖定測試 | 補測試，鎖住現有「退回先填原因」並檢查沒有漏的退回動作 | Summary Only |

順序：B1 → B2 → B3。B1 先做，所以兩塊之間的那一段，分辨、實作、上線三站的 `Now` 裡還有一份同樣的動作（重複但都能用，送出的事件一樣）。B2 把它拿掉。反過來排的話，B2 拿掉 `Now` 之後那幾個動作會暫時沒有地方放。

## 4. Architecture

```mermaid
flowchart TB
  P[TaskPage Panel] --> A[Ask 問你什麼]
  P --> B[站的內容]
  P --> D[ActionDock 或 SpecBar]
  R[InfoRail] --> O[OtherActions]
  O --> S[StepBack]
  O --> T[TriageOther]
  O --> W[WontDoActions]
  D --> M[決定的按鈕]
```

| 名稱 | 說明 |
|---|---|
| `Panel` | 選中站的面板。waiting 時：`Ask` → 內容 → 按鈕列 |
| `ActionDock` | 底部列，只放決定的按鈕 |
| `OtherActions` | 右欄新元件，放很少用的動作 |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/web/task/OtherActions.tsx` | 新增。右欄的其他動作 | B1 |
| `src/web/task/InfoRail.tsx` | 改。「其他動作」那一區放 `OtherActions`，原本「哪幾站有動作紀錄」的清單留著 | B1 |
| `src/web/actions/Triage.tsx` | 改。`Triage` 加 `part` 參數：`decide`（回答、待決定）與 `other`（改判狀態、改判類型）；不帶就是兩個都畫，行為不變 | B1 |
| `src/web/task/ActionDock.tsx` | 改。拿掉 `StepBack` 與 `dock-more`；分辨框只畫 `part="decide"`；不處理框不再畫 `WontDoActions` | B1 |
| `src/web/task/TaskPage.tsx` | 改。三站改用 `ActionDock` 與 `Ask`，不再 import `Now` | B2 |
| `src/web/styles.css` | 改。拿掉 `.station-decide`，拿掉 `.dock-more` | B1、B2 |
| `src/web/detail/Now.tsx` | 改。拿掉 `Now` 函式；`Sentence`、`SpecState`、`STATE_TEXT` 留著（別的檔案在用） | B2 |
| `src/web/task/OtherActions.test.tsx` | 新增。測試 | B1 |
| `src/web/task/ActionDock.test.tsx` | 新增。測試 | B1 |
| `src/web/task/stations.test.tsx` | 改。測試 | B2、B3 |

## 6. Components & Interfaces

### 6.1 OtherActions（Full Block，B1）

```
OtherActions({ task, onDone? }): ReactNode
```

只在 `task.state === "open"` 時畫，依 `task.place?.box` 決定（跟現在 `Now`／`ActionDock` 判的同一個條件）：

| `box` | 畫什麼 | 來源（既有） |
|---|---|---|
| `待補充`、`待裁決` | 改判狀態、改判類型 | `Triage part="other"`，內部的 `Retriage`（待裁決不畫）、`ChangeKind` |
| `不處理` | 判斷不做的理由、關掉、送回分辨 | `WontDoActions`（整個搬，理由欄與兩個按鈕不拆） |
| 其他 | 無 | |
| 任何有上一個標籤的框 | 退回上一個標籤 | `StepBack`（它自己判 `stepBackOf`，沒有就不畫） |

| 邊界條件 | 行為 |
|---|---|
| 任務已關、異常、狀態標籤不是剛好一個 | 各元件自己判，跟現在一樣，什麼都不畫 |
| 什麼動作都沒有 | 原本那一區的內容不動，不多寫字 |
| 換看別的站 | `OtherActions` 只看 `task`，不看選中的站，所以仍在原處（Requirement 4 第 3 條） |

右欄沒有新的請求：`OtherActions` 只用既有元件，按了才送。按鈕送到哪個 API、帶什麼，由那些元件決定，這一筆不碰（Requirement 5 第 1 條）。

### 6.2 ActionDock（Full Block，B1、B2）

底部列只放決定的按鈕：

| `box` | 畫什麼 | 變動 |
|---|---|---|
| `規格關卡` | 無（`SpecBar` 在規格站內） | 不變 |
| `審查關卡` | `ReviewPanel`（每個開著的 PR 一個）或「沒有開著的 PR」 | 不變 |
| `驗證關卡` | 沒證據：「PR #N：沒有證據，不能合併」；有證據：`Merge` | 不變。Requirement 5 第 3 條 |
| `待補充`、`待裁決` | 來源一行、`Triage part="decide"`（回答、待決定的選項與按鈕） | 拿掉改判兩個 |
| `不處理` | `Sentence` | 拿掉 `WontDoActions` |
| 其他（實作、上線） | `Sentence` | 不變 |

「其他動作」摺疊（`dock-more`）整個拿掉。

### 6.3 Panel（Full Block，B2）

三站（分辨、實作、上線）改成跟另外三站同一個形狀：

```
waiting 時：<Ask> → 站的內容 → <StationFoot> → <ActionDock>
```

`StationFoot`（動作紀錄、標籤紀錄）在 `ActionDock` 上面，所以按鈕列永遠是最底下一個。`waiting` 的判法不改：`station === waitingStation`。看別站、不在等決定時不畫（Requirement 1 第 4、5 條）。

### 6.4 畫面上的每一個欄位從哪裡來

這一筆不新增欄位，也不新增 server 介面。畫的每一項都是既有的：

| 畫的東西 | 從哪裡來 |
|---|---|
| 問你什麼的內容 | `Ask`：`task.place.box`、`task.line.waiting_items[].text`（已有）；沒有就寫「沒有寫明問什麼」 |
| 按鈕列 | 各動作元件，既有 |
| 其他動作 | `task.place.box`、`task.status_labels`、`task.kind_labels`、`task.line.previous_state`（`stepBackOf` 在用），都已在 `Task` 型別上 |

## 7. Data Models

沒有變動。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 廠主
  participant 中間欄
  participant 右欄
  participant API
  廠主->>中間欄: 讀 Ask 與內容
  廠主->>中間欄: 按底部的決定
  中間欄->>API: 跟現在同一個請求
  廠主->>右欄: 偶爾按其他動作
  右欄->>API: 跟現在同一個請求
```

被反覆叫的東西：這一筆沒有新增輪詢、計時器、路由。`ActionDock` 與 `OtherActions` 都只在畫面 render 時用 `task`，不發請求；唯一會發請求的是 `ReviewPanel` 讀 diff（既有，每次進審查站一次）。多久一次 × 一次多貴：不新增，0 次 × 0。

## 9. Testing Strategy

| 層 | 測什麼 | 塊 |
|---|---|---|
| `OtherActions.test.tsx` | 每個 box 畫出哪幾個動作，每個動作按下去送出的路徑與內容跟換位置之前一樣 | B1 |
| `ActionDock.test.tsx` | 不再有 `StepBack`、改判、`WontDoActions`；審查、驗證的「沒有開著的 PR」「沒有證據」文字與 disabled 條件一樣 | B1 |
| `stations.test.tsx` | 分辨、實作、上線：waiting 時最上面有「問你什麼」、最底下有 `data-block="action-dock"`、中間沒有 `.station-decide`；不是 waiting 的站沒有 | B2 |
| 退回 | `SpecBar`：沒按退回看不到原因欄，按了之後空白不能送出；審查：評論空白不能送出 | B3 |
| 請求預算 | 切換六站各 render 一次，除了既有的 diff 讀取，`fetch` 次數不增加；`OtherActions` render 不發請求 | B1、B2 |

請求預算的測試放進 `checks.json` 的 `commands.test` 跑得到的測試檔，超過就紅。

## 10. Integration & Migration Notes

沒有資料或設定的遷移。三塊各自合併後頁面都能用：B1 之後三站的 `Now` 裡有重複的動作（沒壞）；B2 之後重複消失；B3 只有測試。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 「每一個現有的退回動作」指哪些 | 設計把它判成兩個：規格站的「退回」（`SpecBar`）、審查站的「送出評論」。兩個現在都已經要填內容才能送，所以這一筆沒有行為改變，只補測試。「退回上一個標籤」與「送回分辨」不帶原因欄，也不是對一份產出打回重做，這一筆不把它們改成必填（會改按鈕做的事，Requirement 5 第 1 條）。猜錯了：它們要求必填，是另一筆任務 |
| B1、B2 之間的重複動作 | 只在三站、等決定的時候，約一個 PR 的時間。可接受 |
| `Now.tsx` 的 `Now` 拿掉後，別處有沒有 import | B2 動手前用 grep 確認；有的話不拿，只拿掉任務頁的用法 |

## 12. Requirements Traceability

| 驗收條件 | 對到哪一塊 |
|---|---|
| Requirement 1 第 1 條 | 6.2、6.3 |
| Requirement 1 第 2 條 | 6.2（`.action-dock`、`.spec-bar` 的 sticky，不改） |
| Requirement 1 第 3 條 | 6.3（B2） |
| Requirement 1 第 4、5 條 | 6.3（`waiting` 判法不變） |
| Requirement 2 第 1、2 條 | 6.3（`Ask` 六站都放；沒寫明就寫「沒有寫明問什麼」，`Ask` 既有） |
| Requirement 3 第 1、2、3、4 條 | B3，與第 11 節第一列 |
| Requirement 4 第 1 條 | 6.1 |
| Requirement 4 第 2 條 | 6.2 |
| Requirement 4 第 3 條 | 6.1 |
| Requirement 5 第 1、2、3 條 | 6.1、6.2（元件原樣搬，不新增按鈕） |

| 塊 | 對到哪些驗收條件 |
|---|---|
| 6.1 OtherActions | Requirement 4 第 1、3 條，Requirement 5 |
| 6.2 ActionDock | Requirement 1 第 1、2 條，Requirement 4 第 2 條 |
| 6.3 Panel | Requirement 1 第 3、4、5 條，Requirement 2 |
| B3 測試 | Requirement 3 |
