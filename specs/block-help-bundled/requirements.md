# 需求文件 — block-help-bundled

來源任務：#1999。改 `specs/block-help/` 的「說明從哪裡來、怎麼取用」。那一份已上線，一個字都不改。

## 專案描述

現在每點一次問號、每開一次前情知識頁，控制台都向 server 要一次說明（`GET /api/block-help`）。這些內容很少改，改了重建一次就好。

另一個問題：說明讀的是「被看的那座工廠」的 `CONTEXT.md`。區塊說明寫在「這個產品」那一節，那一節是每座工廠自己的。控制台拿去看別的工廠，問號點開會沒有說明。現在沒出事，只是因為這座工廠剛好自己看自己。

這一筆把區塊說明與前情知識的課程，在建置時從控制台自己的 `CONTEXT.md` 讀進來，打包進前端，跟著控制台的版本走。點問號、開前情知識頁都不再打 API。

廠主的原話：

> 我覺得沒差吧 就算要改 也是一次性改 然後重建更新 這種靜態幾乎不會變的不需要有API延遲 是因為現在我的工廠就是產這個console 不然別的工廠 用的console早就定版了

> 好 照你建議

改的是 `specs/block-help/` 的 Requirement 4 第 3 條「改了下一次讀取就生效」：新的說法是「改了重建一次才生效」。

## 範圍界定

**本次範圍包含：**
- 建置時讀控制台自己的 `CONTEXT.md`，把區塊說明與學習順序的課程打包進前端，桌面版與手機版、展示版都一樣
- 說明視窗與前情知識頁改用打包進去的內容，不再請求 API
- 拿掉 `GET /api/block-help` 與它在 server 端的解析與路由
- 區塊名稱與說明一一對上的覆蓋測試，改成對打包進去的內容比對
- 展示版的快照清單拿掉 `/api/block-help`

**本次範圍不包含（相鄰但不擁有）：**
- `CONTEXT.md` 的內容與格式：區塊說明與學習順序照舊寫在「這個產品」那一節，格式不變，所以第 1 塊以外的說明內容一個字不用動
- `GET /api/glossary` 與任務頁的 i 圖示、讀取畫面的共用詞彙：它們讀的是「被看的工廠」的名詞，不是區塊說明，不在這一筆（`specs/block-help/` Requirement 6 照舊並存）
- 說明正本搬到別的檔案：廠主要的是「改了重建一次就好」，多一份檔案就多一份要同步的東西
- 被看的工廠有自己的區塊說明時的取用：廠主說別的工廠用的控制台早就定版了，區塊是控制台的區塊，說明跟著控制台走

**沒有人答，照建議走：**

| 題 | 照哪個走 | 猜錯了要改哪裡 |
|---|---|---|
| 說明正本留在 `CONTEXT.md` 還是搬走 | 留著，建置時讀進來 | design 改來源，只動建置那一段 |
| 對應檢查要不要留 | 留著，改成對打包進去的內容 | 只改測試的比對來源 |
| `GET /api/block-help` 拿掉還是留著 | 拿掉，前端不再用它 | 把它加回來，前端不受影響 |

## Requirement 1: 說明在建置時打包

**User Story:** 身為廠主，我希望區塊說明與課程跟著控制台的版本走，以便看別的工廠時問號仍有說明，而且不用每次多打一次請求。

#### Acceptance Criteria

1. When 建置前端, the 建置 shall 讀控制台這個 repo 的 `CONTEXT.md`，把區塊說明與學習順序的課程放進前端產物。
2. The 建置 shall 讀控制台自己的 `CONTEXT.md`，不讀 `config.local_path` 指向的被看的工廠。
3. If 建置時讀不到 `CONTEXT.md`, then the 建置 shall 失敗並指出原因。
4. The 展示版建置 shall 同樣把區塊說明與課程打包進去。
5. The 控制台 shall 只讀 `CONTEXT.md`，不寫它。

## Requirement 2: 前端不再請求說明

**User Story:** 身為廠主，我希望點問號馬上有說明，以便不等一次請求。

#### Acceptance Criteria

1. When 廠主點問號按鈕, the 說明視窗 shall 用打包進前端的內容顯示，不發出任何網路請求。
2. When 廠主開前情知識頁, the 前情知識頁 shall 用打包進前端的內容顯示，不發出任何網路請求。
3. The 前端 shall 不再請求 `/api/block-help`。
4. If 一個區塊在打包的內容裡沒有說明, then the 說明視窗 shall 寫「這一區還沒有說明」，不自己編。

## Requirement 3: 拿掉 API

**User Story:** 身為廠主，我希望沒人用的 API 不留著，以便少一條要維護的路。

#### Acceptance Criteria

1. The server shall 不提供 `GET /api/block-help`。
2. The 展示版的快照清單 shall 不含 `/api/block-help`。
3. The server shall 不含解析區塊說明的程式碼。

## Requirement 4: 內容與畫面不變

**User Story:** 身為廠主，我希望換了取用方式之後畫面一樣，以便這一筆只動來源。

#### Acceptance Criteria

1. The 說明視窗 shall 顯示與改動前相同的三節、連結、粗體與行內程式碼，順序與樣式不變。
2. The 前情知識頁 shall 顯示與改動前相同的目錄、課文、下一課連結。
3. The 控制台 shall 把說明文字當文字顯示，不把它當 HTML。
4. The 問號按鈕與說明視窗 shall 不送出任何 GitHub 事件，也不改任何 repo 的檔案。

## Requirement 5: 對應檢查

**User Story:** 身為廠主，我希望區塊名稱與說明繼續一一對上，以便新增區塊漏了說明時測試會紅。

#### Acceptance Criteria

1. If 前端用到的區塊名稱在打包的內容裡沒有說明, then the 測試 shall 失敗並指出是哪一個區塊。
2. If 打包的內容有一個區塊說明、前端沒有用到, then the 測試 shall 失敗並指出是哪一條。
3. If 「想了解更多」的課名不在學習順序, then the 測試 shall 失敗並指出是哪一條。
4. If 學習順序寫了 `CONTEXT.md` 找不到的名詞, then the 測試 shall 失敗並指出是哪一個。
