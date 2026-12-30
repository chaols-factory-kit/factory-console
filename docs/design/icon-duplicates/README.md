# 重複的圖示換掉

廠主 2026-12-31 在對話裡定案。效力：**必須遵循**。

給了卡片圖示的三個選項與其他五組重複的，建議選 A、五組一起換：

> 好
>
> —— 廠主，2026-12-31 對話

## 檔案

| 檔案 | 內容 |
|---|---|
| `family.html`、`family.png` | 產線圖卡片右上角。由上而下是現在、A、B、C，左邊亮色、右邊深色。**只照 A 做**，B 與 C 沒選 |
| `others.html`、`others.png` | 其他五組重複的，右邊一欄是換成什麼 |

## 換成什麼

名稱是 `@tabler/icons-react` 的。

| 哪裡 | 現在 | 換成 |
|---|---|---|
| 產線圖卡片右上角（標出父、子、兄） | `IconGitFork` | `IconSitemap` |
| 外迴圈那一框 | `IconRefresh` | `IconInfinity` |
| 選單的「啟動外迴圈」 | `IconRepeat` | `IconInfinity` |
| 外迴圈的「找問題」 | `IconSearch` | `IconBinoculars` |
| 待補充 | `IconInfoCircle` | `IconMessageQuestion` |
| 手機的「更新日誌」 | `IconFileText` | `IconNews` |
| 還沒分級 | `IconHelpCircle` | `IconTagOff` |

只換圖案。大小、顏色、位置、旁邊的字都照產品現有的，圖裡的卡片是示意。

## 不換

分辨站、審查站、規格站、「自動」、重新派工、欄位說明、說明按鈕都維持原樣。

意思相同或相近的（例如完成的勾、三個關卡的旗子）、通用符號（叉叉、播放與暫停、箭頭），以及雜務與「進行」的扳手、「一般」與還沒做的步驟的圓圈，照舊共用。
