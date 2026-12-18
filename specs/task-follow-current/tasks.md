# 實作任務 — task-follow-current

- [x] 1. 跟隨狀態
- [x] 1.1 草稿倉庫回報「有沒有字」
  - `DraftStore` 的 store 加 `filled()`：任何一筆草稿 trim 之後非空回 true。沒有 provider 時回 false
  - 可觀察完成狀態：測試看得到：沒有草稿、只有空白，`filled()` 是 false；有一筆有字是 true；清成空字串又變 false；沒有 provider 的元件不報錯
  - _Requirements: 3.1, 3.2_
  - _Boundary: 跟隨狀態_
- [x] 1.2 `useFollow` 與 `followView`
  - 新增 `src/web/task/useFollow.ts`，照 design 6.1 的表算 `following`、`shown`、`mode`、`newsStation`、`follow()`、`pause()`
  - _偏離原計畫：design 沒有列「網址帶的站走不到」的輸入，也沒有 `followView` 純函式。實際加了 `number`、`requestedOk` 兩個輸入，邏輯全放在 `useFollow` 裡，沒有另外拆純函式。`DraftStore` 除了 store 的 `filled()`，另匯出 `useDraftFilled()` 讓元件讀。_
  - `anchor` 在 `settled` 之後才第一次記下
  - 網址帶了走不到的站而 `settled` 已經 true，補成不帶站；`settled` 還沒 true 不補
  - 可觀察完成狀態：`useFollow.test.tsx` 涵蓋 design 6.1 表的每一列：跟隨中沒字（`shown` 跟上 `current`）、跟隨中有字且站換了（凍住、`mode` 是 `news`）、字清掉後跟上、暫停且沒換（`paused`）、暫停且站換了（`news`）、點到的站就是 `current`（走 `follow()`）、任務已關掉（`none`）、網址有 run 段（暫停）。`follow()` 把網址換成不帶站，`pause(key)` 換成帶站，兩者都是 replace，不新增歷史
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.2, 2.3, 2.4, 3.1, 3.2, 4.2_
  - _Boundary: 跟隨狀態_
  - 驗證：沒有可操作的畫面。證據指向測試

- [x] 2. 任務頁接線與按鈕
- [x] 2.1 `FollowButton`、接線、拿掉頂端按鈕
  - _偏離原計畫：`useFollow` 的 `follow()` 只改 ref 與網址，跟隨中而輸入框有字時網址不變、不會重畫，按鈕按了沒反應。加了一個重畫用的 state。另外 `DraftProvider` 上移後以編號當 key，換任務照樣清草稿。_
  - _偏離原計畫：網址不再補站之後，有正在跑的輪時右欄的 `useRunningRecord` 每次渲染回一個新的「讀取中」物件，讓 `RunRail` 的 effect 一直重跑、頁面無限重畫（`taskPage.budget.test.tsx` 卡死）。改成回同一個物件。這個檔案不在原計畫裡，但不改任務頁會卡死。另外 `backButton.test.tsx` 與兩支樣式測試跟著新行為調整。_
  - _確認結果：`Review`、`Triage`（回答、補充）、`WontDo` 送出後都沒有把草稿清成空字串，沒有改（範圍外），寫在 PR 說明。_
  - 新增 `FollowButton.tsx`，照 design 6.3 的表與 `docs/design/task-follow-current/mock.html`，放進 `TaskPage` 的左欄、`StepRail` 後面，上方一條分隔線
  - `DraftProvider` 上移到 `TaskPage`，`TaskPageBody` 改用 `useFollow` 決定選中的站、`select` 與網址；拿掉 `showGoto` 與舊的補網址 effect
  - `ThreeColHead` 拿掉 `showGoto`、`onGoto` 與那一行；`styles.css` 拿掉 `.three-col-head-line`、`.three-col-head-goto`，加按鈕樣式
  - 改 `TaskPage.test.tsx`；`clickableHover.test.ts`、`columnsStyle.test.ts` 若點名了被拿掉的 class 一起改
  - 實作站確認 `Review`、`Triage`、`WontDo` 送出後草稿會清成空字串（design 第 11 節）；沒清的那一處在 PR 說明寫出來，不自己擴大範圍
  - 可觀察完成狀態（測試看得到）：
    - 網址不帶站時，顯示正在進行的站，按鈕是「跟隨中」，點了網址不變
    - 點別的站後網址帶站，按鈕是「已暫停跟隨」，按下去網址回到不帶站
    - 暫停中正在進行的站換了，按鈕是「有新進度：」加站名
    - 點左欄正在進行的那一站，網址回到不帶站
    - 網址有 run 段時按鈕是暫停
    - 輸入框有字、站換了：畫面不換，按鈕是「有新進度」；清空後換；按按鈕馬上換且草稿還在
    - 頂端找不到「前往目前位置」；已關掉的任務找不到跟隨按鈕
    - 切換跟隨與暫停沒有增加請求數（`taskPage.budget.test.tsx`）
    - 兩段字（預設與移上去）都在按鈕裡，CSS 有 `:hover` 換字的規則
  - 驗證站證據：電腦版任務頁錄一段：跟隨中站往前走自動切過去、點別的站出「已暫停跟隨」、暫停中站往前走出「有新進度」、按按鈕回到跟隨；移上去的紫色換字、脈動小點
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 4.1, 4.2_
  - _Boundary: 任務頁接線與按鈕_

## 跟別的規格重疊

push-spec 沒有列出重疊的規格。`specs/task-head-stepper/`（#1988）也改 `ThreeColHead.tsx` 與 `styles.css`，但它已經上線，這一筆不用等。

## 順序

2.1 要等 1.2：它用到 `useFollow`。開子任務時第 2 塊 `--blocked-by` 第 1 塊。
