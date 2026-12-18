import type { WeeklyResponse } from "../../../shared/model.ts";
import { pageSeedParams, withParams } from "../../load/pageSeed.ts";

// 預覽情境開關：網址的 seed-weekly 只放行這些值，其餘丟掉。做法照 where/api.ts。
export const SEED_WEEKLY_VALUES = ["thin", "quiet", "unclear", "worse", "fail-upgrade", "fail-better", "fail-focus"] as const;

export function weeklyUrl(search: string): string {
  const base = "/api/usage/weekly";
  const raw = new URLSearchParams(search).get("seed-weekly");
  if (raw === null) return base;
  const ok = raw.split(",").filter((v) => (SEED_WEEKLY_VALUES as readonly string[]).includes(v));
  return ok.length === 0 ? base : `${base}?seed-weekly=${ok.join(",")}`;
}

// 第一次讀走串流。seed-weekly 與原路由一樣放行，另帶 seed-page-*。
export function weeklyLoadUrl(search: string): string {
  const raw = new URLSearchParams(search).get("seed-weekly");
  const ok = (raw ?? "").split(",").filter((v) => (SEED_WEEKLY_VALUES as readonly string[]).includes(v));
  return withParams("/api/usage/weekly/load", [...(ok.length === 0 ? [] : [`seed-weekly=${ok.join(",")}`]), ...pageSeedParams(search)]);
}

function isWeekly(x: unknown): x is WeeklyResponse {
  if (typeof x !== "object" || x === null) return false;
  const w = x as Record<string, unknown>;
  const q = (v: unknown): boolean => typeof v === "object" && v !== null && typeof (v as { ok?: unknown }).ok === "boolean";
  return (
    typeof w.week === "object" && w.week !== null && typeof w.prev === "object" && w.prev !== null && q(w.upgrade) && q(w.better) && q(w.focus)
  );
}

// 讀不到、讀不懂一律回 null。呼叫的人決定保留上一次的結果。
export async function fetchWeekly(
  opts: { fetch?: typeof fetch; search?: string; signal?: AbortSignal } = {},
): Promise<WeeklyResponse | null> {
  const doFetch = opts.fetch ?? fetch;
  const search = opts.search ?? globalThis.location?.search ?? "";
  try {
    const res = await doFetch(weeklyUrl(search), opts.signal ? { signal: opts.signal } : undefined);
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isWeekly(body) ? body : null;
  } catch {
    return null;
  }
}
