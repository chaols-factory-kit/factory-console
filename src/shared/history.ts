// 完整歷史：七種來源合成的一份清單。server 與前端共用。不存任何資料。

export const HISTORY_SOURCES = ["status", "pr", "ci", "run", "decision", "spec", "ship"] as const;
export type HistorySource = (typeof HISTORY_SOURCES)[number];

// 出處。github 指到 GitHub 那一筆；local 指到 .factory/runs/ 底下的檔與行號；none 是讀不到出處，畫面不畫連結。
export type HistoryRef =
  | { kind: "github"; href: string }
  | { kind: "local"; file: string; lines: number[] }
  | { kind: "none" };

// 組成一行的一筆原始紀錄。at 帶秒。
export interface HistoryPart {
  at: string;
  text: string;
  ref: HistoryRef;
  // 留言全文：Markdown 原文，已去掉站名註記。跟那一行的句子一樣就不帶。
  body?: string;
}

// 一行：同一起因的原始紀錄併成一行。
export interface HistoryEntry {
  // ISO 字串，排序用。取該組第一筆的時間。
  at: string;
  source: HistorySource;
  // 第一眼那一句，取該組第一筆的白話，不含換行。
  text: string;
  // 有留言的排最前面：那一行的出處取第一筆。
  parts: HistoryPart[];
  // 第幾輪。只有 run 來源有。
  run?: number;
  // 平常不列。
  extra?: true;
  // 篩這些來源也列得到。
  also?: HistorySource[];
  // 是你的回答：廠主自己做的決定。
  answered?: true;
}

export interface HistoryFailure {
  source: HistorySource;
  reason: string;
}

export interface HistoryResponse {
  // 新到舊。
  entries: HistoryEntry[];
  failed: HistoryFailure[];
  // .factory/runs/ 的絕對路徑。本機紀錄的複製指令用。server 沒有這個目錄就缺值。
  runsDir?: string;
}
