# 需求文件 — right-column-2

## 待確認

**核准這一道，等於同意做成這樣：** 任務頁右欄照原稿重排，「決定」只列真的決定過的，替你決定的寫「代你」。右欄列最近 5 件歷史。完整歷史由舊到新，點整行展開，重複的併掉或收起來。手機一起改。

**下面是工人自己定的，原話沒有說過：**

1. 完整歷史裡一則留言那一列，寫那則留言的第一行。原稿有幾句是整理過的，例如「分辨站停下來問你：設計稿看不到」，實際畫面會是留言自己的標題。
2. 展開的留言拿掉站名註記、`##` 與 `**` 記號。表格與引用照原本的字畫，不排版。
3. 「決定」的第二行取「決定：」後面那句。那句只是重複做了什麼（例如「合併」），改取內文開頭的粗體句。都沒有就只有一行。
4. 退回寫「你決定」或「代你決定」，不寫「核准」「合併」。
5. 代設核准沒有搭配寫明「依授權選的」的決定留言，照舊寫「你核准」。
6. 「決定」只看留言寫了什麼，不看是哪個帳號貼的，跟現在一樣。它只影響畫面，不影響關卡。
7. 手機的「決定」改成舊的在上面，跟原稿、電腦版一樣。以前定的是手機新的在上面。
8. 中欄與停下來頁有用到同一份資料的地方會跟著變，清單在「會跟著變的畫面」。
9. 併成一列的規格核准標「決定」，篩「規格」時也列得到。
10. 原稿沒畫的東西照現在，不拿掉：停下來的原因、PR 卡住、被擋住、手機的子任務與擋住別人。手機歷史頁的返回連結照舊寫「‹ 回到任務」。
11. 歷史只有一部分來源讀不到時，右欄也寫是哪一個。
12. 停下來頁的「經過」從你上一次回答算起。「代你決定」不算你的回答。

## 專案描述

任務頁右欄現在很擠，不好讀。完整歷史要按小按鈕才展開，同一件事常常列好幾次。「決定」的資料也有問題：同一次核准列兩筆，還沒決定的也列進來，有些決定漏掉。

這一筆照定案的原稿重排右欄與完整歷史，並改「哪些算決定」的判法。

這一筆改到以前幾份規格定過的事：

| 哪一份 | 改什麼 |
|---|---|
| `specs/task-full-history/`、`specs/mobile-task-history/` | 歷史的入口、排序、展開、「原始資料」開關 |
| `specs/task-right-decisions/` | 「決定」的畫法，以及「列哪些照現在的資料」 |
| `specs/tag-help-popover/` | 選單的排法 |
| `specs/mobile-task-info/` | 手機「決定」的順序 |

## 範圍界定

**本次範圍包含：**
- 任務頁右欄：拿掉標題、五種選單的排法、PR 與 commit 的連結、「決定」、最近的歷史
- 完整歷史（電腦與手機）：排序、展開、連結、併列與省略
- 哪些留言算決定、寫成誰決定的
- 手機任務頁：最近的歷史、「決定」、commit 連結

**本次範圍不包含（相鄰但不擁有）：**
- 任務頁中欄的版面（完整歷史除外）：原話只點名右欄與完整歷史。中欄「決定」的字會跟著變，版面不動。
- 改選單裡說明的字：問題是排得擠，不是字。字照現在。
- 右欄加「決定模式」那一列：那是 #3289 的事，已在那一筆留言。兩筆誰先都可以，後做的照前一筆做好的樣子接。
- 「上線讀不到：上線狀態檔格式不對」：那是 #3309 的事，已在那一筆留言。

**會跟著變的畫面：**

| 畫面 | 會變什麼 |
|---|---|
| 任務頁右欄「決定」 | 列哪些、誰決定的寫法、第二行 |
| 手機任務頁「決定（N）」 | 同上，N 跟著變 |
| 完整歷史（電腦與手機） | 決定的列併起來，寫「代你」 |
| 右欄與手機的最近的歷史 | 同上 |
| 審查站、驗證站中欄的「決定」 | 以前漏掉的「決定」留言會出現，代決定寫「代你」 |
| 規格站中欄的「決定」 | 代決定的那一道寫「代你核准」，引用的原話照舊看得到 |
| 分辨站中欄「答完的問題」 | 那一站有「決定」留言時，引用它 |
| 停下來頁與分辨站的「經過」 | 字與併列跟著完整歷史變 |

## 畫面

**方案：** 原稿 `docs/design/right-column-2/mock.html`，效力是必須遵循，不重畫。路徑記在 `ui/ref/原稿路徑.md`。

**依據：**

| 版面決定 | 依據 |
|---|---|
| 右欄不畫「這筆任務」標題 | 原話點名拿掉 |
| 選單一個值一格，標籤一欄等寬 | 原話：現在很擠。等寬讓意思那一欄左緣對齊 |
| 選單現在的值用底色加左線，不用粗體 | 原稿 README |
| 「決定」一個一列，結論最多兩行 | 原話：不好閱讀。哪一關、誰、時間是短的，結論會變長，分開放 |
| 最近的歷史一件一行，5 件，新到舊 | 原話：最近的先看，想看更多再點 |
| 完整歷史舊到新 | 原話。它是拿來照順序讀的 |
| 整行可點，出處是文字連結 | 原話 |
| 看歷史時左欄不選任何站 | 原話：選著某一站會誤會 |

**故意不照參考做的地方：** 原稿省略了圖示。站名照 `docs/design-system.md` 帶圖示。返回連結見「待確認」第 10 件。

**已定的事：**

| # | 已定的事 | 來源 | 套用在哪些畫面 | 對到哪一條驗收條件 |
|---|---|---|---|---|
| 1 | 拿掉「這筆任務」標題 | 廠主：「這筆任務>拿掉」 | 右欄。手機本來就沒有 | Requirement 1 第 1 條 |
| 2 | 選單重新編排 | 廠主：「選單內容重新編排 現在感覺很擠 不好閱讀」 | 右欄。手機沒有選單 | Requirement 2 |
| 3 | commit 連到 GitHub | 廠主：「commit 應該要有連結到github」 | 右欄、手機任務頁 | Requirement 1 第 4 條、Requirement 11 第 8 條 |
| 4 | 「決定」重新編排 | 廠主：「決定這裡也不好閱讀 要重新編排」 | 右欄、手機任務頁 | Requirement 4 |
| 5 | 列最近幾件，新到舊，更多再點 | 廠主：「列出最近的幾個歷史紀錄 新到舊 然後使用者想看更多再點完整歷史」 | 右欄、手機任務頁 | Requirement 5、Requirement 11 第 1 條 |
| 6 | 完整歷史舊到新 | 廠主：「排序應該要舊到新」 | 完整歷史，含手機 | Requirement 6 第 1 條 |
| 7 | 點整行展開 | 廠主：「應該要點整行就展開 不需要展開按鈕」 | 完整歷史，含手機 | Requirement 6 第 3、4 條 |
| 8 | 任務、PR 用文字連結 | 廠主：「任務 PR等的按鈕應該用文字連結就好了」 | 完整歷史，含手機 | Requirement 6 第 7 條 |
| 9 | 看歷史時左欄不選站 | 廠主：「如果在完整歷史 左欄不用選任何站 不然會誤會」 | 電腦版。手機歷史頁沒有左欄 | Requirement 9 |
| 10 | 重複與不必要的拿掉 | 廠主：「這裡的內容判斷一下有沒有重複或不必要出現的資訊」 | 完整歷史，含手機 | Requirement 7 |
| 11 | 替你決定的寫「代你」 | 照工人建議，廠主同意：「照你建議」 | 右欄、手機、完整歷史、中欄 | Requirement 3 第 4 條 |

**要廠主回答：** 無

## Requirement 1: 右欄上半部

**User Story:** 身為廠主，我希望右欄上半部乾淨，而且點得到 GitHub，以便查這一筆的現況。

#### Acceptance Criteria

1. The 任務頁右欄 shall 不畫「這筆任務」標題。（原稿：mock.html）
2. The 任務頁右欄 shall 照舊列出等級、類型、誰處理、PR、CI、commit。（原稿：mock.html）
3. The 任務頁右欄 shall 把 PR 編號與 commit 七碼畫成文字連結。（原稿：README.md）
4. When 廠主點 commit 七碼, the 控制台 shall 在新分頁開 GitHub 上那個 commit。
5. When 廠主點 PR 編號, the 控制台 shall 在新分頁開 GitHub 上那個 PR。
6. If repo 名稱讀不到, then the 任務頁右欄 shall 照寫編號與七碼，不畫成連結。
7. If 這一筆沒有 PR, then the 任務頁右欄 shall 在 PR 那一列寫「還沒有」，不列 CI 與 commit。（原稿：shots/rail-spec.png）
8. The 任務頁右欄 shall 依序畫上半部、「決定」、「最近的歷史」，之間各用一條細線隔開。（原稿：shots/rail.png）

## Requirement 2: 標籤的選單

**User Story:** 身為廠主，我希望選單一個值一格，以便一眼讀懂。

#### Acceptance Criteria

1. When 廠主點右欄的標籤, the 選單 shall 在最上面畫一段說明。（原稿：shots/menu.png）
2. The 選單 shall 一個值畫一格，格與格之間用細線隔開。（原稿：shots/menu.png）
3. The 選單 shall 每一格左邊畫標籤，右邊畫意思。（原稿：shots/menu.png）
4. The 選單 shall 讓標籤那一欄等寬。（原稿：README.md）
5. The 等級選單 shall 在每一格的意思下面多一行淡色的條件。（原稿：shots/menu.png）
6. The 選單 shall 用底色與左邊藍線標出現在的值，不用粗體。（原稿：README.md）
7. The 等級、類型、誰處理、PR、CI 的選單 shall 用同一種排法。
8. The 選單 shall 照現在的說明文字，一個字都不改。

## Requirement 3: 哪些算決定

**User Story:** 身為廠主，我希望「決定」只列決定過的事，並寫明是誰決定的，以便知道哪些是別人替我做的。

#### Acceptance Criteria

1. The 控制台 shall 把第一行是「## 決定：…」或「## 廠主決定：…」的留言算成決定，含退回。
2. If 留言是在請廠主決定（例如「寫好了，請看過再核准」「這一道留給廠主」）, then the 控制台 shall 不把它列進「決定」。
3. When 同一次核准同時有代設核准與決定留言, the 控制台 shall 合成一列。
4. If 決定留言寫明「依授權選的」, then the 控制台 shall 寫「代你決定」、「代你核准」或「代你合併」。
5. If 決定是廠主自己做的, then the 控制台 shall 寫「你決定」、「你核准」或「你合併」。
6. If 決定是派工照關卡設定過的, then the 控制台 shall 照舊寫「自動」。
7. If 看不出是誰決定的, then the 控制台 shall 不寫是誰。
8. If 決定是退回, then the 控制台 shall 寫「你決定」或「代你決定」。
9. When 三道核准各有代設核准與寫明「依授權選的」的決定留言（例如 #3076）, the 「決定」 shall 只列需求、設計、拆單三列，都寫「代你核准」。
10. When 審查與驗證各有一則寫明「依授權選的」的決定留言（例如 #3280）, the 「決定」 shall 只列兩列：審查「代你決定」、驗證「代你合併」。
11. When 廠主自己核准規格（例如 #3082）, the 「決定」 shall 寫「你核准」。
12. If 任務有「這一道留給廠主」的留言（例如 #3289）, then the 「決定」 shall 不列那一則。

## Requirement 4: 「決定」的畫法

**User Story:** 身為廠主，我希望每個決定一列，以便快速掃過。

#### Acceptance Criteria

1. The 「決定」 shall 一個決定一列，寫哪一關、誰決定、時間。（原稿：shots/rail.png）
2. The 「決定」 shall 把舊的排在上面。（原稿：mock.html）
3. The 規格三道的決定 shall 在哪一關寫「需求」、「設計」、「拆單」。（原稿：shots/rail-spec.png）
4. If 那一個決定有結論, then the 「決定」 shall 在第二行寫結論，最多兩行。（原稿：shots/rail.png）
5. If 那一個決定沒有結論, then the 「決定」 shall 只畫一行。（原稿：shots/rail-spec.png）
6. When 廠主點一列決定, the 控制台 shall 照舊跳到那一站的決定。
7. If 沒有任何決定, then the 「決定」 shall 照舊寫「沒有決定」。

## Requirement 5: 最近的歷史

**User Story:** 身為廠主，我希望在右欄看到最近發生的幾件事，以便不用打開完整歷史。

#### Acceptance Criteria

1. The 右欄 shall 在「最近的歷史」列最近 5 件，新到舊。（原稿：shots/rail.png）
2. The 最近的歷史 shall 一件一行，寫日期時間與一句話，太長就截掉。（原稿：shots/rail-spec.png）
3. The 最近的歷史 shall 不列平常不列的那幾種。（原稿：mock.html）
4. If 不到 5 件, then the 最近的歷史 shall 有幾件列幾件。
5. If 沒有任何紀錄, then the 最近的歷史 shall 寫「還沒有紀錄」。
6. The 最近的歷史 shall 在下面放「看完整歷史（件數）」連結。（原稿：shots/rail.png）
7. When 廠主點「看完整歷史」, the 控制台 shall 打開完整歷史。
8. When 廠主點最近的一件, the 控制台 shall 打開完整歷史，把那一件展開並捲到看得到。
9. If 那一件沒有更多內容, then the 控制台 shall 只捲到它，不展開。
10. If 歷史還在讀, then the 右欄 shall 寫「讀取中」。
11. If 歷史整個讀不到, then the 右欄 shall 寫「讀不到」與原因。
12. If 只有一部分來源讀不到, then the 右欄 shall 照列讀得到的，另寫哪一個來源讀不到。

## Requirement 6: 完整歷史的列

**User Story:** 身為廠主，我希望照時間往下讀，點哪一行就展開哪一行，以便不用找按鈕。

#### Acceptance Criteria

1. The 完整歷史 shall 把最早的一件排在最上面，照舊依日期分組。（原稿：shots/history.png）
2. The 完整歷史的每一列 shall 依序畫時間、來源、一句話、出處。（原稿：shots/history.png）
3. When 廠主點一列的任何位置, the 控制台 shall 展開那一列；再點一次就收起來。（原稿：README.md）
4. The 完整歷史 shall 沒有「展開」按鈕。（原稿：README.md）
5. When 焦點在一列上而廠主按 Enter 或空白鍵, the 控制台 shall 跟點那一列一樣。
6. If 那一列沒有更多內容, then the 完整歷史 shall 不畫箭頭，也不能點。（原稿：README.md）
7. The 任務、PR、CI、commit、留言、看這一輪 shall 是文字連結，不是標籤。（原稿：shots/history.png）
8. When 廠主點一列裡的連結, the 控制台 shall 只開連結，不展開那一列。
9. The 完整歷史的標題旁 shall 只寫「N 件事，舊的在上面」，不寫任務編號與時間範圍。（原稿：shots/history.png）
10. The 完整歷史 shall 照舊提供全部、狀態、執行、PR、CI、決定、規格、上線的篩選。（原稿：README.md）
11. If 選的來源沒有紀錄, then the 完整歷史 shall 寫「這個來源沒有紀錄」。

## Requirement 7: 重複與不必要的內容

**User Story:** 身為廠主，我希望一件事只列一次，以便歷史讀得完。

#### Acceptance Criteria

1. When 廠主展開一列, the 完整歷史 shall 畫留言全文或併掉的紀錄，不只重複同一句。（原稿：README.md）
2. The 完整歷史 shall 把同一次核准列成一列。（原稿：README.md）
3. When 任務換一站, the 完整歷史 shall 只列一列「進到某某站」，排進實作站寫「排進實作站」。（原稿：mock.html）
4. The 完整歷史 shall 不寫「無出處」與「這台機器上沒有這一輪的紀錄」，保留「看這一輪」。（原稿：README.md）
5. When PR 因為合併完成而移出合併佇列, the 完整歷史 shall 只列一列「合併進預設分支」。（原稿：README.md）
6. If PR 因為別的原因被移出合併佇列, then the 完整歷史 shall 照舊列出。
7. The 完整歷史 shall 平常不列 CI 的略過與取消。（原稿：README.md）
8. The 完整歷史 shall 平常不列派工的「工人做完了，過程中被擋了幾次」。（原稿：README.md）
9. The 完整歷史 shall 把「原始資料」開關換成「連省略的也列出來（幾件）」。（原稿：shots/history.png）
10. When 廠主勾「連省略的也列出來」, the 完整歷史 shall 把省略的每一件用淡色列在它的時間位置。（原稿：mock.html）
11. If CI 失敗, then the 完整歷史 shall 一定列出來。
12. When 廠主展開失敗的 CI, the 完整歷史 shall 照舊畫失敗的 log。
13. The 完整歷史的一句話 shall 不露出站名註記與 `##` 記號。（原稿：README.md）
14. The 完整歷史的一句話 shall 照原稿的白話句型，例如「推上 80d91c6：…」「風險說明寫好了（f1b1403）」「排進合併佇列」「任務關掉」「實作站第 1 輪，成功」。（原稿：mock.html）
15. If 某一個來源讀不到, then the 完整歷史 shall 照舊寫出是哪一個與原因。

## Requirement 8: 展開的留言

**User Story:** 身為廠主，我希望展開就讀得到整則留言，以便不用跳到 GitHub。

#### Acceptance Criteria

1. When 廠主展開一則留言, the 完整歷史 shall 畫出全文。（原稿：shots/history.png）
2. The 完整歷史 shall 把留言內容照一般文字畫。
3. If 留言裡有 HTML 或程式碼, then the 完整歷史 shall 只當字顯示，不執行。

## Requirement 9: 看歷史時的左欄與右欄

**User Story:** 身為廠主，我希望看歷史時左欄不選任何站，以便不會以為這是某一站的歷史。

#### Acceptance Criteria

1. If 中欄是完整歷史, then the 左欄 shall 沒有任何一站是選中的。（原稿：shots/history.png）
2. When 廠主在完整歷史點左欄的某一站, the 控制台 shall 回到那一站。
3. When 廠主在完整歷史重新整理, the 控制台 shall 仍畫完整歷史，左欄沒有選中的站。
4. If 中欄是完整歷史, then the 右欄 shall 不畫「最近的歷史」。（原稿：shots/history.png）

## Requirement 10: 歷史頁的三種狀態

**User Story:** 身為廠主，我希望分得出讀取中、讀不到與沒有紀錄，以便不誤以為什麼都沒發生。

#### Acceptance Criteria

1. If 歷史還在讀, then the 歷史頁 shall 寫「讀取中」。
2. If 歷史整個讀不到, then the 歷史頁 shall 寫「讀不到」、原因與「重試」。
3. If 沒有任何紀錄, then the 歷史頁 shall 寫「還沒有紀錄」。

## Requirement 11: 手機

**User Story:** 身為廠主，我希望手機跟電腦一樣改，以便在手機上讀得一樣清楚。

#### Acceptance Criteria

1. The 手機任務頁 shall 用跟電腦版一樣的「最近的歷史」取代現在的「完整歷史」入口。（原稿：shots/mobile-task.png）
2. The 手機歷史頁 shall 照 Requirement 6、7、8 改。（原稿：shots/mobile-history.png）
3. The 手機任務頁與歷史頁 shall 在 390 px 寬時不會左右捲。
4. The 手機任務頁與歷史頁 shall 讓每一個能點的地方高 44 px 以上。（原稿：README.md）
5. The 手機任務頁的標籤 shall 照現在沒有選單。（原稿：README.md）
6. The 手機任務頁的「決定」 shall 照現在預設收起。（原稿：shots/mobile-task.png）
7. The 手機歷史頁 shall 照現在不畫「看這一輪」。（原稿：README.md）
8. The 手機任務頁 shall 把 PR 編號與 commit 七碼畫成文字連結。（原稿：shots/mobile-task.png）
9. The 驗證證據 shall 有右欄、每一種選單、完整歷史展開前後、手機的畫面，各跟原稿對照。
10. The 手機的驗證證據 shall 淺色與深色都有。
