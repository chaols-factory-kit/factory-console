# 設計規範

基底：IBM Carbon，授權 Apache-2.0。本文是改寫，不逐字複製。只借規則，不引入 Carbon 的套件或樣式表。寫法依 Mantine。

## 優先順序

- 與 `docs/design/ui-remap/`、`specs/console/design.md` 衝突，以本規範為準。
- 與 `SPEC.md` 的不變量衝突，本規範讓步。

## 文字角色

| 角色 | Mantine 寫法 | 用在哪 |
|---|---|---|
| Primary Title | `fz="md" fw={400}`，主題文字色，`truncate` 加 Tooltip | 卡片標題 |
| Primary Metric | `fz={24} fw={700}`，等寬數字；超標 `c="red.6"` | 主數字 |
| Secondary Metric | `fz="sm" fw={500}`，等寬數字 | 次要數字 |
| Secondary Text | `fz={13} c="dimmed"`；卡內 `lineClamp={2}`，底部 `truncate` | 說明 |
| Field Label | `fz="xs" fw={400} c="dimmed"`，放數字上方 | 欄位名 |
| Code & Metadata | `Code` 元件，`fz="xs"` | 編號、commit、時間戳 |
| Status Badge | `Badge variant="light"`，`leftSection` 放圓點 | 狀態 |

## 粗細

- 標題用 400。靠大小、顏色、留白分出主次。
- 粗體只留給大數字、目前選中的那一個、按鈕、警示、等級與狀態標籤。
- 不用 500、600：中文字型多半只有兩種粗細，600 會顯示成粗體。

## 排版規則

- Flex 子項目會變長的文字：子項目 `miw={0}`，文字 `truncate`。
- 被截斷就用 Tooltip 顯示全文。
- 主數字與次要數字用基線對齊（`align="baseline"`）。

## Status Card

- 三段：Header、Metric、Footer。
- 四種外框狀態，顏色吃主題色階：`running` 用 blue，`warning` 用 yellow，`error` 用 red，`idle` 用 gray。

## 資料呈現

- 數字：變動的數字一律等寬數字。
- ID、版本、時間戳：用 Code & Metadata。時間寫絕對時間。
- 狀態：顏色加文字，不只靠顏色。
- 長文字：截斷加 Tooltip。
- 空狀態：寫出「沒有什麼」，不留空白。
- 讀取失敗：寫出失敗，不畫成空狀態。

## 站名

- 畫面上的站名一律圖示加站名，同一行。
- 圖示用 `BoxIcon`，不另畫、不換別的圖示庫。
- 純文字處除外：`title`、`aria-label`、分頁標題只收字串，不放圖示。
- 新畫面用 `StationName`，不要自己印框名。`src/web/icons/station-name-scan.test.ts` 會掃，沒配圖示就紅。

## 寫法

- 用 Mantine 的 props 與主題變數。顏色用色階，不寫死色碼。
- Mantine 沒有等寬數字的 prop，寫成樣式檔裡的共用 class（`font-variant-numeric: tabular-nums`）。
- 樣式在建置時產成靜態 CSS，執行時不插 `<style>`。
