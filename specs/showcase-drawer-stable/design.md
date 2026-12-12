# 技術設計 — showcase-drawer-stable

## 1. Overview

展示版「站的抽屜」截圖兩次不一樣，原因是產線卡片上的天數標籤（`.mc-age`）跟著前端時鐘走，而時鐘從頁面載入起一秒一秒往前。同一個 commit 連跑兩次，截圖的時間點離載入的時間不同，標籤的字（`N分`／`N時`／`N天`）就可能在邊界上差一格，字寬一變，同一張卡上的編號與標題跟著位移。

修法：展示版不讓時鐘前進（它的資料是快照，本來就不輪詢）；一般預覽的 `.mc-age` 加進容許清單。畫面長相不動。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 展示版抽屜截圖同一個 commit 連跑兩次逐位元相同 | 改抽屜或產線卡片的版面、顏色、文字 |
| 一般預覽的天數標籤納入容許清單，寫明理由 | 其他三張證據（已經相同） |
| | 驗證站的比對方式 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| A. 展示版時鐘凍結 | 展示版的「現在」固定在快照時間，不隨載入後經過的時間前進 |
| B. 容許清單加 `.mc-age` | `.factory/contract.json` 的 `allowance` 加一項，更新 `allowance_why` 與計數測試 |

A、B 互相獨立，各自合併後 CI 都是綠的。

## 4. Architecture

```mermaid
flowchart LR
  info[info.now 快照時間] --> sync[clock.sync]
  sync --> read[clock.read]
  tick[每秒 setInterval] --> read
  read --> now[clockNow]
  now --> card[MapCard .mc-age]
  now --> drawer[StationDrawer .age-badge]
```

| 節點 | 現況 | 改後 |
|---|---|---|
| 每秒 setInterval | `polling` 為真就開 | 展示版不開 |
| clock.sync 與 clock.read | 在第一個 effect 裡各取一次 `performance.now()` | 共用同一個時間值，讀出來剛好等於 `info.now` |

### 查證結果（Requirement 1）

| 項目 | 結論 |
|---|---|
| 是哪一種 | **容許清單漏了**（`.mc-age` 不在清單，只有 `.age-badge` 在）加上**畫面本身不穩**（時鐘在展示版仍然前進）。**不是**初始資料重置不乾淨：`seed/now.txt` 與資料兩次都一樣，其他三張證據逐位元相同 |
| 為什麼只有這張卡變 | 抽屜那張截圖是唯一把「待派工」卡片的天數標籤拍進來、且擋住一半的畫面。差異框 x 789–879、y 208–293 正好是那張卡的標籤、編號、標題。標籤字寬一變，`.mc-age` 是 `flex: none`，標題的截斷位置跟著變，所以編號與標題也有差 |
| 為什麼其他三張不變 | 任務頁與動作紀錄頁沒有 `.mc-age`；產線地圖那張的截圖時間點剛好落在同一個分鐘內 |
| 一般預覽也會 | 會。`useClock` 在 seed 模式也從 `info.now` 起算並隨真實時間前進（`seed-speed` 預設 1），所以 `.mc-age` 同樣會在邊界上差一格 |

**這一段是讀 code 推出來的，不是重現出來的**：寫這份設計的環境拿不到 PR #1039 的證據檔。Boundary A 的第一項工作就是在測試裡重現（把 `performance.now()` 跨過分鐘邊界，斷言標籤字會變），重現不出來就停下來回報，不要照這份設計硬修。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/web/poll/clock.ts` | 第一個 effect 共用一個時間值 | A |
| `src/web/App.tsx` | `useClock` 的 `enabled` 在展示版為假 | A |
| `src/web/poll/useClock.test.tsx` | 新增測試 | A |
| `.factory/contract.json` | `allowance` 加 `.mc-age`，改 `allowance_why` | B |
| `src/server/contract.test.ts` | 項目數與清單斷言跟著改 | B |
| `src/web/poll/contract.test.ts` | 加 `.mc-age` 那一項的斷言 | B |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1018 showcase-snapshot | 不是，只是改同一個檔案 `src/web/App.tsx`。對方加的是展示版旗標與不起輪詢計時器；`SHOWCASE` 旗標已在 code 裡，這一筆只讀它 | 不用等 |
| #1049 showcase-preview | 不是，只是改同一個檔案 `.factory/contract.json`。對方改 `preview.scenarios`，這一筆改 `allowance` | 不用等 |
| #1077 relations-open-only | 不是，只是改同一個檔案 `src/web/App.tsx`。對方加 `useClosedRelations`，這一筆改 `useClock` 的呼叫 | 不用等 |

## 6. Components & Interfaces

### A. 展示版時鐘凍結 —— Full Block

碰時鐘，而且有兩條路可選，所以寫細。

| 項目 | 內容 |
|---|---|
| 介面 | `useClock(serverNow, enabled, speed)` 不變 |
| 呼叫端 | `App.tsx`：`useClock(poll.lastOk, polling && !SHOWCASE, speed)`。`SHOWCASE` 從 `src/web/showcase/flag.ts` 來，與 `usePoll.ts` 同一個旗標 |
| clock.ts | 第一個 effect 取一次 `const at = performance.now()`，`sync` 與 `read` 都用它。`read` 回傳的時間等於 `serverNow`（不再多出幾毫秒） |
| 邊界條件 | `serverNow` 為 null：維持現狀（空字串）。`speed` 變了：重建後照舊重新對齊。非展示版：行為完全不變 |
| 欄位來源（4.4） | 畫面沒有新欄位。`.mc-age` 的字來自 `ageShort(now, place.since)`，`now` 是 `clockNow`，皆為既有 |

選這條路而不是「展示版也遮 `.mc-age`」的原因：展示版的資料是快照，頁面上的「已等多久」本來就該是快照時間算的，而不是看的人載入之後又過了幾分鐘。這也讓標籤的字在展示版固定可預期。

### B. 容許清單加 `.mc-age` —— Summary Only

`.factory/contract.json` 的 `allowance` 加一項：

| 欄位 | 值 |
|---|---|
| `kind` | `selector` |
| `value` | `.mc-age` |
| `why` | 產線卡片上的等待時間（`N分`／`N時`／`N天`）。一般預覽的時鐘從 `seed/now.txt` 起隨真實時間前進，驗證站截圖的時間點不同，同一張卡的字可能差一格；同一個 `.age-badge` 的道理，只是短字版 |

遮的是標籤自己的框，**不遮編號與標題**（Requirement 2 第 3 條）。`allowance_why` 的「八項」改成「九項」並補一句。

## 7. Data Models

沒有資料模型改動。

## 8. System Flows

| 項目 | 數字 |
|---|---|
| 展示版時鐘每秒計時器 | 改後 **0 次**（原本每秒 1 次，每次算一個字串並觸發 `setNow`） |
| 一般預覽 | 不變：每秒 1 次，一次是一個時間字串的加法 |

兩者都不碰網路與檔案。時鐘（畫面上的現在）與資料時間（`poll.lastOk`）分開：本設計只動前者。

## 9. Testing Strategy

| 測試 | 內容 | 驗哪條 |
|---|---|---|
| `useClock.test.tsx` | `enabled` 為假時，過了 90 秒（假計時器）`clockNow` 仍等於 `serverNow` | R2.1 |
| `useClock.test.tsx` | 第一次對齊後讀出的字串就是 `serverNow`（沒有多出毫秒） | R2.1 |
| 展示版重現 | 先寫一個在 `performance.now()` 跨過分鐘邊界時 `.mc-age` 字會變的測試（`enabled` 為真），確認原因；再確認 `enabled` 為假時不變 | R1.1 |
| `contract.test.ts` | `allowance` 有 `.mc-age`，`why` 非空；沒有 `.mc-no` 或 `data-title` 之類遮住編號與標題的項目 | R2.2, R2.3 |
| 既有 `useClock`、`poll` 測試 | 一般預覽行為不變 | R4.1 |

沒有新增輪詢或新請求，不需要請求預算測試。

證據項目（驗證站，不是核取方塊）：展示版同一個 commit 起兩次，抽屜截圖逐位元相同。

## 10. Integration & Migration Notes

A、B 任意順序合併。沒有資料遷移。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 原因是推論 | 見第 4 節。重現失敗就停下來 |
| 一般預覽仍可能位移 | 遮罩只遮標籤框；若標籤字寬變了導致標題截斷位置位移，位移的像素不在遮罩內。這種情況只在邊界發生一次，機率低。若驗證站再撞到，下一步是讓 seed 模式預設也不前進（需要廠主決定，因為會動 seed-speed 的預設行為），這一筆不做 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 指出原因 | 第 4 節「查證結果」 |
| R1.2 為什麼只有那張卡 | 第 4 節「為什麼只有這張卡變」「為什麼其他三張不變」 |
| R2.1 展示版連跑兩次相同 | Boundary A |
| R2.2 容許清單項目寫明理由 | Boundary B |
| R2.3 不遮編號與標題 | Boundary B（只遮 `.mc-age`） |
| R3.1 一般預覽連跑兩次相同 | Boundary B（遮標籤）；殘餘風險見第 11 節 |
| R3.2 一般預覽沒有不穩就不改 | 查證結果：一般預覽也會，所以不適用 |
| R4.1 不改畫面長相 | A、B 都不動版面、顏色、文字 |
| R4.2 不新增動作控制項 | 兩塊都沒有 UI 改動 |
