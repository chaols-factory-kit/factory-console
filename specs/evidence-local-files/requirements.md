# 需求文件 — evidence-local-files

## 專案描述

驗證關卡上，廠主看到的只有證據的文字說明，看不到截圖與錄影。原因有兩個：

1. 控制台去 GitHub 上 PR 的 head commit 找 `.factory/evidence/`，而證據不進版本控制，那裡沒有檔案。檔案其實在這台機器上，`local_path` 底下的 `.factory/evidence/pr-<編號>/`。
2. 證據留言只寫檔案路徑，沒有嵌圖。

這一筆讓控制台從這台機器讀證據檔，並把關鍵截圖與錄影直接畫在驗證關卡的證據裡。

## 範圍界定

**本次範圍包含：**
- 控制台從 `local_path` 底下該 PR 的證據資料夾讀證據檔
- 驗證關卡的證據裡畫出 `shots/` 的關鍵截圖與 `run1/` 的錄影
- 差異圖（檔名結尾 `-diff.png`）排在最前面
- 檔案不在時寫「檔案沒有留下來」，文字說明照樣顯示
- 擋掉指到證據資料夾外面的捷徑（symlink）

**本次範圍不包含（相鄰但不擁有）：**
- 展示版與 seed 模式的證據：它們碰不到這台機器的證據，照現在的樣子，不動。廠主沒有回答，照建議走，見下面
- 重新驗證蓋掉舊檔案：那是腳手架的事，腳手架 #263。不在這座工廠的範圍，這一筆不處理
- 新畫面方案：廠主說「圖就不要畫了」，沿用驗證關卡現有的證據區塊，不出 `ui/`
- 改證據留言的格式：留言由驗證站寫，屬共用層；畫面不靠留言裡的路徑，靠讀到的檔案

### 沒有人答，照建議走

| 題 | 照哪個走 | 猜錯了要改哪裡 |
|---|---|---|
| 展示版與 seed 模式碰不到本機證據，要不要處理 | 照現在的樣子，不動 | 這份 requirements 加上展示版的範圍 |

## Requirement 1: 從本機讀證據檔

**User Story:** 身為廠主，我希望控制台從這台機器讀證據檔，以便不用自己去資料夾找。

#### Acceptance Criteria

1. The 控制台 shall 在 github 模式下，從 `local_path` 底下的 `.factory/evidence/pr-<編號>/` 讀該 PR 的證據檔。
2. When 證據檔在這台機器上，the 控制台 shall 回傳那個檔案，副檔名對應的內容種類與現有的證據路由一致。
3. If 證據檔不在這台機器上，then the 控制台 shall 回「找不到」，不回 GitHub 上的內容。
4. The 控制台 shall 只讀那一個 PR 的證據資料夾底下的檔案。

## Requirement 2: 路徑與捷徑防護

**User Story:** 身為廠主，我希望網址不能讓控制台讀到證據資料夾以外的檔案，以便本機的其他檔案不會外洩。

#### Acceptance Criteria

1. The 控制台 shall 對證據路徑照樣套用現有的 `isSafeEvidencePath` 檢查。
2. If 證據檔解析真實路徑之後落在該 PR 的證據資料夾外面，then the 控制台 shall 回「找不到」，不讀它。
3. If 證據資料夾本身或它的上層是指到別處的捷徑，then the 控制台 shall 回「找不到」，不讀它。
4. The 控制台 shall 不在日誌、錯誤訊息或回應裡寫出本機的絕對路徑。

## Requirement 3: 驗證關卡畫出截圖與錄影

**User Story:** 身為廠主，我希望在驗證關卡的證據裡直接看到截圖與錄影，以便不用離開控制台判斷。

#### Acceptance Criteria

1. When 驗證關卡畫出一個 PR 的證據，the 控制台 shall 在文字說明之外畫出 `shots/` 的截圖與 `run1/` 的錄影。
2. The 控制台 shall 把檔名結尾為 `-diff.png` 的差異圖放在所有截圖與錄影之前。
3. The 控制台 shall 不畫 `shots/` 與 `run1/` 以外的檔案。
4. The 證據區 shall 一打開就是展開的，不用點就看得到截圖。
5. If `shots/` 與 `run1/` 都沒有檔案，then the 控制台 shall 在圖片位置寫「檔案沒有留下來」。
6. If 單一檔案讀不到，then the 控制台 shall 在那一格寫「檔案沒有留下來」，其餘檔案與文字說明照樣顯示。

## Requirement 4: 讀不到證據目錄時不影響文字說明

**User Story:** 身為廠主，我希望檔案出問題時文字說明還在，以便證據留言本身仍然看得到。

#### Acceptance Criteria

1. If 讀本機證據檔失敗，then the 控制台 shall 照樣顯示文字說明。
2. If 讀本機證據檔失敗，then the 控制台 shall 不把畫面顯示成有圖。
3. The 控制台 shall 不因為讀證據檔，改變「證據有沒有算數」的判斷。

## Requirement 5: 展示版與 seed 模式不變

**User Story:** 身為廠主，我希望展示版與 seed 模式的行為照舊，以便展示不依賴這台機器。

#### Acceptance Criteria

1. While 來源是 seed，the 控制台 shall 照現在的方式讀證據，不讀 `local_path`。
