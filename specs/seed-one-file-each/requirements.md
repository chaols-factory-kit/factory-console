# 需求文件 — seed-one-file-each

## 專案描述

預覽用的任務與 PR 初始資料，現在各是一個大檔（`seed/issues.json`、`seed/pulls.json`、`seed/pull-details.json`）。每一筆要加預覽情境的任務，都把新的一筆加在同一個陣列的尾巴，並行的任務就在同一幾行衝突。

起因：#2564（PR #2571）一天內被派工退回實作兩次，都是 `seed/issues.json` 跟 `main` 衝突。12-16 以後，`seed/issues.json` 被改了 22 次，`seed/pulls.json` 與 `seed/pull-details.json` 17 次。

這一筆把它們拆成一筆一檔，照 `seed/timeline/<編號>.json` 已有的做法。廠主：「改成seed/issues/<編號>.json 不會有問題?」「好，開一筆」。

這是搬資料與改讀取的整理，預覽的畫面與內容不變。

## 範圍界定

**本次範圍包含：**
- 任務初始資料拆成 `seed/issues/<編號>.json`，拿掉 `seed/issues.json`
- PR 初始資料拆成一筆一檔，拿掉 `seed/pulls.json`
- `seed/pull-details.json` 一樣拆成一筆一檔，拿掉原檔（它是以 PR 編號為鍵的一個大檔，同樣的衝突）
- 一個共用的讀取函式，`seed.ts`、`scripts/seed-verify.mjs` 與直接開檔讀的測試都改用它
- 測試裡寫死的任務編號清單改成從 `seed/` 讀
- `docs/tech-spec.md` 講到舊檔的地方改成新位置

**本次範圍不包含（相鄰但不擁有）：**
- 已經 `done` 的規格（`specs/*/`）裡提到 `seed/issues.json` 的文字：那些是當時的紀錄，改了就跟當時上線的東西對不上
- `docs/design/` 底下設計稿裡提到舊檔的文字：它是廠主給的稿，不是這一筆的資料
- 其他 `seed/` 底下的檔案（`merge-queue.json`、`standing.json` 等）：它們不是並行任務常常同時加資料的地方，這一筆不動
- 任務內文的資料內容（欄位、值）：只搬動，不改內容

## 採用建議之事項

沒有。任務的「待釐清事項」寫「沒有」。

下面兩處是任務原話沒寫明、本規格自己定的，廠主核准時可以改：

| 事項 | 這裡的定法 | 改的話要改哪裡 |
|---|---|---|
| `seed/pull-details.json` 也拆 | 驗收 2 寫「若同樣是一個大檔也算」，它是大檔，所以拆 | Requirement 1 第 3 條與範圍包含那一條 |
| PR 一檔的檔名 | `seed/pulls/<編號>.json`，跟任務同一個做法 | design 第 5 節 |

## Requirement 1: 初始資料一筆一檔

**User Story:** 身為廠主，我希望並行的任務各加各的預覽資料時不會互相衝突，以便派工不再因為初始資料被退回實作。

#### Acceptance Criteria

1. The 預覽 shall 從 `seed/issues/<編號>.json` 讀任務的初始資料，一筆任務一個檔，`seed/issues.json` 不再存在。
2. The 預覽 shall 從一筆一檔的 PR 初始資料讀 PR，`seed/pulls.json` 不再存在。
3. The 預覽 shall 從一筆一檔的 PR 細節資料讀 PR 細節，`seed/pull-details.json` 不再存在。
4. When 兩個分支各加一個編號不同的任務初始資料, the 兩個分支 shall 合併時不衝突。
5. If 兩個分支挑到同一個編號, then Git shall 報衝突，不會悄悄變成兩筆同號。

## Requirement 2: 預覽內容不變

**User Story:** 身為廠主，我希望拆完之後預覽看起來跟拆之前一樣，以便不用重新確認每個畫面。

#### Acceptance Criteria

1. The 預覽 shall 讓任務出現的順序跟拆之前一樣。
2. If 畫面沒有自己排序, then the 讀取函式 shall 照固定規則排序，並在 PR 內文寫明規則。
3. The 預覽 shall 讓現有的預覽情境錄出來跟拆之前一致。
4. The 拆完的每一筆資料 shall 內容與拆之前那一筆相同，只有位置不同。

## Requirement 3: 只有一個讀取函式

**User Story:** 身為開發者，我希望初始資料只有一個地方知道怎麼讀，以便之後換位置不用改十幾處。

#### Acceptance Criteria

1. The `seed.ts` shall 用共用的讀取函式讀任務、PR 與 PR 細節的初始資料。
2. The `scripts/seed-verify.mjs` shall 用同一個讀取函式。
3. The 直接開檔讀這些初始資料的測試 shall 用同一個讀取函式，不再各自讀檔。
4. If 初始資料的檔案缺少或不是合法 JSON, then the 讀取函式 shall 失敗並指出是哪一個檔。

## Requirement 4: 測試不寫死編號

**User Story:** 身為開發者，我希望新增預覽任務不用改測試裡的編號清單，以便並行的任務不會又在測試檔衝突。

#### Acceptance Criteria

1. The 測試（例如 `src/server/routes.tasks.test.ts`）shall 從 `seed/` 讀出任務編號清單來比，不寫死編號。
2. When 在 `seed/issues/` 新增一個任務, the 這些測試 shall 不用改就仍然通過。

## Requirement 5: 文件與檢查照舊綠

**User Story:** 身為廠主，我希望文件講的位置是對的，而且檢查沒有變少。

#### Acceptance Criteria

1. The `docs/tech-spec.md` shall 把講到 `seed/issues.json`（以及 PR 兩個舊檔）的地方改成新位置。
2. The `npm run seed:verify` shall 在拆完之後通過，檢查項目不比拆之前少。
3. The 全部測試 shall 在拆完之後通過。
