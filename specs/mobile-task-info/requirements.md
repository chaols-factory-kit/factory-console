# 需求文件 — mobile-task-info

## 專案描述

來源任務：#2939。電腦右欄有、手機任務頁沒有的三樣，這一筆補上：工人停下來的原因、PR 卡住的提示、決定可以點。廠主要的是「我想要手機跟電腦盡量一致」。

改 `specs/mobile-task-page-subtract/` 的頂端與決定區。那一份的核准屬於別的任務，所以另開這一份。

這一筆排在 #2936 後面。下面寫的「頂端」，以 #2936 做完的樣子為準：PR 是三列（PR、CI、commit）。

## 範圍界定

**本次範圍包含：**
- 手機任務頁頂端「誰處理」旁邊，工人停下來的原因
- 手機任務頁頂端清單下面，PR 卡住的提示與合併佇列的經過
- 手機任務頁最下面的「決定」區：新的樣子，每一筆可以點

**本次範圍不包含（相鄰但不擁有）：**
- 工人停下來的詳細內容：最後的輸出、要你做什麼、重新派工。Claude 給了三個選項：A 另開第三筆、B 併進這一筆、C 都不做，建議 A。廠主：「好」。第三筆是 #2940
- 歷史：`specs/task-history/` 已排除手機版，留給 #177。#177 已經關掉，它做的手機範圍沒有歷史，所以另開 #2942 問要不要做
- 點標籤看說明：`specs/tag-help-popover/` 定過手機版不做
- 電腦版，一個字不動：這一筆只補手機缺的
- 新增決定的種類：現在系統只記兩種決定，規格的核准與派工自動合併。審查的決定、廠主的退回不會出現。原稿裡的那幾筆是假資料。這一筆只改顯示，不改資料來源

### 採用建議之事項

廠主沒有答，照建議走。每一題都好撤銷。

| # | 題目 | 照建議 | 改的話要動哪裡 |
|---|---|---|---|
| 1 | 決定的順序 | 新的在上面，照原稿畫的。電腦版與現在的手機版是舊的在上面 | Requirement 4 第 9 條 |
| 2 | 經過展開後要不要標題與次數 | 不要，照原稿只有一列一列。電腦版有「送進 N 次、被踢 N 次」 | Requirement 3 第 9 條 |
| 3 | 經過超過 6 列（原稿沒畫） | 跟電腦一樣：列最近 6 列，加「展開全部」 | Requirement 3 第 10 條 |
| 4 | 被移出的原因很長（電腦靠滑鼠停著看全文） | 手機整段折行寫出 | Requirement 3 第 11 條 |
| 5 | 點規格的決定，要不要捲過去 | 要。決定區在最下面，不捲的話看不出換了 | Requirement 5 第 8 條 |
| 6 | 看不出誰決定的那一筆 | 照現在的手機版寫「（不知道誰）」 | Requirement 4 第 8 條 |

## 畫面

**方案：** 廠主的設計稿，必須遵循，不重畫。原稿在 `docs/design/mobile-task-info/`：`README.md`（規則）、`mock.html`（可以點）、`shots/`（截圖）。`ui/` 不放檔案。

**依據：**

| 版面決定 | 依據 |
|---|---|
| 停下來的原因寫在「誰處理」旁邊 | 原稿。跟電腦右欄同一個位置 |
| 「誰處理」的值改成標籤 | 原稿。沒停下來的那一支手機也是標籤 |
| PR 卡住的提示放在頂端清單下面，紅底紅左框 | 原稿 |
| 經過平常收著，點了才讀 | 原稿。不點就不多發請求 |
| 決定一筆兩行，整筆能點 | 原稿 |
| 能點的地方高 44px 以上，包含「那一次的 CI」 | 原稿 `README.md` |
| 站名標籤用電腦右欄同一個 | 廠主：「我想要手機跟電腦盡量一致」。原稿的標籤都沒畫圖示 |

**故意不照參考做的地方：** 無。

**已定的事：**

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 工人停下來時，「誰處理」旁邊多一個標籤，字跟電腦一樣 | Claude 建議，廠主同意 | 手機任務頁頂端 | Requirement 1 第 1、4 條 |
| 2 | 沒停下來就沒有那個標籤 | Claude 建議，廠主同意 | 手機任務頁頂端 | Requirement 1 第 2 條 |
| 3 | CI 失敗而 PR 還開著，寫「CI 失敗，PR 卡住了」 | Claude 建議，廠主同意 | 手機任務頁頂端 | Requirement 2 第 1、5 條 |
| 4 | 派工停手而 PR 還沒合併，寫另一句。兩種同時寫 CI 失敗 | Claude 建議，廠主同意 | 手機任務頁頂端 | Requirement 2 第 2、3 條 |
| 5 | 沒卡住、PR 已合併或還沒有 PR，沒有提示 | Claude 建議，廠主同意 | 手機任務頁頂端 | Requirement 2 第 4 條 |
| 6 | 點了才讀經過。讀取中、讀取失敗、沒進過佇列都有字。再點收起 | Claude 建議，廠主同意 | PR 卡住的提示 | Requirement 3 第 1 至 5 條、第 12、13 條 |
| 7 | 「決定」在最下面、預設收起。每一筆站名、誰決定、時間、結果兩行 | Claude 建議，廠主同意 | 決定區 | Requirement 4 第 1 至 5 條 |
| 8 | 點審查或驗證的決定：換站、捲過去、亮一下。規格的只換到規格 | Claude 建議，廠主同意 | 決定區、步驟列 | Requirement 5 第 2 至 4 條、第 7、9 條 |
| 9 | 沒有決定照舊寫「沒有決定」 | Claude 建議，廠主同意 | 決定區 | Requirement 4 第 11 條 |
| 10 | 能點的高 44px 以上。亮暗都清楚，360 寬不超出 | Claude 建議，廠主同意 | 三樣 | Requirement 6 第 1 至 3 條 |

**要廠主回答：** 無。

## 改掉的舊定案

| 哪裡 | 原本 | 改成 |
|---|---|---|
| `specs/right-column-trim/requirements.md` | 手機版一個字不動 | 這次改手機版 |
| `specs/mobile-task-page-subtract/requirements.md` Requirement 3 第 5 條 | 決定區列出誰在什麼時候決定了什麼，一筆一句 | 一筆兩行，能點，新的在上面 |
| `specs/mobile-task-page-subtract/requirements.md` Requirement 6 第 5 條 | 手機任務頁不新增請求 | 點了「看合併佇列的經過」才多讀一次 |

## Requirement 1: 工人停下來的原因

**User Story:** 身為廠主，我希望在手機上看得到工人為什麼停，以便知道要不要回電腦處理。

#### Acceptance Criteria

1. When 任務停在工人失敗、工人停了、標籤沒變、連續被砍掉其中一種, the 手機任務頁 shall 在「誰處理」的值旁邊多顯示一個寫著那一種名稱的標籤。（原稿：`mock.html`）
2. If 任務沒有停下來, then the 手機任務頁 shall 不顯示那個標籤。
3. The 手機任務頁 shall 把「誰處理」的值畫成標籤。（原稿：`mock.html`）
4. The 手機任務頁 shall 用跟電腦右欄同一套判法決定停在哪一種。
5. The 手機任務頁 shall 讓「誰處理」那一列的標籤都不能點。

## Requirement 2: PR 卡住的提示

**User Story:** 身為廠主，我希望 PR 卡住時手機一眼看得到，以便不會以為它還在走。

下面的「這個 PR」是頂端 PR 那一列寫的那一個。

#### Acceptance Criteria

1. If 這個 PR 開著而 CI 失敗, then the 手機任務頁 shall 顯示寫著「CI 失敗，PR 卡住了」的提示。（原稿：`README.md`）
2. If 這個 PR 開著而派工停手之後沒有 PR 合併, then the 手機任務頁 shall 顯示寫著「派工停手，PR 還沒合併」的提示。（原稿：`README.md`）
3. If CI 失敗與派工停手同時成立, then the 提示 shall 寫「CI 失敗，PR 卡住了」。
4. If PR 沒有卡住、已合併、已關掉或還沒有 PR, then the 手機任務頁 shall 不顯示提示。
5. The 提示 shall 放在頂端清單「被擋住」那一列的下面。（原稿：`mock.html`）
6. The 提示 shall 是紅底加紅色左框。（原稿：`mock.html`）
7. The 提示 shall 第一行用粗體寫原因。（原稿：`mock.html`）
8. The 提示 shall 在原因下面放「看合併佇列的經過」。（原稿：`mock.html`）
9. If 任務頁剛打開, then the 合併佇列的經過 shall 是收著的。

## Requirement 3: 合併佇列的經過

**User Story:** 身為廠主，我希望在提示裡直接看到它進出佇列的經過，以便知道卡在哪。

#### Acceptance Criteria

1. When 廠主按「看合併佇列的經過」, the 手機任務頁 shall 在提示裡展開經過。
2. If 廠主沒有按過「看合併佇列的經過」, then the 手機任務頁 shall 不讀合併佇列。
3. If 經過展開而還在讀, then the 提示 shall 寫「讀取中」。
4. If 讀取失敗, then the 提示 shall 寫「讀取失敗」與原因。
5. If 這一筆還沒進過合併佇列, then the 提示 shall 寫「還沒進過合併佇列」。
6. The 展開的經過 shall 一次一列，寫時間與「送進」或「被移出」，最近的在上面。（原稿：`mock.html`）
7. If 一列是「被移出」, then the 那一列 shall 寫原因，沒有原因就寫「沒有寫原因」。（原稿：`mock.html`）
8. If 一列有 CI 網址, then the 那一列 shall 附「那一次的 CI」連結。（原稿：`mock.html`）
9. The 展開的經過 shall 不顯示區塊標題、送進與被踢的次數、問號、外框卡片。（原稿：`mock.html`）
10. If 經過超過 6 列, then the 提示 shall 只列最近 6 列，寫出總數，給「展開全部」。
11. If 被移出的原因很長, then the 那一列 shall 整段折行寫出，不截斷。
12. If 經過展開著, then the 按鈕 shall 寫「收起合併佇列的經過」。（原稿：`mock.html`）
13. When 廠主按「收起合併佇列的經過」, the 手機任務頁 shall 收起經過。
14. If 這次進頁已經讀過, then the 手機任務頁 shall 再展開時不重讀，跟電腦版一樣。

## Requirement 4: 決定的樣子

**User Story:** 身為廠主，我希望每一筆決定一眼看得出哪一站、誰、什麼時候、結果，以便不用讀長句。

#### Acceptance Criteria

1. The 決定區 shall 照舊在手機任務頁最下面。
2. If 任務頁剛打開, then the 決定區 shall 是收起的。
3. When 廠主展開「決定」, the 決定區 shall 每一筆第一行寫站名、誰決定與動作、時間。（原稿：`mock.html`）
4. The 第一行 shall 把站名畫成標籤，時間靠右。（原稿：`mock.html`）
5. The 第二行 shall 寫結果，最多兩行。（原稿：`README.md`）
6. If 這一筆是規格的決定, then the 第二行 shall 跟電腦右欄一樣寫「需求與畫面」「設計」或「拆單」。
7. The 誰決定與動作 shall 用電腦右欄同一份字，例如「你核准」「自動合併」。
8. If 看不出是誰決定的, then the 那一筆 shall 寫「（不知道誰）」。
9. The 決定區 shall 把新的決定排在上面。（原稿：`mock.html`）
10. The 決定區 shall 在每一筆之間畫分隔線。（原稿：`mock.html`）
11. If 沒有決定, then the 決定區 shall 寫「沒有決定」。
12. The 決定區的標題 shall 照舊寫「決定」與筆數。

## Requirement 5: 點了決定

**User Story:** 身為廠主，我希望點一筆決定就到它發生的那一站，以便看到前後文。

#### Acceptance Criteria

1. The 手機任務頁 shall 讓整筆決定都能點。（原稿：`README.md`）
2. When 廠主點審查或驗證的決定, the 手機任務頁 shall 把步驟列換到那一站。（原稿：`README.md`）
3. When 廠主點審查或驗證的決定, the 手機任務頁 shall 捲到那一站裡的那個決定。（原稿：`README.md`）
4. When 手機任務頁捲到那個決定, the 那個決定 shall 亮一下。（原稿：`README.md`）
5. If 那個決定收在沒展開的一步裡, then the 手機任務頁 shall 先展開那一步。
6. If 系統設定要減少動態, then the 手機任務頁 shall 用外框標出那個決定，不跑動畫。（原稿：`mock.html`）
7. When 廠主點規格的決定, the 手機任務頁 shall 把步驟列換到「規格」那一步。（原稿：`README.md`）
8. When 廠主點規格的決定, the 手機任務頁 shall 捲到那一步的內容。
9. When 廠主點規格的決定, the 手機任務頁 shall 不讓任何東西亮。（原稿：`README.md`）
10. If 審查或驗證那一站的畫面上找不到那個決定, then the 手機任務頁 shall 只換到那一站、捲到它的內容。
11. If 那一站不在這一筆任務的步驟列裡, then the 手機任務頁 shall 不換步驟。
12. If 點的決定屬於已經選著的那一站, then the 手機任務頁 shall 照樣捲到那個決定、亮一下。
13. The 手機任務頁 shall 在點決定前後都維持網址 `#/m/task/<編號>`。

## Requirement 6: 共同的規則

**User Story:** 身為廠主，我希望這三樣在手機上按得到、看得清楚，以便一隻手就能用。

#### Acceptance Criteria

1. The 手機任務頁 shall 讓這三樣裡能點的地方都高 44px 以上。（原稿：`README.md`）
2. The 手機任務頁 shall 讓這三樣在亮色與暗色都看得清楚。
3. If 畫面寬 360px, then the 手機任務頁 shall 不超出畫面，沒有橫向捲軸。
4. The 電腦版任務頁 shall 畫面與行為都不變。
5. The 手機任務頁 shall 不新增任何會改 GitHub 狀態、派工或送出的按鈕。
6. The 手機任務頁 shall 把決定的結果與被移出的原因當文字節點放，不當 Markdown 或 HTML。
