# 需求文件 — image-demo

## 專案描述

合成資料。規格頁的文章引用最新 PR 的證據圖。

![規格的列表 A](shots/list-a.png)

![規格的列表 B](shots/list-b.png)

下面這一張在證據資料夾裡沒有。

![規格讀不到的圖](shots/not-exist.png)

下面這一張流程圖的框裡有換行。

```mermaid
flowchart LR
  A[規格裡的圖<br/>也有換行] --> B[照樣畫<br/>字在下一行]
```

下面這一張的圖檔載不出來。

```mermaid
flowchart LR
  A["這張圖的圖檔是壞的 #1;"] --> B[看原始碼]
```

## Requirement 1: 列表的排法

1. The 列表 shall 照第一張圖排。
