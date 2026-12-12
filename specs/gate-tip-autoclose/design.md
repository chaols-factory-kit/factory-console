# 設計文件 — gate-tip-autoclose

## 1. Overview

頁內提示（`GateTip`）做兩件事：`.gate-tip-rows` 補上內距；提示出現後 5 秒自己關掉，游標或焦點在上面時不關，離開後 1 秒關。自己關掉走與按叉同一條路：`setDismissed(toast)`，只動畫面。

## 2. Goals / Non-Goals

| 做 | 不做 |
|---|---|
| `.gate-tip-rows` 四邊內距，左右與標題列、更多、頁尾對齊 | 改位置、寬度、顏色、字級 |
| 5 秒自動關、停留不關、離開 1 秒關 | 秒數可設定 |
| 焦點在提示裡算停留 | 改任務、標已讀、改桌面通知與紅點 |

## 3. Boundary Commitments

| Boundary | 內容 |
|---|---|
| 一、內距 | `src/web/styles.css` 加 `.gate-tip-rows` 規則 |
| 二、自動關閉 | `GateTip.tsx` 加停留狀態與計時，測試 |

兩塊沒有互相點名的新增物件，可並行。

## 4. Architecture

純前端、單一元件內的狀態。不碰資料、不碰授權、不打任何新請求。計時用 `window.setTimeout`，與既有 30 秒 tick 分開。

## 5. File Structure Plan

| 檔案 | 動作 |
|---|---|
| `src/web/styles.css` | 加 `.gate-tip-rows` 內距 |
| `src/web/notify/GateTip.tsx` | 加 hover／focus 狀態與關閉計時 |
| `src/web/notify/GateTip.test.tsx` | 加計時與內距的測試 |

## 6. Components & Interfaces

### 6.1 內距（Summary Only）

`.gate-tip-rows` 加 `padding: 4px 16px`。標題列左內距 16px、更多與頁尾左右皆 16px，所以左右取 16px 對齊。`BellRow` 若本身有左右內距，實作時以「與標題列文字左緣對齊」為準微調。顏色不涉及，亮暗主題一樣。沒有新欄位。

### 6.2 自動關閉（Full Block）

元件新增內部狀態，不改 props：

| 狀態 | 型別 | 來源 |
|---|---|---|
| `hover` | boolean | `.gate-tip` 的 `onMouseEnter`／`onMouseLeave` |
| `focusIn` | boolean | `.gate-tip` 的 `onFocus`／`onBlur`；`onBlur` 看 `relatedTarget` 是否仍在 `currentTarget` 內，在內就不算離開 |

規則：一個 `useEffect`，依賴 `[open, toast, hover, focusIn]`。

| 條件 | 行為 |
|---|---|
| `open` 為 false | 不設計時 |
| `hover` 或 `focusIn` 為 true | 不設計時（清掉進行中的） |
| 兩者都 false | 設計時，到期呼叫 `setDismissed(toast)`；cleanup 清掉 |

秒數：第一次出現用 5000ms；游標或焦點離開之後用 1000ms。用一個 ref `leftOnce`（`toast` 換批時重設為 false；進入 hover 或 focus 時設為 true）區分。換批時 effect 因 `toast` 改變重跑，從 5 秒起算。

邊界：
- 按叉：`setDismissed(toast)`，`open` 變 false，cleanup 清計時。
- 提示因為游標在上面而一直不關，使用者離開後 1 秒關。
- 提示被關掉（元件回傳 null）時 DOM 消失，`onMouseLeave` 不會觸發；`dismissed` 變動後 `hover`、`focusIn` 殘留為 true 會讓下一批不計時。所以 `toast` 變動時一併把 `hover`、`focusIn` 重設為 false。

畫面欄位：沒有新增要畫的欄位。

## 7. Data Models

無。

## 8. System Flows

```mermaid
flowchart TD
  A[提示出現] --> B[5 秒計時]
  B -->|走完| E[關閉]
  B -->|游標或焦點進來| C[停掉計時]
  C -->|兩者都離開| D[1 秒計時]
  D -->|走完| E
  D -->|又進來| C
  A -->|按叉| E
```

| 項目 | 多久一次 | 一次做多少事 |
|---|---|---|
| 關閉計時 | 提示出現與每次停留狀態改變各一次，畫面開著時不輪詢 | 設一個 setTimeout，不讀檔、不打請求 |

不新增輪詢與路由，成本可忽略。

## 9. Testing Strategy

用假計時器（`GateTip.test.tsx` 既有慣例）：

1. 出現後 4999ms 還在，5000ms 關。
2. 游標進入後過 10 秒仍在；移出 999ms 還在，1000ms 關。
3. 焦點在提示裡的按鈕上，過 10 秒仍在；失焦後 1 秒關。
4. 移出後 500ms 又移入，不關。
5. 換批後從 5 秒重算。
6. 自己關閉時 `feed.mark` 沒被呼叫，沒有任何寫入請求。
7. 按叉立刻關。
8. 內距：jsdom 不算樣式，改檢查 `styles.css` 文字含 `.gate-tip-rows` 規則與 `padding`。

請求預算：因為不新增請求，加一條斷言：整段計時期間 `feed.latest` 只被呼叫一次。

## 10. Integration & Migration Notes

兩塊互不依賴。無資料遷移。

## 11. Open Questions / Risks

- `BellRow` 自帶內距時，16px 可能疊加；以對齊標題列為準，實作時調整數值。

## 12. Requirements Traceability

| 驗收條件 | 對到 |
|---|---|
| R1.1、R1.2、R1.3 | 6.1 |
| R2.1、R2.2、R2.3、R2.4 | 6.2 |
| R3.1、R3.2、R3.3 | 6.2 |
| R4.1、R4.2、R4.3、R4.4 | 6.2 |
| R5.1、R5.2、R5.3 | 6.2（只呼叫 `setDismissed`） |

## 跟別的規格重疊

| 規格 | 加的是同一個東西嗎 | 怎麼辦 |
|---|---|---|
| #1094 | 不是，只是改同一個檔案。它加 `.skel` 與動畫，這裡加 `.gate-tip-rows` 內距 | 不用等 |
| #1095 | 不是，只是改同一個檔案。它改設定頁階層樣式，這裡加 `.gate-tip-rows` 內距 | 不用等 |
