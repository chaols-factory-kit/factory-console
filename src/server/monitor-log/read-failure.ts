// 唯讀路由讀取失敗的種類。只寫固定的六種字，不帶錯誤原文。
// cli.ts 經 summarize.ts 匯入這支，所以 hono 只做型別匯入。
import type { Context } from "hono";

export const READ_FAILURE_KINDS = [
  "GitHub 額度用完",
  "GitHub 伺服器出錯",
  "GitHub 拒絕請求",
  "連不上或逾時",
  "GitHub 回應不完整",
  "其他",
] as const;
export type ReadFailureKind = (typeof READ_FAILURE_KINDS)[number];

export function isReadFailureKind(v: string): v is ReadFailureKind {
  return (READ_FAILURE_KINDS as readonly string[]).includes(v);
}

interface Failure {
  incomplete?: unknown;
  status?: unknown;
  name?: unknown;
  response?: { headers?: Record<string, unknown> } | null;
}

// 只看錯誤物件的屬性，不看錯誤原文。由上往下，第一個符合的算數。
export function classifyReadFailure(e: unknown): ReadFailureKind {
  if (typeof e !== "object" || e === null) return "其他";
  const err = e as Failure;
  if (err.incomplete === true) return "GitHub 回應不完整";
  const status = typeof err.status === "number" ? err.status : undefined;
  const exhausted = String(err.response?.headers?.["x-ratelimit-remaining"] ?? "") === "0";
  if (status === 429 || ((status === 403 || status === undefined) && exhausted)) return "GitHub 額度用完";
  // Octokit 連不上時丟 HttpError，status 是 500 但沒有 response，要排在 5xx 之前。
  if (err.name === "AbortError" || err.name === "TimeoutError" || (err.name === "HttpError" && !err.response)) return "連不上或逾時";
  if (status !== undefined && status >= 500) return "GitHub 伺服器出錯";
  if (status !== undefined && status >= 400) return "GitHub 拒絕請求";
  return "其他";
}

// 路由接住讀取失敗、回 502 之前呼叫。日誌中介層讀它。
export function markReadFailure(c: Context, e: unknown): void {
  c.set("readFailure", classifyReadFailure(e));
}
