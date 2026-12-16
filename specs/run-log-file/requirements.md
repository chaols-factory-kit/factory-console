# 需求文件 — run-log-file

來源任務：#1578。

## 專案描述

工人跑在一次性容器裡，用 `--rm` 起，結束就被刪。刪掉之後 `docker logs` 看不到它印過什麼。工人印的東西現在只有兩個去處：容器還在時的 `docker logs`，以及派工起的那幾輪混進 `.factory/dispatch.log`（所有任務同一個檔，22 MB）。廠主在對話裡手動跑 `run --only` 的那幾輪，哪裡都沒有。

動作紀錄 `.jsonl` 只記每一步成功或失敗，不記錯誤訊息。畫面上的錯誤訊息也只留前 160 個字，測試失敗時看不出原因。

這一筆讓每一輪工人把印出來的東西另存成一個檔案，跟同一輪的 `.jsonl` 同名，容器刪掉之後還看得到。同時把錯誤訊息的長度放寬到約 2,000 字，並在存檔時就遮掉像憑證的字串。

廠主原話：「所以如果我希望 站結束了之後 我回來看還要有container log 這樣應該做得到?」，對話裡提的做法，廠主回：「好」。

廠主 2026-12-16 的決定：「1569 用圖片顯示，1578 確定要改，都照推薦」。確認改工廠自己的零件（`run-worker.sh` 與 `.factory/worker/`）；憑證存檔時就遮；這一筆不清舊檔案。

#1579 負責在控制台顯示這些檔案。它只讀不寫，也不清檔案。

## 範圍界定

**本次範圍包含：**
- 每一輪工人把畫面上印出來的東西存成 `.factory/runs/<時間>-<站>-<任務>.log`，檔名主體跟同一輪的 `.jsonl` 一樣
- 派工起的與手動 `run --only` 起的都存，在本機跑的與在容器裡跑的都存
- 存檔前遮憑證，樣式跟 `src/server/docker/mask.ts` 一致
- 錯誤訊息長度從 160 字放寬到約 2,000 字
- 一個測試，守住 Python 這一側的遮蔽樣式與 `mask.ts` 沒有各認各的
- 重建工人映像（`stream-view.py` 在映像裡，改了不重建不生效）

**本次範圍不包含（相鄰但不擁有）：**
- 控制台顯示這些檔案：那是 #1579。這一筆只保證檔名與純文字內容（#1579 的規格推給這一筆的條件）
- 清舊檔案、保留期限：廠主選了「這一筆不清」。`.factory/runs/` 現在 71 MB、約 3,500 個檔，會繼續長；要清另開任務，先看實際長多快（廠主 2026-12-16 選的：「都照推薦」）
- 改 `--rm`：廠主要求照舊，不把容器留著
- 改 `.factory/dispatch.log`：派工自己的紀錄，另一回事。這一筆不動它，也不從它搬東西
- 把 `.jsonl` 加上錯誤訊息：`.jsonl` 是跟 `trace.py` 的約定，這一筆不改它的格式
- 工人 stderr 與 `run-worker.sh` 自己印的訊息（起容器失敗、找不到權杖）：它們不是工人印的東西，也不經過 `stream-view.py`。要存是另一個決定
- 憑證遮蔽在顯示時再遮一次：那是 #1579 的事，這一筆只管存檔時
- 改 `src/server/docker/mask.ts` 的樣式：這一筆照它，不改它

## 要廠主回答

無。任務上三題都有答案：改工廠零件（確認）、憑證存檔時就遮（A）、不清舊檔案（A）。

## Requirement 1: 每一輪都有一個 log 檔

**User Story:** 身為廠主，我希望工人跑完、容器刪掉之後，還看得到那一輪印過什麼，以便我回來查它卡在哪。

#### Acceptance Criteria

1. When 一輪工人結束, the 工人啟動腳本 shall 在 `.factory/runs/` 留下一個 `<時間>-<站>-<任務>.log`。
2. The `.log` 檔名主體 shall 跟同一輪的 `.jsonl` 完全一樣，只差副檔名。
3. The `.log` 內容 shall 是純文字，跟畫面（`docker logs`）上看到的一行一行一樣，包含最後的結果與「fac-blocked:」行。
4. When 工人在容器裡跑, the 工人啟動腳本 shall 照樣留下 `.log`，不論容器之後有沒有被刪。
5. When 工人在本機跑, the 工人啟動腳本 shall 照樣留下 `.log`。
6. When 廠主在對話裡用 `run --only` 手動跑一輪, the 工人啟動腳本 shall 照樣留下 `.log`。
7. When 工人失敗（結束碼不是 0）, the 工人啟動腳本 shall 照樣留下它失敗前印過的部分。
8. While 工人還在跑, the 工人啟動腳本 shall 讓 `.log` 一行一行寫進去，不等結束才寫。
9. The 工人啟動腳本 shall 照舊用 `--rm` 起容器。
10. The 工人啟動腳本 shall 照舊把畫面輸出印到 stdout，不因為存檔而少印。

第 3 條：不存推理文字，因為畫面本來就不印，動作紀錄的原則（CLAUDE.md「動作紀錄」）一致。第 8 條：機器重開被砍掉的那一輪，檔案也要留到那一刻。

## Requirement 2: 存檔時就遮憑證

**User Story:** 身為廠主，我希望檔案放在硬碟上不帶著憑證，以便之後誰讀都安全。

#### Acceptance Criteria

1. The 存檔 shall 在寫進 `.log` 之前遮掉像憑證的字串。
2. The 遮蔽 shall 認得 `src/server/docker/mask.ts` 認的全部樣式：GitHub 權杖、Claude 權杖、`GH_TOKEN`／`GITHUB_TOKEN`／`CLAUDE_CODE_OAUTH_TOKEN` 的環境變數值、`Authorization` 標頭、單獨出現的 `Bearer` 值。
3. The 遮蔽 shall 把被遮的部分換成固定的 `[已遮]`，不洩漏長度。
4. The 遮蔽 shall 同時用在畫面輸出與 `.log`，兩邊看到的一樣。
5. If 權杖被換行切成兩半, then the 遮蔽 shall 照樣遮掉兩半。
6. If `mask.ts` 與 Python 這一側的樣式不一致, then the 測試 shall 失敗。

第 4 條：畫面（`docker logs`）也留得住一陣子，放寬長度之後更容易帶到憑證，所以兩邊一起遮。第 5 條：跟 `mask.ts` 一樣，本體可以被換行切開；那只在一次輸出裡被切開時成立，所以遮蔽對象是整則錯誤訊息，不是一行一行各遮各的。

## Requirement 3: 錯誤訊息放寬

**User Story:** 身為廠主，我希望測試失敗時看得到原因，以便我不用重跑。

#### Acceptance Criteria

1. The 工具失敗與被擋的訊息 shall 最多顯示約 2,000 字。
2. If 訊息超過 2,000 字, then the 輸出 shall 在結尾標明被截斷。
3. The 工具呼叫的描述行（跑了什麼指令） shall 照舊只留 160 字。
4. The 截斷 shall 在遮憑證之後做，不讓截斷把憑證切成遮不到的殘片。
5. The 放寬 shall 不改 `.jsonl` 的格式。

第 3 條：描述行不是錯誤訊息，放寬它只會讓畫面更吵。第 4 條：先遮再截，反過來的話，被截在邊界上的半截權杖認不出來。

## Requirement 4: 不丟既有的保證

**User Story:** 身為廠主，我希望存檔不改變工人的權限、動作紀錄與結束碼，以便派工與外迴圈照舊可靠。

#### Acceptance Criteria

1. The 工人 shall 不因為這一筆多拿到任何工具或權限。
2. The 工人啟動腳本 shall 照舊把工人的結束碼傳給派工。
3. If 寫 `.log` 失敗, then the 工人啟動腳本 shall 印警告，不讓那一輪工作變成失敗。
4. The 工人啟動腳本 shall 照舊印「fac-blocked: <動作>」給派工。
5. The `.jsonl` 與 trace span shall 照舊產生，內容不變。
6. The `.log` shall 不進版本控制。
7. The 控制台 shall 讓 `SPEC.md` 的不變量照樣成立。
8. The 這一筆 shall 讓 `npm test`、`npm run build`、`npm run check:secrets` 照樣通過。

第 6 條：`.gitignore` 的 `.factory/runs/` 已涵蓋，這一條要求維持。
