# 設計文件 — done-page

來源任務：#3435。需求在 `requirements.md`，已核准，這一版沒有動它。原稿在 `docs/design/done-page/`，效力是必須遵循。

requirements 裡標「待廠主答」的那一題（開著的時候要不要自己更新），廠主核准了 requirements。照任務上的約定，就是照建議：要更新。Requirement 12 照做。

---

## 1. Overview

已完成頁整頁換掉。現在是脈絡表加時間線欄。換成一列條件、主任務與子任務兩個數字、一張可以點與拖的長條圖、一份依關閉時間排的清單。

資料大多現成：任務、關聯、PR、更新日誌都有既有的讀取。要新增的只有兩樣。一是「關掉時選了不打算做」這一個欄位。二是重讀要帶回「離開期間關掉的任務」。

第二樣是這次最需要注意的地方。`/api/poll` 只回開著的任務，加上「畫面以為還開著、現在不見了」的那幾筆。分頁看不見時又不讀。離開期間開出來、又關掉的任務，回來後不會出現。子任務常常是這樣。那正是廠主要看的情境。

---

## 2. Goals / Non-Goals

**Goals**

- 一組條件與時段管數字、圖、清單三處
- 開著的時候，新關掉的任務自己出現，包括離開期間開了又關的
- 電腦版與手機版是同一個元件，用樣式分版面
- 不新增套件。圖用 SVG 自己畫

**Non-Goals**

照 `requirements.md` 的「不包含」。這份設計另外不做：

- 改關聯的讀法與成本。這一頁照舊讀全部已關任務的關聯
- 改首頁、任務頁、更新日誌頁看到的東西
- 把條件寫進網址
- 改 `specs/task-history/`

---

## 3. Boundary Commitments

切成五個 Boundary。每一個是一筆子任務。

| | Boundary | 一句話 | 深度 |
|---|---|---|---|
| B1 | 完成頁的資料與計算 | `Task` 多一個「不做」欄位；時段、篩選、數字、分段、分組的純函式 | Full Block |
| B2 | 初始資料 | `seed/` 補今天關掉的任務，加一個「重讀時有任務關掉」的預覽情境 | Summary Only |
| B3 | 長條圖 | 一個圖元件：點、拖、鍵盤、觸控 | Summary Only |
| B4 | 換掉頁面 | 新頁面接上路由，舊的脈絡表與時間線拿掉，說明與名詞表跟著改 | Summary Only |
| B5 | 開著自己更新 | 重讀帶回離開期間關掉的任務，並補讀它們的關聯 | Full Block |

依賴：B1、B2 可以並行。B3 等 B1。B4 等 B1、B2、B3。B5 等 B4。

每一個合併之後 CI 都要是綠的。B1 只加選填欄位與沒人呼叫的函式。B2 只加資料。B3 是沒人呼叫的元件。B4 一次換掉。B5 在換好的頁面上加重讀。

---

## 4. Architecture

```mermaid
flowchart LR
  A1[ ] --> A4[ ]
  A2[ ] --> A4
  A3[ ] --> A5[ ]
  A4 --> A5
  A5 --> A6[ ]
  A7[ ] --> A6
```

| 圖上 | 是什麼 | 在哪裡跑 |
|---|---|---|
| A1 | 任務清單：`/api/load`，之後由 `/api/poll` 更新。任務多一個 `wont_do`（B1），重讀多帶關掉的任務（B5） | server → 瀏覽器 |
| A2 | 關聯：`/api/load`、`/api/relations`。既有 | server → 瀏覽器 |
| A3 | 更新日誌：`/api/update-log`。既有 | server → 瀏覽器 |
| A4 | 純函式：任務與關聯變成完成頁用的清單，再依條件算出畫面（B1） | 瀏覽器 |
| A5 | 已完成頁（B4） | 瀏覽器 |
| A6 | 使用者看到的數字、圖、清單 | 瀏覽器 |
| A7 | 長條圖元件（B3） | 瀏覽器 |

全程沒有寫入。前端沒有憑證：資料都由 server 用它自己的憑證讀好。

---

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/model.ts` | 改。`Task` 只加選填的 `wont_do?: true` | B1 |
| `src/server/source/types.ts` | 改。`IssueRef` 只加選填的 `state_reason?: string` | B1 |
| `src/server/source/github.ts` | 改。`toIssueRef` 帶出 `state_reason` | B1 |
| `src/server/routes/read.ts` | 改。`toTask` 算 `wont_do` | B1 |
| `src/web/done/model.ts` | 新。第 6 節 B1 的純函式 | B1 |
| `src/web/done/model.test.ts` | 新 | B1 |
| `docs/tech-spec.md` | 改。資料模型 `Task` 加 `wont_do`（B1）；重讀的 `closed_since`（B5） | B1、B5 |
| `seed/issues/` | 新增合成任務，一筆一檔 | B2 |
| `seed/pulls/` | 新增上面那幾筆的已合併 PR | B2 |
| `seed/update-log/` | 新增至少一筆今天關掉的主任務的更新日誌 | B2 |
| `seed/poll/done-closed.json` | 新。重讀時有任務關掉的變化檔 | B2 |
| `.factory/scenarios/3435-done-refresh.json` | 新。登記上面那個情境 | B2 |
| `scripts/seed-verify.mjs` | 改。加完成頁要的資料檢查（B2）；拿掉舊的六種脈絡形狀（B4） | B2、B4 |
| `src/web/done/DoneChart.tsx` | 新。長條圖 | B3 |
| `src/web/done/DoneChart.module.css` | 新 | B3 |
| `src/web/done/DoneChart.test.tsx` | 新 | B3 |
| `src/web/mobile/swipe.ts` | 改。帶 `data-swipe-off` 的區塊不換頁 | B3 |
| `src/web/done/DonePage.tsx` | 新。標題、條件列、兩個數字、清單 | B4 |
| `src/web/done/DoneList.tsx` | 新。清單的行與日期分組 | B4 |
| `src/web/done/DonePage.module.css` | 新 | B4 |
| `src/web/done/DonePage.test.tsx` | 新 | B4 |
| `src/web/App.tsx` | 改。換成新頁面、手機離開時重設（B4）；重讀接上已完成頁（B5） | B4、B5 |
| `src/web/mobile/MobileDone.tsx` | 改。畫新頁面 | B4 |
| `src/web/history/` | 整個刪掉 | B4 |
| `src/web/time.ts` | 改。`dayOf` 從舊的脈絡表搬過來 | B4 |
| `src/web/time.test.ts` | 改。跟著換匯入 | B4 |
| `src/web/styles.css` | 改。拿掉舊的 `.history-*` | B4 |
| `src/web/mobile/mobile.css` | 改。拿掉舊的 `.history-*` | B4 |
| `src/web/outer/outerTask.test.tsx` | 改。改用新的計算函式 | B4 |
| `src/web/mobile/MobileDone.test.tsx` | 改 | B4 |
| `src/web/mobile/MobileLineDone.test.tsx` | 改 | B4 |
| `src/web/mobile/MobileStatusCards.test.tsx` | 改 | B4 |
| `src/web/poll/mergeSlim.test.tsx` | 改。讀取點清單換掉 `history/threads.ts` | B4 |
| `CONTEXT.md` | 改。只改「這個產品」那一節：拿掉「任務串」，「時間線」那一條說明換成「已完成」 | B4 |
| `src/server/routes/poll.ts` | 改。收 `closed_since` | B5 |
| `src/server/poll/light-read.ts` | 改。讀 `closed_since` 之後關掉的任務 | B5 |
| `src/server/source/cached.ts` | 改。轉接 `listTasksSince` | B5 |
| `src/web/poll/usePoll.ts` | 改。帶 `closed_since` 並記住讀到哪 | B5 |
| `src/web/relations/useRelations.ts` | 改。清單多出編號時補讀 | B5 |
| `src/web/updatelog/useUpdateLogFeed.ts` | 改。可以要求再讀一次 | B5 |

上面沒列到、但因為改動而紅的測試，跟著那一個 Boundary 改。

**不動：** `src/server/guard.ts`、`src/server/events/`、`src/server/relations/`、`src/server/update-log/`、`SPEC.md`、`.factory/contract.json`、`.claude/skills/`。

---

## 6. Components & Interfaces

### B1 完成頁的資料與計算 — Full Block

**「不做」欄位。** `toTask` 對已關的任務設 `wont_do: true`，條件是兩者之一：標籤有 `fac-wont-do`，或 `state_reason` 是 `not_planned`。開著的任務不帶。`duplicate` 不算。初始資料在任務檔寫 `state_reason` 就會帶出來，`seed.ts` 不用改。

**型別（`src/web/done/model.ts`）**

| 型別 | 欄位 |
|---|---|
| `DoneTask` | `number`、`title`（子任務已去掉前綴）、`kind`、`severity`、`closedAt`（毫秒，開著是 `null`）、`wontDo`、`back`、`prs`（已合併的編號）、`root`（最上層主任務的編號，主任務是 `null`） |
| `DoneSource` | 三選一：`loading`；`ok`，帶 `tasks`；`degraded`，帶 `tasks` 與 `reason`（`unreadable` 或 `no-credential`，以及原文） |
| `Query` | `range`（八個時段之一）、`zoom`（起訖或 `null`）、`mode`（`main` 或 `sub`）、`text`、`kind`、`severity`、`backOnly`、`wontOnly` |
| `Bucket` | `from`、`to`、`count`、`wontDo` |
| `DoneView` | `interval`、`counts`（`main`、`sub`）、`rows`（選中那一種，由新到舊）、`buckets`、`allTime`（同條件不限時段的筆數） |

**介面**

| 函式 | 做什麼 |
|---|---|
| `toDoneTasks(tasks, relations, settled)` | 任務與關聯變成 `DoneSource` |
| `intervalOf(range, zoom, now, earliest)` | 算出起訖 |
| `buildView(source, query, now, maxBars)` | 算出 `DoneView` |
| `spanText(from, to)` | 起訖的字。整天只寫日期 |

全部是純函式。`now` 由呼叫端給，不讀時鐘。分日用瀏覽器的本機時間，用年月日組，不用固定的一天毫秒數加減。

**`toDoneTasks` 的規則**

| 情況 | 做什麼 |
|---|---|
| 外迴圈任務 | 用既有的 `listable` 拿掉 |
| 關聯最上層是 `no-credential` | `degraded` |
| `settled` 是假 | `loading` |
| 任何一筆**已關**任務的關聯是 `unreadable` | `degraded`。跟現在的頁一樣 |
| 讀完之後，某一筆已關任務的關聯還在讀 | 那一筆先不算。它是重讀剛帶回來的，關聯到了就進來 |
| 開著的任務關聯讀不到 | 不影響。只是算不進誰的子任務 |
| `root` | 沿 `parent` 往上走到沒有父任務為止。走過的記下來，成環就停在自己 |
| 父任務不在任務清單裡 | 仍算子任務。「屬於」那一行只寫編號 |
| `back` | 沿用現在的算法：有 `line.summary` 讀它，沒有就加總不在固定路上的邊 |
| `degraded` 時 | 每一筆都當主任務，不分兩種 |

**`buildView` 的規則**

| 項目 | 規則 |
|---|---|
| 主任務清單 | `root` 是 `null` 的已關任務 |
| 子任務清單 | `root` 有值的已關任務 |
| 搜尋 | 比對標題與編號，不分大小寫，去掉開頭的 `#`。主任務：自己或任一子任務命中。子任務：自己或它的主任務命中 |
| 類型 | 自己的類型。子任務沒有類型就用主任務的 |
| 等級 | 自己的 |
| 退回過 | `back` 大於 0。主任務加上子任務的次數 |
| 不做 | 只留 `wontDo` |
| 起訖 | 左閉右開。右端是「現在」的時段沒有上限，免得 GitHub 的時鐘快幾秒就漏掉 |
| 數字 | 不算 `wontDo` |
| `rows` 與長條 | 含 `wontDo` |
| 全部時間的左端 | 最早一筆已關任務那一天的 0:00 |

**長條一根多長。** 從 5、10、15、30 分鐘，1、2、3、6、12 小時，1、7 天裡，挑第一個「對齊之後根數不超過上限」的。對齊後常常比「時間除以長度」多一根，所以要用實際根數判。一天以下對齊本機 0:00，7 天從星期一起算。7 天一根仍超過上限，改用 14、21、28 天。以此類推（見第 11 節第 2 題）。

### B2 初始資料 — Summary Only

預覽的「現在」是 `2026-12-04T12:00:00Z`。補的任務關閉時間放在這一天，讓「今天」「3 小時」「8 小時」看到的不一樣。要有：

| 要有的 | 給誰看 |
|---|---|
| 一筆主任務，三筆以上已關子任務，一筆標題很長，子任務各有已合併 PR | 展開、「N 筆子任務」 |
| 上面那一筆在更新日誌裡有一則 | 「更新日誌」連結 |
| 一筆沒有子任務、兩個已合併 PR 的主任務 | 「PR #N」 |
| 一筆帶 `fac-wont-do`，一筆只有 `state_reason` 是 `not_planned` | 「不做」 |
| 一筆退回過 | 「退回 N 次」、「退回過」 |
| 主任務還開著的已關子任務（既有的 #9911 到 #9913 可用） | 「（還在做）」 |

**重讀情境。** `seed/poll/done-closed.json` 做兩件事：把一筆開著的任務關掉；放出一筆原本藏著的任務並關掉它。第二件模擬「離開期間開了又關」。兩筆的 `closed_at` 是 `2026-12-04T11:59:00Z`。沿用既有的 `closed_at` 與 `reveal`，不改預覽專用的程式。

情境登記在 `.factory/scenarios/3435-done-refresh.json`，`tasks` 寫 `"all"`：開 `/?seed-poll-ms=2000&seed-poll-script=ok,change:done-closed#/done`。要到 B5 做完，畫面才會跟著變。

`seed-verify.mjs` 檢查上表各至少一筆。

### B3 長條圖 — Summary Only

`DoneChart` 收 `buckets`、`tone`（主任務或子任務）、`onZoom(from, to)`。畫法照原稿：高 132、筆數刻度、時間標示照間距跳著寫、提示框、拖曳中的範圍。顏色用主題的綠與藍。

| 要注意的 | 怎麼做 |
|---|---|
| 點與拖 | 指標事件。按下記第幾根，放開時的那一段叫 `onZoom`。蓋滿整張圖，或只有一根，不叫 |
| 直著滑 | 圖設 `touch-action: pan-y`。瀏覽器接手捲動時會送 `pointercancel`，收掉選取 |
| 橫著拖不換分頁 | 手機已完成頁在左右滑動的分頁裡。圖的外層帶 `data-swipe-off`，`findScroller` 看到就不換頁 |
| 鍵盤 | 有任務的長條可以停焦點，顯示提示；Enter 或空白鍵等於點它 |
| 寬度 | 量容器寬度，改變時重畫 |

### B4 換掉頁面 — Summary Only

`DonePage` 收 `tasks`、`relations`、`settled`、`now`、`repo`。條件、模式、展開的行、列到第幾筆，都是它自己的 React 狀態。控件用 Mantine，樣式寫在 `*.module.css`。版面照原稿，寬 700 以下換手機版面，長條上限 16 根，其餘 32 根。

**畫面上的每一個欄位從哪來**

| 畫面上的 | 從哪來 | 要新增嗎 |
|---|---|---|
| 「現在」 | `poll.lastOk`，還沒重讀過就是 `Console.now` | 不用 |
| 時段字、起訖字 | `DoneView.interval`、`spanText` | B1 |
| 主任務、子任務筆數 | `DoneView.counts` | B1 |
| 長條與提示框 | `DoneView.buckets` | B1 |
| 日期標題與當天筆數 | `DoneView.rows` 依本機日期分組 | B1 |
| 時分 | `Task.closed_at` | 不用 |
| 編號、標題 | `Task.number`、`Task.title` | 不用 |
| 類型 | `Task.kind_labels`，名稱用 `shared/kind-name.ts` | 不用 |
| 重大、重要標示 | `Task.severity`，用既有的 `SeverityBadge` | 不用 |
| 「不做」 | `Task.wont_do` | **B1 新增** |
| 「退回 N 次」 | `DoneTask.back`，主任務加子任務 | B1 |
| 「N 筆子任務」、展開的行 | `root` 指向它的任務（來自 `Relations.parent`） | 不用 |
| 「PR #N」與連結 | `Task.pulls` 裡 `state` 是 `merged` 的；網址用 `Console.repo` | 不用 |
| 「屬於 #N 標題」「（還在做）」 | `root` 那一筆的 `number`、`title`、`state` | 不用 |
| 「更新日誌」 | `/api/update-log` 的 `items[].issue`，連到 `#/update-log/<編號>` | 不用 |
| 讀不到關聯的那一句與原因 | `DoneSource` 的 `reason` | B1 |
| 讀不到任務 | 電腦版是既有的讀取失敗畫面，手機版是 `MobileDone` 既有的那一句 | 不用 |

**行為**

| 規則 | 做什麼 |
|---|---|
| 換時段 | 清掉 `zoom` |
| 換時段、條件、種類、`zoom` | 清單回到 100 筆 |
| 點有子任務的行 | 連結以外的地方切換展開。前面的箭頭是可以用鍵盤按的控件 |
| 搜尋只命中子任務 | 主任務那一行下面直接列命中的，照原稿 |
| 「更新日誌」不放的情況 | 雜務、不做、更新日誌沒有那一則 |
| 更新日誌讀不到 | 清單照列，寫「讀不到更新日誌」 |
| 讀不到關聯 | 寫「讀不到任務的關聯，分不出主任務與子任務」與原因，只給一個總筆數 |
| 手機離開已完成頁 | 分頁窗格不卸載，所以 `App` 在路由離開 `m-done` 時換掉 `MobileDone` 的 `key`，狀態回到預設 |
| 標題旁的說明 | 區塊名稱改成「已完成」 |

**名詞表。** 拿掉「任務串」那一條，以及「家族」的避免詞裡提到它的那幾個字。「時間線」那一條區塊說明換成：

> #### 已完成
>
> 某一段時間完成了哪些任務。標「不做」的列在清單裡，不算進筆數。

### B5 開著自己更新 — Full Block

**要解決的事。** 見第 1 節。開著的任務照舊由重讀處理。缺的是「畫面沒看過它開著」的那幾筆。

**介面**

| 哪裡 | 改什麼 |
|---|---|
| `GET /api/poll` | 多收 `closed_since`（ISO 時間）。讀不懂就當沒帶 |
| `lightRead` | 多一個選項 `closedSince`。回應的形狀不變，關掉的放進既有的 `gone`，`result` 是 `closed`，任務是精簡版 |
| `createCachedSource` | 轉接 `listTasksSince`，順便記下那幾筆的狀態與 `updated_at` |
| `usePoll` | 多收 `closedSince`（布林）。已完成頁才是真 |

**server 的規則**

| 步驟 | 做什麼 |
|---|---|
| 1 | 起點是 `closed_since` 往前 5 分鐘，容許筆電與 GitHub 的時鐘差 |
| 2 | 有 `listTasksSince` 就用它，沒有（預覽）就讀全部再篩 |
| 3 | 只留 `closed_at` 不早於起點、不在開著清單裡、這一輪還沒讀過的 |
| 4 | 每一筆照「消失的任務」同一套組出來：時間線走暫存、補讀它的 PR |
| 5 | 讀清單或某一筆失敗：`gaps` 加 `gone`，其他照回 |

**畫面的規則**

| 步驟 | 做什麼 |
|---|---|
| 1 | 記一個「讀到哪」，起始是 `Console.now` |
| 2 | 在已完成頁，每一次重讀帶上它 |
| 3 | 回應沒有 `gone` 缺口時，它往後推到這次收到的最晚 `closed_at`。不往回退 |
| 4 | 有缺口就不推，下一次再要 |

**接線。** `App` 讓 `#/done` 與 `#/m/done` 接重讀；`#/done` 進來就先讀一次，不等 10 秒。兩個版本都改用重讀後的任務清單，要讀哪些已關任務的關聯也照它算。頁首因此出現「多久前更新」，跟其他接重讀的頁一樣。

**補讀關聯。** `useClosedRelations` 的 `key` 沒換、編號多了，就讀多出來的。一輪讀完又有沒試過的就再讀一輪。試過而沒成功的走既有的退避，不立刻重試。

**補讀更新日誌。** 已關任務的編號多了，已完成頁叫 `useUpdateLogFeed` 再讀一次。舊的內容留著直到新的回來。

**保留狀態。** 重讀只換 `tasks`，`DonePage` 不重掛。時段、`zoom`、條件、模式、展開的行都留著。右端是「現在」的時段跟著往後走；`zoom` 的起訖不動。

---

## 7. Data Models

沒有新的存放。

| | |
|---|---|
| `Task.wont_do` | 選填，只有 `true`。server 每一次請求重算。只有已關的任務會有 |
| `IssueRef.state_reason` | 選填字串，照 GitHub 給的 |
| `DoneTask`、`DoneView` 等 | 只活在瀏覽器裡 |
| 「讀到哪」 | `usePoll` 記在記憶體，重新整理就從載入時間重來 |

---

## 8. System Flows

### 開著的時候重讀

```mermaid
flowchart LR
  F1[ ] --> F2[ ]
  F2 --> F3[ ]
  F3 --> F4[ ]
  F4 --> F5[ ]
  F5 --> F6[ ]
```

| 圖上 | 發生什麼 |
|---|---|
| F1 | 廠主停在已完成頁。分頁看不見時不讀，回到前景立刻讀一次 |
| F2 | `/api/poll` 帶手上開著的編號與 `closed_since` |
| F3 | server 回開著的任務，加上關掉的 |
| F4 | 合進手上的清單。多出來的已關任務補讀關聯 |
| F5 | `buildView` 重算 |
| F6 | 數字、圖、清單換掉，條件不動 |

### 多久一次，一次多貴

只在已完成頁開著、分頁看得見時發生。

| 讀什麼 | 多久一次 | 一次做多少 |
|---|---|---|
| `/api/poll` 原本的部分 | 每 10 秒 | 跟首頁一樣 |
| 關掉的任務清單 | 每 10 秒 | GitHub 一次清單請求。起點沒變、內容沒變時回 304，不耗額度 |
| 開著任務的關聯 | 每 10 秒 | 跟首頁一樣 |
| 剛關掉任務的時間線與關聯 | 每一筆一次 | 時間線走暫存；關聯四個讀取 |
| 更新日誌 | 有新的已關任務時 | 讀 server 記憶體裡的那一份 |

離開很久回來，第一次重讀要一次讀完這段期間關掉的每一筆。幾十筆時會多花幾秒，之後不再花。

---

## 9. Testing Strategy

| 要驗什麼 | 怎麼驗 | 對到 |
|---|---|---|
| 八個時段的起訖 | `model.test.ts`：固定 `now`，含跨日、昨天 | R2 |
| 兩個數字、不做、清單筆數相等 | 每一種條件組合斷言 `rows` 等於數字加不做 | R3 |
| 長條根數與總和 | 每個時段、上限 32 與 16；超過 224 天一例 | R4.2 到 R4.5 |
| 搜尋與篩選 | 命中子任務、命中主任務、類型繼承、退回過、不做 | R6 |
| 超過 100 筆 | 用假資料造 250 筆，按「再列 100 筆」 | R7.6 到 R7.8 |
| 點、拖、蓋滿、鍵盤 | `DoneChart.test.tsx`：指標與鍵盤事件 | R5 |
| 橫拖不換頁 | `swipe` 的測試：帶 `data-swipe-off` 回 `blocked` | R11.5 |
| 讀取中、讀不到關聯、讀不到更新日誌 | `DonePage.test.tsx` | R10 |
| 離開再回來回到預設 | 電腦版與手機版各一條 | R1.8 |
| 舊東西拿掉 | 斷言沒有時間線、任務串、三顆篩選；區塊說明覆蓋測試 | R13 |
| 離開期間開了又關 | server 測試：用戶端沒帶那一筆的編號，`closed_since` 仍回它 | R12.2 |
| 清單讀失敗不掉任務 | `usePoll` 測試：有缺口時起點不動 | R12.2 |
| 重讀保留條件 | `DonePage` 換一份 `tasks`，斷言時段、展開還在 | R12.3 |
| **請求預算** | 固定清單重讀 6 次：關掉的任務清單讀 6 次，已關任務的關聯多讀 0 次，更新日誌多讀 0 次，時間線多讀 0 次 | 第 8 節 |

超過 100 筆在預覽造不出來：要補上百個初始資料檔。只用測試驗。更新日誌讀不到也只用測試驗。

---

## 10. Integration & Migration Notes

**上線順序**

1. B1 與 B2 先合併，順序不拘。B2 之後舊的已完成頁會多出幾筆。
2. B3。畫面沒有變化。
3. B4。已完成頁換成新的。這時開著不會自己更新，跟現在一樣。
4. B5。開始自己更新。

**回退。** 退 B5，新頁面還在，只是不自己更新。退 B4，舊頁面回來。

**依賴。** 不新增套件。

---

## 11. Open Questions / Risks

這一版沒有要廠主先回答才能做的題。下面兩件是設計時定的，不同意可以退回 design。

| | 事情 | 這一版怎麼定 |
|---|---|---|
| 1 | 只改重讀的間隔，帶不回離開期間開了又關的任務 | 重讀多帶一個「這個時間之後關掉的」。server 與畫面都要改（B5） |
| 2 | 兩條驗收條件在很長的時間會打架：長條最長 7 天（R4.3），又最多 32 根、手機 16 根（R4.4、R4.5）。手機的「全部」超過約 112 天就兩邊顧不到 | 守根數上限，長條改成 14 天、21 天。理由：根數超過時手機上一根細到按不到 |

**風險**

| | 風險 | 怎麼處理 |
|---|---|---|
| 3 | 第一次打開要讀每一筆已關任務的關聯，任務越多越久 | 現在的頁已經如此，這一筆沒有加重。讀過的有磁碟快取。要降是另一筆任務 |
| 4 | 任何一筆已關任務的關聯讀不到，整頁就不分主任務與子任務 | 照現在的做法。重讀成功就回來 |
| 5 | 筆電時鐘比 GitHub 快超過 5 分鐘，載入後很短時間內關掉的任務可能漏掉 | 重新整理就會出現。收到第一筆之後起點改用 GitHub 的時間 |

---

## 12. Requirements Traceability

| 驗收條件 | 對到 | 說明 |
|---|---|---|
| R1.1 到 R1.4 | B4 | 條件列 |
| R1.5 | B1、B4 | 同一份 `DoneView` |
| R1.6、R1.7 | B4 | 預設值 |
| R1.8 | B4 | 卸載；手機換 `key` |
| R2.1、R2.8 | B4 | 時段鈕 |
| R2.2 到 R2.6、R2.9 | B1 | `intervalOf`、`buildView` |
| R2.7 | B4 | 傳 `poll.lastOk` |
| R3.1、R3.2、R3.5 | B4 | 兩個數字 |
| R3.3、R3.4、R3.8、R3.9 | B1 | `toDoneTasks`、`buildView` |
| R3.6、R3.7 | B1 | `wont_do` |
| R4.1、R4.6 到 R4.8 | B3、B4 | 圖與下方那一句 |
| R4.2 到 R4.5 | B1、B4 | 分段在 B1；根數上限由 B4 給 |
| R5.1 到 R5.3、R5.9 到 R5.11 | B3 | 圖的操作 |
| R5.4 到 R5.8 | B1、B4 | `zoom` 狀態與「回到…」 |
| R6.1 到 R6.3、R6.5 到 R6.9 | B1 | 搜尋與篩選 |
| R6.4 | B4 | 命中的子任務列在主任務下 |
| R7.1、R7.2 | B1、B4 | 排序與分組 |
| R7.3 到 R7.8 | B4 | 清單的行與 100 筆 |
| R8.1 到 R8.10 | B4 | 主任務的行。`back`、`prs`、`root` 在 B1 |
| R9.1 到 R9.3 | B4 | 子任務的行 |
| R9.4 | B1 | 沿用 `splitBlockTitle` |
| R10.1 到 R10.5、R10.8 | B4 | 空、讀取中、讀不到 |
| R10.6、R10.7 | B1、B4 | `degraded` |
| R11.1 到 R11.4、R11.7 | B3、B4 | 樣式 |
| R11.5、R11.6 | B3 | `data-swipe-off`、`pan-y` |
| R12.1 到 R12.3 | B5 | 重讀 |
| R13.1 到 R13.5 | B4 | 刪舊元件、改說明與名詞表 |

**反過來看：** B1、B3、B4、B5 都對到驗收條件。B2 不直接對任何一條：它是讓 B4、B5 在預覽錄得到東西的資料。
