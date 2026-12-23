# 實作任務 — action-feedback

順序：G 與 A 先，互不等。B 等 G 與 A（證據要用 G 的情境）。C、D 等 A。E 等 G、A、B、C（用 C 的 `ActionButton`）。F1 等 G、A、B、C、D、E。F2 等 F1。

- [x] 1. G. 預覽造動作結果
- [x] 1.1 預覽用的 `seed-action` 參數
  - _偏離原計畫：規格寫在 `route()` 與 `dispatch.ts` 各自讀 `seed-action`，實際做成 `actions.ts` 匯出一個 `seedActionGate`，`app.ts` 用一個中介層掛在所有送出路由之前（含跑派工），所以 `route()` 與 `dispatch.ts` 沒改。行為相同，只讀一處，GitHub 模式不掛。_
  - 只在 seed 模式，`src/server/routes/actions.ts` 的 `route()`、`src/server/routes/dispatch.ts` 與 `src/server/app.ts` 讀請求網址的 `seed-action`。GitHub 模式連看都不看
  - `ok`：回成功，不送任何事件。`fail`：回失敗，原因寫「預覽模擬的送出失敗」。`slow`：等 3 秒再回成功。沒帶或認不得：照現在
  - `src/web/api.ts` 的 `sendAction` 在頁面網址有 `seed-action` 時，原樣加到請求網址上
  - 登記進 `.factory/contract.json` 的 `preview.scenarios`：`name`、`how`、`from`（`specs/action-feedback/`）
  - 可觀察完成狀態：測試裡 seed 模式帶 `seed-action=ok` 打任一個動作路由回 `{ ok: true }` 且沒有送出 GitHub 事件；帶 `fail` 回 `ok: false`；`slow` 在 3 秒後才回；GitHub 模式帶同一個參數行為不變；`contract.json` 的 `preview.scenarios` 有這一條
  - 驗證：沒有可操作的畫面
  - _Requirements: 1.1, 2.1, 3.1_
  - _Boundary: G. 預覽造動作結果_

- [x] 2. A. 送出紀錄與共用 hook
- [x] 2.1 `SendFeed` 與 `useSend` 改寫
  - _偏離原計畫：`SendStatus` 這一塊沒有拿掉「送出中」與失敗文字，因為沒給 `meta` 的既有呼叫端行為要與現在相同，既有測試也在檢查它們；改成只對帶 `meta` 的呼叫端不畫，留給 F1、F2 換按鈕時做。`meta` 多了選填的 `group`（給同一排鎖住用）。請求預算只測了 POST 一次；單筆重抓是 D 塊，`onDone` 預設這一塊還是 `reloadPage`。_
  - 新增 `src/web/feedback/SendFeed.tsx`、`useRowLock.ts`
  - 改 `src/web/actions/common.tsx` 的 `useSend`：多接選填的 `meta`；按下去同一個 tick `pending` 為 true；成功呼叫 `onDone`；失敗不呼叫。`SendStatus` 不再畫「送出中」與失敗文字
  - `reloadPage` 保留匯出
  - `App.tsx` 提供 `SendFeed`
  - 可觀察完成狀態：測試顯示：按下去同一個 tick 就是 `pending`；結果回來之前沒有結果字樣；失敗後 `pending` 回 false；同一個 `group` 其他按鈕 `disabled`；失敗列排最上面、`ok` 列 5 秒後移除、同一個 `actionKey` 的新失敗取代舊的、`dismiss` 只移一列；一次成功動作的請求數不超過 2（請求預算測試）；沒有給 `meta` 的既有呼叫端行為與現在相同，既有測試全綠
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 3.2_
  - _Boundary: A. 送出紀錄與共用 hook_

- [x] 3. B. 右上角那張卡
- [x] 3.1 `GateTip` 長成兩段
  - _偏離原計畫：失敗列的「回到 #N 再按一次」連結是 E 塊（6.1）的事，這一塊沒畫。成功列的勾用圖示，不用文字符號，因為圖示守門測試不准。說明放在 `CONTEXT.md` 的區塊說明（「你送出的」），不是 `src/web/help/` 底下的檔案，因為說明內容讀自那裡。_
  - 改 `src/web/notify/GateTip.tsx`；新增 `src/web/feedback/SendRows.tsx` 與 `SendRows.module.css`
  - 改 `Shell.tsx`、`MobileShell.tsx`：永遠渲染 `GateTip`，由它判斷開不開
  - 手機位置改成右上角、左右各 8px；拿掉舊的位置規則
  - 補 `src/web/help/` 的說明，過 `coverage.test.ts`
  - 可觀察完成狀態：測試顯示：只有送出的結果時沒有「工廠來的」；只有關卡通知時沒有「你送出的」；兩段同時有；右上角的叉關整張；失敗列的叉只關那一列；最後一列成功的移除後卡收掉；超過三列出現「還有 N 則」且點了展開；失敗的在最上面；沒有任何東西時不畫卡。`Shell` 沒給 `feed` 時只畫上段
  - 驗證站證據：桌面與手機的卡，三種情況（只有送出、只有工廠來的、兩段都有）。情境：`seed-action`（任務 1.1 登記的那一條）加 `seed-poll-script=change:single`
  - _Requirements: 2.1, 2.2, 3.1, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.3_
  - _Boundary: B. 右上角那張卡_

- [x] 4. C. 按鈕外觀
- [x] 4.1 `ActionButton` 與樣式
  - 新增 `src/web/feedback/ActionButton.tsx`，依 `docs/design/action-feedback/mock.html`：綠底「✓ 已送出」、成功字樣、同排變灰。樣式寫在 `*.module.css`
  - 不接任何既有按鈕，那是 F1 與 F2 的事；先放一個元件測試
  - 可觀察完成狀態：測試顯示四個 `state`（`idle`、`sent`、`ok`、`locked`）各自的文字與 `disabled`；`sent` 沒有「送出中」也沒有轉圈；`ok` 才有結果字樣；沒有用原生控件（過 `noDefaultControls.test.ts`）
  - _Requirements: 1.1, 1.4, 2.6_
  - _Boundary: C. 按鈕外觀_

- [x] 5. D. 成功後只重抓這一筆
- [x] 5.1 `refreshTask`
  - _偏離原計畫：App 不是把單筆換進 `usePoll` 的 `known`，而是另放一份「重抓結果」蓋在目前那份清單上，清單換成新的（下一次輪詢）就整份丟掉，以輪詢為準，所以沒有動 `mergePoll`。App 只讀一次 `/api/tasks/:number/load`，再把讀到的交給 `useDirectTask.refresh`，不讀第二次（請求預算 2）。重抓的任務不在清單裡時補在後面（抽屜的「找不到」重試用）。目前這一頁判斷也認抽屜開著的那一筆。新增 `detail/readTaskOnce.ts`、`feedback/RefreshTask.tsx`；沒有新增讀 `line.stations` 的檔案，`mergeSlim.test.tsx` 沒改。`useSend` 的預設 `onDone` 仍是 `reloadPage`，換成單筆重抓是 F1、F2 換按鈕時做。_
  - `useFullTask.ts` 與 `useDirectTask.ts` 各加 `refresh`；`App.tsx` 提供 `refreshTask(number)`
  - 取代 `src/web/task/TaskPage.tsx` 的 `onSpecDone = reloadPage` 與 `src/web/taskDrawer/DrawerTask.tsx` 的 `onReread = reloadPage`
  - 目前路由不是這一筆就不抓；抓失敗不換、不報錯
  - 新增或更新 `mergeSlim.test.tsx` 的讀取點清單，如果新增了讀 `line.stations` 的檔案
  - 可觀察完成狀態：測試顯示：成功且還在那一頁會抓一次 `/api/tasks/:number/load` 並換掉那一筆、其他任務不動；已換頁不抓；抓失敗畫面維持原樣、沒有錯誤；兩個入口（從首頁進、直接開網址）行為相同；整個過程沒有 `window.location.reload`
  - _Requirements: 2.3, 2.4, 2.6_
  - _Boundary: D. 成功後只重抓這一筆_

- [x] 6. E. 失敗連結回到按鈕
- [x] 6.1 連結、捲動、閃兩下
  - _偏離原計畫：任務頁網址帶 `?focus=` 時 `parseRoute` 要先拿掉查詢才認得編號，所以 `route.ts` 多了一行。`useSend` 的 `meta` 本來就有 `actionKey`，沒有改；`ActionButton` 多了選填的 `actionKey` 屬性，寫成 `data-action-key`。處理 `focus` 的 `FocusProbe` 放在 `App.tsx` 的登記處裡面。_
  - 新增 `src/web/feedback/focusAction.ts`；`SendRows.tsx` 的失敗列加連結「回到 #N 再按一次」
  - 按鈕帶 `data-action-key`：在 `ActionButton` 與 `useSend` 的 `meta` 對應
  - `focus` 參數用完從網址拿掉；`prefers-reduced-motion` 只換底色
  - 可觀察完成狀態：測試顯示：按鈕在，路由後捲到並出現 `data-flash`，約 1.4 秒後拿掉，且按鈕沒有 `disabled`；按鈕不在，停在頁面最上面、沒有錯誤文字；網址的 `focus` 在處理後不見；沒有任務編號的動作不畫連結
  - 驗證站證據：失敗列點連結、回到按鈕、閃兩下，桌面與手機。情境：`seed-action=fail`（任務 1.1 登記的那一條）
  - _Requirements: 3.3, 3.4, 3.5, 3.6_
  - _Boundary: E. 失敗連結回到按鈕_

- [x] 7. F1. 桌面的按鈕換過去
- [x] 7.1 桌面全部送出點改用共用 hook
  - _偏離原計畫：`useSend` 多回 `stateOf(actionKey)`，給每顆按鈕自己的四種樣子；`send` 多接第三個參數 `over`（同一個 hook 底下好幾顆按鈕各自的 `actionKey`、動作名），`useSend` 多接第三個參數 `transport`（測試與需要自己攔結果的呼叫端換掉送出那一步）。`ChoiceQuestions.tsx`、`ArticleQuestion.tsx` 沒有送出點（只畫選項），沒有改。`Review` 與 `ReviewPanel` 多收選填的 `taskNumber`，失敗列才有「回到 #N」。設定頁與新任務沒有任務編號，成功後不重抓。跑派工按下去時 `useDispatch` 回傳的 `run.running` 先變 true。`AnnotatePage` 本身不呼叫 `sendAction`，所以直接登記進 `SendFeed`。測試用的 `WithFeed` 把右上角的失敗列與成功列攤在旁邊，既有測試改成看它。_
  - 先在 PR 內文列出桌面呼叫 `sendAction(` 與 `useSend(` 的全部檔案與按鈕，與廠主數的 31 比對，差幾個寫差幾個
  - 換：`Merge.tsx`、`Triage.tsx`、`StepBack.tsx`、`Review.tsx`、`WontDo.tsx`、`NewTask.tsx`、`AnswerBar.tsx`、`ChoiceQuestions.tsx`、`ArticleQuestion.tsx`、`Reviewed.tsx`、`ActionDock.tsx`、`SpecBar.tsx`、`TriageButtons.tsx`、`ApprovalBar.tsx`、`GateCard.tsx`、`SettingsContent.tsx`、`AnnotatePage.tsx`、`DispatchButton.tsx`
  - 每一個給 `meta`（任務編號、`actionKey`、白話動作名、`doneLabel`）與 `group`；失敗前綴統一
  - `DispatchButton` 的 `onRun` 按下去立刻鎖住，不等輪詢回報 `running`
  - 動作成功後不再 `reloadPage`，走 `refreshTask`
  - 可觀察完成狀態：測試顯示：上面每個檔案的按鈕按下去都是「✓ 已送出」並鎖住同排；成功後有結果字樣再換按鈕列；失敗回到可按；跑派工按下去同一個 tick 就鎖住；所有按鈕的失敗列標題都是同一個前綴格式；既有測試全綠
  - 驗證站證據：桌面按下去那一刻（已送出、同排鎖住）、換頁後右上角出現成功列並自己消失、失敗列。情境：`seed-action=slow`、`ok`、`fail`（任務 1.1 登記的那一條）
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.5, 2.6, 3.1, 3.2, 3.3, 5.1, 5.2, 5.6_
  - _Boundary: F1. 桌面的按鈕換過去_

- [x] 8. F2. 手機的按鈕換過去
- [x] 8.1 手機全部送出點與守門測試
  - _偏離原計畫：`MobileGatePage.tsx` 沒有送出點，只有「這筆現在不在關卡」那一頁的返回連結「回待決定」，那不是送出成功後的連結，所以沒有拿掉。`MobileStepBack` 的 `onBusy` 屬性拿掉，改成同一頁共用 `group`（審查頁 `m:review:<編號>`、驗證頁 `m:verify:<編號>`）。`useSend` 的 `meta` 改必填之後，「沒給 meta」那條舊測試與沒給 meta 的分支一起刪掉。`showcase/guard.test.ts` 的「找得到要檢查的檔案」下限從 10 降到 5：送出點換成共用 hook 之後，直接呼叫 `sendAction(` 的檔案只剩 6 個，每個檔案要檢查旗標的那一條照舊。_
  - 換：`MobileAnswer.tsx`、`MobileGatePage.tsx`、`MobileNewTask.tsx`、`MobileReview.tsx`、`MobileStepBack.tsx`、`MobileVerify.tsx`
  - 拿掉「已退回。回待決定」「評論已送出。回待決定」「已標記看過了。回待決定」「成功。回待決定」這類連結
  - `MobileAnswer` 送出成功後按鈕不重新打開
  - `MobileVerify` 的合併改走 `Merge.tsx` 同一段，標「已進佇列」
  - 新增 `src/web/feedback/guard.test.ts`：`src/web/` 底下呼叫 `sendAction(` 的非測試檔（`api.ts` 除外）都要用 `useSend` 並帶 `meta`，或在允許清單裡；`meta` 改成必填
  - 開 PR 前跑 `mergeSlim.test.tsx`、`noDefaultControls.test.ts`、`help/coverage.test.ts`、`icons/guard.test.ts`
  - 可觀察完成狀態：測試顯示：手機每個送出點按下去都是「✓ 已送出」；頁面上找不到「回待決定」連結；回答頁成功後按鈕保持不可按；手機合併成功顯示「已進佇列」，跟桌面一樣；新增一個直接呼叫 `sendAction` 而沒有 `meta` 的檔案，`guard.test.ts` 會紅；整套全站守門測試全綠
  - 驗證站證據：手機按下去、同一張卡在右上角撐滿左右各 8px、失敗列與連結。情境：`seed-action`（任務 1.1 登記的那一條）
  - _Requirements: 1.1, 1.2, 2.1, 3.1, 5.1, 5.3, 5.4, 5.5_
  - _Boundary: F2. 手機的按鈕換過去_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2602 | 不是，只是改同一個檔案 `src/web/App.tsx` | 不用等。見 `design.md` 同名那一節 |
| #1049 | 不是，只是改同一個檔案 `.factory/contract.json`。它改 `preview.up_command` 並加一條 `scenarios`；這一筆只在 `scenarios` 多加一條 `seed-action` | 不用等 |
