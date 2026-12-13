# 需求文件 — showcase-settings

## 專案描述

展示版的設定選單現在是空的：`SettingsContent` 在展示版直接回傳 `null`，因為 `/api/settings` 不收進快照。

廠主要展示版也保留設定選單的內容，呈現目前選到的值，只是全部唯讀。廠主原話：「展示版的定選單內容也都要保留 要呈現目前選到的 只是全部都readonly 不能改」。

做法是把 `/api/settings` 的結果收進展示版快照，再讓設定選單在展示版照常畫出工人數、決定模式、各站開關，但所有控制項都不能操作。

## 範圍界定

**本次範圍包含：**
- 快照收進 `/api/settings`，只收結構化欄位，不收 `factory_sha`
- 展示版的設定選單畫出工人數、決定模式、各站開關，內容是快照裡目前選到的值
- 展示版的設定選單全部唯讀：沒有儲存、還原，也不開放鬆綁確認視窗
- 拿掉 `allowlist.mjs` 裡 `/api/settings` 的拒收規則，並更新那一條的理由

**本次範圍不包含（相鄰但不擁有）：**
- 展示版的設定選單版面改動：這一筆沿用現有版面，只把控制項改成不能操作，所以不出畫面方案
- 新增或改動 `factory.json`、`gates.json` 的欄位：快照只讀 server 已經算好的 `GateSettings`，不碰來源檔
- 展示版以外的設定行為（本機版的讀取、儲存、鬆綁確認）：不變
- 版本與通知進展示版：廠主 2026-12-13 已決定不收，沿用

**沒有人答，照建議走：**

| 題目 | 建議 | 猜錯了要改哪裡 |
|---|---|---|
| `factory_sha` 要不要收 | 不收。唯讀沒有儲存，用不到比對值 | `scripts/showcase/filter.mjs` 的欄位表 |
| 讀不到設定（`status` 不是 `ok`）時快照放什麼 | 放 `status: "unreadable"`，`error` 換成固定字，不帶原文。原文可能含路徑與狀態碼 | 同上 |
| `always_stop`、`reviewed_label` 要不要收 | 收。它們是 `gates.json` 的公開規則，畫面的唯讀內容不用它們，但不收的話快照要另外裁剪 | 同上 |

## Requirement 1: 快照收進設定

**User Story:** 身為廠主，我希望展示版的快照帶著目前的設定，以便展示版的設定選單有東西可以畫。

#### Acceptance Criteria

1. When 快照產生時，the 快照工具 shall 讀 `/api/settings` 並把結果寫進快照與 manifest。
2. The 快照工具 shall 只收 `GateSettings` 的結構化欄位，不收 `factory_sha`。
3. If `/api/settings` 回的 `status` 不是 `ok`, then the 快照工具 shall 把 `error` 換成固定字，不帶原文。
4. The 快照工具 shall 讓設定的每一個字串欄位都過機密掃描與路徑改寫，跟其他快照檔同一套。
5. The 快照工具 shall 不再把 `/api/settings` 列在拒收清單裡。

## Requirement 2: 展示版畫出目前的設定

**User Story:** 身為看展示版的人，我希望設定選單照樣有內容，以便知道這座工廠現在是怎麼設的。

#### Acceptance Criteria

1. When 展示版開啟設定選單, the 設定選單 shall 畫出工人數、決定模式、各站開關。
2. The 設定選單 shall 在展示版畫出快照裡目前選到的值。
3. When 快照的 `preset` 對到某個模式, the 設定選單 shall 標出那個模式為選取。
4. When 快照的各格不對到任何模式, the 設定選單 shall 照本機版標出「自訂」。
5. If 快照的設定是 `unreadable`, then the 設定選單 shall 顯示設定讀不到與固定的原因字。

## Requirement 3: 展示版的設定全部唯讀

**User Story:** 身為廠主，我希望展示版的設定選單不能改，以便展示版任何操作都不會動到工廠。

#### Acceptance Criteria

1. The 設定選單 shall 在展示版讓工人數輸入框、模式選擇、每一個開關都不能操作。
2. The 設定選單 shall 在展示版不畫儲存與還原按鈕。
3. The 設定選單 shall 在展示版不送出任何 `/api/settings` 的寫入請求。
4. The 設定選單 shall 在展示版不開放鬆綁確認視窗。

## Requirement 4: 其他畫面不被設定拖著變

**User Story:** 身為廠主，我希望設定進了快照之後，展示版其他畫面的行為不變，以便這一筆只動設定選單。

#### Acceptance Criteria

1. When 展示版載入, the 展示版 shall 讀設定一次，不輪詢。
2. The 展示版 shall 讓任務頁、新任務視窗、決定頁在有設定之後仍然不開放任何寫入動作。
