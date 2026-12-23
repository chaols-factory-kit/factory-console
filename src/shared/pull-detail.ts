// 實作站的 PR 細節：說明全文、改的檔案、最新一則要求修改的 review。前後端同一份型別。
import { createHash } from "node:crypto";

export interface PullFile {
  path: string;
  additions: number;
  deletions: number;
  // GitHub 檔案頁每個檔案的錨點：路徑的 SHA-256 十六進位。
  anchor: string;
}

export interface ChangeRequest {
  // 可以是空字串：被要求修改但沒寫內文。
  body: string;
  at: string;
}

export interface PullDetail {
  number: number;
  status: "ok";
  body: string;
  files: PullFile[];
  change_request: ChangeRequest | null;
  // PR 留言裡標題是「這一輪改了什麼」的那幾則，由舊到新。只有 body 與 at，沒有留言者。舊資料缺這一欄，前端當空陣列。
  round_notes: RoundNote[];
}

export interface RoundNote {
  body: string;
  at: string;
}

// 第一行（跳過站名註記那一行）是 # 開頭、標題字是「這一輪改了什麼」。
export function isRoundNote(body: string): boolean {
  const first = body.split("\n").find((l) => l.trim() !== "" && !/^<!--.*-->$/.test(l.trim()));
  return first !== undefined && /^#+\s*這一輪改了什麼\s*$/.test(first.trim());
}

export type PullDetailErrorKind = "auth" | "not_found" | "rate_limit" | "network" | "other";

export interface PullDetailError {
  number: number;
  status: "unreadable";
  kind: PullDetailErrorKind;
  reason: string;
}

export type PullDetailResult = PullDetail | PullDetailError;

export interface PullDetailResponse {
  // 編號新到舊。
  pulls: PullDetailResult[];
}

export function pullFileAnchor(path: string): string {
  return createHash("sha256").update(path).digest("hex");
}

// 依 GitHub 回的 HTTP 狀態分類。沒有狀態碼（連不上、逾時）是 network。
export function classifyPullError(e: unknown): PullDetailErrorKind {
  const err = e as { status?: unknown; response?: { headers?: Record<string, unknown> } } | null;
  const status = typeof err?.status === "number" ? err.status : undefined;
  if (status === undefined) return "network";
  if (status === 429) return "rate_limit";
  if (status === 403) return String(err?.response?.headers?.["x-ratelimit-remaining"] ?? "") === "0" ? "rate_limit" : "auth";
  if (status === 401) return "auth";
  if (status === 404) return "not_found";
  return "other";
}
