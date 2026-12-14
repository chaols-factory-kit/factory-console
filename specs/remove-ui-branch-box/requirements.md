# 需求文件 — remove-ui-branch-box

## 專案描述

產線頁的「畫面稿」那一框，裝的是帶本地標籤 `ui-branch` 的任務：廠主要在畫面稿上點頭。畫面分支在 2026-12-04 已經併進規格站的 requirements（腳手架 #40、#44），之後沒有任務會走到這一框。

廠主原話：「產線頁 畫面稿站拿掉」。這次把那一框，以及控制台裡所有 `ui-branch` 的處理一起拿掉。GitHub 上的 `ui-branch` 標籤已經在對話裡刪掉了。

## 範圍界定

**本次範圍包含：**
- 產線圖不再有「畫面稿」那一框，也不再有它的圖示
- 控制台不再把帶 `ui-branch` 的任務放進任何一框、算進待核准、或算它的等待起點
- `CONTEXT.md` 拿掉「待核准：控制台多算的那一種」那一節
- 種子資料 `seed/issues.json` 裡帶 `ui-branch` 的那幾筆，與 `scripts/seed-verify.mjs` 對它的檢查
- 上面各處對應的測試

**本次範圍不包含（相鄰但不擁有）：**
- 規格站的畫面方案流程（`specs/<feature>/ui/`）：它早就取代畫面分支，不動
- 其他框的名稱、順序與歸屬判斷：只拿掉一框，沒有理由動別的
- 已經貼過 `ui-branch` 的舊 GitHub 任務：標籤已刪，那是 GitHub 上的資料，控制台不存狀態

**沒有人答，照建議走：**
- 拿掉之後待核准那一帶的版面：其餘三框（規格關卡、審查關卡、驗證關卡）維持原本的欄位，不左移。建議的理由是它們各自對齊下方的規格、審查、驗證站，左移會對不齊。猜錯了（廠主要它們靠左）只要改 `src/web/map/layout.ts` 的 `CELLS` 三個欄位。
- 帶 `ui-branch` 的任務還留在舊資料裡時：當成沒有這個標籤，照其餘標籤歸框。建議的理由是標籤已刪，這種資料不會再出現，不需要特別處理。

## Requirement 1: 產線圖沒有畫面稿那一框

**User Story:** 身為廠主，我希望產線頁只有真的會有任務的框，以便不用看一個永遠是空的框。

#### Acceptance Criteria

1. The 產線圖 shall 不含「畫面稿」那一框。
2. The 產線圖 shall 不再為「畫面稿」畫圖示。
3. The 控制台 shall 不再有「畫面稿」這個框名。
4. The 待核准那一帶 shall 仍然有規格關卡、審查關卡、驗證關卡三框，欄位不變。

## Requirement 2: `ui-branch` 不再被處理

**User Story:** 身為廠主，我希望控制台不再認得 `ui-branch`，以便標籤與程式碼一起消失，不留死分支。

#### Acceptance Criteria

1. The 歸框的判斷 shall 不看 `ui-branch` 標籤。
2. If 一筆任務帶 `ui-branch` 又帶別的狀態標籤, then the 控制台 shall 照那個狀態標籤歸框。
3. If 一筆任務只帶 `ui-branch`、沒有狀態標籤, then the 控制台 shall 把它放進入口。
4. The 等待起點的計算 shall 不取 `ui-branch` 貼上的時間。
5. The 待核准的計數 shall 只算三個關卡框。

## Requirement 3: 名詞表與種子資料同步

**User Story:** 身為廠主，我希望名詞表與種子資料不留已經不存在的東西，以便讀文件的人不會去找它。

#### Acceptance Criteria

1. The `CONTEXT.md` shall 不含「待核准：控制台多算的那一種」那一節，也不含 `ui-branch` 這個詞。
2. The `seed/issues.json` shall 不含帶 `ui-branch` 標籤的任務與它的時間軸事件。
3. The `scripts/seed-verify.mjs` shall 不檢查畫面分支那一框。
4. When 跑 `commands.test`, the 測試 shall 全綠，而且沒有任何測試提到「畫面稿」或 `ui-branch`。
