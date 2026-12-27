# 需求文件 — pr-row

## 專案描述

任務頁中欄的驗證站與審查站，在文章上面有一列 PR 資訊。PR 編號、commit 與「看 diff」黏成一串。這一列沒有寫任何樣式，實作站用的是同一個。廠主貼了截圖（`docs/design/pr-row/shots/now.png`）：

> 現在長這樣 我覺得很不OK 可否判斷一下該怎麼設計
>
> —— 廠主，2026-12-27 對話

改完之後，中欄那一列不再黏在一起，右欄已經有的不重複。手機沒有右欄，頂端的 PR 補到跟電腦右欄一樣。

## 範圍界定

**本次範圍包含：**
- 中欄驗證站、審查站的那一列（電腦與手機任務頁）
- 中欄實作站的那一列（電腦與手機任務頁）
- 手機任務頁頂端的 PR 那一列

**本次範圍不包含（相鄰但不擁有）：**
- 工人寫的文章，一個字不動。理由：廠主要改的是文章上面那一列，文章是工人的紀錄。
- 手機的審查、驗證關卡頁，它們用另一個標頭。理由：黏在一起的那一列不在那兩頁上。
- 手機頂端的其他列。理由：原稿寫「其他列不動」。
- 手機補上停下來的原因、PR 卡住的提示、決定可以點：另開一筆，排在這一筆後面。Claude 建議分成兩筆，問這樣分可不可以，廠主：「好 照這樣分兩筆 先開第一筆」。理由：那是 #2939 的事。
- 電腦右欄。理由：它是手機頂端對照的樣子，本身沒有要改。
- 手機頂端點「開著」、CI 開說明視窗。理由：原稿只有 `#2910` 可以點，`specs/tag-help-popover/` 也定過手機版任務頁不加說明視窗。

**採用建議之事項：**

| 題目 | 建議 | 修改範圍 |
|---|---|---|
| 實作站那一列的狀態與 CI 用什麼字。畫面稿寫「開著」「CI 通過」，稿上同一段又寫「內容不動，只把間距補上」，而現在寫的是「未合併」「通過」 | 照畫面稿。這樣跟右欄、手機頂端是同一套字 | 只改實作站那一列的字（Requirement 2 第 4、5 條） |

**改掉的舊定案：**

| 哪裡 | 原本 |
|---|---|
| `docs/design/task-middle-column/README.md` 的實作、審查、驗證，與照它寫的規格 | 一行寫 PR 編號、版本、狀態、CI |
| `specs/right-column-trim/requirements.md` | 手機版一個字不動。這次只改頂端的 PR |

舊的規格檔案不改。這一份蓋過它們。

**驗證要拍到的：** 電腦與手機各拍到一個 PR、兩個以上 PR 的驗證、審查、實作站，加上手機頂端。

## 畫面

**方案：** `docs/design/pr-row/mock.html` —— 廠主附的原稿，效力是必須遵循。不重畫，所以這份規格沒有 `ui/`。說明在 `docs/design/pr-row/README.md`。

**依據：**

| 版面決定 | 依據 |
|---|---|
| 版本、PR 編號在中欄不重複 | 原稿原則 1：右欄（手機是頂端）已經有的，中欄不重複 |
| 兩個以上的 PR 才寫編號 | 右欄只列一個 PR，多個時中欄要分得出是哪一個 |
| 實作站只有一個 PR 時整列拿掉 | PR、狀態、CI 右欄都有 |
| 「看 diff」做成靠右的按鈕 | 它是這一列唯一要按的東西，跟旁邊的字分得開 |
| 手機頂端換成 PR、CI、commit 三列 | 原稿原則 2：手機沒有右欄，頂端就是它的右欄 |

**故意不照參考做的地方：** 沒有。

**已定的事：**

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 驗證、審查站只有一個 PR 時，那一列只有「看 diff」 | Claude 建議，廠主同意 | 電腦與手機任務頁的驗證站、審查站 | Requirement 1 第 1 條 |
| 2 | 兩個以上的 PR 才在左邊寫 PR 編號 | Claude 建議，廠主同意 | 電腦與手機任務頁的驗證站、審查站 | Requirement 1 第 2 條 |
| 3 | 實作站只有一個 PR 時沒有那一列 | Claude 建議，廠主同意 | 電腦與手機任務頁的實作站 | Requirement 2 第 1 條 |
| 4 | 實作站兩個以上的 PR，PR、狀態、CI 都在，彼此有間距 | Claude 建議，廠主同意 | 電腦與手機任務頁的實作站 | Requirement 2 第 2 條 |
| 5 | 舊的輪次照同樣的規則，那一列不寫版本 | Claude 建議，廠主同意 | 驗證站、審查站 | Requirement 1 第 4、5 條 |
| 6 | 手機的中欄跟電腦照同一套，「看 diff」高 44px | 廠主：「我想要手機跟電腦盡量一致」 | 手機任務頁中欄 | Requirement 3 第 1、2 條 |
| 7 | 手機頂端換成 PR、CI、commit 三列 | 同第 6 條，做法是 Claude 建議，廠主同意 | 手機任務頁頂端 | Requirement 4 |
| 8 | 亮色、暗色都看得清楚，360 寬不超出畫面 | Claude 建議，廠主同意 | 中欄那一列、手機頂端 | Requirement 5 |

**要廠主回答：** 無

## Requirement 1: 驗證站、審查站的那一列

**User Story:** 身為廠主，我希望驗證站與審查站的那一列只放右欄沒有的東西，以便一眼看到「看 diff」。

#### Acceptance Criteria

1. When 任務只有一個 PR, the 那一列 shall 只有一顆靠右的「看 diff」按鈕。（原稿：README.md）
2. When 任務有兩個以上的 PR, the 那一列 shall 在左邊寫這一輪那個 PR 的 `PR #<編號>`，在右邊放「看 diff」。（原稿：mock.html）
3. The 中欄 shall 照任務全部的 PR 算個數，已經關掉與已經合併的也算。（原稿：README.md）
4. The 那一列 shall 不寫驗證或審查的版本。（原稿：README.md）
5. The 舊的輪次 shall 照第 1 到 4 條畫那一列。
6. When 廠主按「看 diff」, the 控制台 shall 在新分頁開那個 PR 在 GitHub 的檔案變更頁。（原稿：README.md）
7. The 「看 diff」 shall 是有框的次要按鈕，帶一個往外的圖示。（原稿：mock.html）
8. The 中欄 shall 照現在顯示工人寫的文章，一個字不動。

## Requirement 2: 實作站的那一列

**User Story:** 身為廠主，我希望實作站只在右欄分不出來的時候才寫 PR，以便直接從 PR 說明讀起。

#### Acceptance Criteria

1. When 任務只有一個 PR, the 實作站中欄 shall 不畫那一列，直接從 PR 說明或「這一輪改了什麼」開始。（原稿：mock.html）
2. When 任務有兩個以上的 PR, the 實作站中欄 shall 在每一個 PR 的內容上面畫一列，寫 `PR #<編號>`、狀態、CI。（原稿：README.md）
3. When 廠主點那一列的 `PR #<編號>`, the 控制台 shall 在新分頁開那個 PR。（原稿：README.md）
4. The 那一列的狀態 shall 是「開著」「已合併」「已關掉」其中一個。（原稿：mock.html）
5. The 那一列的 CI shall 是「CI 通過」「CI 失敗」「CI 跑著」「CI 沒有」其中一個。（原稿：mock.html）
6. The 那一列的各項 shall 彼此有間距。（原稿：README.md）
7. The 那一列除了連結以外的字 shall 是灰色小字。（原稿：README.md）

## Requirement 3: 手機任務頁的中欄

**User Story:** 身為廠主，我希望手機的中欄跟電腦照同一套，以便兩邊看到的一樣。

#### Acceptance Criteria

1. The 手機任務頁中欄 shall 照 Requirement 1 與 Requirement 2 畫那一列。（原稿：README.md）
2. When 控制台走手機版, the 「看 diff」 shall 高 44px。（原稿：mock.html）

## Requirement 4: 手機任務頁頂端的 PR

**User Story:** 身為廠主，我希望手機頂端的 PR 跟電腦右欄寫一樣的東西，以便不用回電腦查。

#### Acceptance Criteria

1. When 任務有 PR, the 手機任務頁頂端 shall 在原本 PR 那一列的位置放 PR、CI、commit 三列。（原稿：mock.html）
2. The PR 列 shall 寫 `#<編號>`，旁邊寫「開著」「已合併」「已關掉」其中一個。（原稿：README.md）
3. When 廠主點 `#<編號>`, the 控制台 shall 在新分頁開那個 PR。（原稿：README.md）
4. The `#<編號>` 能點的範圍 shall 高 44px。（原稿：mock.html）
5. The CI 列 shall 寫「通過」「失敗」「跑著」「沒有」其中一個。（原稿：README.md）
6. The commit 列 shall 寫那個 PR 最新 commit 的前七碼。（原稿：README.md）
7. When 任務有兩個以上的 PR, the 三列 shall 寫跟電腦右欄同一個 PR。
8. If 任務還沒有 PR, then the PR 列 shall 寫「還沒有 PR」，而且沒有 CI 與 commit 兩列。（原稿：README.md）
9. If 控制台讀不到 repo 名稱, then the `#<編號>` shall 照寫但不能點，跟電腦右欄一樣。
10. The 手機頂端的其他列 shall 跟現在一樣。（原稿：README.md）

## Requirement 5: 看得清楚

**User Story:** 身為廠主，我希望改過的地方在亮色、暗色與窄手機都看得清楚，以便在哪裡看都一樣。

#### Acceptance Criteria

1. The 中欄那一列與手機頂端三列 shall 在亮色與暗色下都看得清楚。
2. The 中欄那一列與手機頂端三列 shall 在 360 寬的畫面上不超出畫面。

## 任務驗收與這份文件的對照

| 任務的驗收 | 對到 |
|---|---|
| 1 | Requirement 1 第 1、6、7 條 |
| 2 | Requirement 1 第 2、3 條 |
| 3 | Requirement 2 第 1 條 |
| 4 | Requirement 2 第 2、3、6 條 |
| 5 | Requirement 1 第 4、5 條 |
| 6 | Requirement 3 |
| 7 | Requirement 4 |
| 8 | Requirement 5 |
