# 實作任務 — browser-tab-product

- [x] 1. 標題與圖示的產生
- [x] 1.1 標題函式多收產品名稱
  - `pageTitle(owner, name?)`：有名稱就用名稱，沒有（或空字串）就 `Factory Console`；`owner > 0` 前面加 `(N) `
  - 不傳名稱的呼叫維持舊行為
  - 補 `title.test.ts`：有名稱、沒名稱、有 N、沒 N 四種組合
  - 可觀察完成狀態：測試斷言 `pageTitle(0, "shop-admin")` 是 `shop-admin`、`pageTitle(3, "shop-admin")` 是 `(3) shop-admin`、`pageTitle(0)` 是 `Factory Console`、`pageTitle(2)` 是 `(2) Factory Console`
  - _Requirements: 1.1, 1.3, 1.4_
  - _Boundary: 標題與圖示的產生_
- [x] 1.2 `tabIcon()` 純函式
  - 新增 `src/web/avatar/tabIcon.ts`：`tabIcon(name)` 呼叫 `productStyle` 只取 `base`、`shape`、`ink`，縮寫用 `repoInitials`；`viewBox="0 0 32 32"`
  - 四種形狀照 design 6.1 的對照畫；不畫外圈與花紋；縮寫跳脫 `<`、`&`、`"`
  - 不含 `href`、`<script>`、`<image>`
  - 新增 `tabIcon.test.ts`
  - 可觀察完成狀態：測試斷言 `shop-admin` 的 SVG 含 `#7f28bd`、六角多邊形、`SA`、白字；`factory-console` 含 `#52bd28`、水滴、`FC`、黑字；四種形狀各一個；同名同文字、org 不同同文字；底色、形狀、字色等於 `productStyle` 的；縮寫含特殊字元時輸出已跳脫；輸出不含 `href`、`<script>`、`<image>`
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - _偏離原計畫：design 6.1 與 File Structure Plan 把 SVG 拼在 `avatar/tabIcon.ts`，但圖示守門（`icons/guard.test.ts`）不准 `icons/` 以外手寫 SVG。改成 SVG 標記放 `icons/tabIconSvg.ts`，`tabIcon(name)` 的介面與位置不變，守門不改_
  - _Boundary: 標題與圖示的產生_

- [x] 2. App 接上（等第 1 塊：子任務 1）
- [x] 2.1 換圖示的 hook
  - 新增 `src/web/avatar/useTabIcon.ts`：`useTabIcon(repo)`；名稱（`productName(repo)`）是空的不動作；有名稱就找或新增 `<link rel="icon">`，`type="image/svg+xml"`，`href` 是 `tabIcon` 做成的 blob 網址
  - 名稱換了先收回舊網址；卸載收回網址並拿掉自己加的 `<link>`
  - 新增 `useTabIcon.test.tsx`
  - 可觀察完成狀態：測試斷言空 repo 時 `document.head` 沒有 `<link rel="icon">`；給 `org/shop-admin` 後有且 `href` 以 `blob:` 開頭；換成別的名稱後 `URL.revokeObjectURL` 被叫過舊網址；卸載後 `<link>` 不在、網址已收回；兩個只有 org 不同的 repo 產生同一段 SVG
  - _Requirements: 2.5, 2.6_
  - _Boundary: App 接上_
- [x] 2.2 App 傳入名稱並呼叫 hook
  - `src/web/App.tsx` 的標題 `useEffect` 把 `productName(repo)` 傳給 `pageTitle` 並放進依賴；呼叫一次 `useTabIcon`
  - `src/web/notify/App.gate.test.tsx`：有 repo 的標題斷言改成產品名稱；補指到產品時的標題
  - 可觀察完成狀態：測試斷言指到 `shop-admin` 時 `document.title` 是 `shop-admin`、有 3 筆待決定時是 `(3) shop-admin`、還沒讀到名稱時是 `Factory Console`；既有測試全綠
  - 手機版與電腦版共用同一個 `App`，不另做
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.6_
  - _偏離原計畫：完成狀態要既有測試全綠，但這台機器負載高，全套跑有 15 個測試沒過（多數超過 5 秒逾時），失敗的檔案都不是這一筆改的。改成：逐檔重跑，一直沒過的 3 個只在指令列把逾時放寬到 60 秒再跑，斷言全過；不改任何測試與設定，以 CI 為準_
  - _Boundary: App 接上_
- 驗證站證據：seed 模式預設的種子 repo，分頁列上的標題與圖示。用既有初始資料，不新造情境
- 驗證站證據：頁面剛載入、還沒讀到名稱時標題是 `Factory Console`；錄不到就以 2.2 的測試為準
- 驗證站證據：手機寬度（390）下，分頁標題與圖示同一份

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #2806（`next-decision`） | 不是，只是改同一個檔案（`src/web/App.tsx`） | 不用等 |
