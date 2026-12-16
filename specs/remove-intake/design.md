# 技術設計 — remove-intake

## 1. Overview

控制台把「入口」當第一站，共八站。工廠已拿掉入口站（腳手架 #268），要改成七站，第一站是分辨。

做法是把站的清單縮成七個，沒有狀態標籤的任務改落在分辨，舊的入口輪次（skill 是 `fac-intake`）歸進分辨，舊網址 `/intake` 落在分辨分頁。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `Station` 與 `Box` 型別少「入口」 | 還沒升級的工廠（廠主答 A） |
| 產線圖七框，空帶欄數七 | 改 `CONTEXT.md`、`fac-intake`、`.factory/dispatch.py` |
| 任務頁六個站分頁，分辨放內文與相關任務 | 「新任務」改貼 `fac-triage` |
| 舊 skill 名 `fac-intake` 的紀錄歸分辨 | 改寫 GitHub 上的歷史 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 一、站的清單與歸站（server 與共用型別） | `STATIONS`、`Station`、`Box`、派工表對站、`fac-intake` 舊紀錄歸分辨、沒標籤落分辨、通知、站的一行說明、走過的站起點、留言歸站的預設 |
| 二、產線圖與任務頁（前端） | 版面、`BoxIcon`、任務頁分頁、舊網址、分辨分頁內容、走過的站、`factoryRows` 順序、`StationTabs` 預設 |
| 三、初始資料、檢查腳本與說明文字 | `scripts/seed-verify.mjs` 的站與路、`seed/where-traces/`、新任務與說明文字、名詞對照 |

第二塊讀第一塊改過的型別，所以等第一塊。第三塊的檢查腳本比對第一塊的行為，所以也等第一塊。第二塊與第三塊互不相干，可並行。

## 4. Architecture

站的真相有兩份：`src/shared/model.ts` 的 `STATIONS`（八站，server 與前端共用），以及 `src/shared/task-stations.ts` 的 `STATION_KEYS`（任務頁分頁，七個）。後者本來就有 `intake`，改完兩邊都剛好是七個站，但任務頁分頁不含監控，所以是六個。

**舊 skill 名的處理只放一處。** `src/server/line/table.ts` 新增一個函式，把 skill 名對到站，`fac-intake` 對分辨。動作紀錄（`traces.ts`）、站內時間（`runs.ts`）、本輪紀錄（`where-rounds.ts`）三處原本各自用 `STATION_SKILL` 反查，改成呼叫它。`STATION_SKILL` 本身只剩七站。

## 5. File Structure Plan

| 檔案 | 改什麼 | 塊 |
|---|---|---|
| `src/shared/model.ts` | `STATIONS`、`Station` 聯集拿掉入口；`DecisionStation` 拿掉 `intake` | 一 |
| `src/shared/task-stations.ts` | `STATION_KEYS`、`NAMES` 拿掉 intake；`keyOfSegment("intake")` 回 `triage`；`lastWalked` 起點與 `stationStates` 預設改 `triage` | 一 |
| `src/server/line/table.ts` | `SKILL_STATION` 與 `STATION_SKILL` 拿掉入口；新增 skill 對站的函式，`fac-intake` 對分辨 | 一 |
| `src/server/line/place.ts` | 沒有狀態標籤回 `分辨` | 一 |
| `src/server/line/derive.ts` | 站說明拿掉入口；走過的站與現在的站起點改 `分辨`（沒有狀態標籤時 current 是分辨） | 一 |
| `src/server/line/paths.ts` | 拿掉 `入口>分辨`；`監控>入口` 改 `監控>分辨` | 一 |
| `src/server/line/comments.ts` | 留言歸站預設從 `入口` 改 `分辨` | 一 |
| `src/server/notify/derive.ts` | `ENTRY` 改成分辨框 | 一 |
| `src/server/local/traces.ts`、`runs.ts`、`where-rounds.ts` | 改用新函式 | 一 |
| `src/server/routes/actions.ts` | 註解 | 三 |
| `src/web/map/layout.ts` | `CELLS` 拿掉入口，分辨 `col: 1`，其他各往左一欄，關卡與暫停框的欄跟著往左，空帶欄數七 | 二 |
| `src/web/icons/index.ts` | `BoxIcon` 拿掉入口 | 二 |
| `src/web/task/TaskPage.tsx` | 分辨分頁先放內文與相關任務，再放原本內容；不再 import `Intake` | 二 |
| `src/web/task/stations/Intake.tsx` | 內容併進分辨分頁的元件後刪除 | 二 |
| `src/web/detail/StationTabs.tsx`、`Walked.tsx`、`factoryRows.ts` | 預設與起點改分辨，`ORDER` 拿掉入口 | 二 |
| `src/web/Trial.tsx` | 試跑節點文字 | 二 |
| `scripts/seed-verify.mjs`、`scripts/seed-verify.test.mjs` | 站與路的清單改七站；`fac-intake` 不再要求每站有紀錄 | 三 |
| `seed/where-traces/*.json` | 舊 `fac-intake` 紀錄保留（驗證舊紀錄併進分辨） | 三 |
| `src/web/actions/NewTask.tsx` | 說明文字 | 三 |

各檔案的測試跟著改。

## 6. Components & Interfaces

**一、站的清單與歸站 — Full Block（碰資料推導，且有相容處理）**

| 項目 | 規則 |
|---|---|
| `Station`、`Box` | 七站名加關卡框與停靠框。`入口` 不再是合法值 |
| skill 對站函式 | 輸入 skill 名，輸出 `Station` 或 `null`。`fac-intake` 與 `fac-triage` 都回 `分辨`；其餘照 `STATION_SKILL` 反查；認不得回 `null` |
| 沒有狀態標籤 | `place.ts` 回 `分辨`，狀態「等派工」照原本由 `place` 的其他欄位決定；只有 `ui-branch` 這類非狀態標籤同樣處理 |
| 走過的站 | `deriveLine` 的 `walk` 以 `分辨` 開頭，`visited` 起點是 `分辨` |
| 現在的站 | 沒有狀態標籤時是 `分辨` |
| 留言歸站 | 第一個狀態標籤之前的留言歸 `分辨` |
| 通知 | 沒標籤變有標籤的「從哪裡來」、標籤撕掉的「到哪裡去」都是分辨框 |
| 站的一行說明 | 七站 |
| 回頭線 | `監控>分辨` |

邊界條件：舊的動作紀錄同一輪裡 skill 是 `fac-intake`，併進分辨之後，分辨的輪次是兩者加總，不去重。紀錄裡 `fac.skill` 認不得的照原本略過。

**二、產線圖與任務頁 — Summary Only**

產線圖：`CELLS` 中排七框，分辨 `col: 1`、規格 `col: 2` 到監控 `col: 7`。上排關卡框規格 `col: 2`、審查 `col: 4`、驗證 `col: 5`；下排待補充 `col: 1` 跨 2、待裁決 `col: 3` 跨 2、不處理 `col: 5`、異常 `col: 6` 跨 2，原本相對站的位置不變，所以下排不動。`weightOf` 與 `cardsPerRow` 不依賴欄數，不動。

任務頁分頁：`STATION_KEYS` 六個站（分辨、規格、實作、審查、驗證、上線）。舊網址片段 `intake` 在 `keyOfSegment` 對到 `triage`，不顯示錯誤。分辨分頁：`Intake` 的內容（任務內文與相關任務，欄位來自 `Task` 與 `RelationView`，都已存在）移進分辨分頁，放在 `Triage` 原本內容之前。沒走過任何一站時預設選分辨。

此塊的畫面欄位沒有新欄位，全部來自既有的 `Task`、`RelationView`、`Line`。

**三、初始資料、檢查腳本與說明 — Summary Only**

`scripts/seed-verify.mjs` 的站清單、路清單與框清單改成七站，`fac-intake` 不再是必須有紀錄的站 skill；`seed/` 裡的舊 `fac-intake` 紀錄保留，當成「舊紀錄併進分辨」的樣本。「新任務」與畫面說明文字不提入口。`src/server/glossary/glossary.test.ts` 與名詞對照的「入口 | 不是詞」那一列照舊。

## 7. Data Models

`Line.stations` 由八個 `StationView` 變七個。`PathEdge`、`Comment.station`、`DispatchRecord` 形狀不變，只是站名取值少一個。`tech-spec.md` 的資料模型表裡「八個 `StationView`」改成七個，由第一塊順手改。

## 8. System Flows

一筆沒有狀態標籤的任務：`derive.ts` 看不到標籤事件，`walk` 是 `["分辨"]`，現在的站是 `分辨`，`place.ts` 回 `分辨` 框，產線圖放進分辨框，通知與任務頁預設都是分辨。

舊 skill 的動作紀錄：讀紀錄時走 skill 對站函式，`fac-intake` 變 `分辨`，接著跟分辨站的輪次一起歸站。

本設計沒有新增輪詢、計時器或每次請求都會跑的路由；既有的讀取次數不變，只是站少一個。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 站與框清單只有七站 | 單元測試比對 `STATIONS`、`CELLS` 的框 |
| 沒標籤與只有 `ui-branch` 的任務落分辨 | `place.test.ts`、`derive.test.ts` |
| 通知的來源與去向 | `notify/derive.test.ts` |
| 舊 `fac-intake` 紀錄歸分辨 | `traces`、`runs`、`where-rounds` 各一條，用 `seed/` 的舊紀錄讀 |
| 舊網址落分辨 | `taskRoute.test.tsx`、`TaskPage.test.tsx` |
| 分辨分頁有內文與相關任務 | `TaskPage.test.tsx` |
| 走過的站從分辨出發 | `Walked`、`graph.test.ts` |
| 名詞對照保留「入口不是詞」 | `glossary.test.ts` |
| 檢查腳本 | `npm run seed:verify` |

## 10. Integration & Migration Notes

先第一塊（型別與 server），再第二、三塊。第一塊合併時，前端的 `CELLS` 與 `BoxIcon` 還有入口，型別會報錯，所以第一塊要同時把 `layout.ts` 與 `icons/index.ts` 的入口項目拿掉（最小改動，不動排版欄位），第二塊再調整欄位。這樣每一塊合併後 `tsc` 與測試都是綠的。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 舊紀錄的 skill 名 | 若動作紀錄有第三種舊名，會被略過。目前只有 `fac-intake` |
| 還沒升級的工廠 | 廠主答 A，不支援 |

沒有待決的問題。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1 第 1、2、3、4、5 條 | 塊二（`layout.ts` 的 `CELLS`）；回頭線由塊一的 `paths.ts` |
| R2 第 1、2、3、4 條 | 塊二（`task-stations.ts` 由塊一、`TaskPage.tsx`） |
| R3 第 1、2、3 條 | 塊一（`place.ts`、`derive.ts`） |
| R3 第 4、5 條 | 塊一（`notify/derive.ts`） |
| R4 第 1、3 條 | 塊一（`model.ts`、`derive.ts`、`task-stations.ts`） |
| R4 第 2 條 | 塊一（skill 對站函式、`comments.ts`） |
| R4 第 4 條 | 塊二（`factoryRows.ts`、`Walked.tsx`）與塊三的檢查 |
| R4 第 5 條 | 塊一（`derive.ts` 的說明表） |
| R5 第 1、2、3 條 | 塊三 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1521 | 不是，只是改同一個檔案。#1521 在 `src/shared/model.ts` 加 `WaitingNote` 與 `Task.waiting_note?`，這一筆只從 `Station`、`Box`、`STATIONS`、`DecisionStation` 拿掉入口。在 `scripts/seed-verify.mjs`，#1521 加等待檔的檢查，這一筆改站與路的清單 | 不用等 |
