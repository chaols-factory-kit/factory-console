# 需求 — split-plain

這是合成的規格內容。拆單停在等核准，順序只寫成一句話。

## Requirement 1: 清單讀得到

**User Story:** 身為廠主，我希望打開清單就看得到每一筆，以便知道手上有什麼。

#### Acceptance Criteria

1. When 廠主打開清單, the 清單 shall 列出每一筆項目。
2. The 清單 shall 在每一列寫名稱與狀態。
3. If 清單是空的, then the 清單 shall 寫「目前沒有項目」。

## Requirement 2: 篩選

**User Story:** 身為廠主，我希望只看某一種狀態，以便不被別的項目干擾。

#### Acceptance Criteria

1. When 廠主選一種狀態, the 清單 shall 只列出那一種。
2. The 篩選 shall 記住廠主上一次選的那一種。
3. When 廠主按清除, the 清單 shall 列回全部。
