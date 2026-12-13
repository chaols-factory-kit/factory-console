# 實作任務 — showcase-settings

- [x] 1. 快照收進設定
- [x] 1.1 快照讀 `/api/settings`，裁欄位，換掉 `error`
  - `allowlist.mjs`：`FIXED_PATHS` 加 `/api/settings`，`DENY_RULES` 拿掉設定那一條，註解寫新的理由
  - `snapshot.mjs`：讀到設定後只留 `status`、`error`、`gates`、`presets`、`cells`、`preset`、`parallel`、`legacy`、`saveable`、`always_stop`、`reviewed_label`；`status` 不是 `ok` 時 `error` 換成固定字 `設定讀不到`；再進既有的 `filterValue`
  - `snapshot.test.mjs`：加設定相關案例，請求預算上限加一
  - 可觀察完成狀態：用假 API 跑一輪快照，輸出目錄有 `api/settings.json`、manifest 的 `files` 有 `/api/settings`；檔裡找不到 `factory_sha`，也找不到回應裡多塞的未知欄位；回應 `status` 為 `unreadable` 且 `error` 含路徑與狀態碼時，輸出的 `error` 只有固定字；設定裡塞 `ghp_` 開頭字串時那個欄位變成 `REMOVED`；`isDenied("/api/settings")` 為 `false`，其他三條拒收仍為 `true`；請求數測試的上限比原本多一，且不隨任務筆數增加
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 4.1_
  - _Boundary: 快照收進設定_

- [ ] 2. 設定選單唯讀
- [ ] 2.1 展示版畫出快照裡的設定，全部唯讀
  - `SettingsContent.tsx`：拿掉展示版的 `return null` 與掛上時 `if (SHOWCASE) return`；展示版讓 `NumberInput`、`SegmentedControl`、每個 `Switch` 不能操作；不畫存檔列，不掛 `LoosenDialog`
  - `SettingsContent.test.tsx`：加展示版案例
  - 這一塊依賴第 1 塊的快照；確認展示版的其他畫面在有設定之後仍不開放寫入，必要時補測試
  - 可觀察完成狀態：`SHOWCASE` 為真、`load` 回快照形狀時，畫面有工人數、模式選項、各站開關，值等於快照；模式標選取，對不到模式時有「自訂」；`status` 為 `unreadable` 時畫出「設定讀不到：設定讀不到」之類的固定原因字；工人數輸入框、模式選擇、每個開關都是 `disabled`；DOM 裡沒有「儲存」「還原」按鈕；對控制項嘗試操作後，`save` spy 沒被叫、沒有確認視窗；推進計時器後 `load` 的呼叫次數仍是一次；既有展示版的任務頁、新任務視窗、決定頁測試，在 `GateSettingsContext` 給非 `null` 設定的案例下，仍沒有任何寫入控制項
  - 驗證站證據：展示版預覽開設定選單的錄影，看得到現值與不能操作的控制項
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2_
  - _Boundary: 設定選單唯讀_

## 跟別的規格重疊

沒有已知重疊。
