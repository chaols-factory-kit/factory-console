# 需求文件 — product-avatar

## 專案描述

廠主同時開好幾個控制台，要一眼認出正在看哪個產品的工廠。現在右上角的頭像是灰底，縮寫連 org 一起取，同一個 org 的產品全是 CF，認不出來。

這一筆讓右上角的頭像代表控制台正在看的**那座工廠的產品**。底色、形狀、外圈、花紋、文字色全部由產品的 repo 名稱算出來。同名就同樣式，不用設定、不存。

廠主附了定案的設計稿 `docs/design/product-avatar/`，效力是必須遵循。不重畫方案，下面的畫面條件逐條來自原稿。

## 範圍界定

**本次範圍包含：**
- 右上角的頭像（電腦版）、點開後選單裡的頭像（電腦版與手機版）、手機頂端的頭像
- 由 repo 名稱算出底色、形狀、外圈色、花紋、文字色
- 縮寫只取 repo 名稱，不含 org
- 紅點（沒有憑證）與藍點（有新版本）在新樣式上看得清楚
- 測試固定設計稿 README 對照表的六個名稱

**本次範圍不包含（相鄰但不擁有）：**
- 手動指定某個產品的樣式：樣式一律由名稱算出，不給設定。（廠主同意，Claude 建議）
- 瀏覽器分頁的圖示與標題：那是 #2877 的事。已在 #2877 上留言告知。

## 畫面

**方案：** 原稿 `docs/design/product-avatar/mock.html`（截圖 `mock.png`、`mobile-size.png`，算法與尺寸見 `README.md`）。效力是必須遵循，不另畫方案。

**依據：**

| 版面決定 | 依據 |
|---|---|
| 底色、形狀、外圈、花紋都由名稱算 | 廠主：「底色則是用repo名稱去hash出顏色　所以同名顏色固定」；「Cdef都套用的感覺」 |
| 代表產品，不是控制台 | 廠主：「所以右上角的定義應該是那個產品」 |
| 手機頂端 32px、字不縮 | 廠主：「看能不能保持字體大小 但把圓形稍微弄小一點」；32px 是 Claude 建議 |

**故意不照參考做的地方：** 無。`mock.html` 裡的字是 12px，README 定 13px，以 README 為準（原稿自己寫明）。

**已定的事：**

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 底色、形狀、外圈、花紋、文字色由名稱算出 | 廠主：「Cdef都套用的感覺」 | 電腦右上角、電腦選單、手機頂端、手機選單 | Requirement 1 |
| 2 | 代表產品，名稱不含 org | 廠主：「所以右上角的定義應該是那個產品」 | 四個畫面 | Requirement 2 |
| 3 | 字是黑或白，取對比高的 | 廠主：「文字色可能就是黑或白 依照底色適合哪個」 | 四個畫面 | Requirement 3 |
| 4 | 手機頂端 32px、字 13px、可點 44px | 廠主：「保持字體大小 但把圓形稍微弄小一點」；32px 照 Claude 建議，廠主同意 | 手機頂端 | Requirement 5 |
| 5 | 亮色與深色同一組顏色 | 照 Claude 建議，廠主同意 | 四個畫面 | Requirement 4 |

**要廠主回答：** 無

## Requirement 1: 樣式由產品名稱算出

**User Story:** 身為廠主，我希望頭像的樣式由產品名稱算出來，以便在多個控制台之間一眼認出正在看哪個產品。

#### Acceptance Criteria

1. The 頭像 shall 由 repo 名稱算出底色、形狀、外圈色、花紋與文字色，不讀設定、不存任何東西。
2. The 頭像 shall 讓同一個名稱在重新整理、換瀏覽器、手機上看都是同一個樣式。
3. The 底色 shall 以色相 `h % 360`、飽和 65%、亮度 45% 算出（原稿：README.md）。
4. The 形狀 shall 由 `(h >>> 9) % 4` 選自圓、圓角方、六角、水滴（原稿：README.md、mock.html）。
5. The 外圈色 shall 以底色色相加 `90 + (h >>> 12) % 181` 度、飽和 70%、亮度 50% 算出（原稿：README.md）。
6. The 花紋 shall 由 `(h >>> 21) % 4` 選自素面、斜紋、點點、兩截（原稿：README.md、mock.html）。
7. The 外圈 shall 畫在頭像尺寸之內，不往外長（原稿：README.md）。
8. When 控制台指到 `factory-console`，the 右上角 shall 是綠底點點、藍圈的水滴，寫 FC。
9. When 控制台指到 `shop-admin`，the 右上角 shall 是紫底素面、綠圈的六角，寫 SA。
10. The 測試 shall 固定 README 對照表的六個名稱（`factory-console`、`blog-site`、`shop-admin`、`photo-album`、`team-calendar`、`note-app`）各自的底色、形狀、外圈、花紋、字色與縮寫，算法被改到時 CI 紅。

## Requirement 2: 代表產品，不含 org

**User Story:** 身為廠主，我希望頭像代表我正在看的產品，以便控制台跑在哪座工廠都認得出是哪個產品。

#### Acceptance Criteria

1. The 頭像 shall 只用 `Console.repo` 最後一個 `/` 之後的那一段算樣式。
2. When 兩個 repo 只有 org 不同，例如 `a/shop` 與 `b/shop`，the 頭像 shall 是同樣的樣式。
3. The 縮寫 shall 只取不含 org 的名稱：`chaols-factory-kit/shop-admin` 是 SA，不是 CF。
4. If 還沒有資料（沒有 repo 資訊或 repo 是空字串），then the 頭像 shall 照舊是灰圓，不算樣式。

## Requirement 3: 文字色

**User Story:** 身為廠主，我希望頭像上的字在任何底色上都讀得清楚，以便看得出縮寫。

#### Acceptance Criteria

1. The 文字色 shall 是黑或白，取跟底色對比較高的那個。
2. When 文字是黑，the 花紋 shall 只變淺，不變深（原稿：README.md）。
3. When 文字是白，the 花紋 shall 只變深，不變淺（原稿：README.md）。
4. The `shop-admin` shall 是白字，`factory-console` shall 是黑字。

## Requirement 4: 出現的位置與模式

**User Story:** 身為廠主，我希望每個出現頭像的地方都換成新樣式，以便不會有的地方還是灰的。

#### Acceptance Criteria

1. The 電腦版右上角 shall 畫新樣式，整顆 36px（原稿：README.md）。
2. The 電腦版點開後選單的頭像 shall 畫同一個樣式，整顆 40px（原稿：README.md）。
3. The 手機版點開後選單的頭像 shall 畫同一個樣式。
4. The 亮色與深色模式 shall 用同一組顏色，只有外圈與底色之間的縫隙跟著背景色走（原稿：README.md）。
5. When 滑鼠移上頭像，the 底色 shall 維持算出的顏色，不變回灰色。

## Requirement 5: 手機頂端

**User Story:** 身為廠主，我希望手機頂端的頭像小一點但字不縮，以便頂端列不擠。

#### Acceptance Criteria

1. The 手機頂端的頭像 shall 整顆 32px，外圈 2px、縫 1px（原稿：README.md、mobile-size.png）。
2. The 手機頂端與電腦右上角的縮寫字 shall 都是 13px，不跟著圖形縮（原稿：README.md）。
3. The 手機頂端頭像可以點的範圍 shall 維持 44px。
4. When 縮寫是 `WM`，the 縮寫 shall 完整留在六角形裡面，不超出邊。

## Requirement 6: 紅點與藍點

**User Story:** 身為廠主，我希望新樣式上仍看得到「沒有憑證」與「有新版本」，以便不會因為頭像變花而漏掉。

#### Acceptance Criteria

1. The 紅點（沒有憑證）與藍點（有新版本） shall 壓在頭像右上角，外面留一圈背景色的縫（原稿：README.md、mock.html）。
2. The 紅點與藍點 shall 在圓、圓角方、六角、水滴四種形狀上都看得清楚，不被形狀切掉。
3. If 沒有憑證又有新版本，then the 頭像 shall 只畫紅點，維持現行行為。
