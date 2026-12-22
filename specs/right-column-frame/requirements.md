# 需求文件 — right-column-frame

來源任務：#2377。改的是任務頁的右欄（`specs/task-three-columns/` 做的外框，#1746），舊的那一份一個字不改。

## 專案描述

任務頁右欄現在每一區一個框，區塊標題大，標題旁有問號，文字一律偏重，而且自己有最大高度與捲軸。廠主說這五區的標題太大、整體文字偏重、不需要最大高度。

這一筆做右欄的**外框與文字層次**：區塊標題縮小、拿掉問號、文字分淡色／一般／粗體三層、區塊之間改用細線、右欄不再自己長捲軸，並守住寬度與換行。每一區裡面放什麼、長什麼樣，由同一次拆出來的另外幾筆做。

畫面照廠主看過、效力是「必須遵循」的設計稿，不重畫。

廠主原話（任務 #2377）：

> 任務頁右欄我要重製
> 首先右欄不需要最大高度 不用長出scrollbar
> 1.這五區的標題太大 調整適當大小 標題旁的問號都拿掉 另外這五區整體文字重量都偏重 要適當調整 有些淡色 有些一般 少數才粗體
> 一定要注意寬度 文字換行的問題 會很難閱讀

## 範圍界定

**本次範圍包含：**
- 區塊標題：縮小、淡色，標題旁不帶問號
- 文字三層：淡色、一般、粗體；粗體只給要廠主處理的事
- 區塊之間用細線分開，不再一區一個框
- 右欄在三欄版面下拿掉最大高度、自己的捲軸與 sticky
- 窄視窗的抽屜照舊可以捲
- 右欄裡共通的寬度與換行規則（標題類一行、長內文兩行、時間與編號不換行、不橫向溢出）
- 證據要截右欄 300 px 與抽屜 320 px，值最長的情況也要截

**本次範圍不包含（相鄰但不擁有）：**
- 「這筆任務」那一區的值改成 chip、問號點開的說明：那是 #2378 的事。那一筆也要改標題旁的問號，兩筆都改 `src/web/task/InfoRail.tsx`，這一筆只管區塊標題旁的問號，已在 #2378 留言
- 拿掉右欄的「子任務」與「執行紀錄」兩區：那是 #2379 的事，已在 #2379 留言。拿掉之前這兩區照樣套這一筆的外框與文字層次
- 「決定」一區的樣式與點了跳轉：那是 #2380 的事，已在 #2380 留言
- 「標籤經過」換成「完整歷史」連結與歷史頁：那是 #2381 的事，已在 #2381 留言
- 左欄與中欄：左欄也共用同一條 `.three-col-left` 的樣式，這一筆不動它的 sticky 與捲軸，因為廠主只說右欄
- 設計稿最上面深色那一排：那是畫面稿專用的，產品不做

## 畫面

**方案：** 沒有新的方案。畫面照廠主附的設計稿 `docs/design/task-right-column/task-right-column.html`，說明在同一個資料夾的 `README.md`。效力：必須遵循，廠主 2026-12-22 說「畫面稿可以」。`ui/` 不放檔案，原稿路徑就是上面那一個。

**依據：**

| 版面決定 | 依據 |
|---|---|
| 區塊標題 12 px、600、淡色 | 廠主：「標題太大 調整適當大小」 |
| 粗體只給 PR 卡住與被擋住 | 廠主：「有些淡色 有些一般 少數才粗體」 |
| 區塊之間一條細線 | 設計稿「文字的層次」：「不再一區一個框」 |
| 右欄跟著頁面捲 | 廠主：「右欄不需要最大高度 不用長出scrollbar」 |
| 寬度固定 300 px，抽屜 320 px | 設計稿「寬度與換行」第 1 到 7 條 |

**故意不照參考做的地方：** 沒有。設計稿的顏色用控制台現有的等級色與 Mantine 的色階，不用稿裡的色碼，這是設計稿自己寫的。

**已定的事：**

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 區塊標題縮小，標題旁不帶問號 | 廠主：「標題太大 調整適當大小 標題旁的問號都拿掉」 | 右欄每一區，抽屜 | Requirement 1 第 1、2 條 |
| 2 | 文字分淡色、一般、粗體三層，粗體少數 | 廠主：「有些淡色 有些一般 少數才粗體」 | 右欄每一區，抽屜 | Requirement 2 第 1、2 條 |
| 3 | 區塊之間用細線，不一區一個框 | 設計稿 README「文字的層次」，廠主看過 | 右欄，抽屜 | Requirement 3 第 1 條 |
| 4 | 右欄不長捲軸、沒有最大高度 | 廠主：「右欄不需要最大高度 不用長出scrollbar」 | 三欄版面的右欄 | Requirement 4 第 1 條 |
| 5 | 抽屜照舊可以捲 | 設計稿 README「寬度與換行」第 7 條 | 窄視窗的抽屜 | Requirement 4 第 2 條 |
| 6 | 寬度與換行七條 | 廠主：「一定要注意寬度 文字換行的問題 會很難閱讀」 | 右欄，抽屜 | Requirement 5 第 1 到 5 條 |
| 7 | 證據截 300 px 與 320 px，值最長也截 | 設計稿 README | 驗證站的證據 | Requirement 6 第 1 條 |

**要廠主回答：** 無

## Requirement 1: 區塊標題小而且不帶問號

**User Story:** 身為廠主，我希望右欄的區塊標題小一點、旁邊沒有問號，以便標題不搶過內容。

#### Acceptance Criteria

1. The info rail shall show each block title at 12 px, weight 600, in the muted color.
2. The info rail shall not show a question-mark control beside any block title.
3. The info rail shall use Mantine color variables for the title color, so light and dark themes both follow.

## Requirement 2: 文字分三層，粗體少數

**User Story:** 身為廠主，我希望右欄的字有淡有一般、只有要我處理的才粗，以便一眼看出哪裡要我動手。

#### Acceptance Criteria

1. The info rail shall use three text layers: muted at 12 to 13 px for field names, times, empty states and notes; normal at 13 to 14 px for values and body text; bold at 14 px, weight 600, for items that need the owner to act.
2. When a PR is stuck, or the task is blocked by other tasks, the info rail shall show that item in the bold layer.
3. If no item needs the owner to act, then the info rail shall show no bold text other than the block titles.

## Requirement 3: 區塊之間用細線

**User Story:** 身為廠主，我希望右欄的區塊不是一區一個框，以便畫面輕一點。

#### Acceptance Criteria

1. The info rail shall separate blocks with a thin line and shall not draw a box around each block.

## Requirement 4: 右欄不長捲軸

**User Story:** 身為廠主，我希望右欄跟著頁面捲，以便不會同一個畫面有兩條捲軸。

#### Acceptance Criteria

1. While the page uses the three-column layout, the info rail shall have no maximum height, no scrollbar of its own, and no sticky position.
2. While the info rail is open as a drawer in a narrow window, the info rail shall scroll when its content is taller than the drawer.
3. The left column shall keep its current sticky position and scrolling.

## Requirement 5: 寬度與換行

**User Story:** 身為廠主，我希望右欄的字不會被擠成一字一行，以便讀得下去。

#### Acceptance Criteria

1. The info rail shall be 300 px wide in the three-column layout and the drawer shall be 320 px wide, or 90% of the window if narrower.
2. The info rail shall show title-type text, such as a task title or the latest history line, on one line, cut with an ellipsis when too long, with the full text in the `title` attribute.
3. The info rail shall show long body text on at most two lines, cut with an ellipsis, and shall break English words and URLs with `overflow-wrap: anywhere`.
4. The info rail shall keep times, numbers and commit hashes on one line, in tabular figures.
5. If any value is at its longest, then the info rail shall show no horizontal scrollbar and shall not squeeze Chinese text to one character per line.

## Requirement 6: 證據看得出有沒有擠壞

**User Story:** 身為廠主，我希望證據直接截到最窄的情況，以便一眼看出有沒有擠壞。

#### Acceptance Criteria

1. When the verify station produces evidence for this feature, the evidence shall include the info rail at 300 px and the drawer at 320 px, each with the longest values.
