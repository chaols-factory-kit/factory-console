# 設計文件 — spec-branch-fast

## 1. Overview

改 `src/server/source/github.ts` 的 `overlaySpecBranches`，三件事。

1. 分支清單改成一次 GraphQL 查詢：只要 `spec/` 開頭的分支，同一個回應帶預設分支的 head。
2. 「已合併」只用分支 head 記，寫到磁碟，重啟後讀回。
3. 要問的分支同時問，走現有的限流 `limited`。

判法不變：`ahead_by` 是 0 才算已合併。

## 2. Goals / Non-Goals

| Goals | Non-Goals |
|---|---|
| 找分支的請求數不隨非 `spec/` 分支增加 | 清掉 GitHub 上的分支 |
| 已合併的分支跨預設分支新合併、跨重啟都不重問 | 把未合併的結果寫磁碟 |
| 要問的同時問 | 改規格檔內容的快取 |
| 冷讀的請求數上限不升 | 改 `spec-branch.ts` 與寫入端的判法 |

## 3. Boundary Commitments

| Boundary | 做什麼 | 可以獨立完成的理由 |
|---|---|---|
| A 找規格分支 | GraphQL 清單、只用分支 head 記已合併、同時問。定義 `MergedStore` 介面，`createGithubSource` 選填接受它 | 不給存放時只記在記憶體，行為完整 |
| B 磁碟存放 | 一個模組：依 repo 讀寫「已合併的分支 head」清單 | 只認識介面與一個檔案路徑，用暫存目錄就能測 |
| C 接線 | `main.ts` 在 github 模式建 B，交給 A；seed 不建 | 只接線 |

順序：A 先，B 次之（用 A 定義的介面），C 最後。

## 4. Architecture

```mermaid
flowchart LR
  C[分類快取層] --> A[找規格分支]
  A --> M[(記憶體)]
  A --> S[磁碟存放]
  S --> F[(快取檔)]
  A --> L[限流與請求層]
  L --> GH[(GitHub)]
```

| 方塊 | 說明 |
|---|---|
| 分類快取層 | 既有，不改。規格目錄樹照舊有快取時間 |
| 找規格分支 | 改。`github.ts` 裡的 `overlaySpecBranches` |
| 記憶體 | 已合併的 head、未合併的結果 |
| 磁碟存放 | 新增。只存已合併的 head |
| 快取檔 | `~/.local/share/factory-console/cache/` 底下，一個 repo 一份 |
| 限流與請求層 | 既有，不改 |

**為什麼用 GraphQL。** 需求 1.4 要預設分支 head 跟分支清單在同一次回應。

| 做法 | 結果 |
|---|---|
| GraphQL 一次查 `refs` 與 `defaultBranchRef` | 採用。一次回應兩個都有 |
| REST `git/matching-refs/heads/spec/` 加一次讀預設分支 | 不採用。多一次請求，違反 1.4 |
| 拿 `git/trees` 回應的 sha 當預設分支版本 | 不採用。那是 tree 的 sha，不是 commit 的；`listSpecFiles` 也不讀 tree |

**為什麼另開一個檔，不併進 `disk-read-cache` 的快取檔。** 那一份由分類快取層寫，記憶在 `github.ts`。併進去要升版本號，升了大家的既有快取全部作廢。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/server/source/github.ts` | 改。查詢、記憶、同時問、`mergedStore` 選項 | A |
| `src/server/source/types.ts` | 改。加 `MergedStore` 介面 | A |
| `src/server/source/github.test.ts` | 改。假分支清單改成 GraphQL，加新情境 | A |
| `src/server/poll/spec-light.test.ts` | 改。假分支清單 | A |
| `src/server/poll/poll-budget.test.ts` | 改。假分支清單 | A |
| `src/server/poll/poll.route.test.ts` | 改。假分支清單，`POST /graphql` 的次數 | A |
| `src/server/poll/open-fixture.ts` | 改。假分支清單 | A |
| `src/server/poll/budget.ts` | 改。只改註解，數字不動 | A |
| `src/server/source/merged-store.ts` | 新增 | B |
| `src/server/source/merged-store.test.ts` | 新增 | B |
| `src/server/main.ts` | 改。建存放、經 `buildReader` 交給 `createGithubSource` | C |
| `src/server/main.test.ts` | 改。接線測試 | C |

## 6. Components & Interfaces

### A 找規格分支（Full Block）

```ts
export interface MergedStore {
  load(): Promise<string[]>;            // 讀不到、壞掉、版本不認得：回 []
  save(heads: string[]): Promise<void>; // 寫不了：reject
}
// GithubSourceOptions 加 mergedStore?: MergedStore
```

**查詢。** `refs(refPrefix: "refs/heads/spec/", first: 100, after: $cursor)` 取 `nodes { name target { oid } }` 與 `pageInfo`；同一個查詢取 `defaultBranchRef { target { oid } }`。

| 邊界條件 | 怎麼辦 |
|---|---|
| `name` 是去掉前綴之後的部分 | 接回 `spec/`，再過 `isSpecBranchName` |
| 超過 100 條 | 照 `pageInfo` 翻頁，頁數上限同 `MAX_PAGES`。預設分支 head 用第一頁的 |
| 沒有任何規格分支 | 回傳預設分支那一版，不再發請求 |
| 查詢失敗，或回應帶 `errors` | 整次讀取失敗。走現有的 `graphql()` |
| 有規格分支但讀不到預設分支 head，或某一條沒有 `oid` | 整次讀取失敗 |

**記憶。** 兩份分開。

| 記什麼 | 鍵 | 放哪 |
|---|---|---|
| 已合併 | 分支 head | 記憶體，加 `mergedStore` |
| 未合併 | 分支 head 加預設分支 head | 只在記憶體。跟現在一樣 |

**compare 用 sha。** `basehead` 是 `<預設分支名>...<分支 head>`，不用分支名。清單讀完到 compare 之間分支可能又動了。用分支名的話，結果會記到舊的 head 上，而且永久留在磁碟。

**流程。**

1. 等 `mergedStore.load()` 完成。建立 source 時就開始讀，只讀一次。讀失敗當成空的。
2. 查清單。
3. 兩份記憶都沒有的分支，全部用 `limited` 同時 compare。同一個 head 只問一次。
4. 等全部結束（`Promise.allSettled`）。成功的記下來。
5. 有新的已合併就 `save` 整份清單。
6. 第 3 步有任何失敗，丟出第一個錯誤。失敗的那一條不記。
7. 未合併的分支照清單順序讀 tree 與 blob，跟現在一樣。

第 5 步在第 6 步之前：問成功的不因為別人失敗而重問。

**寫入。** `save` 排成一條鏈，不同時寫。失敗吞掉，留一個「還沒寫成」的記號，下一次讀取再寫。不寫日誌。

tree 與 blob 照舊一條接一條。需求 3 只管「是否已合併」，未合併的是個位數。

### B 磁碟存放（Full Block）

```ts
export function mergedPath(home: string, owner: string, repo: string): string;
// <home>/.local/share/factory-console/cache/<owner>__<repo>.merged-branches.json
export function createMergedStore(opts: { file: string; repo: string }): MergedStore;
```

寫法照 `disk-store.ts`：目錄 `0700`、檔案 `0600`、先寫暫存檔再 `rename`，用非同步的 `fs`。

| `load` 遇到 | 回 |
|---|---|
| 沒有檔、讀不了、不是 JSON | `[]` |
| `version` 不是 1、`repo` 不符 | `[]` |
| `heads` 不是字串陣列 | `[]` |

檔案內容只有 `version`、`repo`、`heads`。不含權杖、標頭、分支名。

### C 接線（Summary Only）

github 模式而且拿得到 `octokit` 時建存放，跟現有的磁碟快取同一個條件。`buildReader` 多一個選項往下傳。seed 模式在建 source 之前就回傳，碰不到它。

## 7. Data Models

```json
{ "version": 1, "repo": "<owner>/<name>", "heads": ["<commit sha>"] }
```

`heads` 只增不減。分支刪掉後它的 head 留著，一筆約 40 字元，不清。

## 8. System Flows

```mermaid
sequenceDiagram
  participant C as 分類快取層
  participant A as 找規格分支
  participant S as 磁碟存放
  participant G as GitHub
  C->>A: 讀規格檔案
  A->>S: load（只有第一次）
  A->>G: GraphQL 查 spec 分支與預設分支
  A->>G: compare 沒確認過的（同時）
  A->>S: save（有新的已合併才寫）
  A->>G: 未合併的讀 tree 與 blob
  A-->>C: 規格檔案
```

**多久一次 × 一次多貴。**

| 多久被叫一次 | 一次做多少事 |
|---|---|
| 畫面開著時最多每 5 分鐘一次；規格工人在跑時每 10 秒一次 | 每 100 條 `spec/` 分支一次 GraphQL 查詢 |
| 同上 | compare 只問沒確認過的。預設分支沒動、分支沒動時是 0 次 |
| 同上 | 寫磁碟只在出現新的已合併分支時 |
| 重啟後第一次 | 有磁碟記憶：只問未合併的。沒有：每條一次，最多 50 條同時 |

## 9. Testing Strategy

| 測什麼 | 怎麼測 | 需求 |
|---|---|---|
| 只查 `spec/` | 假用戶端記下查詢與 route；沒有任何 `branches` 清單請求 | 1.1, 1.2 |
| `spec/abc` 這類名稱 | 回清單裡放一條，不疊、不 compare | 1.3 |
| 預設分支 head | 第二次讀只換預設 head：未合併的重問、已合併的不問 | 1.4, 2.2, 2.4 |
| 分支 head 變了 | 重問 | 2.5 |
| 重啟 | 同一個暫存目錄建第二個 source，compare 是 0 | 2.3, 4.1 |
| 壞檔、舊版本、寫不了 | 照常回規格 | 2.7, 2.8, 2.11 |
| 一條 compare 失敗 | 讀取失敗；下一次只重問失敗那一條 | 2.9, 3.3 |
| seed | `buildReader` 給了存放也不讀不寫 | 2.10 |
| 同時問與上限 | 假用戶端記同時在飛的最大值，大於 1、不超過 50 | 3.1, 3.2 |
| 200 條無記憶 | 假時鐘，每個請求延遲 0.4 秒，找分支在 5 秒內 | 4.2 |
| 結果不變 | 既有的疊分支測試照過 | 3.4, 4.3 |
| 請求預算 | `poll-budget.test.ts` 冷與暖的數字不動；第二次讀 compare 是 0 | 4.4 |
| 檔案內容 | 只有三個欄位，權限 `0600` | 2.6 |

## 10. Integration & Migration Notes

- 上線後第一次啟動沒有記憶檔，每條 `spec/` 分支問一次，之後就有了。
- 不用搬資料。刪掉記憶檔是安全的，只是重問一次。
- 要退版：舊版不讀這個檔，留著沒有影響。
- 沒有畫面改動。驗證站沒有可操作的畫面，證據指向測試。

## 11. Open Questions / Risks

| 風險 | 影響與處理 |
|---|---|
| GraphQL 查詢只對假用戶端測過 | 工人碰不到生產，預覽也沒有權杖。查詢寫錯時，規格讀取會直接失敗，不會靜靜少東西。上線後廠主開控制台看得到 |
| 用到 GraphQL 額度 | 每次讀取每 100 條分支一點。派工與工人共用同一份額度。照第 8 節的頻率，一小時最多約 360 次查詢乘頁數 |
| 預設分支被改寫歷史，或換了預設分支 | 記成已合併的可能變成沒併，那條分支的規格會看不到。刪掉記憶檔就重問 |

沒有要廠主回答的題目。

## 12. Requirements Traceability

| 驗收條件 | Boundary |
|---|---|
| 1.1, 1.2, 1.3, 1.4 | A |
| 2.1, 2.2, 2.4, 2.5 | A |
| 2.3 | A、B、C |
| 2.6 | B |
| 2.7, 2.8 | A、B |
| 2.9 | A |
| 2.10 | C |
| 2.11 | A |
| 3.1, 3.2, 3.3, 3.4 | A |
| 4.1 | A、B、C |
| 4.2, 4.3, 4.4 | A |
