# 設計文件 — return-bar

## 1. Overview

三站（驗證、審查、規格）的決定按鈕列，改成同一個元件 `ReturnBar`：貼底、上面一條 1px 的線、平常兩顆、按了「退回」或加了標註才展開原因欄。驗證與審查的退回，任務換成 `fac-ready`，不再退到上一個標籤。畫面照 `docs/design/return-bar/`（必須遵循），不重畫。

現況有三份各自寫的退回：`DockStepBack`（驗證、審查）、`SpecBar` 的退回、`StepBack`（右欄「其他動作」）。這次把前兩份收成一個元件，第三份照舊。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | 四個狀態（平常、退回、有標註、清空標註之後）；貼底與線；清空與復原；失敗不收；驗證與審查退到 `fac-ready`；測試鎖住版面；初始資料補一筆長內文 |
| Non-Goals | 手機版排版、待裁決與待補充的按鈕列、右欄「其他動作」的退回（理由見 requirements「不包含」） |

## 3. Boundary Commitments

| Boundary | 一句話 | 可以獨立完成 |
|---|---|---|
| B1 退回去向 | server 與共用函式：驗證、審查的退回換成 `fac-ready` | 是。不碰畫面 |
| B2 ReturnBar 元件 | 四個狀態的按鈕列、標註清空與復原 | 是。用到 B1 的函式，但可以先用舊的退回送出 |
| B3 三站接上與貼底 | 驗證、審查、規格改用 B2；貼底與線的樣式 | 等 B2 |
| B4 手機版去向 | 手機版驗證與審查退回的目標與確認字句 | 等 B1 |
| B5 初始資料與情境 | 一筆長內文的驗證任務，登記進 `contract.json` | 是 |
| B6 測試 | 鎖住三站的平常、退回、貼底與線 | 等 B3、B5 |

## 4. Architecture

```mermaid
flowchart TD
  V[驗證站 Verify] --> RB[ReturnBar]
  R[審查站 Review] --> RB
  S[規格站 SpecBar] --> RB
  RB --> AN[useAnnotationSubmit 標註草稿]
  RB --> ST["/api/tasks/:n/step-back"]
  RB --> SP["/api/specs/:name/return"]
  ST --> RT[returnTarget]
  M[手機版 MobileStepBack] --> ST
```

| 方塊 | 說明 |
|---|---|
| `ReturnBar` | 只管按鈕列的狀態與版面。主要按鈕、送出的動作由三站各自傳進來，它不知道合併、看過了、核准是什麼 |
| 送出 | 驗證與審查走 `step-back`，規格走 `specs/<名稱>/return`。路徑與 body 的形狀不變，只有驗證與審查的 `to` 換成 `fac-ready` |
| 標註 | 照舊用 `useAnnotationSubmit` 讀草稿，新增清空與復原兩個動作 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/shared/return-target.ts` | 新增 | B1 |
| `src/shared/return-target.test.ts` | 新增 | B1 |
| `src/server/routes/actions.ts` | 改 step-back 那一段 | B1 |
| `src/server/routes/actions.test.ts` | 補驗證、審查退到 `fac-ready` 的案例（檔案不在就新增） | B1 |
| `src/web/article-annotate/useAnnotationSubmit.ts` | 加 `clearAll`、`restore` | B2 |
| `src/web/article-annotate/store.ts` | 加 `snapshotDrafts`（讀出一組鍵的草稿，給復原用） | B2 |
| `src/web/task/ReturnBar.tsx` | 新增 | B2 |
| `src/web/task/ReturnBar.module.css` | 新增（新 CSS 一律 module） | B2、B3 |
| `src/web/task/ActionDock.tsx` | `DockStepBack` 與 `VerifyGateActions` 改用 `ReturnBar`；審查關卡那一段同 | B3 |
| `src/web/task/stations/ReviewDecide.tsx` | `ReviewButtons` 改用 `ReturnBar` | B3 |
| `src/web/task/stations/VerifyDecide.tsx` | `VerifyButtons` 改用 `ReturnBar` | B3 |
| `src/web/task/stations/SpecBar.tsx` | 退回那一段改用 `ReturnBar` | B3 |
| `src/web/styles.css` | 拿掉 `.action-dock`、`.spec-bar` 在三站用的那幾條，其餘不動 | B3 |
| `src/web/actions/StepBack.tsx` | 加 `returnTargetOf(task)`；`stepBackOf` 不動 | B1 |
| `src/web/mobile/MobileStepBack.tsx` | 目標與確認字句改用 `returnTargetOf` | B4 |
| `src/web/task/ReturnBar.test.tsx` | 新增 | B6 |
| `src/web/task/ActionDock.test.tsx` | 改到新的按鈕列 | B6 |
| `src/web/task/stations/Spec.stepper.test.tsx` | 改到新的按鈕列 | B6 |
| `src/web/mobile/MobileSpec.test.tsx` | 改到新的按鈕列 | B6 |
| `src/web/mobile/MobileStepBack.test.tsx` | 補退到 `fac-ready`（檔案不在就新增） | B4 |
| `seed/issues.json`、`seed/pulls.json`、`seed/pull-details.json` | 補一筆長內文、帶 `fac-evidence` 的任務與它的 PR | B5 |
| `.factory/contract.json` | 登記一條 `preview.scenarios` | B5 |

## 6. Components & Interfaces

### B1 退回去向 — Full Block

`returnTarget(current, previous)` 放 `src/shared/return-target.ts`，server 與前端共用，跟 `decisionTarget` 同一個做法。

| | |
|---|---|
| 輸入 | `current`：任務現在唯一的狀態標籤；`previous`：`line.previous_state` |
| 輸出 | `current` 是 `fac-review-clean`、`fac-review-flagged`、`fac-evidence` 就回 `fac-ready`；其他回 `previous` |

server 的 `step-back` 路由改兩處：

1. 目標由 `returnTarget(current, previous)` 算，請求帶的 `to` 只拿來比對。
2. 比對放寬成兩種都收：`to` 等於算出的目標（新的退回），或 `to` 等於 `previous`（右欄「其他動作」照舊退到上一個標籤）。兩個都不是回 `STALE`。

| 邊界條件 | 怎麼辦 |
|---|---|
| `previous` 是 `null` 而 `current` 是三個之一 | 退回到 `fac-ready` 還是可以。要拿掉原本「沒有上一個狀態標籤」那一行對這三種的擋 |
| 來源任務的標籤不是剛好一個 | 照舊拒絕 |
| 帶標示圖 | 順序不變：驗證、commit 圖、留言、換標籤 |

前端 `returnTargetOf(task)` 回 `{ from, to }`：`to` 用 `returnTarget`。沒有狀態標籤或任務異常就回 `null`。`stepBackOf` 不改，右欄照舊用它。

### B2 ReturnBar — Full Block

介面：

| 屬性 | 型別 | 說明 |
|---|---|---|
| `primary` | `ReactNode \| null` | 主要按鈕。驗證傳合併、審查傳看過了、規格傳核准。`null`（例如看過了已經貼過）就平常只有「退回」一顆 |
| `scope`、`docs` | 標註範圍與文件 | 傳給 `useAnnotationSubmit`，三站各自給 |
| `hint` | `string` | 說明那一行的字：回實作站或回規格站 |
| `onSubmit(body)` | `(reason: string) => Promise<EventResult>` | 送出。失敗回 `ok: false`，元件不收 |
| `returnLabel` | `string` | 送出成功之後的字，例如「已退回」 |

狀態：

| 狀態 | 值 | 變化 |
|---|---|---|
| `returning` | boolean | 按「退回」成立；加第一個標註成立（`count` 從 0 變成大於 0）；按「取消」、按「清空標註」、成功送出才不成立 |
| `autoed` | boolean | 這一次是標註自動切過來的。游標不跳；原因欄一行高 |
| `grown` | boolean | 原因欄被點進去過。成立之後不縮回 |
| `reason` | string | 原因。取消與清空標註都不清 |
| `cleared` | `{ n: number; snapshot } \| null` | 剛清空的那一組。再加標註、按別的按鈕、成功送出都設回 `null` |

畫面（欄位從哪裡來）：

| 畫的東西 | 從哪裡拿 |
|---|---|
| 標註數 N | `useAnnotationSubmit(...).count`，已有 |
| 「送出退回」能不能按 | `reason.trim() !== "" \|\| count > 0`，加 `ann.state(...).disabled`（標註還沒寫完不能送），已有 |
| 失敗原因 | `onSubmit` 回的 `EventResult.error`，已有 |
| 「已清空 N 個標註」 | `cleared.n`，新增的元件狀態 |
| 原因欄高度 | `grown` 為真用多行，否則一行；用 Mantine `Textarea` 的 `minRows` |

四個畫面的對照：

| 畫面 | 條件 | 有什麼 |
|---|---|---|
| 平常 | `!returning` | `primary`、「退回」；若 `cleared` 不是 `null`，下面一行「已清空 N 個標註」與「復原」 |
| 退回，沒標註 | `returning && count === 0` | 原因欄（游標進去）、`hint`、「送出退回」、「取消」 |
| 有標註 | `returning && count > 0` | 原因欄、「送出退回（帶 N 個標註）」、「清空標註」；`hint` 要 `grown` 才出現；沒有「取消」 |
| 一個一個刪到沒有 | `count` 變 0 | `reason` 空：回平常。`reason` 有字：留在退回，「清空標註」換成「取消」 |

標註的清空與復原：

| 動作 | 做法 |
|---|---|
| 清空標註 | `ann.clearAll()` 回傳 snapshot（每個文件鍵的草稿清單），再清掉；`cleared` 記 `{ n, snapshot }`；`returning` 設 `false` |
| 復原 | `ann.restore(snapshot)` 把每個鍵寫回；`returning` 設 `true`；`cleared` 設 `null` |

`clearAll` 與 `restore` 只動 `store.ts` 的 `writeDraft`，不碰網路，不碰憑證。

自動切換靠一個 effect：看到 `count` 從 0 變成大於 0 且 `!returning`，設 `returning` 與 `autoed`。它不呼叫 `onSubmit`。

送出失敗：`onSubmit` 回 `ok: false` 時什麼狀態都不改，失敗原因放在按鈕下面（`role="alert"`），「送出退回」可以再按。

貼底與線（版面，樣式在 `ReturnBar.module.css`）：

| 項目 | 做法 |
|---|---|
| 貼底 | `position: sticky; bottom: 0`，不透明的底色（`--mantine-color-body`），不透出內文 |
| 線 | 上面 `border-top: 1px solid var(--mantine-color-default-border)`；左右用負外距抵銷中欄框的內距，跟 `.spec-bar` 現在的做法同一個，再用 padding 補回左緣 |
| 捲到底 | 按鈕列是 sticky，在內文後面（不是 fixed），內文最後一句本來就在它上面，不用額外留白 |
| 按鈕大小 | 繼續用 `ActionButton` 的 `decide`：高 44px、寬至少 9em、間距 8px。「取消」「清空標註」「復原」用 Mantine `Button variant="subtle"`，寬度照字 |

### B3 三站接上 — Summary Only

驗證站、審查站、規格站各自把主要按鈕與標註範圍傳給 `ReturnBar`，拿掉自己原本的原因欄與退回按鈕。三個站的主要按鈕元件（`Merge`、`Reviewed`、核准）不改；`ReturnBar` 只是把它們放進同一排。規格頁按「退回」後「核准」收起來，是 `ReturnBar` 在退回模式不畫 `primary` 的結果，不用規格頁自己處理。

驗證站與審查站的 `Merge`、`Reviewed` 各自帶一段說明字（`.merge-annotated`、`.decide-scope`）。這些字照舊，放在按鈕列上面一行，不放進貼底的那一排。

### B4 手機版去向 — Summary Only

`MobileStepBack` 的目標改用 `returnTargetOf`，確認字句「會把這一筆從 X 退回 Y」的 Y 變成 `fac-ready`。排版不動。手機版規格頁共用 `SpecBar`，所以也拿到新的按鈕列（見第 11 節）。

### B5 初始資料與情境 — Summary Only

加一筆帶 `fac-evidence` 的任務，內文與風險說明長到按鈕列貼底時會蓋住後面的字。要有 PR、證據，讓驗證站「合併 PR #N」出得來。`contract.json` 登記一條 `preview.scenarios`，`how` 寫開哪個網址、捲到哪裡。

### B6 測試 — Full Block

| 測試 | 鎖什麼 | 對到 |
|---|---|---|
| `ReturnBar.test.tsx` 平常 | 兩顆，沒有原因欄、送出退回、取消 | R1 |
| 按了退回 | 有原因欄、沒有主要按鈕、沒字沒標註時送出退回是停用 | R2 |
| 標註 | 加標註自動切；送出字樣有 N；沒有取消、有清空標註；刪光回平常或留下 | R3 |
| 清空與復原 | 清空回平常、字留著；復原回來；再加標註那一行消失 | R4 |
| 失敗 | 原因欄不收、字還在、可以再按 | R6 |
| 貼底與線（三站各一） | 元件的 `data-block` 在 DOM 上，`position: sticky`，上面 1px 的線 | R5 |

jsdom 不排版，貼底與線**讀的是樣式**：用 CSS module 的檔案內容測，或讀元件上的 `data-*`（例如 `data-sticky="bottom"`、`data-rule="1px"`）。**不要靠 class 名稱**（技術規格要求用 `role` 或 `data-*`）。

## 7. Data Models

不新增資料模型。標註草稿的形狀不變（`StoredAnnotation`），復原的 snapshot 是 `Record<string, StoredAnnotation[]>`（鍵是文件的草稿鍵），只活在元件的記憶體裡，不寫進任何地方。

## 8. System Flows

```mermaid
sequenceDiagram
  participant 廠主
  participant RB as ReturnBar
  participant API as step-back
  participant GH as GitHub
  廠主->>RB: 按退回，寫原因，按送出退回
  RB->>API: from、to=fac-ready、body
  API->>API: returnTarget 比對
  API->>GH: 留言
  API->>GH: 換標籤成 fac-ready
  API-->>RB: 成功或失敗
```

| 路徑 | 說明 |
|---|---|
| 成功 | 清草稿，畫面重讀 |
| 失敗 | 不清草稿，不收原因欄，失敗原因在按鈕下面 |

不新增輪詢、計時器或新的每次請求都跑的路由，第 4.6 條不適用。

## 9. Testing Strategy

見 B6。另外：

| 層 | 測什麼 |
|---|---|
| `return-target.test.ts` | 三個審查與證據標籤回 `fac-ready`，其他回 `previous` |
| server 路由測試 | 驗證、審查的退回換成 `fac-ready`；`to` 是上一個標籤（右欄的舊請求）也收；`to` 兩個都不是回 `STALE`；規格的退回不經過這一條 |
| 手機版 | 確認字句寫 `fac-ready` |
| 全站守門 | `noDefaultControls.test.ts`：新元件用 Mantine。`help/coverage.test.ts`：區塊說明（見第 11 節） |

## 10. Integration & Migration Notes

| 順序 | 說明 |
|---|---|
| 1 | B1（去向）與 B5（初始資料）可以先做，互不相依 |
| 2 | B2（元件）。舊的三份退回這時還在 |
| 3 | B3（三站接上）。這一步拿掉舊的三份 |
| 4 | B4（手機版）等 B1 |
| 5 | B6（測試）最後，因為它鎖的是接好之後的畫面 |

每一步合併之後 CI 都是綠的：B1 讓舊的 `DockStepBack` 送 `to: previous` 照舊收；B2 先加、不接。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 手機版規格頁共用 `SpecBar` | `MobileSpec.tsx` 也用它，所以手機版規格頁會拿到新的按鈕列。排版沒設計過。做法：`mobile.css` 的 `.m-shell .spec-bar` 那條先留著，實作站在 390 寬下確認不超出（設計稿的 `-390.png` 只證明驗證站不超出）。有超出就回報，不自己改手機版設計 |
| 「看過了」不一定在 | `needsReviewed` 為假時審查頁沒有主要按鈕。這時平常那一排只有「退回」。設計稿沒畫這一種，沿用現況：只有「退回」一顆 |
| 區塊說明 | `help/coverage.test.ts` 管區塊的說明。`spec-bar` 已經有「核准列」說明；新元件要不要另開一條，實作站看測試怎麼紅就怎麼補 |
| `fac-ready` 之後派工 | 派工看到 `fac-ready` 就派實作站，這一點是派工那一側的既有行為，不在這份規格的範圍 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`，這一筆加一條情境 | 不用等 |
| #2598 seed-one-file-each | 不是同一個值，但它把 `seed/issues.json`、`seed/pulls.json`、`seed/pull-details.json` 拆成一筆一檔再刪掉舊檔。這一筆往舊檔加的資料會被它刪掉 | B5 等 #2598 做完，資料寫到它搬完之後的位置（`seed/issues/<編號>.json` 那一種），不往舊檔加。開子任務時 B5 `--blocked-by` #2598 |
| #2661 rerun-all-stations | 不是，只是改同一個檔案 `src/server/routes/actions.ts`。它改 `rerun` 路由，這一筆改 `step-back` 路由 | 不用等 |
| #2670 article-lightbox | 不是，只是改同一個檔案 `src/web/styles.css`、`.factory/contract.json` | 不用等 |
| #2737 task-run-log-2 | 不是，只是改同一個檔案 `src/web/styles.css`、`.factory/contract.json` | 不用等 |
| #2742 triage-tags | 不是，只是改同一個檔案 `src/web/styles.css`、`.factory/contract.json` | 不用等 |

B5 的檔案清單照 #2598 搬完之後的位置寫：實作站開工時，資料已經在 `seed/issues/`、`seed/pulls/`、`seed/pull-details/` 之類的目錄（以 #2598 的規格為準），表裡第 5 節那一列是搬之前的位置，只用來標出這一筆要加資料。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| R1.1–1.5 平常的按鈕列 | B2、B3 |
| R2.1–2.8 按了「退回」 | B2、B3 |
| R3.1–3.10 標註自動切到退回 | B2 |
| R4.1–4.6 清空與復原 | B2 |
| R5.1–5.5 貼底與線 | B2、B3 |
| R6.1–6.3 送出失敗 | B2 |
| R7.1–7.3、7.6、7.7 退到哪（桌面、規格、右欄） | B1 |
| R7.4–7.5 手機版 | B4 |
| R8.1–8.4 測試 | B6 |
| R8.5 初始資料 | B5 |

| Boundary | 對到的驗收條件 |
|---|---|
| B1 | R7 |
| B2 | R1–R4、R5、R6 |
| B3 | R1、R2、R5 |
| B4 | R7.4、R7.5 |
| B5 | R8.5 |
| B6 | R8 |
