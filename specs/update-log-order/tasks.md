# 實作任務 — update-log-order

- [x] 1. 資料
- [x] 1.1 `update.json` 多讀一欄 `tier`，API 多 `tier` 與 `severity`
  - `src/shared/update-log.ts`：加 `UpdateLogTier`（`added`、`improved`、`fixed`），`UpdateLogItem` 加 `tier`、`severity`。
  - `src/server/update-log/update-log.ts`：`parseSpecUpdate` 讀 `tier`；`tier` 不是三個值之一時當 `null`，其他欄位照讀，不讓整份回 `null`。
  - 有規格的 `severity` 取主任務與子任務裡最高的，用 `deriveSeverity` 與 `compareSeverity`；讀不到的那一筆略過；沒有規格只看自己。
  - 可觀察完成狀態：單元測試證明三個合法值各自帶出、壞值與缺值都是 `null` 而且該則的 `missing` 仍是 `false`（只要 `title`、`summary`、`minor` 沒問題）；主任務一般、子任務重大時 `severity` 是重大；沒有規格的任務 `severity` 只看自己；所有等級都讀不到時 `severity` 是 `null`。
  - _Requirements: 1.1, 1.2, 1.3, 4.2, 4.5, 6.4_
  - _Boundary: 資料_

- [x] 2. 初始資料
- [x] 2.1 預覽的初始資料涵蓋五種情況，涵蓋檢查數得出來
  - `seed/` 新增規格與 `update.json`（名稱用 `ulog-t` 前綴，不動現有的）與任務、等級標籤，涵蓋：
    - 一天有新增、改進、修正各至少一則，寫入順序與顯示順序不同
    - 一天新舊混合：有的有 `tier`、有的沒有
    - 一天沒有任何一則有 `tier`
    - 重大與重要各一則，其中一則的等級由子任務帶來
    - 沒有規格的任務：功能與修錯各一則
  - `scripts/seed-verify.mjs` 的更新日誌涵蓋那一段，加數這五種；數字從 `seed/` 讀，不寫死。
  - 可觀察完成狀態：`seed-verify` 跑出的結果列出這五種各至少一個，少一種就紅；現有的涵蓋檢查與測試仍然全綠。
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_
  - _Boundary: 初始資料_

- [x] 3. 列表畫面
- [x] 3.1 排序、標籤、等級標示
  - `src/web/updatelog/model.ts`：加層的對應（`tier` 優先，否則功能與文案是改進、修錯是修正）；`dayGroups` 一天裡有任何一則 `tier` 不是 `null` 才依新增、改進、修正排，穩定排序，小事在最後；整天都沒有就維持輸入的順序。
  - 標籤：`tier` 有值用新的；沒有 `tier` 而有規格用舊的；沒有規格用對應過的新標籤。三層顏色：新增綠、改進藍、修正灰（`updatelog.css`）。
  - 標題後面：`severity` 是重大或重要才畫，用現有的 `SeverityBadge`，不新寫樣式。桌面與手機都有。
  - 不動日期分組、一頁一週、縮圖、燈箱、搜尋、證據篩選，不加分組標題，不改內頁。
  - 可觀察完成狀態：單元測試涵蓋三層齊、新舊混合、整天都沒有 `tier`（順序照輸入）、同一層保持輸入順序、小事在最後、等級不影響順序；元件測試看得到三種標籤、重大與重要有等級標示而留意、一般與 `null` 沒有、手機同樣成立、沒有規格的功能顯示「改進」。
  - 驗證站證據：預覽裡一天有三層且顯示順序與寫入順序不同的畫面（桌面與手機）；新舊混合的一天，舊的則仍是舊標籤。
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 3.1, 3.2, 3.3, 3.4, 4.1, 4.3, 4.4_
  - _Boundary: 列表畫面_
- [x] 3.2 「類型」篩選換成新增、改進、修正
  - `Filter.kinds` 的型別換成層；`KINDS`、`KIND_FILTERS` 相關的選項換成三個；比對用層的對應，所以沒有 `tier` 的舊的則依對應落在改進或修正；選項後的數字用同一個對應算。
  - 網址的 `kind` 只認 `added`、`improved`、`fixed`；舊的 `feature`、`bug`、`copy` 與其他值丟掉，不報錯。
  - 可觀察完成狀態：測試證明選單只有三個選項且可以多選；選「改進」時沒有 `tier` 的功能與文案也出現，選「修正」時沒有 `tier` 的修錯也出現；舊網址參數被丟掉而頁面正常；證據篩選、搜尋、分頁行為的既有測試不變。
  - 驗證站證據：預覽裡選「改進」後，列出的包含舊的功能與文案。
  - _Requirements: 5.1, 5.2, 5.3, 5.4_
  - _Boundary: 列表畫面_

- [x] 4. 文件
- [x] 4.1 `CLAUDE.md` 寫明這一欄，舊規格標明被取代
  - `CLAUDE.md`「更新日誌誰寫」：有規格的功能，規格站寫 `update.json` 多填 `tier`（值與三層各自的判斷）；沒有規格的任務不填，由類型對應；欄位表多一列。不改 `fac-*`。
  - `specs/update-log-redesign/requirements.md` 的 Requirement 3 第 4 條加一行註記：類型選項已被 `update-log-order` 取代。只加註記，不改原條文。
  - 可觀察完成狀態：`CLAUDE.md` 的那一節含 `tier` 的三個值與三層的判斷，以及沒有規格的任務不填；`specs/update-log-redesign/requirements.md` 那一條底下有指向 `update-log-order` 的註記；`git diff` 沒有碰任何 `.claude/skills/fac-*`。
  - _Requirements: 1.4, 1.5, 1.6, 6.1, 6.2, 6.3, 7.1, 7.2_
  - _Boundary: 文件_

## 子任務的順序

| 塊 | 等誰 | 理由 |
|---|---|---|
| 1 資料 | 無 | 先加欄位 |
| 2 初始資料 | 1 | 涵蓋檢查用組裝函式算，要先有新欄位 |
| 3 列表畫面 | 2 | 驗證站要有東西可以錄；也用到 1 的欄位 |
| 4 文件 | 3 | 7.2 是實作做完才標；規則要對得上做出來的樣子 |

## 跟別的規格重疊

`push-spec.sh` 若列出重疊的規格，在這裡一個編號一列補上。目前沒有被列出。
