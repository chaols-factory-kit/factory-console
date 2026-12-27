# 設計文件 — mobile-task-history

## 1. Overview

手機多一個網址 `#/m/task/<編號>/history` 與一個任務頁最下面的「完整歷史」入口。歷史資料、路由 `GET /api/tasks/:number/history`、篩選與分組都沿用電腦版歷史頁，手機只換排版，拿掉手機上無法操作的兩樣：「看這一輪」與「複製」。手機答覆頁與區塊說明裡叫廠主回電腦看歷史的字拿掉。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 手機歷史頁，跟電腦版同一份元件 | 改歷史有哪些事件、每一句怎麼寫 |
| 手機任務頁的入口 | 改電腦版任務頁與電腦版歷史頁的畫面 |
| 拿掉「回電腦看歷史」的字 | 手機的動作紀錄與執行紀錄頁 |
| 進手機任務頁讀一次歷史 | 改 server、輪詢、定時重讀 |
| | 手機的關卡頁加入口 |

## 3. Boundary Commitments

| # | Boundary | 範圍 | 等誰 |
|---|---|---|---|
| 1 | 手機歷史頁 | 網址、歷史頁的手機排版、讀取、預覽情境 | 無 |
| 2 | 任務頁入口 | 入口、進任務頁讀一次、拿掉舊字 | 1 |

Boundary 2 等 1：不然入口指到還認不得的網址，而拿掉舊字時手機還沒有歷史可看。

## 4. Architecture

```mermaid
flowchart LR
  R[路由] --> T[手機任務頁]
  S["GET /api/tasks/:number/history"] --> H[useTaskHistory]
  H --> T
  T --> E[入口]
  T --> P[手機歷史頁]
  P --> D[電腦版歷史頁元件]
```

| 部分 | 說明 |
|---|---|
| 路由 | 沿用 `m-task`，多一個 `history: true`。底部分頁列、直接開網址、已關任務的讀法、找不到的畫面都跟任務頁同一套 |
| 讀取 | 掛在 `MobileTask.tsx` 的 `TaskBody`，入口與歷史頁共用一份。兩個畫面之間切換不重讀 |
| 畫面 | `HistoryPage` 與 `HistoryRow` 加一個 `mobile` 開關。篩選、分組、失敗與空狀態不另寫一份 |
| 排版 | 差別只放在樣式表的 `.mobile` 底下，電腦版的規則不動 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/web/route.ts` | 改：認 `#/m/task/<編號>/history` | 1 |
| `src/web/task/stepHref.ts` | 改：加手機歷史頁的網址函式 | 1 |
| `src/web/App.tsx` | 改：把 `history` 傳給 `MobileTask` | 1 |
| `src/web/mobile/MobileHistory.tsx` | 新增：手機歷史頁的外層 | 1 |
| `src/web/mobile/MobileHistory.test.tsx` | 新增 | 1 |
| `src/web/task/history/HistoryPage.tsx` | 改：`mobile` 開關；`useHistoryOf` 可以先不讀 | 1 |
| `src/web/task/history/HistoryRow.tsx` | 改：`mobile` 開關 | 1 |
| `src/web/task/history/Source.tsx` | 改：手機的本機紀錄不放複製 | 1 |
| `src/web/task/history/useTaskHistory.ts` | 改：多一個「現在要不要讀」 | 1 |
| `src/web/task/history/history.module.css` | 改：加 `.mobile` 的規則 | 1 |
| `src/web/task/history/historyRoute.test.ts` | 改：手機網址的解析 | 1 |
| `src/web/mobile/MobileTask.tsx` | 改：歷史頁分支（1）；放入口（2） | 1、2 |
| `.factory/contract.json` | 改：`preview.scenarios` 各加一條 | 1、2 |
| `src/web/mobile/MobileHistoryEntry.tsx` | 新增：入口 | 2 |
| `src/web/mobile/MobileHistoryEntry.module.css` | 新增：入口樣式 | 2 |
| `src/web/mobile/MobileHistoryEntry.test.tsx` | 新增 | 2 |
| `src/web/mobile/MobileTask.test.tsx` | 改：請求預算多一次歷史 | 2 |
| `src/web/mobile/MobileAnswer.tsx` | 改：拿掉那一句 | 2 |
| `src/web/mobile/MobileAnswer.test.tsx` | 改 | 2 |
| `CONTEXT.md` | 改：「手機答覆」區塊說明 | 2 |
| `src/shared/blockHelpParse.test.ts` | 改：同一句 | 2 |

Boundary 2 讓進任務頁多一次請求，別的測試如果數了手機任務頁的請求次數，一起改。

## 6. Components & Interfaces

### 6.1 手機歷史頁（Full Block）

**網址。**

| 網址 | 解析結果 |
|---|---|
| `#/m/task/12/history` | `page: "m-task"`、`number: 12`、`history: true` |
| `#/m/task/abc/history` | `number: null`，畫面寫「找不到 #abc」 |
| `#/m/task/12` | 跟現在一樣，沒有 `history` 欄位 |
| `#/m/task/12/history/3` | 認不得，照現在落到手機首頁 |

`?focus=…` 照現在先拿掉再解析。

**介面。**

| 介面 | 形狀 |
|---|---|
| `mobileHistoryHref(number)` | 回 `#/m/task/<編號>/history` |
| `MobileTaskProps.history` | 選填 boolean |
| `useTaskHistory(number, counts, enabled = true)` | `enabled` 是 false 就不發請求，回讀取中或手上已經讀到的 |
| `useHistoryOf(task, enabled = true)` | 往下傳。電腦版呼叫端不改 |
| `HistoryPage` 的 `mobile` | 選填。往下傳給 `HistoryRow` 與 `Source` |
| `MobileHistory` | 收 `number`、`history`。掛上時把視窗捲回最上面，畫 `HistoryPage`，回去的連結是 `#/m/task/<編號>`、文字「任務」 |

回去的連結沿用 `HistoryPage` 既有的「‹ 回到<名稱>」，所以畫出來是「‹ 回到任務」。

**何時讀。** `TaskBody` 在所有提早回傳之前呼叫 `useHistoryOf(shown, …)`。已關任務的完整版還在讀的時候不讀，免得精簡版與完整版的留言數不同，讀兩次。Boundary 1 的 `enabled` 是「`history` 在，而且完整版不在讀」。Boundary 2 拿掉前半。

**何時畫。** 「找不到」與讀取畫面照現在先擋。之後 `history` 在就畫 `MobileHistory`，不畫任務頁。`TaskBody` 不重掛，回任務頁時選著的那一步還在。完整版讀失敗時照樣畫歷史頁，歷史自己讀。

**`mobile` 開著時的差別。** 只有下面這幾樣，其他照電腦版。

| 項目 | 手機 |
|---|---|
| 列的排版 | 第一行時間、來源、出處、「展開」。第二行一句白話，最多兩行，超過用刪節號。展開的原始紀錄與原始資料在下面各佔整行 |
| 「看這一輪」 | 不畫 |
| 本機紀錄 | 「本機紀錄」標籤與「第 N 行」。不放複製鈕，也不寫「這台機器上沒有這一輪的紀錄」 |
| 標題下那一行 | 編號、筆數、兩個時間各自不換行。文字內容跟電腦版一樣 |

排版用樣式表做，不改列裡元素的順序：列改成可換行的 flex，白話那一段用 `order` 排到第二行。

**寬度與點按。**

| 規則 | 做法 |
|---|---|
| 360 寬沒有橫向捲軸 | 第一行放不下就換行；長字 `overflow-wrap: anywhere` |
| 可以按的高度不低於 44 | 連結與按鈕吃手機外殼既有的規則。「原始資料」的 label 另外給 `min-height: 44px` |
| 時間與編號 | `white-space: nowrap`、`font-variant-numeric: tabular-nums` |
| 篩選鈕 | 整顆換行，`white-space: nowrap` 已有 |
| 亮色與暗色 | 顏色只用既有的 Mantine 變數與既有的色點 |

**欄位從哪來（4.4）。**

| 畫面欄位 | 從哪拿 |
|---|---|
| 任務編號 | 既有 `Task.number` |
| 筆數、時間範圍 | 既有 `HistoryResponse.entries` 的長度與頭尾 `at` |
| 每列的時間、來源、一句白話 | 既有 `HistoryEntry.at`、`source`、`text` |
| 出處與本機行號 | 既有 `HistoryPart.ref` |
| 展開的原始紀錄 | 既有 `HistoryEntry.parts` |
| 失敗 CI 的 log | 既有 `fetchCiFailure(jobId)` |
| 哪個來源讀不到與原因 | 既有 `HistoryResponse.failed` |

沒有要新增的欄位。

**邊界條件。** 讀取中、沒有紀錄、篩完沒有、一個來源讀不到、全部讀不到與重試，全部沿用 `HistoryPage` 現在的分支。別人寫的字照現在當文字節點放。畫面上沒有會改 GitHub 狀態、派工或送出的按鈕：「重試」只重讀。

**預覽情境。** `preview.scenarios` 加一條「手機完整歷史頁」：seed 模式，390 寬與 360 寬開 `#/m/task/2381/history`，亮色與暗色各看一次。`seed/timeline/2381.json` 已經有五種來源、一天很多列、很長的一句，不改初始資料。

### 6.2 任務頁入口（Summary Only）

`MobileHistoryEntry` 放在 `MobileTaskLists` 之後，也就是「決定」後面。整塊是一個連到 `mobileHistoryHref(number)` 的連結：第一行「完整歷史」與右邊的「N 件事」，第二行最近一筆的時間與一句白話（單行刪節號）。讀取中只寫「完整歷史」；0 筆寫「0 件事」與「還沒有紀錄」；讀不到在連結下面寫「讀不到：<原因>」，連結仍可按。`useHistoryOf` 的 `enabled` 改成「完整版不在讀」。手機答覆頁拿掉「歷史與關係，請在電腦版看。」，`CONTEXT.md` 的「手機答覆」區塊說明拿掉「歷史與關係要回電腦看。」。

| 畫面欄位 | 從哪拿 |
|---|---|
| 件數 | 既有 `HistoryResponse.entries.length` |
| 最近一筆的時間與一句 | 既有 `entries[0].at`、`entries[0].text` |
| 讀不到的原因 | 既有 `HistoryState` 的 `reason` |

`preview.scenarios` 加一條「手機任務頁：完整歷史入口」：seed 模式，390 寬與 360 寬開 `#/m/task/2381`，捲到最下面。

## 7. Data Models

沒有新的資料型別。`Route` 的 `m-task` 多一個選填的 `history`。不存任何資料。

## 8. System Flows

```mermaid
sequenceDiagram
  participant P as 手機任務頁
  participant H as useTaskHistory
  participant S as /history
  P->>H: 掛載（完整版讀好之後）
  H->>S: GET，一次
  S-->>H: entries 與 failed
  H-->>P: 入口與歷史頁共用
  Note over H: 這一筆的標籤數、PR 數、留言數變了才重讀
```

| 項目 | 數字 |
|---|---|
| 多久被叫一次 | 進手機任務頁一次。之後只在三個數字任一個變了才再讀。不輪詢，不計時 |
| 一次做多少事 | 跟電腦版任務頁讀一次相同：讀一筆任務與時間線、列輪、每個 PR 的合併佇列、CI 與 commit，走既有快取 |
| 乘起來 | 畫面開著不動的一分鐘：第一次之後 0 次請求 |

## 9. Testing Strategy

| 層 | 測什麼 |
|---|---|
| 路由解析 | 上面四種網址 |
| 手機歷史頁 | 回去的連結；沒有「看這一輪」；本機紀錄沒有複製鈕、有行號；篩選、分組、空狀態、部分與全部讀不到；找不到任務；掛上時捲回最上面 |
| 電腦版沒變 | 既有的 `HistoryPage.test.tsx` 與 `Source.test.tsx` 不改就過 |
| 入口 | 讀取中、0 筆、有資料、讀不到；連到手機歷史頁；位置在「決定」之後 |
| 樣式 | 讀 CSS 檔斷言 `.mobile` 底下的兩行截斷、44 像素、`nowrap` |
| 請求預算 | 手機任務頁掛上，假時鐘走 60 秒，`/history` 剛好 1 次；切到歷史頁再切回來仍是 1 次 |

## 10. Integration & Migration Notes

依序合併 1、2。1 合併後只能打網址進手機歷史頁，任務頁沒有變化，請求次數也不變。2 合併後任務頁出現入口、多一次請求、舊字消失。每一步合併後 CI 都是綠的。

## 11. Open Questions / Risks

| 項目 | 處理 |
|---|---|
| 直接開網址時，單筆讀到的與整座工廠讀到的留言數可能不同 | 會多讀一次歷史。電腦版任務頁是同一個行為，不另外處理 |
| 歷史頁的元件兩邊共用，改手機可能動到電腦 | 差別全部包在 `mobile` 開關與 `.mobile` 底下；電腦版既有測試不改 |
| 進任務頁多一次讀取，GitHub 額度多用一點 | 廠主看過的需求寫明多讀一次（Requirement 6 第 3 條） |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2793 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2806 | 不是，只是改同一個檔案（`src/web/App.tsx`、`.factory/contract.json`） | 不用等 |
| #2826 | 不是，只是改同一個檔案（`src/web/App.tsx`、`src/web/mobile/MobileTask.tsx`、`src/web/mobile/MobileAnswer.tsx`、`.factory/contract.json`） | 不用等 |
| #2887 | 不是，只是改同一個檔案（`src/web/App.tsx`、`.factory/contract.json`） | 不用等 |
| #2918 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2949 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2957 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1 第 1 至 8 條 | 6.2 任務頁入口 |
| R2 第 1、2 條 | 6.1 網址 |
| R2 第 3、5 條 | 6.1 介面、何時畫 |
| R2 第 4、6 條 | 6.1 網址；4 路由 |
| R2 第 7 條 | 6.1 `mobile` 開著時的差別；9 電腦版沒變 |
| R3 第 1、4、5、6、7 條 | 6.1（沿用 `HistoryPage` 與 `HistoryRow`） |
| R3 第 2、3、8、9 條 | 6.1 `mobile` 開著時的差別 |
| R3 第 10 至 13 條 | 6.1 邊界條件 |
| R4 第 1 至 6 條 | 6.1（沿用 `HistoryPage`） |
| R5 第 1、3、4、5、6 條 | 6.1 寬度與點按 |
| R5 第 2 條 | 6.1 寬度與點按；6.2 |
| R6 第 1、2 條 | 6.1 邊界條件；6.2 |
| R6 第 3、4、5 條 | 6.1 何時讀；6.2 |
| R7 第 1、2 條 | 6.2 任務頁入口 |
| R8 第 1 條 | 6.2 預覽情境，Boundary 2 |
| R8 第 2、3 條 | 6.1 預覽情境，Boundary 1 |
