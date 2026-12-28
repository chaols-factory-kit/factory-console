# 需求文件 — design-preview-open

## 專案描述

改 `specs/design-folder-preview/` 的延伸。任務頁內文下面的「廠主附的設計稿」，路徑是資料夾時，現在要先展開資料夾、再點一次檔案。廠主要的是：進任務頁就直接看得到 `README.md`。

打開後的內容也要跟任務內文分得開：加灰底與留白。內容變長之後，資料夾與檔案那一條要貼在頂端，看到一半就能收起來或換檔案。

它改掉舊定案的兩件事（`docs/design/design-folder-preview/README.md`）：第 1 節「預設收起」、第 3 節「沒展開就不讀」。只改第一個資料夾那一層與它的 `README.md`，其他照舊。

## 範圍界定

**本次範圍包含：**
- 進任務頁時，第一個資料夾與它的 `README.md` 已經打開
- 打開後的文件、圖片、網頁預覽加灰底與留白
- 資料夾那一條與檔案那一條貼在頂端
- 資料夾與檔案那一條整條都能點
- 手機版一起改

**本次範圍不包含（相鄰但不擁有）：**
- 補舊的 4 個沒有 `README.md` 的資料夾（`console-navbar`、`task-follow-current`、`task-head-stepper`、`task-step-tabs`）：沒有 `README.md` 時資料夾照樣打開、列出檔案，不補也看得到。廠主同意不補
- 規定設計稿資料夾一定要有 `README.md`：那一條寫在 `docs/intake-sop.md`，在對話裡另開 PR
- 任務頁中間欄的表格、程式碼、圖片放寬到整欄：那是 #3068 的事，已在 #3068 留言
- 把灰底與貼在頂端套到任務內文、規格、證據等其他文章：廠主要分開的是設計稿的內容與任務內文，別的文章一起改就又分不開

## 畫面

**方案：** 廠主附的設計稿，必須遵循，不重畫。原稿在 `docs/design/design-preview-open/`。`ui/` 不放檔案，原稿在預設分支上。

| 原稿 | 內容 |
|---|---|
| `README.md` | 灰底與貼在頂端的規則 |
| `mock.html` | 左邊現在，右邊要的樣子。照右邊「灰底加留白」那一欄 |
| `light.png`、`dark.png`、`360.png` | 亮色、深色、手機寬 360 |
| `sticky.html` | 可以真的捲、點箭頭收合 |
| `sticky-half.png`、`sticky-closed.png`、`sticky-360.png` | 捲到一半、收起之後、手機捲到一半 |

**依據：**

| 版面決定 | 依據 |
|---|---|
| 只自動打開第一個資料夾與它的 `README.md` | 進頁面就要看到說明。全部打開，任務內文下面會太長，讀取也多 |
| 打開後的內容是灰底加留白 | 一眼分得出哪裡是設計稿、哪裡是任務內文 |
| 檔案那幾列與資料夾本身不加灰底 | 灰底只標內容，列跟內容才分得開 |
| 資料夾與檔案那一條貼在頂端 | 看到一半就能收起來或換檔案，不用捲回去 |
| 整條都能點 | 箭頭太小，手機不好按 |

**故意不照參考做的地方：**

| 哪裡 | 怎麼做 | 為什麼 |
|---|---|---|
| `mock.html` 把三個檔案都打開 | 只打開 `README.md` | 原稿 `README.md` 寫明 mock 只是為了看樣子 |
| `sticky.html` 只有箭頭能點 | 整條都能點 | 任務的驗收第 15 條，廠主同意 |

兩處都沒有違反 `SPEC.md`。

**已定的事：**

都套用在任務頁的電腦版與手機版。

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 進頁面就打開資料夾與 `README.md` | 廠主：「任務頁內文 廠主附的設計稿>預設先開README 應該一定會有這個檔案 對嗎」（任務驗收 1） | 任務頁 | Requirement 1 第 1、2、3 條 |
| 2 | 沒有 `README.md` 就只列檔案 | 照工人建議，廠主同意（驗收 2） | 任務頁 | Requirement 1 第 4 條 |
| 3 | 單一檔案的路徑照現在收著 | 照工人建議，廠主同意（驗收 3） | 任務頁 | Requirement 1 第 5 條 |
| 4 | 只自動打開第一個資料夾 | 照工人建議，廠主同意（驗收 4） | 任務頁 | Requirement 1 第 6 條 |
| 5 | 內層資料夾收著，展開才讀 | 照工人建議，廠主同意（驗收 5） | 任務頁 | Requirement 1 第 7、8 條 |
| 6 | `README.md` 完整顯示 | 照工人建議，廠主同意（驗收 6） | 任務頁 | Requirement 1 第 9 條 |
| 7 | 收起來之後不自己再打開 | 照工人建議，廠主同意（驗收 7） | 任務頁 | Requirement 2 |
| 8 | 讀取中、失敗、尚未合併照舊，不擋其他內容 | 照工人建議，廠主同意（驗收 8） | 任務頁 | Requirement 3 |
| 9 | 手機版一起改，360 寬不破版 | 照工人建議，廠主同意（驗收 9） | 任務頁（手機寬度） | Requirement 7 |
| 10 | 打開後的內容灰底加留白 | 廠主：「這裡的底色是不是也要灰底+一點padding? 不然很難分辨」「圖片或html框也是」（驗收 10，留白數字是工人建議） | 任務頁 | Requirement 4 第 1 到 5 條 |
| 11 | 灰底裡的字看得清楚 | 照工人建議，廠主同意（驗收 11） | 任務頁 | Requirement 4 第 7、8 條 |
| 12 | 資料夾與檔案那一條貼在頂端 | 廠主：「檔名或folder那一條要stick 讓我可以看到一半就把他關掉 或換到別的檔案」（驗收 12） | 任務頁 | Requirement 5 第 1 到 6 條 |
| 13 | 看到一半收起來，畫面不跳到後面 | 同上，位置的細節照工人建議（驗收 13） | 任務頁 | Requirement 5 第 7、8 條 |
| 14 | 貼住的兩條不蓋住別的，也不被蓋住 | 照工人建議，廠主同意（驗收 14） | 任務頁 | Requirement 5 第 9、10 條 |
| 15 | 整條都能點 | 廠主：「要」。手機高度 44px 是工人建議（驗收 15） | 任務頁 | Requirement 6 |

**這一道工人另外定的（不改範圍，核准時請一起看）：**

| # | 定了什麼 | 定錯了要改哪裡 |
|---|---|---|
| a | `README.md` 只認自動打開的資料夾第一層、檔名完全是 `README.md` 的那一個 | Requirement 1 第 2 條 |
| b | 「第一個資料夾」是內文順序裡第一個 `docs/design/` 底下的資料夾，前面排著單一檔案也一樣 | Requirement 1 第 1 條 |
| c | 「不自己再打開」的範圍是還停在這一筆任務：重讀資料、切到別站再切回來都算。離開再進來，照樣打開 | Requirement 2 第 2、3 條 |
| d | 資料夾清單讀失敗，按「重試」讀到了，`README.md` 照樣打開 | Requirement 3 第 5 條 |

**要廠主回答：** 無

## Requirement 1: 進任務頁就看得到 README

**User Story:** 身為廠主，我希望進任務頁就看到設計稿的 `README.md`，以便不用點兩次。

#### Acceptance Criteria

1. When 任務頁畫出「廠主附的設計稿」而其中有 `docs/design/` 底下的資料夾, the 任務頁 shall 打開第一個資料夾。
2. When 自動打開的資料夾第一層有 `README.md`, the 任務頁 shall 打開那一個 `README.md`。
3. The 任務頁 shall 讓自動打開的資料夾裡 `README.md` 以外的檔案收著。
4. If 自動打開的資料夾第一層沒有 `README.md`, then the 任務頁 shall 列出檔案而一個都不打開。
5. If 設計稿的路徑是單一檔案, then the 任務頁 shall 照現在讓它收著。
6. If 一筆任務寫了好幾個資料夾, then the 任務頁 shall 讓第一個以外的資料夾收著。
7. The 任務頁 shall 讓內層的資料夾收著。
8. If 資料夾或檔案沒有打開, then the 控制台 shall 不讀它。
9. The 任務頁 shall 完整顯示 `README.md`，不限制高度。

## Requirement 2: 自動打開的可以照常收合

**User Story:** 身為廠主，我希望自動打開的東西收得起來，而且收起來就不再彈開，以便專心看別的。

#### Acceptance Criteria

1. When 廠主點自動打開的資料夾或 `README.md` 那一條, the 任務頁 shall 照常收合它。
2. While 廠主還停在這一筆任務, the 任務頁 shall 不自己打開廠主收起來的資料夾。
3. While 廠主還停在這一筆任務, the 任務頁 shall 不自己打開廠主收起來的 `README.md`。

## Requirement 3: 讀取中與失敗

**User Story:** 身為廠主，我希望自動打開之後讀不到時看得出原因，而且任務頁照樣開得快。

#### Acceptance Criteria

1. While 資料夾或 `README.md` 正在讀, the 任務頁 shall 照現在顯示灰色佔位。
2. If 讀取失敗, then the 任務頁 shall 照現在顯示「讀取失敗」與「重試」。
3. If 資料夾或 `README.md` 尚未合併, then the 任務頁 shall 照現在顯示「尚未合併，看不到」。
4. While 設計稿正在讀, the 任務頁 shall 先畫出任務頁的其他內容。
5. When 廠主按「重試」而讀到自動打開的資料夾清單, the 任務頁 shall 照 Requirement 1 第 2 條打開 `README.md`。

## Requirement 4: 打開後的內容是灰底

**User Story:** 身為廠主，我希望設計稿的內容跟任務內文分得開，以便知道自己在看哪一邊。

#### Acceptance Criteria

1. When 文件、圖片或網頁預覽打開, the 任務頁 shall 把打開後的內容畫成灰底，網頁預覽下面那一行小字也在灰底裡。（原稿：`README.md`、`light.png`）
2. The 任務頁 shall 不替檔案那幾列與資料夾本身加灰底。（原稿：`README.md`、`light.png`）
3. The 灰底 shall 用 `--mantine-color-default-hover`，亮色與深色各用對應的顏色。（原稿：`README.md`、`dark.png`）
4. While 畫面是電腦寬度, the 任務頁 shall 在灰底裡留白上下 16px、左右 20px。（原稿：`README.md`、`mock.html`）
5. While 畫面是手機寬度, the 任務頁 shall 在灰底裡四邊留白 12px。（原稿：`README.md`、`360.png`）
6. The 任務頁 shall 不讓灰底改掉圖片與網頁預覽框裡面的顏色。（原稿：`light.png`、`dark.png`）
7. The 任務頁 shall 把灰底裡檔名與程式碼的底色換成頁面的底色。（原稿：`README.md`、`light.png`、`dark.png`）
8. The 任務頁 shall 讓灰底裡的表格與灰色小字在亮色與深色都看得清楚。

## Requirement 5: 資料夾與檔案那一條貼在頂端

**User Story:** 身為廠主，我希望看到一半就能把它收起來或換到別的檔案，以便不用捲回去。

#### Acceptance Criteria

1. While 廠主捲在打開的資料夾裡, the 任務頁 shall 把資料夾那一條貼在看得到的範圍最上面。（原稿：`sticky.html`、`sticky-half.png`）
2. While 廠主捲在打開的檔案裡, the 任務頁 shall 把那個檔案那一條貼在資料夾那一條下面，文件、圖片、網頁都一樣。（原稿：`README.md`、`sticky-half.png`）
3. If 設計稿的路徑是單一檔案, then the 任務頁 shall 只貼住它自己那一條。（原稿：`README.md`）
4. If 打開的檔案在內層資料夾裡, then the 任務頁 shall 把內層資料夾那一條一樣往下疊。（原稿：`README.md`）
5. When 廠主捲過那個檔案或資料夾的尾端, the 任務頁 shall 讓它那一條跟著離開。（原稿：`README.md`、`sticky.html`）
6. While 一條貼在頂端, the 任務頁 shall 不讓下面捲過的內容從那一條透出來。（原稿：`sticky-half.png`）
7. When 廠主在一條貼住時收合它, the 任務頁 shall 讓那一條留在畫面上原本的位置。（原稿：`README.md`、`sticky-closed.png`）
8. When 廠主在一條貼住時收合它, the 任務頁 shall 把下一個檔案緊接在那一條下面，可以直接點，不跳到後面的內容。（原稿：`README.md`、`sticky-closed.png`）
9. The 貼住的兩條 shall 不蓋住電腦版右上角的目錄按鈕、手機頂端那一條與底部的決定列。
10. The 貼住的兩條 shall 不被電腦版右上角的目錄按鈕、手機頂端那一條與底部的決定列蓋住。
11. While 畫面是手機寬度, the 任務頁 shall 照樣貼得住。（原稿：`sticky-360.png`）

## Requirement 6: 整條都能點

**User Story:** 身為廠主，我希望點那一條的任何地方都能開或收，以便不用瞄準箭頭。

#### Acceptance Criteria

1. When 廠主點資料夾或可以預覽的檔案那一條的任何位置, the 任務頁 shall 打開或收合它。
2. While 一條貼在頂端, the 任務頁 shall 讓整條照樣能點。
3. While 畫面是手機寬度, the 任務頁 shall 讓能點的那一條高度至少 44px。
4. If 檔案不能預覽, then the 任務頁 shall 照舊讓它不能點。

## Requirement 7: 手機版

**User Story:** 身為廠主，我希望手機上看到的跟電腦上一樣，以便不在電腦前也看得到設計稿。

#### Acceptance Criteria

1. While 畫面是手機寬度, the 任務頁 shall 做到 Requirement 1 到 6 的行為。
2. While 畫面寬 360, the 任務頁 shall 不破版，整頁不左右捲動。（原稿：`360.png`、`sticky-360.png`）

## Requirement 8: 跟 #3068 一起成立

**User Story:** 身為廠主，我希望 `README.md` 同時套用兩筆的樣式時都正常，以便不用回頭修。

#### Acceptance Criteria

1. If #3068 的放寬已經合併進預設分支, then the 任務頁 shall 在設計稿的 `README.md` 上讓灰底、貼在頂端的那兩條、放寬的表格三個都正常。
