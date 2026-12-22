// 完整歷史：五種來源合成的一份清單。server 與前端共用。不存任何資料。

export const HISTORY_SOURCES = ["status", "run", "pr", "decision", "dispatch"] as const;
export type HistorySource = (typeof HISTORY_SOURCES)[number];

export interface HistoryRaw {
  event: string;
  label?: string;
  actor?: string;
}

export interface HistoryEntry {
  // ISO 字串，排序用。
  at: string;
  source: HistorySource;
  // 一句白話，不含換行。
  text: string;
  raw: HistoryRaw;
  // 第幾輪。只有 run 來源有。
  run?: number;
}

export interface HistoryFailure {
  source: HistorySource;
  reason: string;
}

export interface HistoryResponse {
  // 新到舊。
  entries: HistoryEntry[];
  failed: HistoryFailure[];
}
