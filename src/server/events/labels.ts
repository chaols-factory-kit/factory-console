import type { EventResult } from "../../shared/model.ts";
import type { EventContext } from "./context.ts";

// 標籤名稱是工廠基礎設施，照 CLAUDE.md 那兩張表。
export const STATUS_LABELS: readonly string[] = [
  "fac-triage",
  "fac-ready",
  "fac-needs-spec",
  "fac-needs-info",
  "fac-needs-decision",
  "fac-wont-do",
  "fac-in-pr",
  "fac-review-clean",
  "fac-review-flagged",
  "fac-evidence",
];

export const KIND_LABELS: readonly string[] = ["fac-kind-bug", "fac-kind-feature", "fac-kind-copy", "fac-kind-chore"];

export const STALE = "畫面上的狀態已經舊了，請重新整理";
export const HALF_DONE = "任務現在帶兩個狀態標籤，派工會停下來";
// 合併與退回送出前看到 PR 已經在合併佇列裡就回這個，什麼都不送。
export const IN_QUEUE: EventResult = { ok: false, error: "這個 PR 已經在合併佇列裡", in_queue: true };

// GitHub 的狀態碼與原文，不改寫。
export function failure(e: unknown): EventResult {
  const status = typeof e === "object" && e !== null ? (e as { status?: unknown }).status : undefined;
  const error = e instanceof Error ? e.message : String(e);
  return { ok: false, ...(typeof status === "number" ? { status } : {}), error };
}

export interface SwapArgs {
  issue: number;
  // 畫面看到的、屬於這一族的標籤
  seen: string[];
  add: string;
  // 畫面上沒有這一族的標籤時才可以是 null
  remove: string | null;
}

// 先貼新、再撕舊。第一步失敗什麼都沒變；第二步失敗任務同時帶兩個標籤。
export async function swapLabel(ctx: EventContext, family: readonly string[], args: SwapArgs): Promise<EventResult> {
  const { issue, seen, add, remove } = args;
  if (!family.includes(add)) return { ok: false, error: `不認得的標籤：${add}` };
  if (remove !== null && !family.includes(remove)) return { ok: false, error: `不認得的標籤：${remove}` };
  if (remove === null ? seen.length !== 0 : !seen.includes(remove)) return { ok: false, error: STALE };

  try {
    const data = (await ctx.request("GET /repos/{owner}/{repo}/issues/{issue_number}", { issue_number: issue }))
      .data as { labels?: (string | { name?: string })[] };
    const now = (data.labels ?? [])
      .map((l) => (typeof l === "string" ? l : String(l.name)))
      .filter((l) => family.includes(l));
    if ([...now].sort().join("\n") !== [...seen].sort().join("\n")) return { ok: false, error: STALE };
  } catch (e) {
    return failure(e);
  }

  try {
    await ctx.request("POST /repos/{owner}/{repo}/issues/{issue_number}/labels", {
      issue_number: issue,
      labels: [add],
    });
  } catch (e) {
    return failure(e);
  }
  if (remove === null) return { ok: true };

  try {
    await ctx.request("DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}", {
      issue_number: issue,
      name: remove,
    });
  } catch (e) {
    const f = failure(e) as Extract<EventResult, { ok: false }>;
    return { ...f, error: `${HALF_DONE}。${f.error}` };
  }
  return { ok: true };
}
