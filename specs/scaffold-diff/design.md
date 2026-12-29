# 設計文件 — scaffold-diff

## 1. Overview

加一頁「與腳手架差異」。控制台不自己查、不自己升級。派工已經在做這兩件事（`.factory/dispatch.py` 的「腳手架升級」一段）。控制台只做三件：讀派工寫的檔案、畫出來、把廠主按的鈕落成 GitHub 事件。

有三處做不到已核准的需求原文，要廠主先答，見第 11 節。下面照建議寫。

## 2. Goals / Non-Goals

**Goals**

- 照原稿的一頁，電腦與手機同一套內容
- 畫面上的狀態全部從 GitHub 與工廠目錄的檔案算出來，控制台不存狀態
- 一顆按鈕只落成一個事件，只動一筆任務

**Non-Goals**

- 需求「本次範圍不包含」的全部
- 不改共用零件（`.factory/dispatch.py`、`fac-*`）
- 不處理 `fac-outer` 的任務。那是 #3081

## 3. Boundary Commitments

| Boundary | 做完是什麼樣子 | 深度 |
|---|---|---|
| 升級狀態 | 一支只讀的路由回現在是哪一種狀態；升級用的任務不再出現在任務清單；預覽造得出每一種狀態 | Full Block |
| 升級事件 | 升級、略過、確認三支路由；`SPEC.md`「不做的事」寫清楚 | Full Block |
| 差異頁 | 兩個殼的「與腳手架差異」頁與確認視窗 | Summary Only |
| 入口與紀錄 | 外迴圈紀錄頁的提示與小連結、待決定的升級卡、帳本的升級列 | Summary Only |

順序：升級狀態 → 升級事件 → 差異頁 → 入口與紀錄。

## 4. Architecture

```mermaid
flowchart LR
  D[派工] --> F[升級檔]
  F --> S[狀態推導]
  M[安裝版本] --> S
  T[升級任務] --> S
  S --> R[讀取路由]
  R --> P[差異頁與入口]
  P --> W[送出路由]
  W --> T
  T --> D
```

| 圖上 | 是什麼 |
|---|---|
| 升級檔 | `<工廠目錄>/.factory/dispatch-upgrade.json`，派工寫，控制台只讀 |
| 安裝版本 | `<工廠目錄>/.factory/manifest.json` 的 `scaffold.commit` |
| 升級任務 | 帶 `fac-upgrade` 或 `fac-upgrade-skip` 的 GitHub issue |
| 狀態推導 | 一支純函式，讀取路由與送出路由共用 |

## 5. File Structure Plan

| 檔案 | 動作 | Boundary |
|---|---|---|
| `src/shared/scaffold-diff.ts` | 新增：型別與三個標籤名 | 升級狀態 |
| `src/server/local/scaffold-upgrade.ts` | 新增：讀升級檔與安裝版本 | 升級狀態 |
| `src/server/scaffold/view.ts` | 新增：狀態推導 | 升級狀態 |
| `src/server/scaffold/view.test.ts` | 新增 | 升級狀態 |
| `src/server/routes/scaffold-diff.ts` | 新增：讀取路由 | 升級狀態 |
| `src/server/routes/scaffold-diff.test.ts` | 新增 | 升級狀態 |
| `src/server/source/types.ts` | 改：加 `listUpgradeRequests` | 升級狀態 |
| `src/server/source/github.ts` | 改：讀升級任務；任務清單排掉它們 | 升級狀態 |
| `src/server/source/cached.ts` | 改：轉交新方法 | 升級狀態 |
| `src/server/source/seed.ts` | 改：預覽的升級任務 | 升級狀態 |
| `src/server/app.ts` | 改：掛路由 | 升級狀態 |
| `src/server/main.ts` | 改：給兩個檔案的路徑 | 升級狀態 |
| `docs/tech-spec.md` | 改：資料模型加一列 | 升級狀態 |
| `seed/scaffold-diff/` | 新增：一個情境一個檔 | 升級狀態 |
| `.factory/scenarios/` | 新增：`3082-<英文短名>.json`，清單見 6.1 | 升級狀態 |
| `src/server/events/writer.ts` | 改：三個事件 | 升級事件 |
| `src/server/events/writer.test.ts` | 改 | 升級事件 |
| `src/server/routes/actions.ts` | 改：三支送出路由 | 升級事件 |
| `src/server/routes/scaffold-actions.test.ts` | 新增 | 升級事件 |
| `SPEC.md` | 改：只改「不做的事」 | 升級事件 |
| `src/web/scaffold/ScaffoldDiffPage.tsx` | 新增：整頁 | 差異頁 |
| `src/web/scaffold/ScaffoldDiffPage.module.css` | 新增 | 差異頁 |
| `src/web/scaffold/ConfirmDialog.tsx` | 新增：確認視窗 | 差異頁 |
| `src/web/scaffold/api.ts` | 新增：讀與送、帶預覽參數 | 差異頁 |
| `src/web/scaffold/useScaffoldDiff.ts` | 新增：讀取與輪詢 | 差異頁 |
| `src/web/scaffold/ScaffoldDiffPage.test.tsx` | 新增 | 差異頁 |
| `src/web/route.ts` | 改：兩個網址 | 差異頁 |
| `src/web/App.tsx` | 改：兩個殼各接一頁；展示版導走 | 差異頁 |
| `src/web/nav/navModel.ts` | 改：麵包屑 | 差異頁 |
| `src/web/load/pageNeeds.ts` | 改 | 差異頁 |
| `src/web/mobile/MobileShell.tsx` | 改：手機那一頁亮「更新日誌」 | 差異頁 |
| `src/shared/page-opens.ts` | 改：新的一頁 | 差異頁 |
| `src/web/page-opens/record.ts` | 改 | 差異頁 |
| `src/web/scaffold/ScaffoldDoor.tsx` | 新增：提示與小連結 | 入口與紀錄 |
| `src/web/scaffold/ScaffoldWaitingCard.tsx` | 新增：待決定的升級卡 | 入口與紀錄 |
| `src/web/factorylog/FactoryLogPage.tsx` | 改：放提示；升級列的項數 | 入口與紀錄 |
| `src/web/standing/WaitingList.tsx` | 改：放升級卡 | 入口與紀錄 |
| `src/web/mobile/MobileHome.tsx` | 改：放升級卡 | 入口與紀錄 |
| `src/shared/factory-log.ts` | 改：升級列加 `count` | 入口與紀錄 |
| `src/server/local/ledger-entries.ts` | 改：認得四欄的升級列 | 入口與紀錄 |
| `src/server/local/ledger-entries.test.ts` | 改 | 入口與紀錄 |
| `seed/factory-log.md` | 改：加四欄的升級列 | 入口與紀錄 |

## 6. Components & Interfaces

### 6.1 升級狀態（Full Block）

#### 型別

```ts
// src/shared/scaffold-diff.ts
export const UPGRADE_LABEL = "fac-upgrade";
export const UPGRADE_SKIP_LABEL = "fac-upgrade-skip";
export const UPGRADE_CONFIRM_LABEL = "fac-upgrade-confirm";

export interface ScaffoldVersion { commit: string; date: string | null }
export interface ScaffoldChange {
  title: string; stations: string | null; before: string | null; after: string | null;
  gates: "stricter" | "looser" | "same" | null; noted: boolean;
}
export interface ScaffoldChecks {
  untouched: { ok: boolean; files: string[] };
  gates: { ok: boolean; looser: string[]; unknown: string[] };
  manual: { ok: boolean; files: string[] };
}
export interface ScaffoldCard { issue: number; state: "waiting-owner" | "stopped"; why: string | null }

export type ScaffoldView = { card: ScaffoldCard | null } & (
  | { ok: false; reason: string; checkedAt: string | null }
  | { ok: true; state: "latest"; checkedAt: string; installed: ScaffoldVersion; newerExists: boolean }
  | {
      ok: true;
      state: "available" | "skipped" | "upgrading" | "waiting-owner" | "stopped";
      checkedAt: string;
      current: ScaffoldVersion;
      latest: ScaffoldVersion;
      changes: ScaffoldChange[];
      checks: ScaffoldChecks;
      why: string | null;           // 停下來的原因
      confirmIssue: number | null;  // 有值：按「升級」是在這一筆確認
    }
);
```

#### 讀升級檔

派工寫的格式在這座工廠沒有實際樣本。所以逐欄檢查，缺的不猜。

| 情況 | 回什麼 |
|---|---|
| 檔案不存在 | `ok: false`，「派工還沒查過。下一次派工跑起來就會查」 |
| 不是 JSON，或缺 `diff` 與必要欄位 | `ok: false`，「讀不懂派工寫的檔案」 |
| `diff.error` 有值 | `ok: false`，`reason` 用它，`checkedAt` 用 `diff.checked_at` |
| GitHub 的升級任務讀不到 | `ok: false`，「讀不到 GitHub」加原因 |

- `stations` 收字串或字串陣列，陣列用「、」接。
- `noted` 是 `false` 的 `gates`、`before`、`after` 都是 `null`。
- 讀檔一律走 `fs-cache.ts` 的 `readTextCached`。錯誤訊息不帶本機路徑。

#### 升級任務

`ReadSource` 加一個方法 `listUpgradeRequests()`：讀帶 `fac-upgrade` 與 `fac-upgrade-skip` 的任務，開的關的都要。每一筆回編號、開或關、標籤、標題、內文。

版本從標題認：第一個 7 到 40 位的十六進位字串。兩個版本一長一短時比字首。

**任務清單排掉它們。** `listTasks`、`listOpenTasks`、`listTasksSince` 不回帶這兩個標籤的任務；`getTask` 回 `deleted`。不排掉的話，它們沒有狀態標籤，會被畫成分辨那一站待派工的任務。

#### 狀態推導

名詞：J 是升級檔的 `job`，而且 `target` 是最新版。「請求」是升級任務。編號大的比較新。

照表的順序判，第一個成立的就是答案。

| # | 條件 | 狀態 |
|---|---|---|
| 1 | 上面「讀升級檔」任一種失敗 | `ok: false` |
| 2 | 安裝版本就是最新版，或 J 是 `merged` | `latest`，`newerExists: false` |
| 3 | 安裝版本跟 `current`、`latest` 都不同 | `ok: false`，「工廠換過版本，派工還沒重查」 |
| 4 | `up_to_date`，或 `changes` 是空的 | `latest`。安裝版本跟最新版不同時 `newerExists: true` |
| 5 | J 是 `waiting-owner`，任務開著，帶 `fac-upgrade-confirm` | `upgrading` |
| 6 | 最新版有略過任務，編號比同版最後一筆升級任務與 J 都大 | `skipped` |
| 7 | 有開著的升級任務是最新版，而派工還沒接（編號不等於 J 的） | `upgrading` |
| 8 | J 是 `merging`；或是 `upgrading`、`waiting-ci` 而任務開著 | `upgrading` |
| 9 | J 是 `waiting-owner`，任務開著 | `waiting-owner` |
| 10 | J 是 `stopped` | `stopped` |
| 11 | 最後一筆略過任務的清單包含現在每一項改動的標題，而且之後沒有升級任務 | `skipped` |
| 12 | 其他 | `available` |

- `confirmIssue`：J 是 `waiting-owner`、任務開著、還沒帶確認標籤時是 J 的任務編號。第 6 列的 `skipped` 也帶著它。
- 第 11 列讓「出了更新的版本，但沒有新的改動」不重新提醒。
- 略過照 GitHub 上的略過任務判，不讀升級檔的 `skipped[]`。那一份沒有先後，分不出「略過之後又按了升級」。

**升級卡（`card`）** 另外判，全部成立才有：

- 派工的 `job` 是 `waiting-owner` 而任務開著又沒帶確認標籤，或是 `stopped`
- 目標版本沒有比 `job` 新的略過任務
- 安裝版本不是目標版本
- 讀得到最新版的話，目標版本就是它
- `stopped` 時，沒有比它新的升級任務

卡片不看任務開關：派工停下來時會關掉那一筆。

#### 路由

`GET /api/scaffold-diff`，`Cache-Control: no-store`。只讀，不改任何東西。回 `ScaffoldView`。GitHub 的結果記 10 秒，三支送出路由成功後清掉。

#### 預覽

`?seed-scaffold=<名>` 只有 seed 模式讀，讀 `seed/scaffold-diff/<名>.json`（升級檔內容加升級任務）。名字只認下表。沒帶是 `available`。預覽不讀 `manifest.json`。

| `name`（`.factory/scenarios/3082-<名>.json`） | 造出什麼 |
|---|---|
| `available` | 有新版，2 項，三項檢查都過 |
| `long` | 有新版，很多項、很長的標題、一項沒有說明 |
| `loosen` | 有新版，只有關卡那一項沒過 |
| `blocked` | 有新版，改過共用檔案、有要手動改的檔案 |
| `upgrading` | 正在升級 |
| `waiting` | 停下來等確認，有升級卡 |
| `stopped` | 檢查紅了停下來，有升級卡 |
| `skipped` | 這一版已略過 |
| `latest` | 已經是最新的，沒有比較新的版本 |
| `latest-docs` | 已經是最新的，腳手架之後只改了說明 |
| `unknown` | 查不到 |

每一條的 `how`：seed 模式，網址在 `#` 前面加 `?seed-scaffold=<名>`。差異頁是 `#/scaffold-diff`，手機 `#/m/scaffold-diff`。升級卡在首頁 `#/` 與 `#/m`。`from` 寫 `specs/scaffold-diff/`。

### 6.2 升級事件（Full Block）

#### 三個事件

| 廠主按 | 事件 | 寫什麼 |
|---|---|---|
| 升級 | 開一筆任務，貼 `fac-upgrade` | 標題 `升級腳手架 <完整 commit>` |
| 略過 | 開一筆任務，貼 `fac-upgrade-skip` | 標題 `略過腳手架 <完整 commit>`；內文每一項改動一行 `- <標題>` |
| 我了解 | 在 `confirmIssue` 那一筆貼 `fac-upgrade-confirm` | 只貼標籤 |

**版本前面一定要有半形空格。** 派工用字邊界找版本，中文字緊貼著就認不出。

寫在 `writer.ts`，標籤名寫死，呼叫端傳不進別的標籤。

#### 三支路由

`POST /api/scaffold-diff/upgrade`、`/skip`、`/confirm`。掛在 `actions.ts` 現有的 `route()` 上，所以沒有憑證不送，預覽的 `seed-action` 照舊有效。

每一支送出前重讀、重算一次狀態。畫面上的東西過期就不送，回「內容變了，請重新看一次」。

| 路由 | 收什麼 | 全部成立才送 |
|---|---|---|
| `upgrade` | `target` | 狀態是 `available` 或 `skipped`；`target` 是最新版；`untouched` 與 `manual` 都過；`confirmIssue` 是空的；沒有開著的同版升級任務 |
| `skip` | `target` | 狀態是 `available`、`waiting-owner` 或 `stopped`；`target` 是最新版；沒有開著的同版略過任務 |
| `confirm` | `target`、`issue`、`released` | `confirmIssue` 等於 `issue`；`target` 是最新版；`released` 排序後等於現在的 `looser` 加 `unknown` |

`confirm` 的三個條件就是「確認只對畫面上那一版有效」。出了新版，或放掉的項目變多，都送不出去，廠主看到新的內容。

同一版只能有一筆開著的升級任務。兩筆並存的話，派工會輪流重跑兩筆。所以停下來的那一版要升，是在原本那一筆確認，不開新的。

### 6.3 差異頁（Summary Only）

照 `upgrade.png`、`latest.png`、`phone-upgrade.png` 與 `mock.html`。兩個殼用同一個元件。網址 `#/scaffold-diff` 與 `#/m/scaffold-diff`。麵包屑「產線 / 外迴圈紀錄 / 與腳手架差異」。展示版直接打網址畫更新日誌。

| 狀態 | 標題 | 改動清單 | 檢查區 | 按鈕 |
|---|---|---|---|---|
| `available` | 可以升級，有 N 項改動 | 有 | 有 | 升級、略過 |
| `skipped` | 可以升級，有 N 項改動，另寫「這一版已略過」 | 有 | 有 | 升級 |
| `upgrading` | 正在升級，下面兩句說明 | 有 | 無 | 無 |
| `waiting-owner` | 可以升級，有 N 項改動，另寫停下來的原因 | 有 | 有 | 升級、略過 |
| `stopped` | 同上 | 有 | 有 | 略過 |
| `latest` | 已經是最新的 | 無 | 無 | 看外迴圈紀錄 |
| `ok: false` | 查不到，下面原因與查的時間 | 無 | 無 | 無 |
| 讀取中 | 讀取中 | 無 | 無 | 無 |

- `untouched` 或 `manual` 沒過時「升級」不能按。
- 按「升級」而 `confirmIssue` 有值：先開確認視窗，「我了解」才送 `confirm`。
- **確認視窗**：列出每一個放鬆的項目與它的改前、改後；沒有說明的寫「沒有說明，分不出關卡會不會變鬆」；固定一句「腳手架沒有寫是哪幾格」。鈕是「取消」「我了解」。手機用 `useBackCloses`。
- **送出後**：成功就先把畫面換成「正在升級」或「這一版已略過」，等路由回別的狀態才蓋掉。失敗寫原因，畫面不換。
- 改動一項一列，可以各自展開。打開時第一項展開。
- 手機寬度改前、改後上下排。長字 `overflow-wrap: anywhere`。顏色只用現有主題變數。
- 腳手架給的字全部當純文字畫。

畫面上每個欄位從哪裡來：

| 畫面 | 來源 |
|---|---|
| 標題的項數 | `changes.length` |
| 「裝的是 MM-DD，最新是 MM-DD」 | `current.date`、`latest.date`。同一天而日期帶時間時加上時間 |
| 每一列的標題與影響哪幾站 | `changes[].title`、`stations` |
| 右邊標籤 | `changes[].gates`：`stricter` 是「會多停下來等你」，`looser` 是「會少停下來等你」 |
| 改前、改後 | `changes[].before`、`after`；`noted` 是 `false` 寫「這一項沒有白話說明」 |
| 三列檢查 | `checks.untouched`、`gates`、`manual`。沒過的那一列寫 `files`，或 `looser` 與 `unknown` |
| 停下來的原因 | `why` |
| 查的時間、查不到的原因 | `checkedAt`、`reason` |
| 「只改了自己的說明」那一句 | `newerExists` |

### 6.4 入口與紀錄（Summary Only）

**外迴圈紀錄頁**，標題下：

| 狀態 | 畫什麼 |
|---|---|
| `available` | 有外框的一整列：「可以升級，有 N 項改動」「看有什麼不一樣，再決定要不要升級」與箭頭（`log.png`） |
| 其他 | 一行小連結：「腳手架：已經是最新的」「查不到」「這一版已略過」「正在升級」「升級停下來了」 |

**升級卡**：`card` 有值時，放在待決定最上面、分段之上。電腦 `WaitingList`、手機 `MobileHome`。寫「腳手架升級停下來了」與原因，點了開差異頁。它不是任務，不算進「N 筆」。有卡片時不寫「沒有任務待決定」。

**帳本的升級列**：派工寫的是四欄 `| 日期 | 升級 | 腳手架 <舊> → <新> | N 項：<標題> |`。現在會被畫成一般列。改成認得它：

| 事 | 做法 |
|---|---|
| 認法 | 第二欄是「升級」、第三欄「腳手架」開頭、第四欄是「N 項：…」 |
| 併列 | 鍵是新版本。跟十欄列「升級」欄同一版的併在一起 |
| 項數 | `count` 是 N。標題「腳手架更新 N 項」用它 |
| 項目 | 照「、」切。切出的數量不等於 N 與 5 較小的那一個，就整格當一項，不切 |
| 超過 5 項 | 最後一列寫「另有 M 項，帳本沒有記」 |

## 7. Data Models

沒有新的儲存。資料只在派工的升級檔、`manifest.json`、GitHub 任務與工廠帳本。傳給前端的型別見 6.1。

## 8. System Flows

```mermaid
sequenceDiagram
  participant O as 廠主
  participant C as 控制台
  participant G as GitHub
  participant D as 派工
  O->>C: 按升級
  C->>G: 開升級任務
  D->>G: 讀任務，開升級的 PR
  alt 關卡不變鬆
    D->>G: 檢查通過就合併
  else 關卡變鬆
    D->>C: 升級檔寫停下來等確認
    O->>C: 按我了解
    C->>G: 貼確認標籤
    D->>G: 檢查通過就合併
  end
  D->>C: 升級檔寫合併了
```

| 誰叫 | 多久一次 | 一次做多少事 |
|---|---|---|
| 差異頁 | 打開一次；狀態是 `upgrading` 時每 10 秒 | 讀兩個檔案（沒變就用快取）；GitHub 兩個條件式請求，10 秒內共用 |
| 外迴圈紀錄頁與待決定 | 打開一次，之後每 30 秒 | 同上 |

分頁看不見時不輪詢。GitHub 回「沒有變」的請求不算額度。

## 9. Testing Strategy

| Boundary | 測什麼 |
|---|---|
| 升級狀態 | 推導表每一列；升級卡每一個條件；壞檔、缺欄位、長短版本；任務清單與單筆讀取排掉升級任務；錯誤訊息不帶路徑 |
| 升級狀態 | 請求預算：10 秒內讀多次只打一次 GitHub |
| 升級事件 | 三個事件的標題、內文、標籤；標題版本前有空格；每一個不送的條件；一次只動一筆任務 |
| 差異頁 | 每一種狀態的按鈕有無；確認視窗沒按「我了解」不送；送出失敗不顯示成功；帶標籤的字照字面；展示版沒有這一頁 |
| 差異頁 | 請求預算：打開一次打一次；展開不打；不是 `upgrading` 不輪詢 |
| 入口與紀錄 | 提示與小連結各狀態；升級卡兩個殼；四欄升級列的切法與超過 5 項 |

驗證站要錄：電腦 1280、手機 390、深色；6.1 的每一個情境；展開一項；確認視窗；`seed-action=ok` 與 `fail` 的按鈕。真的開任務、貼標籤在預覽驗不到，靠測試。

## 10. Integration & Migration Notes

**上線順序**：升級狀態 → 升級事件 → 差異頁 → 入口與紀錄。差異頁上線而入口還沒上時，打網址才進得去。

**派工**：不改。升級與略過的任務派工本來就不當產線任務。三個標籤派工第一次跑就建好。

**掛到別座工廠**：那座沒有升級檔的話，頁面寫查不到，其他不受影響。

## 11. Open Questions / Risks

### 要廠主回答

| # | 問題 | 建議 | 定錯了要改哪裡 |
|---|---|---|---|
| 1 | 需求與廠主的條件要「列出放掉哪幾格」。腳手架只給項目名稱，沒有給是哪幾格 | 列項目名稱與改前、改後，寫明沒有是哪幾格。格子等腳手架 #380 | 6.3 確認視窗、三列檢查 |
| 2 | 廠主按「我了解」之後、合併之前又出新版，派工不會停，照舊合併確認過的那一版 | 接受。裝進去的就是看過的那一版；新版要另外按、另外確認 | 做不到停下來，只能等腳手架改 |
| 3 | 升級紀錄「點開列出是哪幾項」。帳本最多記 5 項 | 列前 5 項，寫另有幾項 | 6.4 帳本的升級列 |

### 風險

| 風險 | 怎麼辦 |
|---|---|
| 升級檔沒有實際樣本。欄位照 #3082 的說明與 `dispatch.py` 讀，`stations` 與 `date` 的寫法是推的 | 逐欄檢查；第一次真的查到後廠主對一次畫面 |
| `changes[]` 是不是只含會影響工廠的改動，靠腳手架 | 控制台照單全列 |
| 在停下來的升級上按略過，升級的任務與 PR 還開著 | 控制台拿掉卡片。出下一版並按升級時，派工會停掉舊的那一筆。舊 PR 要在 GitHub 上關 |
| 照 `dispatch.py`，只關掉升級的 PR 而任務開著，派工下一輪會重開 | 控制台不處理。回報腳手架 |
| 派工沒在跑，畫面一直停在正在升級 | 不加逾時。派工有沒有在跑首頁看得到 |
| 升級卡不進手機底部的數字與通知 | 這一筆不做 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1、1.2 | 入口與紀錄、差異頁 |
| 1.3 | 升級狀態（升級任務不進清單）、入口與紀錄 |
| 1.4 | 入口與紀錄 |
| 2.1–2.9 | 差異頁 |
| 2.10 | 升級狀態 |
| 2.11、2.12 | 升級狀態、差異頁 |
| 3.1–3.3、3.5 | 差異頁、升級事件 |
| 3.4 | 差異頁（列項目，不列格子，見第 11 節第 1 題） |
| 4.1、4.2 | 升級事件 |
| 4.3–4.5 | 差異頁 |
| 4.6 | 升級狀態 |
| 4.7 | 入口與紀錄（最多 5 項，見第 3 題） |
| 4.8 | 升級狀態、入口與紀錄 |
| 5.1 | 升級狀態（`card`）、入口與紀錄 |
| 5.2、5.4 | 差異頁 |
| 5.3 | 差異頁、升級事件（列項目，見第 1 題） |
| 5.5 | 升級狀態、入口與紀錄 |
| 6.1 | 升級事件 |
| 6.2 | 差異頁 |
| 6.3–6.6 | 升級狀態、差異頁 |
| 7.1–7.5 | 升級狀態、差異頁 |
| 7.6 | 升級狀態 |
| 8.1、8.2 | 升級事件 |
| 9.1–9.4 | 差異頁、入口與紀錄 |
| 9.5 | 差異頁、入口與紀錄 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3081 | 不是，只是改同一個檔案。它加「工廠外迴圈」頁與外迴圈任務，這一筆加差異頁與升級任務。兩份也都改 `SPEC.md`「不做的事」，各寫各的 | 不用等。麵包屑見下面 |
| #3204 | 不是。這一筆只在它的開頁清單加一列 | 不用等。清單已經在 code 裡 |
| #3255 | 不是，只是改同一個檔案。它改機器用量的檔案路徑 | 不用等 |

麵包屑中間那一段（需求第 4 題）：做差異頁時 #3081 的頁已經在 code 裡，就寫「工廠外迴圈」連 `#/outer-loop`。還沒有就寫「外迴圈紀錄」，並在 PR 內文「給其他任務」寫明請 #3081 換掉。
