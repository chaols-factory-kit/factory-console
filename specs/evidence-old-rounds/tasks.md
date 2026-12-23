# 實作任務 — evidence-old-rounds

- [x] 1. A. 指定輪的列表與讀取
- [x] 1.1 本機列表與挑輪支援指定 commit
  - `evidence-files.ts` 的 `list(number, commit?)`：給了 commit 只列互為開頭的那個 commit 資料夾，不列老形狀
  - `layout.ts` 新增 `roundOf(files, commit)`：對不上回空，不退回最新一輪
  - `ReadSource.listEvidence(number, commit?)` 在 `types.ts`、`github.ts`、`cached.ts` 轉傳；`seed.ts` 接受並忽略
  - 可觀察完成狀態：測試裡兩個 commit 資料夾，指定其一只回它的檔案；指定不存在的 commit 回空；沒指定與改動前結果逐項相同；seed 給 commit 結果與沒給相同
  - _Requirements: 1.2, 2.1, 2.2, 2.4, 2.5, 4.1, 4.3_
  - _Boundary: A. 指定輪的列表與讀取_
- [x] 1.2 路由與索引收 commit 參數
  - `toEvidenceIndex(files, commit?)`：有 commit 用 `roundOf`，其餘過濾排序不改
  - `evidence-index` 路由讀 `commit` 查詢參數；不合法 400，不呼叫來源
  - 可觀察完成狀態：路由測試：合法 commit 只回該輪（差異圖在前）；`commit=zzz` 回 400 且來源 `listEvidence` 沒被呼叫；沒有資料夾回 `{ files: [] }`；沒帶參數回應與改動前相同；錯誤訊息不含絕對路徑
  - _Requirements: 1.1, 1.3, 2.1, 2.2, 2.3, 2.4, 2.5_
  - _Boundary: A. 指定輪的列表與讀取_
- [x] 2. B. 每一輪畫自己的證據
- [x] 2.1 收合框展開才畫，縮圖列帶 commit
  - `ResultFold` 的項目加 `lazy`：第一次展開才掛上內容，之後留著
  - `VerifyThumbs` 多收 `commit`，請求網址帶它
  - `Verify` 每一輪畫縮圖列：第一輪不帶 commit，其餘帶 `r.commit` 並標 `lazy`；拿掉寫死的「檔案沒有留下來」
  - 可觀察完成狀態：元件測試：五輪的 PR 載入後 `evidence-index` 只請求一次；展開一個舊輪多一次且網址帶那一輪的 commit；收合再展開、重畫多次不再多請求；舊輪空清單寫「檔案沒有留下來」；取列表失敗只剩文字說明；最新一輪的差異圖仍排最前、燈箱仍可標註。請求預算測試跑在 `commands.test`
  - _偏離原計畫：#2492 之後 Verify 用 stepper，步驟收合會卸掉內容，所以「展開才畫」本來就成立，Verify 沒有用 `ResultFold`。收合再展開不重請求改由 `Verify` 持有的快取（只放舊輪成功讀到的清單）達成；`ResultFold` 的 `lazy` 照規格加了，目前沒有呼叫端用它。_
  - 驗證：沒有可操作的畫面（預覽的初始資料沒有 commit 資料夾，舊輪畫出檔案由測試證明）
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 3.1, 3.2, 3.3, 3.4, 4.2, 4.4_
  - _Boundary: B. 每一輪畫自己的證據_

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2492 | 不是，只是改同一個檔案 `src/web/task/stations/Verify.tsx`。它整份重寫，這一筆在重寫後的每一輪內容裡加縮圖列 | 要等。B 子任務 `--blocked-by` #2492 任務本身（它的子任務還沒開出來）。A 不重疊，不用等 |
