# 設計文件 — mobile-stopped-detail

## 1. Overview

手機任務頁停下來的那一站，原本內容之上多一份停下來的說明：字頭、標題、副標、最後的輸出、要你做什麼、重新派工。字、最後的輸出、步驟、按鈕都用電腦版現成的那一套，不另外寫一份。

重新派工放哪已經定了：方案 A，直接放在任務頁。任務留言 2026-12-27，廠主不在，Claude 依授權選的。requirements 裡標「待廠主答」的地方照方案 A 做。

## 2. Goals / Non-Goals

**做：**
- 手機任務頁畫出停下來的說明，四種都畫。
- 手機任務頁能按「重新派工」。
- 電腦版與手機版的字頭改由同一個函式拼。

**不做：**
- 不改 server。路由、事件、拒絕的字都照現在。
- 不改電腦版的畫面與行為。
- 不改初始資料與 `contract.json`。要用的情境都已經有了。
- 展示版的電腦版照程式看會畫出「重新派工」。這一筆不動電腦版，只讓手機版在展示版不畫。

## 3. Boundary Commitments

| 編號 | Boundary | 做完是什麼樣子 | 深度 |
|---|---|---|---|
| B1 | 手機停下來的說明 | 手機上看得到工人為什麼停，也按得了重新派工 | Summary Only |

只切一個。畫面的零件與送出的路都是現成的，新的只有「什麼時候畫」與「怎麼排」。拆成看與按兩筆，會多跑一輪實作、審查、驗證。

## 4. Architecture

```mermaid
flowchart TD
  A[StepContent] --> B[MobileStopped]
  A --> C[原本內容]
  B --> D[stoppedFace]
  E[StoppedScene] --> D
  D --> F[stoppedText]
  B --> G[LastOutput、Todo、RerunButton]
  E --> G
```

| 節點 | 是什麼 |
|---|---|
| `StepContent` | 手機任務頁選著那一站的內容 |
| `MobileStopped` | 新增。手機停下來的說明 |
| `StoppedScene` | 電腦版停下來那一站的中欄。只改字頭從哪裡拿 |
| `stoppedFace` | 新增。兩邊共用的字頭、站名、紅黃線 |
| `stoppedText` | 現有。標題、副標、步驟、最後的輸出 |
| `LastOutput`、`Todo`、`RerunButton` | 現有，電腦版同一個元件 |

## 5. File Structure Plan

| 檔案 | Boundary | 改什麼 |
|---|---|---|
| `src/web/task/stopped/stoppedFace.ts` | B1 | 新增：字頭那一行、站名、紅黃線 |
| `src/web/task/stopped/StoppedScene.tsx` | B1 | 改用 `stoppedFace`，畫面不變 |
| `src/web/mobile/MobileStopped.tsx` | B1 | 新增：停下來的說明 |
| `src/web/mobile/MobileStopped.module.css` | B1 | 新增：折行、「最後的輸出」高 44px |
| `src/web/mobile/MobileStopped.test.tsx` | B1 | 新增 |
| `src/web/mobile/MobileStepper.tsx` | B1 | `StepContent` 在原本內容之上接 `MobileStopped`；檔頭「只讀」的註解改對 |
| `src/web/mobile/MobileTask.tsx` | B1 | 只改檔頭「只讀」的註解 |
| `src/web/mobile/MobileTask.test.tsx` | B1 | 補：什麼時候出現、一開始選哪一站、只多一顆會送出的按鈕 |

## 6. Components & Interfaces

### B1 手機停下來的說明（Summary Only）

`StepContent` 判斷要不要畫；要畫就把 `MobileStopped` 放在那一站原本內容之上。四個條件全部成立才畫：

| 條件 | 擋掉的是 |
|---|---|
| `stoppedKind(task)` 不是 `null` | 不是四種的、還在等派工的、已經關掉的 |
| 選著的步驟就是現在停的站（等你決定的站，沒有就是現在的站） | 別的步驟，含規格底下的四步 |
| 那一站不是分辨站 | 分辨站照現在 |
| 那一站不是由子任務代表 | 主任務的實作、審查、驗證 |

一進頁面選哪一站不用改：`initialStep` 用的就是同一個「現在停的站」。

由上到下：字頭、標題、副標、最後的輸出、要你做什麼、重新派工。樣式沿用 `decide.module.css`，亮色暗色跟電腦版一樣。

手機版比電腦版多三條規則：

| 規則 | 做法 |
|---|---|
| 標籤沒變、停的站不是實作 | 「要你做什麼」第 1 條換成「回電腦看執行紀錄，確認工人有沒有做。」手機上只有實作站看得到執行紀錄 |
| 工人正在跑，或展示版 | 不畫 `RerunButton` |
| 能按的地方 | `RerunButton` 本來就高 44px。「最後的輸出」的開關在手機的 CSS 加高到 44px |

介面：

```ts
stoppedFace(task: Task, kind: StoppedKind, now: string):
  { text: StoppedText; station: string; headLine: string; red: boolean }

MobileStopped(props: { task: Task; kind: StoppedKind; stationKey: StationKey; now: string })
```

畫面上的每一個欄位從哪裡來：

| 欄位 | 來源 |
|---|---|
| 字頭的站名 | `sourceWord(task)`，沒有就用 `StoppedText.head.station` |
| 字頭的哪一種、誰 | `StoppedText.head.kindName`、`head.who` |
| 字頭的幾點貼上、等了多久 | `head.at` 經 `formatTime` 與 `waitedText` |
| 紅線或黃線 | `StoppedKind` |
| 標題、副標 | `StoppedText.title`、`subtitle` |
| 最後的輸出 | `StoppedText.output` |
| 要你做什麼 | `StoppedText.todo`；第 1 步要不要換看 `stationKey` |
| 有沒有工人在跑 | `task.place.state` |
| 按鈕下面的站名 | `stoppedFace` 的 `station` |
| 按鈕的送出中與失敗原因 | `RerunButton` 自己持有，來自 `useSend` |

全部是現有的欄位，沒有新增。

## 7. Data Models

不改。`Task`、`StoppedText`、`EventResult` 都照現在。控制台不存狀態。

## 8. System Flows

```mermaid
flowchart TD
  A[1] --> B[2]
  B --> C{3}
  C -->|過| D[4]
  C -->|不過| E[5]
  D --> F[6]
  E --> F
```

| 編號 | 做什麼 |
|---|---|
| 1 | 廠主按「重新派工」，按鈕停用 |
| 2 | `POST /api/tasks/:number/rerun`，帶畫面上的狀態標籤。跟電腦版同一個請求 |
| 3 | 控制台檢查能不能送 |
| 4 | 貼重新派工的標籤。這是唯一的 GitHub 事件 |
| 5 | 不送事件，回原因 |
| 6 | 成功寫「已重新派工」；失敗在按鈕下面寫原因 |

第 3 步不過的原因，都是路由現有的字：

| 情況 | 畫面寫什麼 |
|---|---|
| 沒有憑證 | 沒有憑證，按鈕不會送出 |
| 任務已經關掉 | 任務 #N 已經關掉 |
| 狀態標籤換了 | 畫面上的狀態已經舊了，請重新整理 |
| 標籤沒換，但已經不是四種之一 | 寫出現在的標籤與等待理由 |
| 有工人在跑 | 這筆任務現在有工人在跑，不能重新派工 |
| 已經按過 | 已經按過，等派工再派 |

**多久做一次、一次多貴：** 畫面開著時，停下來的說明跟著畫面的時鐘重畫，最多每秒一次。每次只掃這一筆任務在記憶體裡的留言，找最新那一則派工留言。0 次請求，0 次讀檔。按一次按鈕打一次 `POST`。

## 9. Testing Strategy

| 測什麼 | 在哪一支 |
|---|---|
| 四種的字頭、標題、副標、步驟，跟電腦版一字不差；紅黃線 | `MobileStopped.test.tsx` |
| 最後的輸出：預設收起、展開、收起、沒有就不畫、當文字放 | `MobileStopped.test.tsx` |
| 標籤沒變：實作站照原字，其他站第 1 步換字 | `MobileStopped.test.tsx` |
| 按鈕：出現、工人在跑不出現、展示版不出現、送出中停用、失敗寫原因、帶的標籤 | `MobileStopped.test.tsx` |
| 請求預算：掛上再讓時鐘走 60 秒，請求 0 次；按一次剛好 1 次 | `MobileStopped.test.tsx` |
| 一開始選停下來的站；別的步驟、分辨站、子任務代表、等派工、已關掉都不畫 | `MobileTask.test.tsx` |
| 手機任務頁除了「重新派工」沒有別的會送出的按鈕 | `MobileTask.test.tsx` |
| 電腦版不變 | 現有的 `StoppedScene.test.tsx`、`RerunButton.test.tsx` 不改而全過 |
| 路由拒絕的各種情況 | 現有的路由測試，路由沒改 |

驗證站用的情境，都在 `preview.scenarios`：

| 情境 | 錄什麼 |
|---|---|
| 「手機任務頁：停下來的原因」 | `#/m/task/9200` 到 `9203`，寬 390，四種各一張 |
| 「stopped-still-waiting」 | `#/m/task/9204`，沒有多出停下來的說明 |
| 「預覽造動作結果」 | 網址加 `seed-action=ok` 與 `seed-action=fail`，按下去的兩種結果 |

預覽驗不到事件真的送出，因為沒有憑證。那一段靠測試加廠主自己用。

## 10. Integration & Migration Notes

只有一筆子任務。沒有資料要搬，沒有初始資料要加。合併就是上線。

## 11. Open Questions / Risks

| 風險 | 影響 |
|---|---|
| 狀態標籤換掉那一種，只寫「畫面上的狀態已經舊了，請重新整理」，沒寫現在是什麼 | Requirement 3 第 8 條只做到這個程度，跟電腦版一樣。手機每 10 秒重讀，畫面會換成現在的狀態。要寫得更清楚是兩邊一起改的另一件事 |
| 手機按完不會馬上重讀這一筆，電腦版會 | 按鈕寫完「已重新派工」會回到原樣。再按一次寫「已經按過，等派工再派」，不會重派兩次 |
| 初始資料的四筆都停在實作站 | 「回電腦看執行紀錄」那一句預覽錄不到，靠測試 |
| 停下來的標題是一個標題元素 | 有目錄的站，目錄會多這一條，跟電腦版一樣 |

沒有要廠主決定的事。

## 12. Requirements Traceability

| 驗收條件 | Boundary | 落在哪裡 |
|---|---|---|
| 1.1 | B1 | 第 6 節的四個條件；`StepContent` |
| 1.2 | B1 | `stoppedText`、`stoppedFace` 兩邊共用 |
| 1.3 | B1 | `stoppedFace` 的 `headLine` |
| 1.4 | B1 | `stoppedFace` 的 `red` |
| 1.5、1.6、1.7 | B1 | `LastOutput` |
| 1.8 | B1 | `initialStep`，不用改，補測試 |
| 1.9 | B1 | 第 6 節的條件 2 |
| 1.10 | B1 | 說明放在原本內容之上，原本內容不動 |
| 1.11 | B1 | 第 6 節的條件 1 |
| 1.12 | B1 | 第 6 節的條件 3 |
| 1.13 | B1 | 第 6 節的條件 4 |
| 2.1 | B1 | `Todo` 吃 `StoppedText.todo` |
| 2.2 | B1 | 手機版規則第 1 條 |
| 3.1、3.3 | B1 | `RerunButton` |
| 3.2 | B1 | 手機版規則第 2 條 |
| 3.4、3.5、3.6 | B1 | `RerunButton`，路由不改 |
| 3.7、3.8 | B1 | 第 8 節的拒絕表 |
| 3.9 | B1 | `RerunButton` 的決定按鈕高 44px |
| 4.1 | B1 | 只多 `RerunButton` 一個會送出的東西 |
| 4.2 | B1 | 電腦版只換字頭的來源，現有測試守著 |
| 4.3 | B1 | 第 8 節：0 次請求 |
| 4.4 | B1 | `MobileStopped.module.css` 的折行 |
| 4.5 | B1 | 沿用 `decide.module.css` 的 Mantine 色階 |
| 4.6 | B1 | 副標與輸出都當文字節點放 |
| 5.1、5.2、5.3 | B1 | 第 9 節的三個情境 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2826 | 不是，只是改同一個檔案。它用 `ArticlePullSource` 包 `MobileTask.tsx`，這一筆只改那一支的檔頭註解 | 不用等 |
