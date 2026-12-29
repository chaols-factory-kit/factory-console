# 實作任務 — next-decision-all-sends

順序：1、2 不用等。3、4 等 1。5 等 1、2、3。6 等 4、5。7 等 3 與 #3167。

- [x] 1. 預覽情境
  - _Depends: none_
- [x] 1.1 兩筆新的初始資料，與清單讀取失敗的開關
  - 新增 `seed/issues/9950.json`：停下來的任務，照 `#9200` 的形狀，多帶 `fac-gate-rerun`
  - 新增 `seed/issues/9951.json`：`fac-triage`、分辨站工人失敗
  - `seed/dispatch-waiting.json` 加上面兩筆的等待紀錄（代號 `worker-failed`）。需要留言或時間線才畫得出來的，一起補在 `seed/`
  - `seed/factory/gates.json` 加 `"rerun_label": "fac-gate-rerun"`。預覽讀的是這一份，不是 `.factory/gates.json`。沒有它，預覽永遠造不出「重新派工已送出」。這一份是初始資料，`.factory/gates.json` 不改
  - `src/web/load/useLoad.ts` 的 `SEED_FAIL_VALUES` 與 `src/server/routes/load.ts` 的 `SEED_FAIL_KEYS` 多 `tasks`。帶它時整座工廠的任務清單讀取失敗，單筆讀取照舊。只有 seed 模式才讀
  - 改 `.factory/contract.json` 的 `preview.scenarios`，登記三條：`#9950`、`#9951`、`?seed-fail=tasks` 直接開任務網址。三處白名單有測試守，要一起改
  - 可觀察完成狀態：測試看得到 seed 模式帶 `seed-fail=tasks` 時 `/api/load` 的 `tasks` 那一類失敗，GitHub 模式不理它。`#/task/9951` 的分辨站中欄有「重新派工」與「判定不做」。`#/task/9950` 是停下來的樣子。`?seed-fail=tasks#/task/9200` 照樣畫得出任務頁與按鈕
  - 驗證站證據：`#/task/9951` 的兩顆按鈕；`?seed-fail=tasks#/task/9200` 的任務頁
  - _Requirements: 無（證據的前置）_
  - _Boundary: 預覽情境_

- [x] 2. 那一條畫在哪
  - _Depends: none_
- [x] 2.1 那一條分位置，接手的那一條貼底
  - `src/web/actions/sentDecision.ts` 的紀錄多 `anchor`，沒給是 `main`。`src/web/actions/common.tsx` 的 `UseSendMeta` 多 `anchor`
  - `src/web/task/NextBar.tsx`：`NextBar` 多 `anchor`，只有紀錄的位置跟自己一樣才畫條，不一樣照原樣畫按鈕
  - 掛著的登記改用「任務＋位置」。`NextBarOrphan` 多 `zone`（`main`、`rail`），那個位置沒有人掛著才接手
  - 接手的那一條照最後一次畫它的那一排貼不貼底，不知道就貼底。`src/web/task/TaskPage.tsx` 中欄的接手照這個
  - 可觀察完成狀態：測試看得到兩個位置同時掛著只有一條；位置卸掉由同一區接手；原本跟在題目後面的接手後不貼底；連按兩下不跳頁
  - 驗證站證據：`?seed-action=ok#/task/2472/review`，視窗高 420，按「看過了」，不捲就看得到那一條，而且只有一條
  - _Requirements: 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 2.3, 2.4, 3.7, 5.6_
  - _Boundary: 那一條畫在哪_
  - _偏離原計畫：規格假設接手的那一條貼底就看得到，code 裡審查與驗證還沒包起來的按鈕列也貼底、疊放順序較高，把它蓋住 → 只把那一條的疊放順序調高（`src/web/styles.css`），按鈕列不動，包起來照舊是第 5 項_
  - _偏離原計畫：中欄接手的貼底規則做成 `NextBarOrphan` 沒給 `flow` 時的預設 → `TaskPage.tsx` 不用改_

- [x] 3. 重新派工已送出
  - _Depends: 1_
- [x] 3.1 從 `fac-gate-rerun` 標籤判斷已送出
  - 新增 `src/shared/rerun-queued.ts` 的 `applyRerunQueued`，成立條件照 design 第 6 節 B
  - `src/shared/model.ts` 多 `GateSettings.rerun_label` 與 `Task.rerun_queued`
  - `src/server/settings/gates.ts` 讀 `rerun_label`。沒有就是空字串，整份設定照樣讀得懂。標籤名稱不寫死
  - `src/web/state/useHandlingCtx.ts` 的 `usePlacedTasks` 接在 `applyReviewStop` 後面。`src/web/decide/queue.ts` 不把 `rerun_queued` 的加回待決定
  - 「重新派工」的兩個按鈕（`src/web/task/stopped/RerunButton.tsx`、`src/web/task/stations/TriageButtons.tsx`）在 `rerun_queued` 時停用，寫「已重新派工」。停下來那一塊的說明改寫「已送出，等派工接走」
  - `RerunButton` 的送出加 `decision: true` 與 `seenAt`，只補「按下去、還沒讀到標籤」那一段
  - 請求預算測試：按一次重新派工後跑 10 輪清單更新，除了送出與那一次單筆重抓，新增請求上限 0
  - 可觀察完成狀態：測試看得到各成立條件、`box` 不動、沒有標籤時回原物件、審查關卡帶標籤不被加回、超過 2 分鐘那一條還在、標籤撕掉後回到待決定。`#/task/9950` 重新整理後按鈕仍不能按，`#9950` 不在待決定列表，也不算進「還有 N 筆」。沒有任何一筆帶標籤時，畫面跟現在一樣
  - 驗證站證據：`#/task/9950` 停用的按鈕與說明；首頁的待決定列表沒有 `#9950`
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_
  - _Boundary: 重新派工已送出_
  - _偏離原計畫：design 第 6 節 B 寫 `place.ship` 有值就不算，上線沒成功也被排除，重新整理後仍在待決定、按鈕又能按 → 只排除等上線與上線中，上線沒成功照樣改算待派工_

- [x] 4. 清單狀態
  - _Depends: 1_
- [x] 4.1 正在找、讀不到、真的沒有，三種分開
  - `src/web/task/DecisionQueueContext.tsx` 多 `status`：`loading`、`failed`、`ready`。沒有 provider 時是 `ready`
  - `src/web/App.tsx` 給狀態：任務清單讀失敗是 `failed`；任務清單或關係還沒讀到是 `loading`
  - `src/web/task/NextBar.tsx`：`loading` 寫結果字與「正在找下一筆」，`failed` 寫「讀不到下一筆」，兩種都只給「留在這裡」
  - 下一筆怎麼挑不改
  - 可觀察完成狀態：測試看得到四種畫面：`loading`、`failed`、`ready` 有下一筆、`ready` 沒有下一筆（只有這一種寫「都決定完了」）
  - 驗證站證據：`?seed-load-slow=5000&seed-action=ok#/task/2472/review` 一載入就按，先寫「正在找下一筆」，讀完換成下一筆；`?seed-fail=tasks&seed-action=ok#/task/2472/review` 按了寫「讀不到下一筆」
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_
  - _Boundary: 清單狀態_
  - _偏離原計畫：規格寫任務清單讀失敗才是 `failed`，code 裡擋住進入的別類（例如 PR）讀失敗時清單也永遠不會到 → 清單還沒到而有擋住進入的失敗，一樣是 `failed`，不停在「正在找下一筆」_
  - _偏離原計畫：「決定下一筆」的防連按原本從條掛上起算，清單讀完才出現的那一顆會不受保護 → 改成從那一顆第一次畫出來起算（`src/web/task/NextBar.tsx`）_
  - _偏離原計畫：設計的 `loading` 只列任務清單與關係，合併佇列還沒讀完時停在驗證關卡的任務挑不到、筆數會少算 → 佇列還沒讀完也是 `loading`；佇列讀失敗就不等（`src/web/App.tsx`）_

- [x] 5. 每一種送出接上
  - _Depends: 1, 2, 3_
- [x] 5.1 中欄的每一排按鈕
  - `src/web/task/stations/ReviewDecide.tsx` 的 `ReviewButtons`、`VerifyDecide.tsx` 的 `VerifyButtons` 包 `NextBar`
  - `RerunButton` 自己包 `NextBar`，按鈕與兩行說明一起收
  - `src/web/task/stations/Triage.tsx` 工人失敗那一排包 `NextBar`
  - 可觀察完成狀態：測試看得到這幾排每一顆按下去原地換成那一條、原本的按鈕收掉；失敗時條收掉、按鈕回來、退回原因還在；「重新派工」失敗的紅字照舊在按鈕下面；審查與驗證按「留在這裡」之後剛按過的按鈕不能按
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.13, 2.1, 2.2, 3.1, 3.2, 3.3, 3.6, 4.1, 4.2, 5.1, 5.2, 5.4, 5.5, 9.2_
  - _Boundary: 每一種送出接上_
- [x] 5.2 右欄的三個位置
  - `src/web/task/OtherActions.tsx` 給「關掉／送回分辨」與「退回上一個標籤」各包 `NextBar`，位置名 `rail:wontdo`、`rail:stepback`。右欄最上面放 `rail` 區的接手。任務關掉時接手照樣畫
  - `src/web/actions/WontDo.tsx`、`StepBack.tsx` 的送出帶 `anchor`
  - `src/web/actions/Triage.tsx` 的 `Retriage` 包 `NextBar`（`rail:retriage`），只有 `part="other"` 那一份
  - `StepBack` 與「改判狀態」只有親自決定的任務才記成已送出（判法照 design 第 6 節 D）。「改判類型」不包、不藏
  - `src/web/styles.css`：右欄與中欄那一條的樣式
  - 可觀察完成狀態：測試看得到四種右欄送出各成功、失敗一次；「送回分辨」失敗後理由還在；不是親自決定的任務按「退回上一個標籤」不出現那一條；關掉成功後那一條還在右欄
  - 驗證站證據（電腦版，每一種送出各一次，`seed-action=ok`）：`#/task/2472/review` 的「看過了」「退回」與 `#/task/9726/verify` 的「合併」「退回」，視窗高 420，不捲就看得到；`#/task/9200` 的「重新派工」；`#/task/9951` 的「重新派工」「判定不做」；`#/task/106` 的「關掉」「送回分辨」；`#/task/263` 的「退回上一個標籤」「改判狀態」。另加一次 `seed-action=fail` 的退回，原因還在
  - _Requirements: 1.13, 3.4, 3.5, 5.1, 5.3, 5.5, 10.1, 10.2, 10.3_
  - _Boundary: 每一種送出接上_
  - _偏離原計畫：規格假設任務頁右欄有「關掉」「送回分辨」「退回上一個標籤」「改判狀態」四顆鈕，code 裡右欄的按鈕早就整區拿掉了（#1841） → 廠主 2026-12-29 在 #3176 選 A：「關掉」「送回分辨」加在中欄底部列（理由與輸入框一起放，走過審查或驗證才判不做的也有）；「退回上一個標籤」「改判狀態」不做，Requirement 10 拿掉；3.4、3.5 的「右欄」改成中欄。右欄照舊沒有按鈕，`rail:*` 沒有用到。上面的驗證站證據：`#/task/106` 兩顆拍中欄，`#/task/263` 那兩顆不拍_
  - _偏離原計畫：第 4 項的 `loading` 沒有等規格檔案，等廠主核准的規格還沒算進待決定就寫「都決定完了」（#3175 交接） → 規格檔案還沒收尾也是 `loading`，讀失敗就不等。server 要等規格與動作紀錄都收尾才重組清單，所以兩類都等（`src/web/App.tsx`）_

- [x] 6. 手機版
  - _Depends: 4, 5_
- [x] 6.1 手機的每一種送出
  - `src/web/mobile/MobileTask.tsx` 加接手的那一條，貼底。`MobileGatePage.tsx` 的接手改成貼底
  - `src/web/mobile/MobileAnswer.tsx` 的「改判」：親自決定時記成已送出，判法同電腦版
  - `src/web/mobile/mobile.css`：長在原地會掉出畫面的，改用現有的貼底版
  - 可觀察完成狀態：測試看得到手機每一種送出都出現同一條，成功讀回新資料後條還在
  - _Requirements: 7.1, 7.2, 7.3_
  - _Boundary: 手機版_
  - _偏離原計畫：規格寫在 `mobile.css` 把會掉出畫面的改貼底，code 裡哪一排會掉出去看內文多長，固定寫法分不出來（驗證的「合併」、任務 `#9951` 的兩顆都蓋到分頁列） → `src/web/task/NextBar.tsx` 畫出來之後量一次，超出分頁列或躲到頂端後面就改貼底。手機上每一條長在原地的都照這個（#3176 交接第 1 件）_
  - _偏離原計畫：原稿手機版貼底的那一條「決定下一筆」在左，實機上會蓋到剛按的那顆（驗證的「確定合併」等；#3177 退回） → `src/web/task/NextBar.tsx` 記下剛按的位置：長在原地的那一條蓋到它就改貼底，貼底的蓋到它（含往上一行以內）就兩顆左右對調。沒蓋到的照原稿。只有手機_
  - _偏離原計畫：design 第 6 節 A 把工人失敗那一排放在 `main`，上線失敗的任務頁同時有停下來那一塊的「重新派工」，按一次畫出兩條（需求 2.4） → 工人失敗那一排改用自己的位置名 `failed`。電腦與手機同一份 code（#3176 交接第 2 件）_
  - _偏離原計畫：長在原地的那一條每次重畫都重量，結果字變長多一行掉出畫面就改貼底，兩顆跟著換邊（#3177 退回） → 兩顆第一次出現時量一次（長在原地的預留多一行），貼不貼底與左右記在送出紀錄上，之後不改（`src/web/actions/sentDecision.ts`、`src/web/task/NextBar.tsx`）。一種做不到的：讀回新資料後原本那一排整個卸掉（例如按「看過了」後任務離開審查關卡），原位置不在了，長在原地的那一條改由接手的貼底畫，左右不換_
- [x] 6.2 手機的不處理決定頁
  - 新增 `src/web/mobile/MobileWontDo.tsx`，網址 `#/m/wont-do/<編號>`（`src/web/route.ts`、`src/web/App.tsx`）
  - 樣子照 `specs/next-decision-all-sends/ui/mobile-wont-do.html`，上面加跟其他決定頁一樣的「‹ 待決定」
  - 理由、輸入框、「關掉」、「送回分辨」，內容與順序同 `WontDoActions`。欄位來源照 design 第 6 節 F
  - `src/web/mobile/MobileHome.tsx` 的不處理卡連到這一頁。那一筆現在不是不處理時寫「這筆現在不在不處理」並附回待決定
  - 改 `.factory/contract.json` 的 `preview.scenarios`，登記 `#/m/wont-do/106`
  - 可觀察完成狀態：測試看得到欄位與順序；沒有理由時寫「沒有寫理由」；不是不處理時的那一句；按「關掉」「送回分辨」出現那一條，失敗時理由還在
  - 驗證站證據（手機寬 390，每一種送出各一次，`seed-action=ok`）：`#/m/review/2472` 的「看過了」「退回」與 `#/m/verify/9726` 的「合併」「退回」，不捲就看得到；`#/m/task/9200` 的「重新派工」；`#/m/task/9951` 的「重新派工」「判定不做」；`#/m/wont-do/106` 的「關掉」「送回分辨」；`#/m/answer/104` 的「改判」。另加一次 `seed-load-slow=5000` 下 `#/m/task/9200` 一載入就按，看到「正在找下一筆」
  - _Requirements: 8.1, 8.2, 8.3, 8.4_
  - _Boundary: 手機版_
  - _偏離原計畫：規格只寫待決定的不處理卡連到這一頁，code 裡手機任務頁頂端與步驟列用同一個判斷 → 那兩處也跟著有連到這一頁的連結，跟其他決定一樣_

- [x] 7. 重新派工的灰卡
  - _Depends: 3, #3167_
- [x] 7.1 產線圖與右側視窗標「已送出」
  - `src/web/map/MapCard.tsx`、`src/web/map/StationDrawer.tsx`：`task.rerun_queued` 成立，或 #3127 的判斷已經說是已送出，任一就傳 #3167 做好的 `sent`。不另做樣式
  - 原本的第三行（例如「工人失敗，看留言」）不寫。灰卡能不能點照 #3127
  - 手機的產線頁跟著 #3167 的做法
  - 可觀察完成狀態：測試看得到帶 `rerun_queued` 的卡是灰的、有「已送出」、沒有第三行；按「重新派工」成功後、還沒讀到標籤時，待決定列表、產線圖與右側視窗的卡也是灰的。沒有任何一筆帶標籤時跟現在一樣
  - 驗證站證據：首頁產線圖與點框名打開的右側視窗，看得到 `#9950` 的灰卡，電腦與手機各一次
  - _Requirements: 9.1_
  - _Boundary: 重新派工的灰卡_
  - _偏離原計畫：規格寫送出成功、還沒讀到標籤時待決定列表的卡也是灰的，code 裡 #3127 定的是送出中變灰、成功就從列表拿掉（廠主同意過） → 待決定列表照 #3127 不改；產線圖與右側視窗維持灰_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1049 | 不是，只是改同一個檔案 | 不用等 |
| #3063 | 不是，只是改同一個檔案 | 不用等 |
| #3071 | 不是，只是改同一個檔案 | 不用等 |
| #3076 | 不是，只是改同一個檔案 | 不用等 |
| #3079 | 不是，只是改同一個檔案 | 不用等 |
| #3080 | 不是，只是改同一個檔案 | 不用等 |
| #3086 | 不是，只是改同一個檔案 | 不用等 |
| #3127 | 是：產線圖與右側視窗的灰卡 | 沿用它的名字。第 7 項等 #3167 |
