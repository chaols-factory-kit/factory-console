# 實作任務 — list-loading

版面與尺寸照 `docs/design/list-loading/`，效力是必須遵循。介面與規則見 `design.md` 第 6 節。改畫面的每一項，電腦版與手機版一起做。

- [x] 1. PreviewStates
  - _Depends: none_
- [x] 1.1 預覽造讀取中與讀不到
  - 照 `design.md` 6.1 那張表加網址參數，只有 seed 模式讀
  - 前端把放行的值帶到 `/api/load`、`/api/relations?numbers=`、`/api/update-log`
  - 可觀察完成狀態：測試看得到——seed 模式帶 `seed-closed-relations=missing` 時開站的關聯沒有任何已關任務；帶 `fail` 時補讀回 502；`seed-update-log=fail` 回 502；github 模式帶同樣參數，回應跟沒帶一樣；沒帶參數時三條請求的網址跟現在一樣
  - _Requirements: 2.5, 5.2, 5.6_
  - _Boundary: PreviewStates_
- [x] 1.2 登記情境
  - 在 `.factory/scenarios/` 登記情境：`3524-done-loading.json`（`已完成頁：讀取中與讀不到`）與 `3524-log-loading.json`（`更新日誌：讀取中與讀不到`），內容照 `design.md` 6.1
  - 可觀察完成狀態：兩個檔案各有 `name`、`how`、`from`、`tasks`，`name` 不跟已登記的重複，`how` 裡的每一個參數都是 1.1 做得到的
  - 驗證站證據：用情境「已完成頁：讀取中與讀不到」，電腦與手機各錄讀取中那一行與讀不到的原因。用情境「更新日誌：讀取中與讀不到」，錄讀得慢與讀不到
  - _Requirements: 2.5, 5.2, 5.6_
  - _Boundary: PreviewStates_

- [x] 2. SharedLists
  - _Depends: none_
- [x] 2.1 共用的條件列與占位零件
  - `useLate`、`FilterBar` 的數量可以是 `null`、`TimeBar` 的 `unknownFrom`、`PagerSkel`、先留白的 class，照 `design.md` 6.2
  - 可觀察完成狀態：測試看得到——`useLate` 在 299 毫秒回假、300 回真，變假馬上回假；`count` 是 `null` 的下拉列出選項而沒有數字；`unknownFrom` 時起訖鈕的起點是占位塊、自訂的開始欄是空的；現有兩頁的測試照舊通過
  - _Requirements: 1.3, 1.14, 2.1, 2.2, 2.3_
  - _Boundary: SharedLists_
  - _偏離原計畫：`design.md` 6.2 的 `unknownFrom?: boolean` 讓起點只有「寫出日期」與「馬上畫占位塊」兩種。更新日誌預設選「全部」，讀得再快也會閃一下，不符 `requirements.md` 2.1。改成 `boolean | "blank"`：`"blank"` 是先留白，占位塊在原位但看不到。接頁面時（#3530、#3531）要把 0.3 秒的判斷（`useLate`）也傳給時段列：起點還不知道時，未滿 0.3 秒給 `"blank"`，滿了給 `true`_

- [x] 3. DoneReuse
  - _Depends: 1_
- [x] 3.1 已完成頁不重讀開站讀過的關聯
  - `useClosedRelations()` 加 `reuseHeld` 與 `unheld()`，`App` 只在已完成頁傳真
  - `App` 的 `doneSettled` 照 `design.md` 6.3 那張表
  - 可觀察完成狀態：測試看得到——開站帶回全部已關關聯時，進已完成頁並經過幾輪輪詢，`/api/relations?numbers=` 是 0 次；缺兩筆時只讀那兩個編號一次；開站關聯還在讀時不發請求；手機離開再回來不重讀；任務頁照舊帶 `fresh=1`；補讀失敗時畫面寫出原因
  - 驗證站證據：用情境「已完成頁：讀取中與讀不到」，只帶 `seed-relations-slow=5000` 進頁直接是內容（電腦與手機）；`seed-closed-relations=fail` 寫出讀不到的原因
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_
  - _Boundary: DoneReuse_
  - _偏離原計畫：`design.md` 6.3 用 `base` 是不是 `loading` 判斷開站的關聯到了沒。實際上 `base` 是 `polledRelations`，輪詢或單筆讀取比開站先回來時，它已經是 `loaded`，裡面只有開著的任務，照表做會把全部已關的重讀一次，開站那一份之後也蓋不回來。改成：`useClosedRelations()` 多第六個參數 `openPending`（`App` 傳「開站的關聯還在讀」），`useRelationsFollowPoll()` 把開站的墊在輪詢那一份底下_
  - _偏離原計畫：`design.md` 6.3 規則 2 照原本的寫法組回傳的關聯，別處（任務頁）讀到的「讀不到」會蓋掉手上 `ok` 的那一筆，而它又不在要讀的編號裡。改成：`reuseHeld` 為真時用手上 `ok` 的_
  - _偏離原計畫：`design.md` 6.3 的 `doneSettled` 表，一筆已關任務都沒有而開站關聯讀失敗時是假，已完成頁會一直停在讀取中。改成：一筆已關任務都沒有就是真，跟原本一樣_

- [x] 4. DoneSkeleton
  - _Depends: 1, 2_
- [x] 4.1 已完成頁讀取中畫占位塊
  - 新增 `DoneSkeleton`，換掉「讀取中」那一行，照 `design.md` 6.4
  - 讀取中下拉不寫數量，按「全部」時起點是占位塊
  - #3522 如果已經合併，對一次字重與高度
  - 可觀察完成狀態：測試看得到——0.3 秒前圖卡與清單是留白、之後是占位塊；有只給報讀軟體的「讀取中」；清單八筆；沒有「0 筆」與「這段時間沒有符合的任務」；超過 7 天清單上方有換頁占位、不超過沒有、下方都沒有；讀取中改的搜尋、篩選、時段讀完套用；已有內容時背景補讀不回到占位塊；讀不到時寫原因、沒有占位塊
  - 驗證站證據：用情境「已完成頁：讀取中與讀不到」，電腦與手機（含深色）錄占位塊到讀完，看圖卡高度與清單開始的位置有沒有跳；錄「全部」與 24 小時兩種；錄快到不出現占位塊
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 1.14, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_
  - _Boundary: DoneSkeleton_
  - _偏離原計畫：`design.md` 6.4 沒寫占位塊的上下對齊。照基線放的話，筆數那兩塊比旁邊的字高 8.5px，起點那一塊高 2px（任務留言要求看起點）。改成在 `DonePage.module.css` 與共用的 `lists.module.css` 各加一條 `vertical-align`；後者 #3531 的更新日誌也會套到_

- [ ] 5. LogSkeleton
  - _Depends: 1, 2_
- [ ] 5.1 更新日誌讀取中畫占位塊
  - 新增 `UpdateLogSkeleton`，拿掉 `UpdateLog.tsx` 的 `Loading`，照 `design.md` 6.5
  - 拿掉 `pageNeeds.ts` 的 `UPDATE_LOG_LOAD_KEYS` 與它的測試
  - 「讀取中用首頁同一套進度條」那一條測試改成驗占位塊
  - #3522 如果已經合併，對一次字重與高度
  - 可觀察完成狀態：測試看得到——沒有進度條的讀取畫面；0.3 秒前留白、之後是占位塊；有只給報讀軟體的「讀取中」；下拉沒有數量；等級圖四列、沒有時間軸的字；清單八筆；沒有「0 則」與「這段時間沒有符合的更新」；超過 7 天上方有換頁占位、不超過沒有、下方都沒有；讀取中改的條件讀完套用；背景更新不回到占位塊；讀不到時寫原因、沒有占位塊；展示版沒有證據篩選、縮圖、按鈕
  - 驗證站證據：用情境「更新日誌：讀取中與讀不到」，電腦與手機（含深色）錄占位塊到讀完，看等級圖高度與清單開始的位置有沒有跳；錄「全部」與 24 小時兩種；錄快到不出現占位塊與讀不到
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 1.14, 2.1, 2.2, 2.3, 2.4, 2.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_
  - _Boundary: LogSkeleton_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #3467 | 不是，只是改同一個檔案。它加的等級下拉與等級圖已經在 code 裡 | 不用等 |
