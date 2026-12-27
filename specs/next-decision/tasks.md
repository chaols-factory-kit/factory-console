# 實作任務 — next-decision

- [x] 1. A 下一筆算法
- [x] 1.1 純函式 `pickNext` 與單元測試
  - 新增 `src/shared/nextDecision.ts`：`pickNext(queue, ctx, skip)` 回 `{ next, remaining }`
  - 只留 `taskHandling(t, ctx) === "owner"`，去掉帶 `fac-wont-do` 的，去掉編號在 `skip` 裡的；不改 `handling.ts`
  - 順序沿用傳進來的 `queue`（已照 `compareWaiting` 排好），不再排序
  - 新增 `src/shared/nextDecision.test.ts`
  - 可觀察完成狀態：測試涵蓋「待開工與自動決定不算」「`fac-wont-do` 不算」「`skip` 的不算」「順序同 `compareWaiting`」「空清單回 `{ next: null, remaining: 0 }`」，`remaining` 含 `next` 那一筆，而且全部通過。沒有畫面
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.7_
  - _Boundary: A 下一筆算法_

- [x] 2. B 已送出的決定
- [x] 2.1 記憶體裡的 sent／ok 記錄、放手與請求預算測試
  - 新增 `src/web/actions/sentDecision.ts`：`beginDecision`、`settleDecision`、`closeBar`、`reconcile`、`useSentDecisions`
  - `reconcile`：新清單裡那一筆不在待決定，或 `place` 跟 `seenAt` 不同，就放手；`okAt` 之後超過 120 秒也放手
  - `src/web/actions/common.tsx`：`UseSendMeta` 加 `decision`，`useSend` 看到才呼叫 B；其他送出不變
  - `src/web/App.tsx`：每一輪新清單交給 `reconcile`
  - 新增 `src/web/actions/sentDecision.test.ts`，含請求預算：連續決定兩筆並跑 10 輪 `reconcile`，數 `fetch` 次數，上限 0
  - 可觀察完成狀態：測試涵蓋 sent → ok → 放手、失敗整筆刪掉、`place` 變了放手、120 秒保底、同一筆又有東西要決定；請求預算測試在 `commands.test` 裡，超過上限就紅；沒有加 `decision` 的送出（新任務、重跑、設定）行為不變。這一筆還沒有任何畫面讀它，沒有可操作的畫面
  - _偏離原計畫：`UseSendMeta` 除了 `decision` 也加了 `seenAt`（按下那一刻的 place），`reconcile` 收的是 `decisionQueue` 的結果。`seenAt` 由子任務 4 的呼叫端傳入；沒傳就記 null。_
  - _Requirements: 3.6, 4.1, 4.3, 5.3, 5.4, 5.5, 5.6_
  - _Boundary: B 已送出的決定_

- [x] 3. F 預覽情境
- [x] 3.1 讓預覽造得出「只剩不處理」「沒有下一筆」
  - 先查 seed 資料現在有幾筆親自決定、`seed-action=ok｜fail｜slow` 能造出哪些
  - 不夠就加新的網址參數與對應的初始資料，並登記進 `.factory/contract.json` 的 `preview.scenarios`（`name`、`how`、`from`）
  - 內文要寫明「改 `contract.json` 的 `preview.scenarios`」
  - 可觀察完成狀態：`preview.scenarios` 有「只剩不處理」與「沒有下一筆」兩條（已有的就指名它），照 `how` 操作預覽，畫面真的變成那個狀態；測試看得到 seed 的親自決定筆數。沒有可操作的畫面變化以外的新畫面
  - _Requirements: 3.5, 4.4_
  - _Boundary: F 預覽情境_

- [x] 4. C 任務頁的下一筆那一條
- [x] 4.1 `NextBar` 與電腦版任務頁的七種決定動作
  - 新增 `src/web/task/NextBar.tsx`；改 `ActionDock.tsx`、`stations/SpecBar.tsx`、`specs/ApprovalBar.tsx` 把按鈕列包進它
  - 七種動作的 `meta` 加 `decision: true`：`decide/Reviewed.tsx`、`actions/Merge.tsx`、`actions/Triage.tsx`、`actions/WontDo.tsx`、`actions/useReturnSubmit.ts`、`stations/TriageButtons.tsx`，以及核准用的 `ApprovalBar.tsx`
  - 「決定下一筆」連到 `taskStationHref(next.number)`；掛上後 500 毫秒內不吃點擊，放在右側
  - 樣式改 `src/web/styles.css`；版面逐條對照 `docs/design/next-decision/` 的 `mock.html`、`sent.png`、`ok.png`、`last.png`、`fail.png`
  - 可觀察完成狀態：元件測試涵蓋七種動作各出現同一條、成功只換結果字、失敗恢復按鈕、500 毫秒內連按不跳、沒有下一筆只寫「都決定完了」、同一筆又有東西要決定時換成它自己的按鈕、寬度不夠時按鈕在上字在下
  - 驗證站證據：用 `seed-action=ok`、`fail`、`slow` 錄「剛按下去」「成功」「失敗」，用任務 3 登記的情境錄「沒有下一筆」「只剩不處理」，對照 `sent.png`、`ok.png`、`last.png`、`fail.png`
  - _偏離原計畫：(1) 條開著的時候原本的按鈕列只是藏起來（`hidden`），不卸掉，「留在這裡」之後還沒有結果時，按鈕才還是「已送出」、不能再按（2.3）。(2) 按鈕列所在的站在成功重讀之後可能已不是等決定的站，整個按鈕列被卸掉，條會跟著消失；所以任務頁中欄最後加了 `NextBarOrphan`，沒有按鈕列掛著 NextBar 的時候由它畫同一條。(3) 清單與判處理方式的東西由 App 經 `DecisionQueueProvider` 給，不新增請求；規格的核准只有任務編號，用 `useSeenAt` 從這份清單取按下那一刻的 place。(4) `beginDecision` 多收一個選填的 `doneLabel`，結果字用它。(5) 七種動作都傳 `seenAt: signatureOf(task)`（#2835 留言）。_
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: C 任務頁的下一筆那一條_

- [x] 5. D 首頁灰卡
- [x] 5.1 待決定列表的灰卡與筆數
  - 改 `src/web/standing/WaitingList.tsx`、`src/web/state/AutoMark.tsx`（`groupWaiting` 後把已送出的移到最後）、`src/web/styles.css`
  - 灰卡不是連結、`aria-disabled`、標「已送出」，排在親自決定那一組最後，筆數不算它；判定不做成功的換成「確認不做，關掉任務」那張卡
  - 可觀察完成狀態：元件測試涵蓋灰卡不可點、排最後、筆數 5 變 4、成功後清掉不閃回、失敗恢復原位並加回筆數、判定不做成功換卡、清掉後同一筆又有東西要決定照常出現
  - 驗證站證據：用 `seed-action=slow` 錄首頁灰卡與筆數，`seed-action=fail` 錄恢復
  - _偏離原計畫：新增 `HandlingTabs` 的 `muted` 屬性，讓灰卡畫得出來但不算進 tab 與標題的筆數；判定不做成功以「已帶 fac-wont-do」認定，所以「確認不做，關掉任務」本身送出後也不畫灰。_
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_
  - _Boundary: D 首頁灰卡_

- [x] 6. E 手機版
- [x] 6.1 手機任務頁與手機待決定列表
  - 開工前先查手機各決定頁的按鈕列在哪幾支檔案（預期 `MobileVerify.tsx`、`MobileReview.tsx`、`MobileAnswer.tsx`、`MobileStepBack.tsx`），列進 PR 內文
  - 這幾頁與 `src/web/mobile/MobileHome.tsx` 接同一份 B、同一個 `NextBar`、同一個灰卡畫法，按鈕在上、字在下
  - 可觀察完成狀態：元件測試涵蓋手機各決定頁出現同一條、連按兩下「核准」不跳、`MobileHome` 灰卡不可點排最後、失敗恢復
  - 驗證站證據：手機寬度錄「剛按下去」「成功」「失敗」與首頁灰卡，對照 `mock.html` 手機版
  - _Requirements: 6.1, 2.5_
  - _Boundary: E 手機版_
  - _偏離原計畫：(1) 設計 B 寫「不在待決定就放手」，放手會連條一起收掉，跟 2.4「不會自己消失」衝突；改成放手之後條另外留著（`useBar`），換頁、按「留在這裡」、同一筆又要廠主決定時才收。電腦版一起改。(2) 2.1 寫開任務頁；手機任務頁只讀，「決定下一筆」開手機的決定頁，規格關卡開 `#/m/task/N`（不多一次請求）。(3) 手機驗證頁、審查頁有兩處決定按鈕，條只出現在按下去的那一處。(4) 跟在內文後面的那一條長在剛按的按鈕原地，「決定下一筆」改靠右（2.6）；按下去之後捲回頁首。(5) 手機規格頁核准成功後，同一份規格還有下一關就照樣畫下一關的按鈕列（4.3）。首頁的狀態卡片也不算已送出的那幾筆（照 design D）。_

## 子任務順序

| 子任務 | 等誰 |
|---|---|
| 1 A | 沒有 |
| 2 B | 沒有 |
| 3 F | 沒有 |
| 4 C | 1、2、3（點名用到 `pickNext`、`beginDecision`、預覽情境） |
| 5 D | 2、3（點名用到 `useSentDecisions`、預覽情境） |
| 6 E | 4、5（用同一個 `NextBar` 與灰卡畫法） |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案（`.factory/contract.json`） | 不用等 |
| #2670 | 不是，只是改同一個檔案（`src/web/styles.css`、`.factory/contract.json`） | 不用等 |
| #2743 | 不是，只是改同一個檔案（`src/web/styles.css`、`.factory/contract.json`） | 不用等 |
