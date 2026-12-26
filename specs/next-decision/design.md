# 設計文件 — next-decision

## 1. Overview

決定一送出，任務頁按鈕列原地換成「下一筆」那一條，首頁待決定列表的那張卡先變灰。兩邊讀同一份「已送出的決定」，它只活在這個分頁的記憶體裡，做法跟 `src/web/actions/queuedLocal.ts`（合併送進佇列後本機先記下）同一個形狀。控制台不存狀態，動作照舊落成 GitHub 事件，不新增事件種類。

## 2. Goals / Non-Goals

| | |
|---|---|
| 做 | 送出那一刻出現下一筆那一條；挑下一筆的算法；灰卡；失敗恢復；手機版 |
| 不做 | 重新整理或換裝置後還看得到灰的（requirements 不包含）；新增後端介面；改 `SPEC.md` |

## 3. Boundary Commitments

| Boundary | 一句話 | 深度 |
|---|---|---|
| A 下一筆算法 | 純函式：從清單挑下一筆、算還有幾筆 | Full Block |
| B 已送出的決定 | 記憶體裡記每一筆決定的 sent／ok／fail，與何時放手 | Full Block |
| C 任務頁的下一筆那一條 | 接上七種決定動作，按鈕列原地換成那一條 | Full Block |
| D 首頁灰卡 | 待決定列表（電腦）的灰卡與筆數 | Summary Only |
| E 手機版 | 手機任務頁與手機待決定列表接同一份 | Summary Only |
| F 預覽情境 | 驗證站造得出「只剩不處理」「沒有下一筆」 | Summary Only |

## 4. Architecture

```mermaid
flowchart LR
  act[七種決定動作 useSend] --> store[B 已送出的決定]
  store --> bar[C 下一筆那一條]
  store --> list[D 與 E 待決定列表]
  poll[輪詢清單] --> store
  algo[A 下一筆算法] --> bar
  store --> algo
```

| 圖上的 | 說明 |
|---|---|
| 七種決定動作 | 核准、退回、看過了、合併、送出回答、送回分辨、判定不做，全部走 `useSend` |
| B | 模組層級的 Map 加訂閱，`useSyncExternalStore` 讀，不進 React context |
| 輪詢清單 | 現有的 10 秒重讀，不新增請求 |

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/nextDecision.ts` | 新增 | A |
| `src/shared/nextDecision.test.ts` | 新增 | A |
| `src/web/actions/sentDecision.ts` | 新增 | B |
| `src/web/actions/sentDecision.test.ts` | 新增 | B |
| `src/web/actions/common.tsx` | 改：`UseSendMeta` 加 `decision`，`useSend` 呼叫 B | B、C |
| `src/web/task/NextBar.tsx` | 新增 | C |
| `src/web/task/ActionDock.tsx` | 改：按鈕列包進 NextBar 的位置 | C |
| `src/web/task/stations/SpecBar.tsx` | 改：同上 | C |
| `src/web/specs/ApprovalBar.tsx` | 改：同上 | C |
| `src/web/decide/Reviewed.tsx` | 改：meta 加 `decision` | C |
| `src/web/actions/Merge.tsx` | 改：同上 | C |
| `src/web/actions/Triage.tsx` | 改：同上 | C |
| `src/web/actions/WontDo.tsx` | 改：同上 | C |
| `src/web/actions/useReturnSubmit.ts` | 改：同上 | C |
| `src/web/task/stations/TriageButtons.tsx` | 改：同上 | C |
| `src/web/App.tsx` | 改：把每一輪新清單交給 B 判放手 | B |
| `src/web/standing/WaitingList.tsx` | 改：灰卡 | D |
| `src/web/state/AutoMark.tsx` | 改：`groupWaiting` 後把已送出的移到最後 | D |
| `src/web/mobile/MobileHome.tsx` | 改：灰卡 | E |
| `src/web/styles.css` | 改：下一筆那一條與灰卡的樣式 | C、D、E |
| `.factory/contract.json` | 改：登記 `preview.scenarios` | F |

手機任務頁的按鈕列（`MobileVerify.tsx`、`MobileReview.tsx`、`MobileAnswer.tsx`、`MobileStepBack.tsx`）在子任務 5 查明後改，列在那一筆的內文。

## 6. Components & Interfaces

### A 下一筆算法（Full Block）

```
pickNext(queue: Task[], ctx: HandlingCtx, skip: ReadonlySet<number>):
  { next: Task | null; remaining: number }
```

| 規則 | 說明 |
|---|---|
| 輸入 | `queue` 是 `decisionQueue(...)` 的結果，已照 `compareWaiting` 排好 |
| 篩 | 只留 `taskHandling(t, ctx) === "owner"`；去掉帶 `fac-wont-do` 的；去掉編號在 `skip` 裡的 |
| `remaining` | 篩完的筆數，含 `next` 那一筆 |
| 空的 | `{ next: null, remaining: 0 }` |
| 不改 | `handling.ts` 的 `ALWAYS_OWNER` 不動，待決定列表照樣列出不處理的 |

`skip` 由 B 給：所有 sent 與還沒放手的 ok。

### B 已送出的決定（Full Block）

```
type Phase = "sent" | "ok"
interface Sent { task: number; phase: Phase; seenAt: Signature; okAt?: number; barOpen: boolean }
Signature = { box: string | null; since: string | null }   // 按下那一刻該筆的 place
```

| 介面 | 做什麼 |
|---|---|
| `beginDecision(task, sig)` | 按下那一刻。記 `sent`、`barOpen: true` |
| `settleDecision(task, ok)` | 成功改 `ok` 並記 `okAt`；失敗整筆刪掉（卡片恢復，條收掉） |
| `closeBar(task)` | 「留在這裡」。`barOpen: false` |
| `reconcile(tasks, now)` | 每一輪新清單進來時呼叫，刪掉可以放手的 `ok` |
| `useSentDecisions()` | `useSyncExternalStore` 讀，回 Map |

放手的條件（對 `ok`）：新清單裡那一筆不在待決定，或它的 `place` 跟 `seenAt` 不同（那就是 GitHub 資料更新了；同一筆又有東西要決定也是這一條，所以會換成它自己的按鈕）。保底：`okAt` 之後超過 120 秒也放手，免得成功了但狀態沒變的任務永遠被藏。

| 邊界 | 行為 |
|---|---|
| 同一筆在 `sent` 時又按 | 不會發生：`useSend` 的 `lock` 已鎖同一排。B 仍以後者覆蓋 |
| 人離開那一頁 | 不重抓那一筆（`App.tsx` 的 `refreshTask` 只抓目前這頁），所以放手只靠 `reconcile` 與 120 秒保底 |
| 重新整理 | 全部沒了，以 GitHub 為準 |

### C 任務頁的下一筆那一條（Full Block）

`NextBar` 包在每一處按鈕列外面：`<NextBar task>{原本的按鈕列}</NextBar>`。B 裡這一筆有 `barOpen` 就畫那一條，否則畫 children。

| 欄位 | 在畫面這一側從哪裡拿 |
|---|---|
| 「✓ 已送出」「已核准」等結果字 | `useSend` 的 `stateOf()`，既有的 `sent`／`ok` 與 `doneLabel` |
| 下一筆編號、標題 | A 的 `next`，`Task.number`、`Task.title`（`subtaskView` 取顯示用的標題，與待決定卡同一個） |
| 它在哪一站 | `next.place.box`（`Place.box`） |
| 還有 N 筆 | A 的 `remaining` |
| 清單來源 | App 已有的 `pageTasks`，經 `decisionQueue(..., reviewGate)`，不新增請求 |
| 決定下一筆的網址 | `taskStationHref(next.number)`：不帶站名就開現在的站，現在的站就是要決定的那一站 |

| 行為 | 做法 |
|---|---|
| 成功 | 只換結果字，其餘不動；成功後重抓這一筆（`refreshTask`）會讓按鈕列重畫，所以 `barOpen` 放在 B 而不是元件的 state，才留得住 |
| 失敗，人還在 | `settleDecision(false)`，按鈕回來；失敗卡照舊在右上角 |
| 失敗，人已離開 | 不動那一頁；失敗卡照舊，附 `SendFeed` 既有的回去連結 |
| 連按兩下 | 那一條掛上後 500 毫秒內，「決定下一筆」不吃點擊；版面上它放在右側，不在「核准」原來的位置 |
| 沒有下一筆 | 結果字加「都決定完了」，沒有按鈕 |
| 版面 | 位置跟著原本的按鈕列；寬度不夠時按鈕在上、字在下，與手機同一個排法 |

七種動作的 `meta` 加 `decision: true`，`useSend` 看到才呼叫 B。其他送出（新任務、重跑、設定）不加，行為不變。

### D 首頁灰卡（Summary Only）

`WaitingList` 讀 `useSentDecisions()`：有 `sent` 的，在親自決定那一組裡改畫成灰卡（不是連結、`aria-disabled`、標「已送出」），排在那一組最後。有 `ok` 還沒放手的不畫（需求 5.3、5.4：成功就清掉，讀回新資料之前不閃回）。兩種都不算進筆數，上方狀態卡的待決定卡也一樣不算。已帶 `fac-wont-do` 的照原樣畫「確認不做，關掉任務」那張卡，不灰。

### E 手機版（Summary Only）

手機任務頁的各個決定頁（`MobileVerify`、`MobileReview`、`MobileAnswer`、`MobileStepBack`）與 `MobileHome` 接同一份 B、同一個 `NextBar`、同一個灰卡畫法，按鈕在上、字在下。

### F 預覽情境（Summary Only）

見 4.5：驗證站要錄「只剩不處理」「沒有下一筆」，初始資料現在造不出（見第 8 節）。

## 7. Data Models

沒有新的持久資料。B 的 Map 只在記憶體。

## 8. System Flows

```mermaid
sequenceDiagram
  participant U as 廠主
  participant S as useSend
  participant B as 已送出的決定
  participant P as 輪詢
  U->>S: 按核准
  S->>B: beginDecision
  B-->>U: 下一筆那一條，列表灰卡
  S->>B: settleDecision
  P->>B: reconcile，放手
```

| 項目 | 數字 |
|---|---|
| 多久被叫一次 | `reconcile`：每次輪詢回來一次（首頁與任務頁開著約每 10 秒）；其他都是按一下才動 |
| 一次做多少事 | `reconcile`：掃 B 的 Map，通常 0 到 2 筆，每筆在清單裡找一次；A：對已排好的清單掃一遍，不再排序 |
| 新增請求 | 0。下一筆從現有清單算，不打 API |

預覽造情境（4.5）：`seed-action=ok｜fail｜slow` 已存在（`src/server/routes/actions.ts`），能造出「剛按下去」「成功」「失敗」。造不出的是「只剩不處理的親自決定」與「沒有下一筆」：要看 seed 資料現在有幾筆親自決定，不夠就在 F 加新的網址參數登記進 `preview.scenarios`。

## 9. Testing Strategy

| 測什麼 | 怎麼測 |
|---|---|
| A | 單元：只算親自決定；排除 `fac-wont-do`；`skip`；順序同 `compareWaiting`；空的 |
| B | 單元：sent → ok → 放手；失敗刪掉；`place` 變了放手；120 秒保底；同一筆又有東西 |
| C | 元件：七種動作各出現同一條；成功只換結果字；失敗恢復；500 毫秒內連按不跳；沒有下一筆；手機排法 |
| D、E | 元件：灰卡不可點、排最後、筆數不含；失敗恢復；判定不做成功換卡 |
| **請求預算** | 在 `commands.test` 裡：一段時間內連續決定兩筆並跑 10 輪 `reconcile`，數 `fetch` 次數，上限 0（算法不打 API） |

## 10. Integration & Migration Notes

順序：A、B 先（沒有畫面，合併後 CI 照綠）；F 預覽情境在要錄它的子任務之前；C、D 其次；E 最後。#2774 已關，按鈕列已是現在的樣子。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 120 秒保底 | 是 Claude 定的數字，requirements 沒寫。成功了、GitHub 資料很久不更新，才會用到 |
| 其他顯示親自決定筆數的地方 | 導覽的數字標、分頁標題（`pageTitle`）、手機泡泡也算筆數。requirements 只說待決定列表。這一筆**只改列表**；要不要一起改請廠主在核准時說 |
| 手機任務頁各決定頁 | 現在的按鈕列在哪幾支檔案，子任務 5 開工前才查得完 |
| seed 資料 | 還沒查現在有幾筆親自決定 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 到 1.6 | C |
| 2.1 到 2.4 | C |
| 2.5、2.6 | C |
| 3.1 到 3.5、3.7 | A |
| 3.6 | A、B |
| 4.1 到 4.4 | B、C |
| 5.1、5.2、5.6、5.7 | D |
| 5.3 到 5.5 | B、D |
| 6.1 | E |
| （驗證用） | F |

F 沒有驗收條件：它是證據的前置，不是做沒人要的東西。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2670 | 不是，只是改同一個檔案（`src/web/styles.css`、`.factory/contract.json`） | 不用等 |
| #2743 | 不是，只是改同一個檔案（`src/web/styles.css`、`.factory/contract.json`） | 不用等 |
