# 實作任務 — lighter-titles

四個子任務。第 1 項先做，第 2 到 4 項可以並行。

每一項都照原稿 `docs/design/lighter-titles/`，效力是必須遵循。先讀 `README.md`。圖與表不一致時照表。

「細」是 `font-weight: 400`，不用 500 或 600。「灰」是 `var(--mantine-color-dimmed)`，不加 `opacity`。

- [x] 1. 預設與產線頁
  - _Depends: none_
- [x] 1.1 全站預設改細、例外、設計規範
  - _偏離原計畫：規格寫 Mantine 的 `Title` 由 `theme.ts` 的 `headings` 管；`Providers` 關掉了執行時的 CSS 變數，那一行到不了畫面。改成同時在 `styles.css` 的 `:root` 蓋掉六個 `--mantine-h*-font-weight`，`theme.ts` 那一行照留。彈窗與抽屜標題本來就是 400，沒有改_
  - `styles.css` 加元素規則 `h1` 到 `h6` 與 `th` 是 400；之後寫文章例外 `:where(.text) :is(h1, h2, h3, h4, th)` 是 `bold`
  - `updatelog.css` 加更新日誌例外；`theme.ts` 加 `headings: { fontWeight: "400" }`
  - 讀 `node_modules/@mantine/core` 的樣式，確認彈窗與抽屜標題的粗細；大於 400 就在 `theme.ts` 一起改
  - 掃一次所有 `h1` 到 `h6`，原本靠預設變粗的警示或失敗標題寫明 700，例如 `.gate-alert-title`（寫進它現有的規則，不要重複選擇器）
  - `LoadingScreen` 與 `ScaffoldDiffPage` 的失敗標題歸第 4 項。第 4 項上線之前，那幾個標題暫時是細的；PR 說明寫出來
  - `docs/design-system.md`：Primary Title 與 Field Label 改 `fw={400}`，新增「粗細」一小節
  - 可觀察完成狀態：`titleWeight.line.test.ts` 看得到元素規則、文章例外寫在它後面、更新日誌例外、`theme.headings.fontWeight` 是 `"400"`、`.top-bar .wordmark` 仍是 600、`.gate-alert-title` 是 700；設計規範寫著標題用 400、粗體只留給那五種
  - _Requirements: 1.1, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 7.2, 7.4, 9.1, 9.2_
  - _Boundary: B1 預設與產線頁_
- [x] 1.2 產線圖與四張卡
  - `styles.css`：`.band-name` 細、灰、13px；`.band-sub` 灰、拿掉 `opacity`；`.box-name` 細；`.box-count` 灰；`.mc-no` 細、灰；`.mc-age`、`.mc-stage`、`.mc-merging`、`.mc-source` 細、顏色不變
  - `StatusCard.tsx` 四張卡的小標 `fw={500}` 改 400，大數字不動
  - `bandSub.test.tsx` 要求透明度的舊斷言跟著改
  - 不動：`.sev`、`.fam-mark`、`.ui-tag`、`.mc-blocker`、`.mc-more`、`.mc-owner`、`MapCard.module.css` 的 `.lost`
  - 可觀察完成狀態：測試看得到上面每一個選擇器的粗細與顏色、`.band-sub` 沒有 `opacity`、四張卡小標是 400 而大數字仍是 700
  - _Requirements: 1.2, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 6.1_
  - _Boundary: B1 預設與產線頁_
- [x] 1.3 待決定列表與手機待決定
  - _偏離原計畫：完成狀態寫 `.heading-sub` 那一條沒有 `opacity`；`.heading-sub` 的共用規則帶 0.75，待決定列表那一條不寫就拿不掉。改成在 `.waiting-col .heading-sub` 寫 `opacity: 1`，共用規則不動_
  - `.waiting-col .heading` 讓標題、問號、筆數排在同一行，只限待決定列表；`Heading` 元件不改
  - `.waiting-col .heading-title` 細、灰、13px；`.waiting-col .heading-sub` 灰、12px、拿掉 `opacity`
  - `.waiting-box`、`.waiting-title`、`.waiting-card .age-badge` 細；別處的 `.age-badge` 不動
  - `mobile.css` 的 `.m-card-kind` 細、灰、13px
  - 不動：分頁與分頁旁的筆數
  - 可觀察完成狀態：測試看得到上面每一個選擇器的粗細、顏色與字級、`.heading-sub` 那一條沒有 `opacity`、標題與筆數排在同一行的規則只掛在 `.waiting-col` 底下
  - 驗證站證據：情境「合併佇列：在佇列裡」開首頁，電腦亮色、暗色各一張，看得到分區名、卡片、待決定列表與四張卡的大數字
  - 驗證站證據：同一個情境，手機寬 390 開 `#/m/line` 與 `#/m` 各一張；`#/m` 要拍到寫「異常：…」的那張卡
  - 驗證站證據：情境「光箱：很多張的縮圖列，沒有標註」開 `#/update-log`，更新日誌的標題仍是粗的
  - 驗證站證據：情境「左右對照：每一種句型與使用者故事」開 `#/task/9120/spec/requirements`，文章裡的標題與粗體照舊
  - _Requirements: 1.3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 6.2, 6.3, 6.4, 7.3, 7.5, 8.1, 8.2, 8.3, 8.4_
  - _Boundary: B1 預設與產線頁_

- [x] 2. 已完成與用量
  - _Depends: 1_
- [x] 2.1 已完成頁改細
  - `DonePage.module.css`：`.count`、`.day`、`.title` 改 400；`.count` 裡的 `b` 仍是粗的；`.tag` 不動
  - 可觀察完成狀態：`titleWeight.usage.test.ts` 看得到三個選擇器是 400、數字的 `b` 寫明粗體
  - _Requirements: 1.1, 1.2, 1.6, 4.1, 4.2, 4.3, 4.4_
  - _Boundary: B2 已完成與用量_
- [x] 2.2 用量頁改細
  - _偏離原計畫：規格寫 `.wk-concl` 改 400，code 用同一個 class 寫整行紅的「讀取失敗」，改成加 `.wk-concl.wk-red` 700 讓失敗提示照舊粗。清單另外漏了「比較哪一次改動」這個欄位名（Mantine 欄位標籤預設 600），照同一個原則改 400_
  - `styles.css`：`.wk-qlbl`、`.wk-concl`、`.wk-num`、`.where-table th` 改 400；`.wk-j` 不動
  - `PageOpens.module.css`：`.pageConcl`、`.table th` 改 400；`.table td` 的數字不動
  - 用量底下各 `.tsx`（設計第 5 節的 B2 清單）：當標題或欄位名的 `fw={600}`、`fw={500}` 改 400
  - `CompareTable.tsx` 改動名稱那一段改 400；`MachineHistory.tsx` 群組名的 `b` 改 400
  - 不動：`fz={24}` 的大數字、`reports-val`、`.tl-num` 的合計數字、紅字警示、`.where-badge`、`.reports-badge`、分段按鈕選中的那一格、`OutageList` 的「輔機連不上」、週的翻頁列
  - 可觀察完成狀態：同一支測試看得到上面的選擇器是 400、`.wk-j` 沒有改、用量底下的 `.tsx` 沒有留下當標題用的 `fw={500}` 與 `fw={600}`（紅字警示除外）
  - 驗證站證據：情境「已完成頁：預設」開 `#/done`，電腦亮色、暗色各一張，手機寬 390 開 `#/m/done` 一張
  - 驗證站證據：情境「每週結論：預設」開 `#/usage`，電腦亮色、暗色各一張整頁，看得到區塊標題、三句結論與「所以 …」那一行仍是粗的
  - 驗證站證據：情境「每一頁：預設」手機寬 390 開 `#/m/page-opens` 一張
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 4.5, 4.6, 4.7, 4.8, 7.3, 7.4, 8.1, 8.2, 8.3, 8.4_
  - _Boundary: B2 已完成與用量_

- [x] 3. 任務頁與外迴圈
  - _Depends: 1_
- [x] 3.1 任務頁與手機任務頁改細
  - _偏離原計畫：清單漏了拆單裡分批圖的「先後順序」。它放在文章區塊底下，吃到文章例外仍是粗的；`WaveGraph.module.css` 的 `.title` 寫明 400_
  - `styles.css`：`.stepper-title`、`.info-title`、`.round > summary`、`.crumb-text` 改 400；`.step-tab.line-tab-selected .line-tab-label` 與 `.info-bold` 不動
  - `decide.module.css`：`.title`、`.todoTitle` 改 400；`.titleRed` 寫 700
  - `gateMode.module.css` 的 `.childrenTitle` 改 400；`.loosen-title` 不動
  - `Ask.tsx`、`SpecBar.tsx`、`RelatedColumn.tsx` 的 `fw` 改 400
  - `mobile.css`：`.m-task-facts dt`、`.m-task-comment-head`、`.m-task-rel h3` 改 400；`.m-step-btn[aria-current="true"]`、`.m-task-status`、`.m-task-go-main` 不動
  - `railFrameStyle.test.ts` 要求右欄小標 600 的舊斷言跟著改
  - 不動：`Review` 的「這一筆要逐行讀 diff」
  - 可觀察完成狀態：`titleWeight.task.test.ts` 看得到上面的選擇器是 400、`.titleRed` 是 700、目前那一站仍是粗的
  - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 5.1, 5.2, 5.3, 6.5, 6.6, 7.3, 7.4_
  - _Boundary: B3 任務頁與外迴圈_
- [x] 3.2 外迴圈與外迴圈紀錄改細
  - _偏離原計畫：任務 #3545 的留言補了一件：`ChoiceCard.tsx` 整次一張卡的四種大標題維持粗體、寫明 700（需求 7 第 2 條）。預覽開 `/?seed-outer=different#/outer-loop` 與 `#/m/outer-loop` 看得到其中一種_
  - _偏離原計畫：規格寫 `.title` 改 400；工人改得不一樣、工人停下來、失敗三種時，這個頁面大標題寫的是異常，照需求 7 第 2 條維持 700，其他時候是 400_
  - `OuterLoopPage.module.css`：`.title` 改 400；窄畫面表格第一格的 600 改 400；選中的列、目前那一站、徽章不動
  - `FactoryLogPage.module.css`：`.title`、`.name` 改 400；展開那一列的 `.name` 不動
  - `CardParts.tsx` 當小標題的 `b` 改 400
  - 在預覽走一次外迴圈頁，「以前改過的」與卡片標題仍是粗的就照同一個原則改
  - 可觀察完成狀態：同一支測試看得到上面的選擇器是 400、選中的列仍是粗的
  - 驗證站證據：情境「stepper 2：驗證站停在看證據後合併」開 `#/task/9132/verify`，電腦亮色、暗色各一張，看得到中欄「證據」「決定」、右欄小標與左欄目前那一站
  - 驗證站證據：情境「分辨：等你選，有選項」開 `#/task/9111`，看得到「問題」一張
  - 驗證站證據：情境「手機任務頁：可以點的決定」手機寬 390 開 `#/m/task/2473` 一張，看得到欄位名與目前那一站
  - 驗證站證據：情境「外迴圈頁：決定」開 `/?seed-outer=decide#/outer-loop`，電腦亮色、暗色各一張，手機寬 390 開 `/?seed-outer=decide#/m/outer-loop` 一張
  - 驗證站證據：情境「外迴圈紀錄：預設」開 `#/outer-loop-log` 一張
  - _Requirements: 1.1, 1.3, 5.4, 5.5, 8.1, 8.2, 8.3, 8.4_
  - _Boundary: B3 任務頁與外迴圈_

- [x] 4. 沒畫到的地方
  - _Depends: 1_
- [x] 4.1 抽屜、通知、設定、選單改細
  - _偏離原計畫：`.m-sheet-head` 改 400 之後，裡面的「關閉」鈕（`font: inherit`）會跟著變細；改成在 `.m-sheet-close` 寫 700。通知的小標題 `b` 在樣式裡改，元件不動_
  - _偏離原計畫：規格寫 `.settings-presets` 改 400；樣式改了，但模式鈕上的字由 Mantine 的 `label` 自己給 600，畫面上照舊粗。它們是按鈕（需求 1.4 按鈕照舊粗），退回的一輪又寫明只改名詞提示，所以沒有往裡面改_
  - `TaskLinkDrawer.module.css` 的 `.title` 改 400；`.closed` 不動
  - `styles.css`：`.sd-name`、`.bell-day`、`.settings-title`、`.settings-presets`、`.repo-popover-repo`、`.usage-title`、`.container-name`、`.loading-screen .tip .w` 改 400
  - `mobile.css`：`.m-avatar-repo`、`.m-sheet-head`、`.m-usage-title` 改 400
  - `Bell.tsx`、`GateTip.tsx` 當小標題的 `b` 改 400
  - 不動：`.banner-main`、`.load-gap-row .gap-k`、`.count-warn`、`.gate-alert-title`、`.bell-to`、`.bell-tab.is-on`、各種按鈕、更新日誌與它的燈箱
  - 可觀察完成狀態：`titleWeight.rest.test.ts` 看得到上面的選擇器是 400、`.bell-to` 與 `.bell-tab.is-on` 沒有改
  - _Requirements: 1.1, 1.3, 1.4, 1.6, 7.1, 7.3, 7.4_
  - _Boundary: B4 沒畫到的地方_
- [x] 4.2 腳手架差異、讀取畫面與其他標題
  - _偏離原計畫：規格寫 `ConfirmDialog.tsx` 當標題的 `b` 改 400；它唯一的 `b` 是確認升級視窗裡的項目名，吃的是改鬆那一列的 `.name`（`.released .name`），同一項寫那一列不動。照不動做，項目名仍是粗的_
  - _偏離原計畫：驗證站證據寫情境「任務頁讀取失敗」的「讀取失敗」仍是粗的；那個情境只有一行原因與「重試」，沒有「讀取失敗」標題，原本就不粗。改用 `/?seed-fail=tasks#/done`，讀取畫面的標題「讀取失敗」是粗的_
  - `ScaffoldDiffPage.module.css`：`.title`、`.name`、`.emptyTitle` 改 400；展開與改鬆那一列的 `.name` 不動
  - `ScaffoldDiffPage.tsx` 的「查不到」與「不能直接升級」加一個粗體 class
  - `ScaffoldDoor.tsx`、`ConfirmDialog.tsx` 當標題的 `b` 改 400
  - `LoadingScreen.tsx`：「讀取失敗」「GitHub 額度用完」寫明粗體，平常的標題走預設 400
  - `AnnotatePage.tsx`、`NextBar.tsx`、`SendRows.tsx` 的標題改 400；「送出失敗」照舊粗
  - 在預覽走一次這一項的畫面，清單漏掉的粗標題照同一個原則改
  - 可觀察完成狀態：同一支測試看得到上面的選擇器是 400；渲染出來的「查不到」「不能直接升級」「讀取失敗」「GitHub 額度用完」帶粗體，「讀取中」與「可以直接升級」不帶
  - 驗證站證據：情境「站的抽屜：每一種說明」開首頁點產線圖一框，抽屜標題一張
  - 驗證站證據：情境「通知：新到好幾筆」開鈴鐺一張
  - 驗證站證據：情境「設定：factory.json 還是舊的 dispatch.autopilot」開設定一張
  - 驗證站證據：情境「腳手架差異：有新版」電腦亮色、暗色各一張，手機寬 390 開 `/?seed-scaffold=available#/m/scaffold-diff` 一張
  - 驗證站證據：情境「腳手架差異：查不到」與「腳手架差異：不能直接升級」各一張，失敗的標題仍是粗的
  - 驗證站證據：情境「任務頁讀取失敗」一張，「讀取失敗」仍是粗的
  - _Requirements: 1.1, 1.5, 7.1, 7.2, 8.1, 8.2, 8.3, 8.4_
  - _Boundary: B4 沒畫到的地方_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3518 | 不是，只是改同一個檔案。它改抽屜的寬度、讓位與排法，這一筆只改字的粗細 | 不用等 |
| #3524 | 不是，只是改同一個檔案。它加清單占位塊的樣式 | 不用等 |
| #3526 | 不是，只是改同一個檔案。它改目錄按鈕的層級與讓開 | 不用等 |
