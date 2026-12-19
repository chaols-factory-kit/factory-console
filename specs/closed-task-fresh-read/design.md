# 技術設計 — closed-task-fresh-read

## 1. Overview

改 `specs/github-read-cache/` 的快取規則。三件事：

1. 打開關掉的任務頁時，那一筆的時間線與關係問 GitHub，不用快取；讀成功就換掉快取。
2. 一次讀很多筆時照舊用快取，但那一筆的 `updated_at` 晚於快取讀的時間就重讀。
3. 拿掉「更新」按鈕與 `POST /api/tasks/:number/refresh`。`Task.cached_at` 的意思改成「這一次讀 GitHub 失敗，這是退回的舊資料」，只有那時畫面才寫「GitHub 讀不到，這是 N 分鐘前的資料」。

## 2. Goals / Non-Goals

| | |
|---|---|
| Goals | Requirement 1 到 5 |
| Non-Goals | 見 requirements 的「不包含」。另外不動：磁碟快取的格式、PR 與規格檔的快取、開著的任務的讀法、`/api/tasks/:number` 與 `loadTask`（它們不是任務頁打開時走的那一條） |

## 3. Boundary Commitments

| Boundary | 內容 | 依賴 |
|---|---|---|
| A 讀取層 | `ReadSource` 的 `getTimeline`／`getRelations` 多一個選填的第二個參數；快取層實作「讀線上、失敗退回快取」與「`updated_at` 晚於讀取時間就重讀」；拿掉 `refreshTask`、`cachedAt` | 無 |
| B 路由 | 任務頁讀取 `/api/tasks/:number/load` 用線上讀並帶出舊資料標記；`/api/relations` 加 `fresh=1`；拿掉 refresh 路由 | A |
| C 畫面 | 拿掉按鈕與平常那一句，只在 `cached_at` 有值時寫退回舊資料的提示（桌面與手機）；任務頁讀已關任務的關係時帶 `fresh=1`；改預覽情境的說明 | B |
| D 舊規格 | `specs/github-read-cache/` 手動 refresh 那一條改成「重新整理頁面就是 refresh」 | 無 |

D 不改 code。它改的是另一份已上線的規格，見第 10 節與 11 節第 2 題。

## 4. Architecture

快取層 `createCachedSource`（`src/server/source/cached.ts`）仍是唯一決定「用快取還是問 GitHub」的地方。路由只說這一次要不要線上讀。

```mermaid
flowchart LR
  A[任務頁 /api/tasks/n/load] -->|fresh| C[快取層]
  B[任務頁 /api/relations?numbers=n&fresh=1] -->|fresh| C
  D[首頁與已完成頁 /api/tasks、/api/relations] -->|一般| C
  C -->|問| G[GitHub]
  C -->|命中且沒變| M[記憶體與磁碟快取]
```

| 路徑 | 讀法 |
|---|---|
| fresh | 一定問 GitHub。成功就換掉快取。失敗而有快取就回快取並通知呼叫端「這是舊的」。失敗而沒有快取就丟原錯誤 |
| 一般 | 有快取、任務是關著的、而且 `updated_at` 沒有晚於快取讀的時間：回快取。其餘問 GitHub |

## 5. File Structure Plan

| 檔案 | 動作 | 塊 |
|---|---|---|
| `src/server/source/types.ts` | 改。A：`ReadSource.getTimeline`／`getRelations` 加選填 `opts`。B：`CacheControl` 拿掉 `refreshTask`、`cachedAt` | A、B |
| `src/server/source/cached.ts` | 改。A：fresh、`onStale`、`updated_at` 條件。B：拿掉 `refreshTask`、`forced*`、`cachedAt` | A、B |
| `src/server/source/cached.test.ts` | 改 | A、B |
| `src/server/poll/light-read.ts` | 改。不再呼叫 `line.cachedAt`，精簡版任務不帶 `cached_at` | B |
| `src/server/main.ts` | 改。不再把 `cache.cachedAt` 接進 `LineContext` | B |
| `src/server/routes/read.ts` | 改。`LineContext` 拿掉 `cachedAt`；`toTask` 不再自己帶 `cached_at`；`/api/relations` 加 `fresh=1` | B |
| `src/server/routes/task-load.ts` | 改。時間線與關係用線上讀，收集舊資料標記，task 事件的 `cached_at` 取其中最早的 | B |
| `src/server/routes/task-load.test.ts` | 改 | B |
| `src/server/routes.relations.test.ts` | 改 | B |
| `src/server/routes/refresh.ts` | 刪 | B |
| `src/server/routes/refresh.test.ts` | 刪 | B |
| `src/server/app.ts` | 改。不再註冊 refresh 路由，不再收 `cache` 給它 | B |
| `src/server/wiring.test.ts` | 改 | B |
| `src/web/detail/CacheNote.tsx` | 改。拿掉按鈕、請求與 `onReloaded`；只在 `cached_at` 有值時寫提示 | C |
| `src/web/detail/CacheNote.test.tsx` | 改 | C |
| `src/web/task/TaskPage.tsx` | 改。拿掉 `fresh` 狀態與 `onReloaded` | C |
| `src/web/mobile/MobileTaskHead.tsx` | 改。平常不寫，只在 `cached_at` 有值時寫同一句提示 | C |
| `src/web/mobile/MobileTaskHead.test.tsx` | 改 | C |
| `src/web/relations/useRelations.ts` | 改。`useClosedRelations` 在單筆任務頁（一個編號、key 以 `task:` 開頭）時帶 `fresh=1` | C |
| `src/web/relations/useRelations.test.tsx` | 改 | C |
| `src/web/showcase/actions.test.tsx` | 改（拿掉對更新按鈕的斷言，若有） | C |
| `.factory/contract.json` | 改。只改 `preview.scenarios` 裡 `seed-cache` 那一條的 `how`：寫成「任務頁顯示讀不到、退回舊資料的提示」 | C |
| `specs/github-read-cache/requirements.md` | 改。Requirement 3 第 1 條與「手動 refresh」相關句子 | D |

## 6. Components & Interfaces

### 6.1 A 讀取層 — Full Block

深度 Full Block：碰資料的讀法，且有多種做法。

```
interface ReadOpts {
  fresh?: boolean;
  // 讀線上失敗、改回快取時呼叫，參數是快取當初讀 GitHub 的時間（ISO）。
  onStale?: (cachedAtIso: string) => void;
}
getTimeline(number, opts?: ReadOpts): Promise<TimelineEvent[]>
getRelations(number, opts?: ReadOpts): Promise<RawRelations>
```

`inner`（github、seed）不認得 `opts`，用單參數的實作照樣滿足這個型別。

`readPerTask` 的行為：

| 情況 | 行為 |
|---|---|
| 一般、有快取、任務關著、沒變 | 回快取，不發請求 |
| 一般、有快取、任務關著、**變了** | 問 GitHub，成功換掉，失敗丟原錯誤（不退回舊的：一般路徑沒有地方寫「這是舊的」） |
| 一般、沒快取或任務開著 | 照舊：問 GitHub，關著才存 |
| fresh、成功 | 問 GitHub，任務關著就換掉快取 |
| fresh、失敗、有快取 | 回快取，呼叫 `onStale(快取的 at)`；不改快取 |
| fresh、失敗、沒有快取 | 丟原錯誤，不存任何東西（Requirement 3 第 3、4 條） |
| fresh、任務開著 | 本來就每次讀線上，行為不變；失敗不退回（開著的沒有快取） |

「變了」：快取層從 `listTasks`、`getTask` 回來的 `IssueRef.updated_at` 記一份 `updatedAt: Map<number, string>`。**變了＝沒有 `updated_at`、讀不懂、或 `Date.parse(updated_at) > 這一筆快取的 at`。**

為什麼比「讀取時間」而不是比「存的 `updated_at`」：磁碟快取的格式不改（requirements 不包含），而 `at` 本來就在快取裡，也在磁碟上。`at` 取讀之前的時間，所以讀的當下剛好發生的更新只會多讀一次，不會漏。本機時鐘與 GitHub 的誤差是風險，見第 11 節。

這條只對快取的**命中判斷**加上條件，不改存什麼。Requirement 2 第 1 條寫「與快取當時不同」，這裡的「晚於當時讀取的時間」是它的實作：`updated_at` 只會往後走，晚於讀取時間就一定與當時不同。

**fresh 同時進來的合併。** 同一筆、同一種（時間線或關係）有一個 fresh 讀取在飛時，後來的 fresh 共用那一次，不另外發。任務頁打開時兩條路徑（第 6.2 節）各自要關係，這樣最壞也只多一次，不是兩次平行。

**要拿掉的（B 塊才拿，A 先留著）：** `refreshTask`、`forcedTimeline`、`forcedRelations`、`forcedPulls`、`cachedAt`、`cachedAtMap`、`onHit`。**`forcedTree` 留著**：規格工人剛跑完時它還在用。

**磁碟：** 不改。`snapshot()` 與啟動讀回照舊；`at` 本來就存。

### 6.2 B 路由 — Full Block

深度 Full Block：碰資料，且兩條路徑要分開。

**`GET /api/tasks/:number/load`（`task-load.ts`）**

| 項 | 改成 |
|---|---|
| 時間線 | `reader.getTimeline(number, { fresh: true, onStale })` |
| 關係 | `reader.getRelations(number, { fresh: true, onStale })`；`getBlocking` 照舊（它本來就不快取） |
| 標記 | 兩個 `onStale` 寫同一個變數：取**較早**的那一個時間 |
| `task` 事件 | 變數有值才在 `task.cached_at` 帶上，沒有值就不帶這個鍵。預覽的 `seed-cache` 照舊覆蓋 |

這一條只為打開的那一筆發請求。「別筆卡片」的父任務 `getTask(parent)` 照舊，不是時間線與關係。

**`GET /api/relations`（`read.ts`）**

| 輸入 | 行為 |
|---|---|
| `numbers=` 只有一個編號，帶 `fresh=1` | 對那一筆 `getRelations(n, { fresh: true })`。失敗退回快取時，**這一條不另外通知**（舊資料標記由 load 那一條負責；兩條對同一筆同時讀，失敗的原因相同） |
| `numbers=` 兩個以上，帶 `fresh=1` | 回 400 `fresh 只收一個編號`。避免有人用它一次重讀幾百筆（#291） |
| 沒帶 `fresh` | 照舊：用快取，`updated_at` 變了的重讀 |
| 不帶 `numbers` | 照舊（開著的清單） |

**`POST /api/tasks/:number/refresh`**：整條拿掉，包含 `registerRefreshRoutes` 與 `app.ts` 傳給它的 `cache`。查過 `src/` 與 `.factory/`：呼叫它的只有 `CacheNote.tsx` 一處與它自己的測試。**實作站動手前再查一次**，發現別處在用就照 Requirement 4 第 3 條停下來回報。

`CacheControl` 拿掉兩個方法之後沒有成員。**留著空的介面或整個拿掉由實作站定**，唯一要求是 `main.ts` 回的 `cache` 欄位與型別一致、`tsc` 過。

**`GET /api/tasks/:number`、`GET /api/tasks`、`loadTask`**：不動。它們不再帶 `cached_at`（`line.cachedAt` 拿掉），所以首頁、已完成頁不會顯示舊資料提示。

### 6.3 C 畫面 — Summary Only

桌面 `CacheNote` 與手機 `MobileTaskHead` 都改成同一個規則：`task.cached_at` 有值才寫一行「GitHub 讀不到，這是 N 分鐘前的資料」，N 用既有的 `minutesAgo(cached_at, now)`。沒有就什麼都不畫。桌面沒有按鈕、沒有請求。`TaskPage` 拿掉 `fresh` 狀態。

`useClosedRelations` 在一個編號且 key 是 `task:<n>` 時，請求網址帶 `&fresh=1`；已完成頁（很多編號、key 是 `done`）與規格頁（`spec:` 開頭）不帶。

**畫面上每個欄位從哪來（4.4）：**

| 畫面上的東西 | 來源 |
|---|---|
| 提示是否出現 | `Task.cached_at`（既有，`src/shared/model.ts`）。意思改為「讀 GitHub 失敗、退回舊資料」，型別不變 |
| 「N 分鐘前」 | `minutesAgo(cached_at, now)`（既有，`src/web/detail/CacheNote.tsx`）；`now` 是既有的 `PollResponse.now` |

沒有新欄位、沒有新型別。

## 7. Data Models

不新增。`Task.cached_at` 型別不變、意思改了（第 6.3 節）。磁碟快取的格式不變。`cached.ts` 內多一個記憶體裡的 `updatedAt` map，不寫檔。

## 8. System Flows

打開一筆關掉的任務頁：

```mermaid
sequenceDiagram
  participant P as 任務頁
  participant S as server
  participant K as 快取層
  participant G as GitHub
  P->>S: GET /api/tasks/n/load
  S->>K: getTimeline(n, fresh)、getRelations(n, fresh)
  K->>G: 讀時間線與關係
  alt 成功
    G-->>K: 資料
    K-->>S: 資料（已換掉快取）
  else 失敗而有快取
    K-->>S: 快取的資料，onStale(時間)
    S-->>P: task.cached_at 有值
  else 失敗而沒有快取
    S-->>P: fail 事件與原文
  end
  P->>S: GET /api/relations?numbers=n&fresh=1
  S->>K: getRelations(n, fresh)
```

| 路徑 | 多久被叫一次 | 一次做多少事 |
|---|---|---|
| 任務頁打開或重新整理，關掉的任務 | 使用者每打開或重新整理一次，一次 | 時間線一次完整讀取、關係一次讀取；兩條路徑同時要關係時共用一次。**停著不動不再讀**（Requirement 1 第 2 條） |
| 首頁、已完成頁 | 照舊（首頁每 30 秒） | 關掉的任務讀快取；只有 `updated_at` 變了的那幾筆各讀時間線與關係一次，讀完 `at` 往後移，下一輪不再讀 |

兩個乘起來：任務頁額外成本是「每次打開一次、一筆」；批次的額外成本是「每筆關掉的任務每次有動靜重讀一次」，派工關掉後貼的那一則留言會造成一次。沒有動靜的任務沒有額外請求（Requirement 2 第 4 條）。

## 9. Testing Strategy

| 要驗 | 怎麼驗 | 對到 |
|---|---|---|
| fresh 成功換掉快取 | `cached.test.ts`：存一份舊的，fresh 讀新的，之後一般讀回新的 | R1.1、R1.3 |
| fresh 失敗退回並通知 | 假 `inner` 丟錯，`onStale` 收到快取的時間，快取內容沒變 | R3.1 |
| fresh 失敗沒快取 | 丟原錯誤，快取沒有那一筆 | R3.3、R3.4 |
| 一般路徑 `updated_at` 變了才重讀 | 假 `listTasks` 給 `updated_at`：沒變不呼叫 `inner`；晚於 `at` 呼叫；缺值呼叫 | R2.1、R2.3、R2.4 |
| 一般路徑讀到舊的不通知 | 命中快取時 `onStale` 不會被叫 | R3.2 |
| 同時兩個 fresh 共用一次 | 假 `inner` 數呼叫次數 | R1.4 |
| 不為別筆發請求 | 讀 n 的 fresh，數 `inner` 對別的編號呼叫次數是 0 | R1.4 |
| **請求預算** | 在 `cached.test.ts` 或 `routes/load.test.ts`：假時鐘走 60 秒、每 30 秒重讀一次首頁，沒有變的關掉的任務 `inner` 呼叫次數是 0；任務頁停著不動，次數不增加。上限寫死，超過就紅 | R1.2、R2.4 |
| `/api/tasks/:n/load` 帶 `cached_at` | 成功時 task 事件沒有 `cached_at` 這個鍵；退回快取時有，而且是較早的那一個時間 | R3.1、R3.2、R3.5 |
| `fresh=1` 多筆回 400 | `routes.relations.test.ts` | R1.4 |
| refresh 路由不存在 | POST `/api/tasks/1/refresh` 回 404；原始碼裡沒有 `registerRefreshRoutes` | R4.2 |
| 沒有「更新」按鈕 | 元件測試：桌面與手機都沒有 button、沒有 `fetch` | R4.1 |
| 提示的有無 | 元件測試：`cached_at` 有值才出現含「GitHub 讀不到」與 N 的字；沒有值不出現「分鐘前」 | R3.1、R3.2、R3.5 |
| 單筆任務頁帶 `fresh=1`，已完成頁不帶 | `useRelations.test.tsx` 看請求網址 | R1.1、R2 |
| 開著的任務、PR、規格檔、不變量 | 現有測試全綠；沒有改動這些檔案 | R5.1、R5.2 |
| seed 模式 | `?seed-cache=<n>` 讓那一筆帶 `cached_at`，頁面顯示提示 | R5.3、R3.1 |

驗證站證據：預覽用 `?seed-cache=<編號>` 開關掉的任務頁，錄到提示出現、沒有按鈕；再開沒帶參數的另一筆，錄到沒有「分鐘前」的字。**「GitHub 上新留言重新整理就看得到」在預覽裡驗不到**（預覽不連 GitHub），由 `cached.test.ts` 與 `task-load.test.ts` 負責。

## 10. Integration & Migration Notes

上線順序：A → B → C，D 隨時。

| 塊 | 合併後 CI 為什麼綠 |
|---|---|
| A | `opts` 選填，所有呼叫者照舊；A 只加東西，不拿掉 `refreshTask`、`cachedAt`（見下） |
| B | 路由改用 `fresh`；refresh 路由與它的測試一起刪 |
| C | 前端只剩讀 `cached_at` |

**A 不拿掉任何東西**：A 只加 `opts`、`updated_at` 條件與 `onStale`。`refreshTask`、`forced*`、`cachedAt` 到 B 才與 refresh 路由一起拿掉，`cachedAt` 的呼叫者（`main.ts`、`light-read.ts`、`read.ts`）也在 B 改。這樣每一塊合併後都沒有懸空的呼叫。A 的 `updated_at` 條件取代 `forced*` 之後，refresh 路由在 A 與 B 之間仍可呼叫 `refreshTask`，所以 A 要保留它的行為：`refreshTask` 讓下一次一般讀線上的標記還在。

舊的磁碟快取檔照舊讀得回，不用搬。上線之後第一輪，`updated_at` 晚於快取讀取時間的那幾筆（派工關掉後貼過留言的）會重讀一次，這是預期的。

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 showcase-preview | 不是，只是改同一個檔案。它改 `.factory/contract.json` 的 `preview.up_command` 與加一條 `from` 是 `specs/showcase-preview/` 的情境；這一份只改 `seed-cache` 那一條既有情境的 `how` 文字 | 不用等 |

## 11. Open Questions / Risks

| # | 內容 | 處理 |
|---|---|---|
| 1 | 本機時鐘比 GitHub 慢時，`updated_at` 看起來不晚於 `at`，多筆路徑會漏重讀。任務頁一定讀線上，不受影響 | 接受。requirements 已寫明多筆路徑不保證最新 |
| 2 | 舊規格 `github-read-cache` 的 Requirement 3 與它的 design／tasks 還寫著按鈕與 refresh 路由。D 只改 `requirements.md`，`design.md`／`tasks.md` 是上線當時的記錄 | 不改。以這一份為準，D 在舊 requirements 加一行指向 #2103 |
| 3 | `/api/relations?numbers=n&fresh=1` 失敗退回快取時不通知舊資料標記 | 由 `/api/tasks/:n/load` 那一條標記，兩條同時讀同一筆。**只有 load 成功、`/api/relations` 失敗**時關係可能是舊的而畫面不寫，這一點接受：`useClosedRelations` 失敗本來就走既有的重試與讀不到 |
| 4 | 磁碟快取讀回的那一筆在 `at` 是未來時間時，既有的載入規則已丟掉它，不在這一份範圍 | 無 |

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1 打開讀 GitHub 不用快取 | 6.1 fresh、6.2 load 路由與 `fresh=1` |
| R1.2 停著不再重讀 | 6.2、第 8 節（沒有計時器、不加輪詢） |
| R1.3 成功換掉快取 | 6.1 fresh 成功 |
| R1.4 只為打開的那一筆發請求 | 6.2 `fresh=1` 多筆回 400、6.1 合併 |
| R2.1 `updated_at` 變了重抓 | 6.1「變了」 |
| R2.2 不保證最新 | 6.1、第 11 節第 1 題（不為被提到、子任務等事件另做事） |
| R2.3 沒有 `updated_at` 就重讀 | 6.1「變了」 |
| R2.4 沒變不多發請求 | 6.1、第 9 節請求預算 |
| R3.1 失敗有快取，顯示舊的並寫明 | 6.1 `onStale`、6.2 `cached_at`、6.3 |
| R3.2 線上讀不顯示「N 分鐘前」 | 6.2 沒有值就不帶鍵、6.3 |
| R3.3 失敗沒快取顯示失敗與原文 | 6.1、既有的 `fail` 事件 |
| R3.4 失敗不存快取 | 6.1 |
| R3.5 手機版相同 | 6.3 |
| R4.1 不顯示按鈕 | 6.3 |
| R4.2 沒有 refresh 路由 | 6.2 |
| R4.3 別處用到就停 | 6.2 實作站動手前再查 |
| R4.4 舊規格改 | D |
| R5.1 不改開著、PR、規格檔 | 6.1（只改 `readPerTask`）、第 2 節 |
| R5.2 不改不變量 | 第 2 節 |
| R5.3 seed 模式照舊 | 6.2 預覽 `seed-cache` 保留、第 9 節 |

沒有對不到驗收條件的塊：A、B、C、D 各自對到上表。
