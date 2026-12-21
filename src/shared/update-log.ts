// 更新日誌：GET /api/update-log 的形狀（specs/update-log design 6.1）。

import type { SeverityLevel } from "./severity.ts";

export type UpdateLogKind = "feature" | "bug" | "copy";

// update.json 的 tier：新增、改進、修正。
export type UpdateLogTier = "added" | "improved" | "fixed";

export interface EvidenceRef {
  // 證據在哪個 PR 的資料夾
  pull: number;
  // 相對 pr-<編號>/，給 /api/pulls/:n/evidence/* 讀
  path: string;
  kind: "image" | "video";
  // 檔名，照顯示，不改寫
  name: string;
  // 錄影同資料夾的截圖，跟 path 同一種寫法。只有錄影可能有
  poster?: string;
}

export interface UpdateLogItem {
  // 主任務編號
  issue: number;
  // 白話標題；漏寫時是任務原本的標題
  title: string;
  // 漏寫與小事是 ""
  summary: string;
  kind: UpdateLogKind;
  // update.json 寫明的那一層。沒有規格、舊的、值不合法都是 null
  tier: UpdateLogTier | null;
  // 主任務與子任務裡最高的等級（沒有規格只看自己）。讀不到是 null
  severity: SeverityLevel | null;
  // 任務關掉的時間，ISO 8601
  shipped_at: string;
  // 有規格才有名稱，內頁用它讀文件
  spec: string | null;
  // 收進小事
  minor: boolean;
  // 漏寫
  missing: boolean;
  // 已合併 PR 的證據（主任務與子任務）。沒有就是 []
  evidence: EvidenceRef[];
}

export interface UpdateLogResponse {
  items: UpdateLogItem[];
  // 這份結果是什麼時候算的，ISO 8601
  built_at: string;
  // 背景正在更新
  refreshing: boolean;
  refresh_error: { at: string; message: string } | null;
}

// GET /api/specs 的一筆。手機的規格清單還在用（第 3 塊換掉）。
export interface SpecItem {
  name: string;
  issue: number | null;
  phase: string | null;
}
