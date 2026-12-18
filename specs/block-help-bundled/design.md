# 設計文件 — block-help-bundled

來源任務：#1999。需求見 `requirements.md`（已核准）。改的是 `specs/block-help/` 的「說明從哪裡來、怎麼取用」，那一份一個字不動。

## 1. Overview

區塊說明與前情知識的課，現在由 server 每次請求讀 `CONTEXT.md` 解析（`GET /api/block-help`）。改成：建置時由 Vite 外掛讀控制台自己 repo 根目錄的 `CONTEXT.md`、解析一次，產出一個虛擬模組 `virtual:block-help`。前端直接 import，打包進產物。說明視窗與前情知識頁不再請求任何東西。API 與 server 端的解析拿掉。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| 建置時讀 `CONTEXT.md`，打包進桌面版、手機版、展示版 | 改 `CONTEXT.md` 的內容與格式 |
| 說明視窗與前情知識頁改讀打包內容 | 改畫面、文字、樣式 |
| 拿掉 `GET /api/block-help`、server 端解析、展示版快照項目 | 動 `GET /api/glossary` 與 i 圖示 |
| 覆蓋測試改對打包內容比對 | 把說明正本搬出 `CONTEXT.md` |

## 3. Boundary Commitments

| # | Boundary | 一句話 |
|---|---|---|
| 1 | 建置時打包 | 解析程式搬到共用位置；Vite 外掛產出 `virtual:block-help`；測試環境同樣掛上；覆蓋測試改對它比對 |
| 2 | 前端改讀打包內容 | 說明視窗與前情知識頁改 import，不再 fetch；相關測試拿掉對 API 的模擬 |
| 3 | 拿掉 API | 路由、server 端讀檔、回應型別、展示版快照項目、路由測試 |

依賴順序 1 → 2 → 3。第 1 塊合併時舊 API 還在、前端還在用它，所以每一塊合併後都是綠的。第 3 塊最後，因為前端還在請求時拿掉路由會壞。

## 4. Architecture

```mermaid
flowchart LR
  CTX[CONTEXT.md] --> PL[Vite 外掛]
  PL --> VM["virtual:block-help"]
  VM --> D[說明視窗]
  VM --> L[前情知識頁]
  VM --> T[覆蓋測試]
```

| 圖上的 | 說明 |
|---|---|
| Vite 外掛 | 建置與 `vitest` 都載入它。讀的是外掛檔所在 repo 的根目錄 `CONTEXT.md`，路徑不經過 `config.local_path`（R1.2）。只讀不寫（R1.5） |
| `virtual:block-help` | 匯出 `blockHelp: { blocks: BlockHelp[]; lessons: Lesson[] }`，內容在建置時就定了 |
| 說明視窗、前情知識頁 | 同步取得資料，不再有讀取中與讀不到的狀態：讀不到的情況已經在建置時失敗（R1.3） |

不碰憑證、不寫檔、不送 GitHub 事件。說明文字照舊走 `InlineText` 當文字節點，不當 HTML（R4.3、R4.4）。

## 5. File Structure Plan

| 檔案 | 動作 | 屬於 |
|---|---|---|
| `src/shared/blockHelpParse.ts` | 新。從 `src/server/glossary/blockHelp.ts` 搬來純函式 `parseBlockHelp`，內容不變 | 1 |
| `src/shared/blockHelpParse.test.ts` | 新。從 `src/server/glossary/blockHelp.test.ts` 搬來解析測試 | 1 |
| `src/build/blockHelpPlugin.ts` | 新。Vite 外掛，讀 `CONTEXT.md`、產出虛擬模組、讀不到就丟錯 | 1 |
| `src/build/blockHelpPlugin.test.ts` | 新。外掛測試 | 1 |
| `vite.config.ts` | 加外掛 | 1 |
| `vitest.config.ts` | 加同一個外掛 | 1 |
| `src/web/virtual-block-help.d.ts` | 新。模組的型別宣告 | 1 |
| `src/web/help/coverage.test.ts` | 比對來源改為 `virtual:block-help` 與 `CONTEXT.md` 原文 | 1 |
| `src/server/glossary/statusHelp.test.ts` | import 改指向共用位置 | 1 |
| `src/server/glossary/blockHelp.ts` | 第 1 塊：只留 `readBlockHelp` 並改從共用位置 import；第 3 塊：刪除 | 1、3 |
| `src/web/help/HelpDialog.tsx` | 拿掉 fetch 與讀取中、讀不到狀態 | 2 |
| `src/web/learn/LearnPage.tsx` | 同上 | 2 |
| `src/web/help/HelpDialog.test.tsx`、`src/web/learn/LearnPage.test.tsx` | 不再模擬 `/api/block-help` | 2 |
| `src/web/standing/standing.test.tsx`、`src/web/task/taskPage.budget.test.tsx` | 拿掉 `/api/block-help` 的模擬與允許項 | 2 |
| `src/server/routes/read.ts` | 刪 `/api/block-help` 路由與 import | 3 |
| `src/server/routes.blockhelp.test.ts` | 刪 | 3 |
| `src/server/glossary/blockHelp.test.ts` | 刪（解析測試已在第 1 塊搬走） | 3 |
| `src/shared/model.ts` | 刪 `BlockHelpResponse`；`BlockHelp`、`Lesson` 留著 | 3 |
| `scripts/showcase/allowlist.mjs` | 拿掉 `/api/block-help` | 3 |
| `scripts/showcase/snapshot.test.mjs` | 若有對 `/api/block-help` 的斷言，一併改 | 3 |

## 6. Components & Interfaces

### 6.1 Vite 外掛與虛擬模組（Full Block）

| 項目 | 規定 |
|---|---|
| 模組名稱 | `virtual:block-help`，內部 id 加 `\0` 前綴 |
| 匯出 | `blockHelp: { blocks: BlockHelp[]; lessons: Lesson[] }`，型別沿用 `src/shared/model.ts` |
| 來源路徑 | 外掛檔的 `import.meta.dirname` 往上到 repo 根目錄，加固定檔名 `CONTEXT.md`。不收環境變數、不讀 `config.local_path` |
| 解析 | 呼叫 `parseBlockHelp`（`src/shared/blockHelpParse.ts`），輸出以 JSON 序列化成模組內容 |
| 讀不到 | 外掛丟錯，訊息含檔名與原因，建置失敗（R1.3）；`vitest` 載入時同樣失敗 |
| 監看 | 呼叫 `addWatchFile`，開發時 `CONTEXT.md` 改了模組跟著重算 |
| 展示版 | 同一個外掛掛在同一份 `vite.config.ts`，`VITE_SHOWCASE=1` 也走它（R1.4） |

`parseBlockHelp` 的格式與邊界條件照 `specs/block-help/design.md` 6.1，不改。

### 6.2 說明視窗 `HelpDialog`（Full Block）

欄位與顯示照舊，只換來源：

| 欄位 | 從哪裡來 |
|---|---|
| 視窗標題 | `block` 屬性（已有） |
| 「這一區是什麼」「名詞與筆數」 | `BlockHelp.what`、`BlockHelp.terms`，由 `blockHelp.blocks.find(name === block)` 取得 |
| 「你該怎麼做」 | `BlockHelp.todo`；沒有就不畫 |
| 單段說明 | `BlockHelp.plain`（已有，區塊條目沒有三個 `#####` 的情況） |
| 「想了解更多」連結 | `BlockHelp.learn`，連到 `#/learn/<課名>`（手機版 `#/m/learn/<課名>`） |
| 找不到區塊 | 寫「這一區還沒有說明」（R2.4） |

視窗不再有讀取中與錯誤狀態，也不再有 `nonce` 重讀的用途。`nonce` 屬性若只為了重讀而存在，一併拿掉；呼叫端（`HelpProvider`）同一塊內改。

### 6.3 前情知識頁 `LearnPage`（Summary Only）

目錄、課文、下一課照舊，資料改成 `blockHelp.lessons`。拿掉讀取中與讀不到狀態。`useReadyNow()` 照舊一進來就算完成。「沒有前情知識」的空狀態留著。

### 6.4 拿掉 API（Summary Only）

刪路由、`readBlockHelp`、`BlockHelpResponse`、展示版 `FIXED_PATHS` 的一項。server 端不再 import `blockHelpParse`（R3.3）。`/api/glossary` 與 `glossaryDir` 其他用途不動。

### 6.5 覆蓋測試（Full Block）

`coverage.test.ts` 的 `coverageProblems(used, contextText)` 保持純函式。比對來源：區塊與課用 `virtual:block-help` 的 `blockHelp`；需要原文的案例（把某一條拿掉、加一條沒人用的）照舊對 `CONTEXT.md` 原文跑 `parseBlockHelp`。四種失敗訊息與指出對象不變（R5.1–R5.4）。

## 7. Data Models

沒有新型別。`BlockHelp`、`Lesson` 留在 `src/shared/model.ts`；`BlockHelpResponse` 第 3 塊刪掉。

## 8. System Flows

| 情境 | 流程 |
|---|---|
| 建置 | Vite 載入外掛 → 讀 `CONTEXT.md` → 解析 → 虛擬模組進產物 |
| 點問號 | `HelpProvider.open(block)` → `HelpDialog` 從模組取該區塊 → 畫。零請求（R2.1） |
| 開前情知識頁 | `LearnPage` 從模組取課 → 畫。零請求（R2.2） |

呼叫頻率：多久被叫一次——只在建置時一次，執行時 0 次；一次做多少事——建置時讀一個檔並解析，執行時讀一個記憶體裡的常數。比改動前每點一次問號讀一次檔、請求一次，成本是降低的。沒有輪詢，沒有新的請求。

## 9. Testing Strategy

| 驗什麼 | 怎麼驗 | 對到 |
|---|---|---|
| 外掛：產出的模組內容與 `parseBlockHelp(CONTEXT.md)` 一致；讀不到 `CONTEXT.md` 時丟錯並指出原因；只讀不寫；路徑不受 `config.local_path` 影響 | `blockHelpPlugin.test.ts`，用暫存目錄當根目錄 | R1.1–R1.3、R1.5 |
| 展示版建置帶得到說明 | 外掛測試確認同一個外掛在 `VITE_SHOWCASE=1` 的設定下掛上；`vite.config.ts` 只有一處掛外掛 | R1.4 |
| 視窗與頁面不發請求 | RTL 測試在點問號、開頁面期間把 `fetch` 換成會丟錯的函式，結果仍顯示；加一個檢查原始碼不含 `/api/block-help` 的測試 | R2.1–R2.3 |
| 沒有說明的區塊 | RTL 測試傳一個不存在的區塊名稱 | R2.4 |
| API 拿掉 | 請求 `/api/block-help` 得到 404；展示版快照清單不含它；server 原始碼不 import 解析函式 | R3.1–R3.3 |
| 畫面不變 | 既有 `HelpDialog.test.tsx`、`LearnPage.test.tsx` 的顯示斷言原樣保留，只拿掉對 API 的模擬；含 `<b>` 的說明顯示為文字 | R4.1–R4.4 |
| 覆蓋 | `coverage.test.ts` 四種失敗各一個案例 | R5.1–R5.4 |

請求預算：`taskPage.budget.test.tsx` 的允許清單拿掉 `/api/block-help`，測試仍綠，就是說明視窗沒有再打請求。本功能不需要新的初始資料。

## 10. Integration & Migration Notes

上線順序就是第 3 節的依賴順序。

| 塊 | 合併後 |
|---|---|
| 1 | 模組已存在但前端還沒用；舊 API 照常。`npm test`、`npm run build` 綠 |
| 2 | 前端不再打 API；API 還在但沒人用 |
| 3 | API 拿掉，展示版快照少一項 |

第 1 塊先動 `vitest.config.ts` 與 `vite.config.ts`：它們是建置設定，審查站會標出來。不改 `.factory/contract.json`：沒有讓預覽多一個造情境的方法。

以後 `CONTEXT.md` 的說明改了，要重建才生效（`specs/block-help/` Requirement 4 第 3 條的新說法）。

## 11. Open Questions / Risks

| 項目 | 說明 |
|---|---|
| 虛擬模組在 `tsc --noEmit` 看不到型別 | 用 `virtual-block-help.d.ts` 宣告。`tsconfig.json` 的 `include` 要涵蓋它，第 1 塊實作時確認 |
| 外掛放在 `src/build/`，`tsconfig.server.json` 與 `tsconfig.json` 都可能掃到 | 第 1 塊實作時確認它被其中一個型別檢查涵蓋，且不被打進前端產物 |
| 開發模式 `vite` 改了 `CONTEXT.md` 要重算 | 靠 `addWatchFile`。猜錯的代價只是開發時要手動重開 |

沒有需要廠主回答的事。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.3、R1.5 | 6.1 |
| R1.4 | 6.1（同一份 `vite.config.ts`） |
| R2.1、R2.4 | 6.2 |
| R2.2 | 6.3 |
| R2.3 | 6.2、6.3（兩處都不再 fetch），6.4 |
| R3.1、R3.2、R3.3 | 6.4 |
| R4.1、R4.3、R4.4 | 6.2 |
| R4.2 | 6.3 |
| R5.1–R5.4 | 6.5 |

塊都對得到驗收條件：6.1 對 R1，6.2、6.3 對 R2 與 R4，6.4 對 R3，6.5 對 R5。
