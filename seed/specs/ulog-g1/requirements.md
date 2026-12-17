# 需求文件 — ulog-g1

合成資料。這份文件有流程圖與表格，用來看文件顯示。

## 流程

```mermaid
flowchart LR
  A[任務開了] --> B[規格]
  B --> C[實作]
  C --> D[審查]
  D --> E[驗證]
  E --> F[上線]
```

## 各站做什麼

| 站 | 做什麼 | 有沒有關卡 |
|---|---|---|
| 規格 | 寫白話規格 | 有 |
| 實作 | 寫 code | 沒有 |
| 審查 | 標出風險 | 有 |
| 驗證 | 產出證據 | 有 |

## Requirement 1: 範例

#### Acceptance Criteria

1. The 範例 shall 顯示流程圖。
2. The 範例 shall 顯示表格。
