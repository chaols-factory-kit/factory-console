# 需求 — split-wait

這是合成的規格內容。拆單停在等核准，每一項有固定格式的 `_Depends:`。

## Requirement 1: 清單讀得到

**User Story:** 身為廠主，我希望打開清單就看得到每一筆，以便知道手上有什麼。

#### Acceptance Criteria

1. When 廠主打開清單, the 清單 shall 列出每一筆項目。
2. The 清單 shall 在每一列寫名稱與狀態。
3. If 清單是空的, then the 清單 shall 寫「目前沒有項目」。
4. While 清單還在讀, the 清單 shall 顯示讀取中。
5. If 讀取失敗, then the 清單 shall 寫出原因與重試。
6. The 清單 shall 把最新的項目排在最上面。
7. When 廠主按重試, the 清單 shall 重新讀一次。
8. The 清單 shall 在標題旁寫目前的筆數。

## Requirement 2: 篩選

**User Story:** 身為廠主，我希望只看某一種狀態，以便不被別的項目干擾。

#### Acceptance Criteria

1. When 廠主選一種狀態, the 清單 shall 只列出那一種。
2. The 篩選 shall 記住廠主上一次選的那一種。
3. If 選到的那一種沒有任何項目, then the 清單 shall 寫「這一種沒有項目」。
4. When 廠主按清除, the 清單 shall 列回全部。
5. The 篩選 shall 在每一種旁邊寫它的筆數。
6. While 視窗寬 360, the 篩選 shall 換行而不是橫向捲動。
7. When 清單重新讀到資料, the 篩選 shall 保持目前選的那一種。
8. The 篩選 shall 可以用鍵盤操作。

## Requirement 3: 詳細內容

**User Story:** 身為廠主，我希望點開一列看得到細節，以便不用換頁。

#### Acceptance Criteria

1. When 廠主點一列, the 清單 shall 在那一列下面展開細節。
2. When 廠主再點一次, the 清單 shall 收起細節。
3. The 細節 shall 寫建立時間與最後一次更新的時間。
4. If 細節很長, then the 細節 shall 在自己的區塊裡換行。
5. If 細節含沒有空格的長字串, then the 細節 shall 在任何地方斷行。
6. The 細節 shall 顯示相關的項目。
7. When 廠主點相關的項目, the 清單 shall 捲到那一列。
8. While 深色模式, the 細節的字 shall 看得清楚。

## Requirement 4: 手機

**User Story:** 身為廠主，我希望在手機上也看得懂，以便不在電腦前也能用。

#### Acceptance Criteria

1. While 視窗寬 360, the 清單 shall 沒有整頁的橫向捲動。
2. The 手機版 shall 把名稱與狀態分成兩行。
3. When 廠主在手機點一列, the 清單 shall 開一個新的頁面顯示細節。
4. When 廠主按返回, the 清單 shall 回到剛才的位置。
5. The 手機版 shall 把篩選放在最上面。
6. If 名稱太長, then the 手機版 shall 換行而不截掉。
7. While 深色模式, the 手機版 shall 看得清楚。
8. The 手機版 shall 讓每一列的點擊範圍至少 44px 高。
