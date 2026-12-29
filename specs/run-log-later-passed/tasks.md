# 實作任務 — run-log-later-passed

順序：1 → 2 → 3。3 另等 #3091（定位畫面要先建出來）。

- [x] 1. B1 判定與預覽資料
  - _Depends: none_
- [x] 1.1 `RunCall.passed_by` 與判定
  - `src/shared/run-record.ts` 的 `RunCall` 加選填的 `passed_by?: number`
  - 新增 `src/server/runs/later-pass.ts`，規則照 design 第 6 節 B1 的每一張表。時限的兩個數字寫成具名常數
  - `src/server/runs/run-record.ts` 的 `build()` 接上。不多讀檔。原始指令只拿來比對，不放進回傳
  - 可觀察完成狀態：`later-pass.test.ts` 斷言下面每一條。一、`seed-png.test.ts` 兩次沒過指到後來一模一樣過了的那一次。二、`routes.actions.test.ts` 被多帶 `--testTimeout 60000` 的那一次指到。三、`npm run seed:verify` 指到一模一樣的那一次。四、`seed.test.ts -t 文章寬度` 沒有 `passed_by`：後面只有跑到時限的 `npm test`、整批沒過的五個檔、放背景的 `npm test`。五、資料夾、全部測試、多個檔案要一次包含。六、管線、`;`、`||`、`&`、換行不算，引號裡的管線、`2>&1`、`&&` 照算。七、`-t` 與不認得的旗標不算，指令一模一樣才算。八、非指令、被擋、進行中、並行、花多久讀不到都不算。九、前 300 字相同、後面不同的兩個指令不互相算。`run-record.test.ts` 斷言很多動作的一輪仍只讀兩次檔
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 6.4, 6.5, 6.6_
  - _Boundary: B1 判定與預覽資料_
- [x] 1.2 預覽資料與情境
  - _偏離原計畫：design 寫 `#9940` 的形狀與時間照 `9722.json`。code 把走過 `fac-needs-spec` 的任務畫成主任務，任務頁沒有「實作」那一步，情境走不到。改成簡單任務的時間線（沒有 `fac-needs-spec`），`fac-in-pr` 移到 11:30，排在 11:20 那一輪之後_
  - 新增 `seed/issues/9940.json`、`seed/run-records/20261204-112000-fac-implement-9940.jsonl` 與 `.log`，`seed/run-logs/index.json` 加這一輪。15 個動作照 design 第 6 節的表，`t` 要有，路徑一律相對
  - 改 `.factory/contract.json` 的 `preview.scenarios`：加「執行紀錄：沒過、後來過了」，`from` 是 `specs/run-log-later-passed/`
  - `scripts/seed-verify.test.mjs` 的 `ADDED_RUNNING_LOG` 加 `9940`。漏了的話「沒有等 4 小時到一天的 waiting」那一條會紅
  - 可觀察完成狀態：`seed-run-log.test.ts` 斷言 #9940 有 15 個動作、2 個失敗而沒有 `passed_by`、4 個有 `passed_by`、有一個指到的那一次前面有 2 次、有一個後來過了的花超過 60 秒、有一個後來過了的那一步費用在 $0.06 以上。`npm test` 全綠，`npm run seed:verify` 通過
  - 驗證站證據：情境「執行紀錄：沒過、後來過了」，#9940 實作站展開動作。這一筆畫面樣子不變，只多了這筆預覽任務
  - _Requirements: 1.1, 1.2, 2.1, 2.4_
  - _Boundary: B1 判定與預覽資料_

- [x] 2. B2 執行紀錄畫面
  - _Depends: 1_
- [x] 2.1 兩種列、點開、跳過去、總覽、篩選、手機、深淺色
  - _偏離原計畫：design 與 390.png 當手機的列是格線排的。code 的手機外殼 `.m-shell button` 把列頭蓋成 flex，現在的清單本來就沒有照欄對齊。改成只有 later 與 passed 兩種列用格線（欄寬照字寬），其他列照舊。同一條規則讓總覽的數字與時間按鈕各自占一行，改回留在句子裡_
  - 動手前讀 `docs/design/run-log-later-passed/README.md` 與 `mock.html`。必須遵循
  - 新增 `src/web/task/run/laterPass.ts`，匯出 `laterOf`。定位畫面之後會用同一個
  - `CallRow.tsx`、`RunCalls.tsx`：一列的四種樣子、點開多一行、時間按鈕、捲到那一列並框 1.5 秒、展開狀態改存使用者自己的選擇
  - `callText.ts` 的 `summaryLine` 加選填的 `laterCount`。`CallFilter.tsx` 加「後來過了」
  - `styles.css`：兩個新變數、綠底的字色、狀態欄照字寬、手機狀態字放第二行
  - 可觀察完成狀態：`RunCalls.test.tsx` 斷言下面每一條。later 列寫「沒過，後來過了」、沒有叉叉、預設收著；passed 列寫「過了，前面 2 次沒過」、預設收著；failed 列照舊攤開。（原稿：mock.html）兩種列點開在原本內容上面多一行，later 列照樣有錯誤訊息。點時間：縮著會展開、篩選中會切回「全部」、那一列被捲到並框起來。總覽「失敗」不含後來過了的、兩個數字各自能點、是 0 就不寫。篩選順序是全部、失敗、後來過了，是 0 就不畫，12 個以下沒有篩選。重畫時一列從 failed 變 later 會收起來，使用者自己點開過的不反過來。對比測試讀 `styles.css`，深淺色綠底上每一種字都在 4.5 以上。`StationRunningLog.budget.test.tsx` 照舊綠
  - 驗證站證據：情境「執行紀錄：沒過、後來過了」。電腦淺色與深色、手機 390 寬；收著的整份清單、點開一個綠列與一個打勾列、點時間之後框起來的那一列、只列「後來過了」、篩選中點時間。與 `mock.html` 並排。另錄 `#/task/9940/run` 一張
  - _Requirements: 2.8, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 6.1, 6.2, 6.3, 6.4_
  - _Boundary: B2 執行紀錄畫面_

- [x] 3. B3 定位畫面跟上
  - _Depends: 2, #3091_
- [x] 3.1 定位畫面的動作清單用同一套
  - _偏離原計畫：design 的檔案清單裡 B3 只有定位畫面那三個檔。「後來在 … 過了」那一行與框 1.5 秒沿用執行紀錄的，`CallRow.tsx`、`RunCalls.tsx` 各多一個 export。模組 CSS 不准寫死色碼，綠底上的錯誤訊息與時間按鈕兩個顏色在 `styles.css` 加成變數。執行紀錄畫面不變_
  - `src/web/task/position/PositionCalls.tsx`：用 `laterOf` 分列，兩種列、點開多一行、時間可以點並捲到那一列。列照舊全部預設收著
  - 「M 個失敗」不含後來過了的，多「N 個後來過了」。`PositionTotal.tsx` 的動作數那一行照同一個算法。能不能點，照那個畫面的「M 個失敗」
  - `position.module.css`：綠底、綠字、手機第二行，顏色用 `styles.css` 的同兩個變數
  - 改 `.factory/contract.json` 的 `preview.scenarios`：「執行紀錄：沒過、後來過了」的 `how` 加上定位網址 `#/task/9940/at/20261204-112000-fac-implement/a3`
  - 可觀察完成狀態：定位畫面的測試斷言 later 與 passed 兩種列、「失敗」不含後來過了的、點時間捲到那一列、被框的目標動作照舊框著。檔名與 design 不同時照 #3091 實際建的改
  - 驗證站證據：上面那個定位網址，電腦與手機 390 寬各一張
  - _Requirements: 6.1_
  - _Boundary: B3 定位畫面跟上_

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1049 showcase-preview | 只是改同一個檔案 `contract.json`，情境不同，不用等 |
| #3063 design-preview-open | 只是改同一個檔案 `contract.json`，情境不同，不用等 |
| #3071 spec-criteria-table | 只是改同一個檔案 `contract.json`，情境不同，不用等 |
| #3076 task-split-order | 只是改同一個檔案 `contract.json`，情境不同，不用等 |
| #3079 drawer-run-position | 第 1、2 項只是改同一個檔案，不用等。第 3 項改它新增的定位畫面，等 #3091 |
