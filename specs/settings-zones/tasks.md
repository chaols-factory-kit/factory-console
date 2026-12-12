# 實作任務 — settings-zones

- [x] 1. 設定分開存（server）
- [x] 1.1 `patch` 與 `commitFactoryJson` 可以只改一個欄位
  - `patch` 的 `cells`、`parallel` 各自可省略，至少一個；沒送的欄位原文一字不動，重新解析後與「原檔只改有送的欄位」深度比對
  - `commitFactoryJson` 只驗有送的欄位；commit 訊息照改了哪個寫（只五格、只工人數、兩個）
  - 可觀察完成狀態：`factoryJson.test.ts` 只給五格時 `parallel` 與 `autopilot` 的原文不變、只給工人數時 `gates` 不變、兩個都不給回失敗；`factoryJson.event.test.ts` 看得到只改一個欄位時的 PUT 內容與三種 commit 訊息
  - _Requirements: 4.5, 4.6_
  - _Boundary: 設定分開存（server）_
- [x] 1.2 `/api/settings` 收兩種請求
  - 只有 `cells` + `sha`、只有 `parallel` + `sha`、兩個都有（舊行為）都收；兩個都沒有回「缺少五格或工人數」
  - 可觀察完成狀態：路由測試對四種請求各有一個斷言，只有 `parallel` 的請求不會觸發讀 `gates.json`
  - _Requirements: 4.5, 4.6, 2.4_
  - _Boundary: 設定分開存（server）_

- [x] 2. 外觀改名
- [x] 2.1 「色彩」改「外觀」，「最大工人數量」改「工人數」
  - _偏離原計畫：完成狀態要求 `src` 搜不到「最大工人數量」，所以另外改了 `SettingsContent.tsx` 的標題、`aria-label`、空白原因字，與 `writer.ts`、`actions.ts` 的錯誤訊息，以及 `SettingsContent.test.tsx` 的選擇器。_
  - `SettingsMenu.tsx` 頂端標題、`ThemeMenu.tsx` 與 `ThemeSwitch.tsx` 的 `aria-label`；對應測試（`SettingsMenu.test.tsx`、`ThemeMenu.test.tsx`、`MobileShell.test.tsx`）
  - `SPEC.md` 第 54、98 行與 `docs/tech-spec.md` 第 138 行、`src/shared/model.ts` 註解的「最大工人數量」改「工人數」；不動 `SPEC.md` 任何一條不變量
  - 可觀察完成狀態：`src` 與 `SPEC.md`、`docs/tech-spec.md` 搜不到「最大工人數量」，`src/web` 的畫面字與 `aria-label` 搜不到「色彩」（`colorScheme` 的測試描述與程式註解不算）；`specs/` 底下舊的不動
  - _Requirements: 1.1, 1.2, 7.1, 7.2, 7.3_
  - _Boundary: 外觀改名_

- [x] 3. 設定內容版面與各自存檔
- [x] 3.1 工人數區
  - 標題與 `aria-label`「工人數」，輸入框兩位數寬並靠右，沒有設定時空白，不放「沒有設定」；空白的原因字改成「請填工人數，1 到 32 的整數」
  - 改了才在輸入框正下方出現小一號的「還原」「儲存」；儲存只送 `{ parallel, sha }`，成功後只換工人數草稿
  - 可觀察完成狀態：`SettingsContent.test.tsx` 看得到：沒改時沒有還原與儲存；改了數字才出現，且在輸入框同一區內、輸入框之後；空白、0、33、小數不開放儲存並寫原因；儲存的請求 body 沒有 `cells`；不跳確認對話框
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 4.2, 4.3, 4.6, 4.8_
  - _Boundary: 設定內容版面與各自存檔_
- [x] 3.2 決定模式區的文字與開關
  - 拿掉副標「開啟=自動決定」與說明；模式小字改「n 關自動」（n 是 `auto` 的個數），全 `auto` 寫「全自動」，全 `stop` 寫「全親自」
  - 規格那一列只有圖示與站名，沒有開關；三個子關卡各一個；拿掉站列開關的混合狀態
  - 開關用 `onLabel`「自動」、`offLabel`「親自」，全部同一個大小（寬 52、高 24），靠右、右緣同一條線；「讀不懂」放在同一個位置不畫開關
  - 可觀察完成狀態：`SettingsContent.test.tsx` 看得到：沒有舊的副標與說明；四個模式的小字各是對的數字，兩端是「全自動」「全親自」；規格那一列沒有 `[role=switch]`、它底下有三個；`stop` 的開關標「親自」、`auto` 的標「自動」；樣式檢查 `.settings-switch` 同寬同高、位在固定寬度的右側欄
  - 驗證站證據：設定選單打開的畫面，錄到所有開關右緣在同一條線上、規格列沒有開關
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_
  - _Boundary: 設定內容版面與各自存檔_
- [x] 3.3 決定模式區自己的還原與儲存，兩區各存各的
  - 存檔列移進決定模式區底部（虛線、「決定模式有改動，還沒存」、較大的按鈕）；拿掉 `saveSlot` 與 `.settings-popover-foot`；外觀沒有存檔
  - 儲存只送 `{ cells, sha }`；放寬仍先跳 `LoosenDialog`；存完讀回，只換剛存那一區的草稿，另一區草稿與它的存檔列留著；一區在送時另一區的儲存不開放；含「別人先改了」的失敗重讀，只換那一區
  - 關掉選單再打開是已存值
  - 可觀察完成狀態：`SettingsContent.test.tsx` 看得到：沒改時沒有存檔列；改了才出現且在決定模式區內；請求 body 沒有 `parallel`；工人數與決定模式都改了，存其中一區之後另一區的草稿與存檔列還在；改鬆才跳對話框；`SettingsMenu.test.tsx` 改了沒存關掉再打開，輸入框與開關是已存值
  - 驗證站證據：兩區各改一個，只存工人數，決定模式的存檔列還在
  - _Requirements: 4.1, 4.4, 4.5, 4.7, 4.8, 4.9, 5.1, 5.2_
  - _Boundary: 設定內容版面與各自存檔_

- [ ] 4. 占位對齊
- [ ] 4.1 讀取中的占位與改完的版面一致
  - 等 #1106 的設定占位已在 code 裡才做。把占位對齊：一列工人數、一排四個模式、規格標題列（沒有開關）加三個子關卡、審查一列、驗證一列、開關欄同大小同位置
  - 這一筆比 #1106 先合併的話，這一塊不做，由 #1106 的設定占位對齊；關任務的留言寫明
  - 可觀察完成狀態：`SettingsContent.test.tsx` 在 load 未回來時，占位裡規格列沒有開關位置，子關卡、審查、驗證各有開關位置，數量與讀好之後一致；load 回來後換成內容
  - _Requirements: 6.1, 6.2, 6.3_
  - _Boundary: 占位對齊_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1094（`loading-placeholder`，它的第 3 塊是 #1106） | 不是，只是改同一個檔案：`SettingsContent.tsx`、`SettingsContent.test.tsx`、`styles.css` | 不用等。只有第 4 塊 `--blocked-by` #1106 本身 |
