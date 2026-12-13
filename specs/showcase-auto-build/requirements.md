# 需求文件 — showcase-auto-build

## 專案描述

展示版快照的排程（#1025）在正式環境的 `current` 底下跑，要 `dist/showcase/index.html` 在。自動更新只跑 `npm run build`，換過去的新一版沒有展示版建置。結果每自動更新一次，排程每一輪都停在「沒有 index.html」，展示版不再更新，要人手動重建。正式環境更新很頻繁。

這一筆讓自動更新在新的一版也建展示版前端，掃過之後才放進去。不會洩漏，只是不再停。

## 範圍界定

**本次範圍包含：**
- 自動更新在新的一版跑 `npm run build:showcase`
- 建出來的 `dist/showcase` 跑一次機密與本機位址掃描，命中就不放進新的一版
- 展示版建置或掃描失敗時，控制台照樣換新版，只記一筆
- `deploy/README.md`「展示版快照」安裝第 1 步（手動建那一行）改成說明自動更新會建

**本次範圍不包含（相鄰但不擁有）：**
- 快照產生器推送前對整份快照的機密掃描：那是 #1025 的事，廠主 2026-12-13 已決定退回 #1025 補。已在 #1025 留言。
- 啟用展示版的 timer：廠主說等這一筆上線才啟用，那是廠主自己的動作，不是 code
- 展示版建置失敗時讓整次自動更新失敗或換回：廠主 2026-12-13 選了不整次失敗，展示版不是控制台的健康條件
- 改 `specs/showcase-snapshot/`：那份規格已合併，這一筆自己的規格就是這一份
- 展示版前端的內容與畫面：沒有畫面改動

## 沒有人答，照建議走

| # | 題目 | 照建議 | 猜錯了要改哪裡 |
|---|---|---|---|
| 1 | 展示版建置失敗或掃描命中時，紀錄行寫什麼 | 沿用自動更新現有的「時間 步驟 錯誤種類」三樣，新增 `showcase-build-failed` 與 `showcase-scan-failed` 兩種，不寫命中內容 | design 的紀錄那一塊與 Requirement 3 |
| 2 | 掃描怎麼定義「本機位址」 | 與 #1025 展示版建置不含本機位址那一條（`showcase-snapshot` Requirement 5 第 4 條）用同一組樣式 | design 的掃描那一塊與 Requirement 2 |
| 3 | 掃描命中時，是移除 `dist/showcase` 還是整個換新版都不做 | 只移除 `dist/showcase`，控制台照換 | Requirement 2 第 2 條 |

## Requirement 1: 自動更新建展示版

**User Story:** 身為廠主，我希望自動更新之後展示版前端還在，以便快照排程不會每次更新就停。

#### Acceptance Criteria

1. When 自動更新建置新的一版且控制台建置成功, the 自動更新 shall 在同一個目錄跑 `npm run build:showcase`。
2. When 展示版建置與掃描都成功, the 新的一版 shall 含 `dist/showcase/index.html`。
3. The 自動更新 shall 先完成控制台的 `npm run build`，才跑展示版建置。
4. The 展示版建置 shall 不影響控制台建置的結果與輸出。

## Requirement 2: 放進新的一版之前掃描

**User Story:** 身為廠主，我希望自動建出來的展示版也掃過機密與本機位址，以便不會洩漏。

#### Acceptance Criteria

1. When 展示版建置成功, the 自動更新 shall 對 `dist/showcase` 跑一次機密與本機位址掃描，才把這一版換上去。
2. If 掃描命中, then the 自動更新 shall 移除 `dist/showcase`，不放進新的一版。
3. The 自動更新 shall 不把命中的內容寫進紀錄。

## Requirement 3: 展示版失敗不拖累更新

**User Story:** 身為廠主，我希望展示版出問題時控制台照樣更新，以便正式環境不會因為展示版而卡在舊版。

#### Acceptance Criteria

1. If 展示版建置失敗, then the 自動更新 shall 照樣把新的一版換上去，並記一筆。
2. If 掃描命中, then the 自動更新 shall 照樣把新的一版換上去，並記一筆。
3. If 展示版建置失敗或掃描命中, then the 自動更新 shall 不寫 `last-failed`，也不把這一次結局報成失敗。
4. When 展示版建置失敗或掃描命中, the 快照排程 shall 照樣停在「沒有 index.html」。
5. The 自動更新 shall 在紀錄行只寫時間、步驟與錯誤種類。

## Requirement 4: 部署文件

**User Story:** 身為廠主，我希望部署文件跟現況一致，以便安裝時不會多做一步或漏看。

#### Acceptance Criteria

1. The `deploy/README.md` shall 說明自動更新會在新的一版建展示版。
2. The `deploy/README.md` shall 說明手動建展示版只在第一次安裝、還沒經過自動更新時需要。
3. The `deploy/README.md` shall 說明展示版建置失敗或掃描命中時，排程會停在「沒有 index.html」，以及去哪裡看那一筆紀錄。

## 畫面

**方案：** 無。沒有畫面改動，不另畫 `ui/`。

## 驗收條件與不變量

這一筆不改 `SPEC.md` 的不變量。自動更新仍只取 `origin/main`，換 `current` 的方式與換回的規則不動。

## 後面兩道

design 與 tasks 等 #1025（PR #1134）合併之後才寫：這一筆要改的 `deploy/README.md` 是那個 PR 帶進來的。任務已掛 blocked-by #1025。
