# 實作任務 — task-stepper-2

順序：S 先；A、B 與 S 並行；C、D、E、F 等 A（C、D、E 要錄畫面的也等 S）；G 最後。

- [x] 1. S. 初始資料與情境
- [x] 1.1 補三筆任務的初始資料並登記情境
  - `seed/issues.json` 補三筆：形狀像 #2468（兩輪，第 1 輪退回有原因全文，第 2 輪在對話裡核准有原話「2468 requirements 核准」）；形狀像 #2492（自動核准，右欄有工人請廠主核准的留言）；一筆停在審查或驗證等廠主按
  - 先讀預覽造情境的機制，確定改這份資料畫面真的會變成那個狀態（design 4.5）
  - `.factory/contract.json` 的 `preview.scenarios` 登記這三個情境：`name`、`how`、`from`（任務內文寫明改 `contract.json`）
  - 可觀察完成狀態：預覽起來之後，三筆任務各自打得開；`preview.scenarios` 有三條，`how` 寫得出怎麼到那個畫面；初始資料的測試通過，沒有舊任務被改掉
  - 驗證：沒有可操作的畫面
  - _Requirements: 6.1, 6.2_
  - _Boundary: S. 初始資料與情境_

- [x] 2. A. 時間與骨架
- [x] 2.1 時間算法、時鐘、Stepper 的時間欄與 reveal
  - `stepTime.ts`：經過多久的格式、開始時間「12-23 12:09」、輪的時間行三種
  - `useNow.ts`：只有畫面上有 `since` 的 note 才起計時器，每秒一次，卸載就停
  - `Stepper.tsx`：步驟加 `time`、`decisionKey`，輪加 `time`，加 `reveal`
  - 可觀察完成狀態：單元測試看得到 18 秒、1 分 7 秒、23 分 4 秒、一小時以上不寫秒、整分整點省略、讀不到時間時該格空著；`reveal` 展開收著的步驟且只展開一次
  - 可觀察完成狀態：請求預算測試：畫面開著一段時間，時鐘不帶來任何網路請求、不讀任何檔，上限寫死，超過就紅
  - _Requirements: 4.1, 4.3, 4.4, 4.5, 4.6_
  - _Boundary: A. 時間與骨架_
- [x] 2.2 骨架元件與樣式
  - `StepperSkel.tsx`：一個輪數、四個步驟，每個有圓點、標題、靠右的時間，最後一步下面幾行長短不同的字，外層 `role="status"`、`aria-label="讀取中"`
  - `styles.css`：時間靠右、容器查詢換行、骨架、按鈕貼底
  - 可觀察完成狀態：`StepperSkel.test.tsx` 看得到輪數、圓點、標題、時間、幾行字的形狀，不是一塊長方形；`stepperStyles.test.ts` 看得到時間靠右、窄容器換行、骨架樣式三者都存在
  - _Requirements: 4.1, 4.7, 5.1_
  - _Boundary: A. 時間與骨架_

- [x] 3. B. 決定資料與右欄
- [x] 3.1 decider 與 Decision 欄位
  - `Decision` 加 `gate`、`quote`（可省略）
  - `decider.ts`：第一行含「核准或退回」或「請核准」的工人留言不算決定；填 `gate`；`quote` 取「廠主原話：」下的引文，去掉 `>` 與署名行
  - 可觀察完成狀態：`decider.test.ts` 看得到 #2492 那句「第二道 design 寫好了…核准或退回」不產生決定；`gate` 三道各有一例；有原話的 `quote` 等於原話、沒有原話不填
  - _Requirements: 2.2, 3.3, 6.4_
  - _Boundary: B. 決定資料與右欄_
- [x] 3.2 右欄第二行與跳轉
  - `decisionLine.ts`、`DecisionRow.tsx`：有 `gate` 時第二行寫「需求與畫面」「設計」「拆單」，沒有 `gate` 照舊寫 `result`
  - 點它到 `#/task/<n>/spec/<gate>` 並設 `reveal`，沒有 `gate` 照舊到那一站
  - 沿用 #2473 已指定的站名標籤種類，不另外取名
  - _偏離原計畫：`Stepper` 的 `reveal` 屬於 A 塊，這一塊還沒有它。點右欄照舊呼叫 `onJump(key)`，網址換成那一道的文件；接 `reveal` 留給 G 塊（8.1「右欄跳轉找不到步驟時設 reveal」）。_
  - 可觀察完成狀態：`DecisionRow.test.tsx` 看得到有 `gate` 的那一列第二行是白話、網址帶那一道；沒有 `gate` 的（含舊快取）第二行與網址跟現在一樣；手機版的決定清單仍用 `result`
  - _Requirements: 3.2, 6.3, 6.5_
  - _Boundary: B. 決定資料與右欄_

- [x] 4. C. 規格站
- [x] 4.1 規格站按鈕進內容、決定那一步、時間
  - `Spec.tsx`：`gateOf(tab)` 等於 `approvableGate(feature)` 的份，在最後一輪文件那一步底部畫 `SpecBar`；需求與畫面兩份都畫
  - `specSteps.ts`：還在等的輪不回「決定」；自動核准也回「決定」並帶 `auto`；每一步與每一輪帶時間，還在等的文件那一步 note 是「等你」加 `since`
  - `SpecSteps.tsx`：`DoneDecision` 寫「你退回了」加原因全文、「你核准了」有 `quote` 才引用、「自動核准」不引用
  - `SpecBar.tsx` 拿掉「看這一道的全文」
  - _偏離原計畫：手機版 `MobileSpec` 也用 `SpecBar` 並傳 `viewing`、`onView`，而手機版不在這一塊範圍。所以那兩個改成可省略，桌面版不傳就沒有那顆按鈕，手機版照舊。_
  - 先確認 `ActionDock` 對規格站不畫核准列；若畫就一起拿掉（確認過：它對規格站已經不畫，沒有東西要拿）
  - 可觀察完成狀態：測試看得到等設計時設計全文展開、底部有核准與退回、沒有「決定」那一步、需求那一頁沒有設計的按鈕；需求與畫面等核准時兩份都有按鈕；退回、核准有原話、核准沒原話、自動核准各一例
  - 可觀察完成狀態：#2468 的例子逐數字對：待派工 18 秒、執行紀錄 1 分 7 秒、決定等了 23 分 4 秒、輪數那一行共 24 分 24 秒；讀不到時間的步驟時間空著
  - 可觀察完成狀態：核准、退回送出的路徑與 body 跟改之前的測試斷言一樣
  - 驗證站證據：等廠主核准的設計、決定過的需求兩輪、自動核准的設計（情境用 S 登記的那幾條）
  - _Requirements: 1.1, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 4.2, 4.3, 4.4, 4.8, 6.1, 6.2_
  - _Boundary: C. 規格站_

- [x] 5. D. 審查站
- [x] 5.1 審查站按鈕進風險說明、決定那一步、時間
  - `Review.tsx`、`ReviewDecide.tsx`：`Reviewed` 與 `DockStepBack` 搬到風險說明那一步底部，拆成按鈕與已決定兩個；送出的路徑與 body 不變
  - `reviewSteps.ts`：「決定」只在決定之後；關卡設定不是停、內容出來之後寫「自動核准」；每一步與每一輪帶時間
  - 審查站決定的紀錄 `Decision` 沒有時，「決定」那一步不出現（已知缺口，不補判讀）
  - 可觀察完成狀態：測試看得到停在審查關卡等廠主時風險說明展開、底部有按鈕、沒有「決定」那一步；已決定後有「決定」那一步；送出的路徑與 body 跟改之前一樣
  - 驗證站證據：停在審查等廠主按的情境（S 登記）
  - _Requirements: 1.2, 1.5, 2.3, 4.2, 4.3_
  - _Boundary: D. 審查站_

- [x] 6. E. 驗證站
- [x] 6.1 驗證站按鈕進證據、決定那一步、時間
  - `Verify.tsx`、`VerifyDecide.tsx`：`VerifyGateActions` 搬到證據那一步底部，拆成按鈕與已決定兩個；送出的路徑與 body 不變
  - `verifySteps.ts`：「決定」只在決定之後，用現有的 `step.decision`；自動核准寫「自動核准」；每一步與每一輪帶時間
  - 可觀察完成狀態：測試看得到停在看證據後合併時證據展開、底部有按鈕、沒有「決定」那一步；已決定後有「決定」；送出的路徑與 body 跟改之前一樣
  - 驗證站證據：停在看證據後合併的驗證站（情境用 S 登記的那一條）
  - _Requirements: 1.2, 1.5, 2.3, 4.2, 4.3_
  - _Boundary: E. 驗證站_

- [x] 7. F. 分辨、實作、上線的時間
- [x] 7.1 三站每一步與每一輪加時間
  - `triageSteps.ts`、`implementSteps.ts`、`shipSteps.ts` 與各自的 `Triage.tsx`、`Implement.tsx`、`Ship.tsx` 接時間；不改步驟，不動按鈕；`Triage.tsx`、`Ship.tsx` 沿用 #2473 與 #2552 已改的寫法
  - 可觀察完成狀態：三站的 steps 測試各看得到有時間的步驟與讀不到時間而時間空著的步驟；步驟的標題與切輪規則跟改之前一樣
  - _Requirements: 4.2, 4.3_
  - _Boundary: F. 分辨、實作、上線的時間_
  - _偏離原計畫：design 的檔案表沒列 `stepClock.ts`。三站共用的時間換算（讀得到才給數字、輪的時間行取最晚的時間）收在新檔 `src/web/task/stations/stepClock.ts`，不各寫三份。`stations.test.tsx` 兩條舊測試原本比對整個輪標題，現在輪標題後面多了時間行，改成只比輪號。_

- [x] 8. G. 收尾
- [x] 8.1 拿掉「決定過的」、快取、跳轉、換骨架
  - `TaskPage.tsx` 的每一支路徑不再放 `DecidedBlock`，刪 `DecidedBlock.tsx` 與測試
  - `useSpecVersions.ts` 的快取改由 `TaskPage` 持有，一個任務一份，離開任務頁就丟
  - 右欄跳轉找不到步驟時設 `reveal`，展開後再找一次
  - 中欄所有讀取中的畫面（`SpecSkel`、`TaskPageSkel` 的中欄）換成 `StepperSkel`
  - 可觀察完成狀態：元件測試看得到每一站中欄沒有「決定過的」；在同一筆任務切站再切回不再出現骨架；點右欄一筆決定，中欄那一步展開並標示；請求預算測試：切站再切回不再打規格歷史的請求
  - 驗證站證據：讀取中的骨架、390 寬的一張（手機寬度時間換到標題下面一行）
  - _Requirements: 3.1, 3.2, 4.7, 5.1, 5.2_
  - _Boundary: G. 收尾_
  - _偏離原計畫：規格寫「跳轉找不到步驟時設 reveal」，而步驟外層原本沒有 `data-decision-key`（只有舊的決定過的區塊有），所以 `Stepper` 的每一步加上它，審查站與規格站的「決定」那一步也補 `decisionKey`。reveal 用 `RevealContext` 傳給七站各自的 `Stepper`，不一路傳屬性。分辨、實作、上線三站沒有「決定」那一步，點右欄那幾筆只換站，不展開也不標示。舊的一輪文件還沒讀到的那一小塊占位（在步驟裡面，不是整個中欄）沒有換成 `StepperSkel`。_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1049 showcase-preview | 只是改同一個檔案 `.factory/contract.json`，加的不是同一個東西。不用等 |
| #2468 dock-too-tall | 只是改同一個檔案：`seed/issues.json`、`.factory/contract.json`、`src/web/styles.css`、`src/web/task/gatePanels.test.tsx`，各改各的。不用等 |
| #2473 chip-colors | 只是改同一個檔案：`src/web/styles.css`、`src/web/task/DecisionRow.tsx`、`src/web/task/stations/Triage.tsx`，加的不是同一個東西。不用等。沿用它已指定的種類 |
| #2552 task-page-data-ready | 只是改同一個檔案：`src/web/task/stations/Ship.tsx`、`src/web/task/TaskPage.tsx`，加的不是同一個東西。不用等 |
