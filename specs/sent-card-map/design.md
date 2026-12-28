# 設計文件 — sent-card-map

## 1. Overview

決定送出之後，每一處看得到那張卡的地方都要變灰。現在只有待決定列表的「親自決定」會變。

改法是一個判斷、三處使用。判斷跟按鈕鎖是同一份紀錄、同一個上限。三處是待決定列表（含現況列）、產線圖、右側視窗。手機版用同一批元件，只有待決定頁另外改。

需求裡待答的兩題，廠主授權 Claude 代選，兩題都選 A：右側視窗與「自動決定」分頁都要變灰。

## 2. Goals / Non-Goals

**做：**

- 待決定列表三個分頁的灰卡，電腦與手機。
- 現況列「待決定」那一格不算已送出的。
- 產線圖與右側視窗的灰卡。
- 灰卡過 120 秒沒有新資料就恢復，跟按鈕同一個時間。
- 同一筆很快又要廠主決定，照新資料畫，不被舊紀錄蓋成灰的。
- 灰卡不能點，鍵盤也選不到。

**不做：**

- 「決定下一筆」那一條，以及下一筆怎麼挑。需求寫明不包含。
- 讓「重新派工」的按鈕（`RerunButton`）留下送出紀錄。那是 #3128 的事。
- 手機分頁列的待決定筆數泡泡、現況列「重大與重要」那一格的「決定」字。需求沒有講到，照現在。
- 手機加「開始」鈕。現在手機沒有這顆鈕，需求沒有要加。
- server。這一筆只改畫面。

## 3. Boundary Commitments

| Boundary | 擁有什麼 | 深度 |
|---|---|---|
| B1 送出判定與待決定列表 | 「這張卡現在算不算已送出」的唯一判斷。待決定列表與現況列照它畫 | Full Block |
| B2 產線圖與右側視窗 | 兩處的灰卡長相與框標題的筆數 | Full Block |

B2 等 B1。

## 4. Architecture

```mermaid
flowchart LR
  A --> B
  B --> C
  C --> D
  C --> E
  C --> F
  G --> C
```

| 代號 | 是什麼 |
|---|---|
| A | 任一顆決定按鈕（`useSend`，`decision: true`） |
| B | 按鈕鎖，只在這個分頁的記憶體裡（`sentDecision.ts`） |
| C | 已送出的卡：按鈕鎖加現在讀到的任務算出來 |
| D | 待決定列表與現況列 |
| E | 產線圖 |
| F | 右側視窗 |
| G | 現在讀到的任務 |

| 原則 | 為什麼 |
|---|---|
| 灰卡看按鈕鎖，不看「下一筆」用的那份送出紀錄 | 那份紀錄在讀到待決定清單時會清掉。晚到的舊資料會讓卡閃回來，也會跟按鈕不一致 |
| 三處吃同一個結果 | 同一筆不會一邊已送出、一邊還在等廠主 |
| 灰卡的條件比按鈕鎖嚴，不比它寬 | 不會出現按鈕可以按、卡片卻點不進去 |
| 只在記憶體 | 不變量 4。重新整理就照 GitHub |

## 5. File Structure Plan

| 檔案 | Boundary | 改什麼 |
|---|---|---|
| `src/web/actions/sentDecision.ts` | B1 | `Signature` 加 `state`。新增 `heldPhase`、`useHeld` |
| `src/web/actions/heldCards.test.tsx` | B1 | 新增。判定與到期重畫的測試 |
| `src/web/actions/sentDecision.test.ts` | B1 | 有比對 `signatureOf` 形狀的地方跟著改 |
| `src/web/state/AutoMark.tsx` | B1 | `isSentCard`、`isClearedCard`、`groupWaiting` 改吃 `HeldCards`。三組都把灰卡排最後 |
| `src/web/standing/WaitingList.tsx` | B1 | 三個分頁都照 `useHeld` 畫灰卡與算筆數 |
| `src/web/standing/cells.ts` | B1 | 待決定那一格不算已送出的 |
| `src/web/standing/StatusRow.tsx` | B1 | 改用 `useHeld` |
| `src/web/mobile/MobileHome.tsx` | B1 | 同 `WaitingList.tsx` |
| `src/web/mobile/MobileStatusCards.tsx` | B1 | 改用 `useHeld` |
| `src/web/standing/WaitingList-sent.test.tsx` | B1 | 補按鈕鎖的準備步驟。「判定不做」那一條改成用按下前的框。補三個分頁的測試 |
| `src/web/mobile/MobileNextDecision.test.tsx` | B1 | 灰卡那一條補按鈕鎖的準備步驟 |
| `src/web/map/PipelineMap.tsx` | B2 | 傳灰卡給 `MapCard`。框標題的「N 筆等你」與框的樣子不算灰卡 |
| `src/web/map/MapCard.tsx` | B2 | 新參數 `sent`，畫灰卡 |
| `src/web/map/StationDrawer.tsx` | B2 | `StationCard` 新參數 `sent`，畫灰卡 |
| `src/web/styles.css` | B2 | `.map-card-sent`、`.station-card-sent` |
| `src/web/map/cardParity.test.tsx` | B2 | 參數表加 `sent` |
| `src/web/map/sentCard.test.tsx` | B2 | 新增 |

## 6. Components & Interfaces

### B1 送出判定與待決定列表（Full Block）

`sentDecision.ts`：

```ts
export interface Signature {
  box: string | null;
  since: string | null;
  state?: string | null;
}

export type HeldCards = ReadonlyMap<number, Phase>;

export function useHeld(tasks: readonly Task[]): HeldCards;
```

一筆任務算已送出，要同時成立：

| 條件 | 說明 |
|---|---|
| 它有一把按鈕鎖 | 送出失敗時鎖就刪掉，卡自然恢復 |
| 框與起始時間跟按下時一樣 | 跟按鈕鎖同一個判斷（現有的 `holds`） |
| 成功沒有超過 120 秒 | 同一個常數 `OK_GIVE_UP_MS`。還沒有結果的不算時間 |
| 進行中、等廠主、排隊這三種狀態跟按下時一樣 | 合併送進佇列之後框與起始時間不變，只有這一項變。讀到了就要畫「合併中」 |

第四項只用在卡片。按鈕鎖照舊只比框與起始時間。

| 邊界情況 | 結果 |
|---|---|
| 同一筆有好幾把鎖，任一把還沒有結果 | `sent` |
| 剩下的都成功了 | `ok` |
| 沒有任何鎖 | 回空的結果，不掃任務 |
| 成功超過 120 秒 | 那一筆不在結果裡。`useHeld` 自己排一次重畫 |
| 晚到的舊資料 | 鎖還在，照樣算已送出，不閃回 |
| 「判定不做」成功後讀到新資料 | 框變成不處理，不算已送出，畫「確認不做，關掉任務」那張卡 |
| 不處理的任務按「關掉」「送回分辨」 | 按下時就在不處理框，算已送出 |

所以舊的「帶 `fac-wont-do` 就不灰」那個例外拿掉。

待決定列表照 `useHeld` 的結果畫：

| 結果 | 列表 |
|---|---|
| `sent` | 灰卡，排在所屬分頁最後面，不算筆數 |
| `ok` | 不畫，不算筆數 |
| 沒有 | 照現在 |

`useHeld` 吃的是畫面手上那一份任務。`MobileHome` 傳它實際列出的那一份（`decisionQueue` 的結果）。

「下一筆」那一條、`reconcile`、下一筆怎麼挑，都不改。

灰卡畫的欄位：

| 欄位 | 從哪裡來 |
|---|---|
| 框 | `task.place.box` |
| 編號 | `task.number` |
| of #N | `subtaskView`（電腦）、`useSubtask`（手機） |
| 標題 | 同上的 `shown` |
| 手機的第一行 | `kindText(resolve(task, specs))`，照現在 |
| 「已送出」 | `useHeld` 的結果 |

### B2 產線圖與右側視窗（Full Block）

`MapCard` 與 `StationCard` 各加一個參數 `sent?: boolean`。`PipelineMap` 與 `StationDrawer` 各自叫一次 `useHeld(tasks)`。產線圖傳真實的 `tasks`，不傳補顯示用的那一份清單。

產線圖的灰卡：

| 項目 | 規則 |
|---|---|
| 外層 | `div`，帶 `aria-disabled` 與 `data-sent`。裡面沒有連結、沒有按鈕，所以鍵盤選不到 |
| 畫什麼 | 狀態圖示、編號、of #N、「已送出」、標題。左邊的等級色條留著 |
| 不畫 | 等待時間、自動標記、第三行、來源、等待中的擋住者、子任務清單、家族按鈕 |
| 位置 | 不動。排序只看任務資料，灰不灰不影響 |
| 樣式 | 跟 `.waiting-card-sent` 同一種灰，`pointer-events: none` |

右側視窗的灰卡：同一套規則。子任務照抽屜的寫法寫「主任務」那一行，是一般的字，不是連結。

框標題：

| 情況 | 寫什麼 |
|---|---|
| 扣掉灰卡還有等廠主的 | 「N 筆等你」，N 不含灰卡 |
| 扣掉之後是 0 | 照現有規則寫「N 筆」，框也不再是等廠主的樣子 |
| 框裡有等待中的任務 | 照現在寫「待派工 ・等待中」 |

右側視窗標題的「N 筆」是框裡全部的筆數，照現在。

欄位：

| 欄位 | 從哪裡來 |
|---|---|
| 狀態圖示 | `cardFacts().state.icon` |
| 編號 | `task.number` |
| of #N | `cardFacts().title.of` |
| 標題 | `cardFacts().title.shown` |
| 主任務（右側視窗） | `cardFacts().parent` |
| 等級色條 | `task.severity.level` |
| 「已送出」 | `useHeld` 的結果 |

## 7. Data Models

沒有新的資料。按鈕鎖照舊，只是按下時多記一個狀態。什麼都不存到瀏覽器或 server。

## 8. System Flows

```mermaid
sequenceDiagram
  participant A
  participant B
  participant C
  participant D
  A->>B: 1
  B->>D: 2
  A->>C: 3
  C->>B: 4
  B->>D: 5
```

| 代號 | 是什麼 |
|---|---|
| A | 決定按鈕 |
| B | 按鈕鎖 |
| C | server |
| D | 三處的卡 |
| 1 | 按下那一刻上鎖，記下框、起始時間、狀態 |
| 2 | 卡變灰 |
| 3 | 送出 |
| 4 | 成功改記時間，失敗刪鎖 |
| 5 | 成功：待決定列表清掉卡，產線圖與右側視窗維持灰。失敗：三處恢復。讀到新資料或過 120 秒：照資料畫 |

成本：

| 問題 | 答案 |
|---|---|
| 多久被叫一次 | 畫面每次重畫算一次。另外每一筆成功的決定到期時重畫一次 |
| 一次做多少事 | 掃一遍本分頁的鎖（通常個位數），再掃一遍記憶體裡的任務。沒有鎖就直接回 |

不打請求，不讀檔。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 |
|---|---|
| 判定的每一種邊界情況 | `heldCards.test.tsx`，第 6 節那張表一列一條 |
| 請求預算 | 同一個檔。假時鐘走 121 秒：請求 0 次，到期只多重畫一次 |
| 三個分頁的灰卡與筆數 | `WaitingList-sent.test.tsx`，電腦與手機 |
| 產線圖與右側視窗 | `sentCard.test.tsx` |
| 「重新派工」 | 用停下來那一列的 `TriageButtons` 送出（它已經會留紀錄），三處都變灰 |
| 讀到新資料後換站、合併中 | 只能用測試。預覽只讀，資料不會變 |

預覽用現有的情境「預覽造動作結果」（`?seed-action=ok`、`fail`、`slow`），不用新增。成功後預覽的資料不變，所以正好拍得到「維持灰的」與「過 120 秒恢復」。

## 10. Integration & Migration Notes

B1 先合併，B2 後合併。B1 合併之後、B2 合併之前，列表已經是新的，產線圖照舊。沒有資料要搬。

## 11. Open Questions / Risks

| # | 事情 | 怎麼處理 |
|---|---|---|
| 1 | 超過 120 秒沒有新資料，灰卡恢復。這跟 Requirement 2 第 2 條、Requirement 3 第 6 條的「讀到新資料之前」不一樣 | 照 #3127 上的決定加的上限。那一則是 Claude 依廠主授權選的 |
| 2 | 手機沒有「開始」鈕 | 手機的待開工用「不做」那一顆。不加新按鈕 |
| 3 | #3128 打算讓「重新派工」送出後，派工接走之前卡不回到列表。這一筆的上限是 120 秒 | 後做的那一筆一起檢查 |
| 4 | 任務頁剛打開、清單還沒讀完就按規格的核准或退回，記不到按下時的框與起始時間，卡不會變灰 | 很窄。按鈕鎖現在也是這樣。不在這一筆改 |
| 5 | 一筆任務有兩個開著的 PR，合併一個之後，另一個還能合併，但卡是灰的，最多 120 秒 | 很少見（那是異常）。待決定列表現在也是這樣。從任務網址照樣進得去 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2、1.3、1.4、1.5、1.6 | B1 |
| 2.1、2.2、2.3、2.4、2.5、2.6 | B1 |
| 3.1、3.2、3.3、3.4、3.5、3.7 | B2（判定用 B1） |
| 3.6、3.8、3.9 | B2（判定用 B1） |
| 3.10 | B1（判定不分哪一種決定）、B2 |
| 3.11 | B1、B2 |
| 4.1 | B2 |
| 5.1、5.2、5.3、5.4、5.5 | B1 |
| 6.1 | B1 |
| 6.2 | B2 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3072 | 不是。它加按鈕鎖與 `useGiveUp`，已經在 code 裡。這一筆讀那份鎖，另外加 `Signature.state`、`heldPhase`、`useHeld` | 不用等 |
| #3086 | 不是，只是改同一個檔案。它加執行紀錄的顏色與列的樣式，這一筆加兩種灰卡的樣式 | 不用等 |
