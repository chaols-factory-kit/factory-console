# 設計文件 — stay-after-decision

## 1. Overview

決定送出成功之後，舊按鈕會回來，原因有兩個。都是讀程式讀到的，實作時先重現。

| 原因 | 在哪裡 |
|---|---|
| 按鈕的結果字只停 2 秒，之後回到可以按，不管新資料到了沒 | `src/web/actions/common.tsx` 的 `OK_HOLD_MS` |
| 寫完規格之後，server 的規格清單快取沒清，最久 5 分鐘都讀到舊的 | `src/server/source/cached.ts` 的 `specTree` |

改法分兩半。server 寫完規格就丟掉快取。畫面記住「這一版已經決定過」，新資料到之前，按鈕不回到可以按。任務頁並在成功後馬上重讀規格。

## 2. Goals / Non-Goals

**做：**

- 三道規格的核准與退回，任務頁與手機的規格頁。
- 從畫面方案的標註送出退回。
- 審查、驗證、待裁決、待補充的決定按鈕。

**不做：**

- 「決定下一筆」那一條、首頁的灰卡。需求寫明不包含。
- 控制台以外做的核准與退回。需求寫明不包含。
- `src/web/specs/ApprovalBar.tsx` 的 `ApprovalBar` 元件。只有 `src/web/detail/Now.tsx` 的 `Now` 用它，而產品畫面沒有畫 `Now`。同一個檔的 `approvableGate` 等函式照舊使用。
- 送出失敗的訊息樣子。照舊。

## 3. Boundary Commitments

| Boundary | 擁有什麼 | 深度 |
|---|---|---|
| B1 規格清單快取 | server 寫完規格後，下一次讀到的是新的 | Full Block |
| B2 規格決定的按鈕 | 決定過的那一版，按鈕不回到可以按 | Full Block |
| B3 任務頁重讀 | 成功後任務頁馬上換成新的規格內容與歷史 | Summary Only |
| B4 其他關卡的按鈕 | 審查、驗證、待裁決、待補充的按鈕不回到可以按 | Full Block |

## 4. Architecture

```mermaid
flowchart LR
  A[按鈕] --> B[寫入路由]
  B --> C[GitHub]
  B --> D[丟掉規格清單快取]
  A --> E[本分頁的決定紀錄]
  E --> A
  A --> F[馬上重讀任務與規格]
  F --> D
```

| 原則 | 為什麼 |
|---|---|
| 決定紀錄只在記憶體 | 不變量 4。重新整理就照 GitHub |
| 規格的紀錄以 `spec.json` 的 sha 為鍵 | 版本一換，紀錄自然不適用。下一道與重寫的新版不會被擋 |
| 其他關卡的紀錄以按下時的框與起始時間比對 | 那些決定沒有版本號。沿用 `sentDecision.ts` 的 `Signature` |

## 5. File Structure Plan

| 檔案 | Boundary | 改什麼 |
|---|---|---|
| `src/server/source/types.ts` | B1 | `ReadSource` 加選填的 `forgetSpecFiles` |
| `src/server/source/cached.ts` | B1 | 實作 `forgetSpecFiles` |
| `src/server/specs/specs.ts` | B1 | 核准與退回成功後呼叫它 |
| `src/web/actions/decidedSpec.ts` | B2 | 新增。規格決定紀錄 |
| `src/web/task/stations/SpecBar.tsx` | B2 | 按鈕樣子從紀錄來 |
| `src/web/task/ReturnBar.tsx` | B2 | 加 `returnState` 與 `version` |
| `src/web/mobile/MobileSpec.tsx` | B2 | 成功與「文件被改過」分開處理 |
| `src/web/specs/annotate/AnnotatePage.tsx` | B2 | 標註送出也記紀錄 |
| `src/web/detail/useSpec.ts` | B3 | 成功後馬上重讀 |
| `src/web/task/stations/useSpecVersions.ts` | B3 | 版本換了就重讀歷史 |
| `src/web/task/stations/Spec.tsx` | B3 | 把版本傳給歷史 |
| `src/web/actions/sentDecision.ts` | B4 | 加按鈕鎖 |
| `src/web/actions/common.tsx` | B4 | `useSend` 登記按鈕鎖，`stateOf` 讀它 |
| `src/web/actions/useReturnSubmit.ts` | B4 | 交出退回鈕的樣子 |
| `src/web/task/ActionDock.tsx` | B4 | 把樣子傳給 `ReturnBar` |
| `src/web/mobile/MobileVerify.tsx` | B4 | 每個 PR 各自判能不能按 |

測試檔放在被測檔旁邊。

## 6. Components & Interfaces

### B1 規格清單快取（Full Block）

```ts
// ReadSource。沒有快取的來源不實作。
forgetSpecFiles?(): void;
```

`cached.ts` 的行為：

| 情況 | 行為 |
|---|---|
| 呼叫之後的下一次讀 | 不用手上的目錄樹，重讀 |
| 呼叫之前就發出、之後才回來的讀 | 回給原本的呼叫端，**不存進快取**。用一個遞增的世代號判斷 |
| 呼叫之後 60 秒內（`AFTER_WRITE_MS`） | 目錄樹快取時間用 `SPEC_RUNNING_TTL_MS`（10 秒）。GitHub 剛寫完可能還回舊的 |
| 60 秒之後 | 照舊 |

`specs.ts` 什麼時候呼叫：

| 函式 | 呼叫 | 不呼叫 |
|---|---|---|
| `approveGate` | `commitFile` 成功 | 失敗 |
| `returnGate` | commit 與留言都成功 | 任一步失敗 |

標註送出走 `returnGate`，不用另外改。

退回的 commit 成功、留言失敗時故意不呼叫。畫面會先留著按鈕列與寫過的原因，廠主抄得走。

### B2 規格決定的按鈕（Full Block）

`decidedSpec.ts`：

```ts
export interface SpecDecision {
  action: "approve" | "return";
  phase: "sent" | "ok";
}
export function beginSpecDecision(feature: SpecFeature, action: SpecDecision["action"]): void;
export function settleSpecDecision(feature: SpecFeature, ok: boolean): void;
export function useSpecDecision(feature: SpecFeature): SpecDecision | null;
// 這一筆任務的規格成功寫過幾次。B3 用它重讀。
export function useSpecWrites(issue: number | null): number;
export function clearSpecDecisions(): void; // 測試用
```

鍵是功能名稱加 `spec_json.sha`。失敗就刪掉那一筆。成功的留到分頁關掉。

`SpecBar` 的按鈕樣子：

| 紀錄 | 核准鈕 | 退回鈕 |
|---|---|---|
| 沒有，同一排沒有東西在送 | 可以按 | 可以按 |
| 沒有，同一排有東西在送 | 淡掉 | 淡掉 |
| `approve`、`sent` | ✓ 已送出 | 淡掉 |
| `approve`、`ok` | ✓ 已核准 X | 淡掉 |
| `return`、`sent` | 淡掉 | ✓ 已送出 |
| `return`、`ok` | 淡掉 | ✓ 已退回 X |

`SpecBar` 不再用 `useSend` 的 `stateOf`。結果字停 2 秒的那段不影響它。「同一排在送」用 `useRowLock`。

畫面欄位從哪裡來：

| 欄位 | 來源 |
|---|---|
| 按鈕的樣子 | `useSpecDecision`、`useRowLock` |
| X（哪一道） | `approvableGate(feature)`。同一個 sha 一定是同一道 |

`ReturnBar` 多兩個選填的 prop：

| prop | 行為 |
|---|---|
| `returnState?: ActionButtonState` | 有給而且不是 `idle`，「退回」鈕照它畫。元件重掛也對 |
| `version?: string` | 值換了而上一版送成功過，退回鈕回到可以按，原因欄清空。上一版沒送成功，原因留著 |

`ReturnBar` 在送出中不能被換掉或重掛。退回失敗時原因要還在。

`SpecBar` 多一個選填的 `onStale`。文件被改過（`DOC_STALE`）呼叫 `onStale`，沒給就呼叫 `onDone`。

`MobileSpec`：`onDone` 重讀規格、寫「成功」、不寫「文件被改過」。`onStale` 重讀規格、寫「文件被改過」。新資料還沒讀到也一樣。

`AnnotatePage`：送出前 `beginSpecDecision(feature, "return")`，結果回來 `settleSpecDecision`。`AnnotateEntry` 在這一版有紀錄、而且標註畫面沒開著時，不畫入口鈕。

### B3 任務頁重讀（Summary Only）

`useSpec` 在 `useSpecWrites` 變了時重讀一次，不管任務還在不在規格關卡。手上這一版有成功的決定紀錄時，繼續跟著輪詢重讀，直到讀到新版。`useSpecVersions` 多收一個版本參數（`spec_json.sha`），換了就重讀歷史，讀回來之前先留舊的。

做這個 Boundary 時 #3073 已經合併的話，沿用它重讀歷史的作法，不另做一套。

### B4 其他關卡的按鈕（Full Block）

`sentDecision.ts` 加按鈕鎖，跟現有的紀錄分開放。`reconcile` 不清它，免得晚到的舊資料讓按鈕回來。

```ts
export function lockButton(actionKey: string, task: number, seenAt: Signature): void;
export function settleButton(actionKey: string, ok: boolean, now?: number): void;
export function useButtonLock(task: number | null, seenAt: Signature | undefined):
  (actionKey: string) => ActionButtonState | null;
```

`useSend` 在 `decision` 為真時登記。`stateOf` 依序看：自己手上的狀態、按鈕鎖、同一排的鎖。

| 按鈕鎖的情況 | 那一顆 | 同一筆的其他決定鈕 |
|---|---|---|
| 框與起始時間跟按下時一樣 | ✓ 已送出或結果字 | 淡掉 |
| 按的是某個 PR 的合併 | 同上 | 別的 PR 的合併鈕照舊可以按 |
| 框或起始時間不一樣 | 不適用 | 不適用 |
| 成功超過 120 秒（`OK_GIVE_UP_MS`） | 不適用 | 不適用 |
| 送出失敗 | 刪掉 | 照舊 |

120 秒是跟現有紀錄同一個上限。重新派工那一類動作，資料可能變回原樣，沒有上限會一直鎖著。

各處要改的：

| 哪裡 | 改什麼 |
|---|---|
| 電腦的審查、驗證退回 | `useReturnSubmit` 交出 `stateOf()`，`ActionDock` 傳給 `ReturnBar` 的 `returnState`，框與起始時間當 `version` |
| 手機的驗證 | 每個 PR 的合併鈕用自己的 `stateOf(mergeKey)` 判能不能按。現在用的是共用的鍵，重掛之後判不出來 |
| 看過了、回答、改判、合併 | 只靠 `useSend`，不用改呼叫端 |

## 7. Data Models

沒有新的 server 資料。兩個紀錄都在瀏覽器記憶體，形狀見第 6 節。

## 8. System Flows

```mermaid
sequenceDiagram
  participant O as 廠主
  participant W as 畫面
  participant S as server
  participant G as GitHub
  O->>W: 按核准
  W->>W: 記下這一版 sent
  W->>S: 核准
  S->>G: commit spec.json
  S->>S: 丟掉規格清單快取
  S-->>W: 成功
  W->>W: 這一版改 ok
  W->>S: 重讀任務與規格
  S->>G: 重讀
  S-->>W: 新版
  W->>W: 按鈕列換成下一站的樣子
```

**會被反覆叫的東西：**

| 東西 | 多久一次 | 一次做多少事 |
|---|---|---|
| 寫完後 60 秒內的目錄樹讀取 | 最多每 10 秒一次，每次決定最多 6 次 | 分支清單一次、預設分支的樹一次、每條未合併的 `spec/` 分支一次 |
| 按鈕鎖與決定紀錄 | 每次重畫 | 查記憶體的表，不發請求 |

## 9. Testing Strategy

| Boundary | 測什麼 |
|---|---|
| B1 | 呼叫後下一次重讀。呼叫前發出的舊讀取不蓋快取。**請求預算：** 呼叫後 60 秒內每秒讀一次，實際讀 GitHub 不超過 6 次；之後回到 `TREE_TTL_MS` |
| B1 | 核准與退回成功後，用同一個快取來源讀到新的 `spec.json`。commit 成功、留言失敗時不丟快取 |
| B2 | 三道各跑一次：核准、退回，2 秒過後仍不能按。換了 `spec_json.sha` 就回到可以按。失敗時兩顆回來、原因還在。元件重掛後樣子一樣 |
| B2 | 手機規格頁成功後不寫「文件被改過」，`DOC_STALE` 照舊寫。標註送出後按鈕不能按 |
| B3 | 成功後不等輪詢就發一次規格讀取；任務已離開規格關卡也發。版本換了重讀歷史，「決定」那一步顯示核准或退回 |
| B4 | 審查、驗證、待裁決、待補充各一次：2 秒過後仍不能按；資料的起始時間變了就可以按；120 秒後放開；失敗回來。兩個 PR 時合併一個不鎖另一個 |

B2 的測試要先在現在的程式上紅，才算重現到。

## 10. Integration & Migration Notes

| 順序 | 說明 |
|---|---|
| B1、B2 | 互不相依，可以並行 |
| B3 在 B2 之後 | 它用 `useSpecWrites` |
| B4 在 B2 之後 | 它用 `ReturnBar` 的 `returnState` 與 `version` |

沒有資料要搬。任何一個 Boundary 單獨合併都不會讓現在的行為變差。

## 11. Open Questions / Risks

| 風險 | 說明 |
|---|---|
| 原因還沒實際重現 | 每一個 Boundary 先寫會紅的測試。紅不起來就停下來回報 |
| 跟 #3073 改到同樣的檔案 | `useSpec.ts`、`useSpecVersions.ts`、`Spec.tsx`。後做的沿用先做的。兩筆不互等 |
| 在 GitHub 上手動把 `spec.json` 改回決定前的一模一樣 | 開著的分頁仍顯示已決定，重新整理就好。很少發生，不處理 |
| 預覽不會真的寫入 | 要看「換成下一站」得靠推進腳本。歷史版本不跟著推進，「決定」那一步只靠測試 |
| 手機的答覆頁與驗證頁成功後，同一頁不換成新的決定 | 照現在。需求 6 第 5 條只要求任務頁 |

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1 | B2 |
| 1.2 | B2 |
| 1.3 | B3、B1 |
| 1.4 | B3、B1 |
| 1.5 | B2 |
| 2.1 | B2 |
| 2.2 | B2 |
| 2.3 | B2 |
| 2.4 | B2、B3 |
| 3.1 | B1 |
| 3.2 | B1 |
| 4.1 | B2、B4 |
| 4.2 | B2 |
| 4.3 | B2 |
| 5.1 | B2、B3 |
| 5.2 | B2、B1 |
| 5.3 | B2 |
| 5.4 | B2 |
| 5.5 | B3 |
| 6.1 | B4 |
| 6.2 | B4 |
| 6.3 | B4 |
| 6.4 | B4 |
| 6.5 | B4 |
