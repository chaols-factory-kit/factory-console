# 實作任務 — stop-if-ui

- [x] 1. A. 三個值的型別、讀與判斷
- [x] 1.1 型別與鬆緊判斷
  - `src/shared/model.ts`：`GateCell` 加 `"stop-if-ui"`，`GateSettings.presets[].gates` 的值同步，`WaitingItem` 加 `has_ui?: true`
  - `src/shared/effective.ts`：加 `REQUIREMENTS_GATE = "requirements"`；`isLoosening` 與 `releasedGates` 改成比 stop < stop-if-ui < auto 的鬆緊
  - 可觀察完成狀態：單元測試涵蓋鬆緊表：stop→stop-if-ui、stop→auto、stop-if-ui→auto 是改鬆；stop-if-ui→stop、auto→任何值、unreadable 起頭都不是
  - _Requirements: 3.5, 3.6, 3.7_
  - _Boundary: A. 三個值的型別、讀與判斷_
- [x] 1.2 讀設定與存檔驗值
  - `src/server/settings/gates.ts`：`dispatch.gates` 與 `gates.json` 模式都認三個值；`stop-if-ui` 只准在 `requirements`
  - `src/server/events/writer.ts`：`commitFactoryJson` 驗值認三個值，同一條規則
  - 可觀察完成狀態：測試顯示 `requirements: "stop-if-ui"` 讀得懂、存得進 `dispatch.gates`；`design: "stop-if-ui"` 那一格讀成 `unreadable` 而別格照常；存檔送別格的 `stop-if-ui` 被拒；`gates.json` 模式裡別格出現它整份讀不懂
  - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - _Boundary: A. 三個值的型別、讀與判斷_
- [x] 1.3 判停不停與任務頁顯示
  - `src/shared/handling.ts`：`handlingOf` 在 `requirements` 格值為 `stop-if-ui` 時，`item.has_ui === true` 回 owner，否則回 auto；其他格出現它回 owner
  - `src/web/settings/GateCard.tsx`：三個值的字（人決定、有畫面才停、自動決定）；`gateTestKit.tsx` 值型別同步
  - 可觀察完成狀態：測試顯示有畫面 → owner、沒有 → auto；任務貼模式標籤時照標籤的值算，蓋過全域；任務頁顯示「有畫面才停」而不是「讀不懂」。這一塊合併後沒有人填 `has_ui`、也沒有人設 `stop-if-ui`，畫面行為不變
  - _Requirements: 2.5, 2.6, 3.4_
  - _Boundary: A. 三個值的型別、讀與判斷_

- [x] 2. B. server 標出有畫面（等 A）
- [x] 2.1 等待項目填 `has_ui`
  - `src/server/line/waiting.ts`：`specGateWaiting` 對到的規格目錄在規格檔案清單裡有 `specs/<feature>/ui/` 開頭的任何檔案，就在該筆每個 spec-gate 項目填 `has_ui: true`
  - 不新增請求，只掃已經讀進來的清單路徑
  - 可觀察完成狀態：測試顯示有 `ui/` 檔 → 帶 `has_ui`；沒有、只有別的目錄、沒有 `ui/` → 不帶；清單是空的 → 沒有項目；一筆任務不在等規格關卡 → 沒有 spec-gate 項目；請求預算測試顯示一輪算等待項目時 reader 的呼叫與讀檔次數不超過改之前的上限
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - _Boundary: B. server 標出有畫面_
- [x] 2.2 初始資料多一個 `ui/` 檔
  - `seed/specs/alpha/ui/draft.html`：一行假內容。其他 seed 規格不加
  - 可觀察完成狀態：seed 來源的規格檔案清單含 `specs/alpha/ui/draft.html`；`alpha` 對到的任務，等待項目帶 `has_ui`；其他在等規格關卡的 seed 任務不帶；全部測試綠（數 seed 檔案數量的測試已跟著改）
  - 驗證：沒有可操作的畫面（卡片的畫面在 D）
  - _Requirements: 1.1_
  - _Boundary: B. server 標出有畫面_

- [ ] 3. C. 設定頁三段式（等 A）
- [ ] 3.1 「需求」那一格換三段式
  - `src/web/settings/SettingsContent.tsx`：`g.id === "requirements"` 那一格用 `SegmentedControl`，順序人決定、有畫面才停、自動決定；底下一行字隨選中的值換（人決定寫明有沒有畫面都停）；其他四格維持開關；`released` 用 A 的 `releasedGates`；值是 `unreadable` 顯示「讀不懂」
  - 展示版（`SHOWCASE`）唯讀
  - 可觀察完成狀態：元件測試顯示需求那一格有三個選項、其他四格是開關、四個值的說明字都在、選中 `stop-if-ui` 存檔送出 `{cells: {requirements: "stop-if-ui", …}}`；從人決定換到有畫面才停會跳嚴重性視窗，從有畫面才停換到人決定不跳
  - 驗證站證據：設定頁截圖，需求那一格三段式，三個值各選一次
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_
  - _Boundary: C. 設定頁三段式_

- [ ] 4. D. 卡片標籤（等 A 與 B）
- [ ] 4.1 待決定卡片與手機首頁的標籤
  - 新增 `src/web/state/UiTag.tsx`，畫「有畫面」；`WaitingList.tsx` 與 `MobileHome.tsx` 的卡片在標題之後畫它，條件是 `line.waiting_items` 有 spec-gate 項目帶 `has_ui`
  - `src/web/styles.css`：標籤 `flex-shrink: 0`，標題照現有樣式截斷
  - 可觀察完成狀態：元件測試顯示帶 `has_ui` 的任務卡片有「有畫面」字，沒帶的沒有任何標籤、也沒有「沒有畫面」；標題很長時標籤節點仍在
  - 驗證站證據：預覽裡 `alpha` 對到的卡片有標籤，標題長度很長的那張標題被截而標籤還在
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6_
  - _Boundary: D. 卡片標籤_

## 依賴

| 塊 | 等誰 | 為什麼 |
|---|---|---|
| A | 無 | 型別與 `has_ui` 欄位在這一塊新增 |
| B | A | 用到 `WaitingItem.has_ui` |
| C | A | 用到 `GateCell` 的新值與 `releasedGates` |
| D | A、B | 用到 `has_ui`；B 之後預覽才有有標籤的卡片可錄 |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1305 merge-queue-visible | 不是，只是改同一個檔案 `src/shared/model.ts`、`src/shared/handling.ts`、`src/server/events/writer.ts`。它加 `PullRequest.queue` 與合併佇列的判斷，這一筆加 `GateCell` 的值、`WaitingItem.has_ui`、`handlingOf` 的一個分支、`commitFactoryJson` 的驗值 | 不用等 |
| #1342 remove-ui-branch-box | 不是，只是改同一個檔案 `src/shared/model.ts`。它拿掉 `Box` 的 `"畫面稿"`，這一筆不碰 `Box` | 不用等 |
