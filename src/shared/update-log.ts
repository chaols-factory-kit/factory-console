// 更新日誌：GET /api/update-log 的形狀（specs/update-log design 6.1）。

export type UpdateLogKind = "feature" | "bug" | "copy";

export interface UpdateLogItem {
  // 主任務編號
  issue: number;
  // 白話標題；漏寫時是任務原本的標題
  title: string;
  // 漏寫與小事是 ""
  summary: string;
  kind: UpdateLogKind;
  // 任務關掉的時間，ISO 8601
  shipped_at: string;
  // 有規格才有名稱，內頁用它讀文件
  spec: string | null;
  // 收進小事
  minor: boolean;
  // 漏寫
  missing: boolean;
}

export type UpdateLogResponse = { items: UpdateLogItem[] };

// GET /api/specs 的一筆。手機的規格清單還在用（第 3 塊換掉）。
export interface SpecItem {
  name: string;
  issue: number | null;
  phase: string | null;
}
