import type { WhereRange, WhereResponse } from "../../../shared/model.ts";
import { pageSeedParams, withParams } from "../../load/pageSeed.ts";

export const WHERE_RANGES: readonly WhereRange[] = ["24h", "7d", "all"];

// 預覽情境開關：網址的 seed-where 只放行這些值，其餘丟掉。做法照 usage/api.ts。
export const SEED_WHERE_VALUES = ["empty", "no-monitor", "fail", "extreme", "slow"] as const;

export function whereUrl(search: string, range: WhereRange): string {
  const r: WhereRange = WHERE_RANGES.includes(range) ? range : "7d";
  const base = `/api/usage/where?range=${r}`;
  const raw = new URLSearchParams(search).get("seed-where");
  if (raw === null) return base;
  const ok = raw.split(",").filter((v) => (SEED_WHERE_VALUES as readonly string[]).includes(v));
  return ok.length === 0 ? base : `${base}&seed-where=${ok.join(",")}`;
}

// 第一次讀走串流。range 與 seed-where 與原路由一樣放行，另帶 seed-page-*。
export function whereLoadUrl(search: string, range: WhereRange): string {
  const orig = whereUrl(search, range);
  return withParams(orig.replace("/api/usage/where?", "/api/usage/where/load?"), pageSeedParams(search));
}

function isWhere(x: unknown): x is WhereResponse {
  if (typeof x !== "object" || x === null) return false;
  const w = x as Record<string, unknown>;
  return (
    typeof w.ok === "boolean" &&
    typeof w.total === "object" &&
    w.total !== null &&
    Array.isArray(w.stations) &&
    Array.isArray(w.tasks) &&
    Array.isArray(w.heavy) &&
    typeof w.monitor === "object" &&
    w.monitor !== null
  );
}

// 讀不到、讀不懂一律回 null。呼叫的人決定保留上一次的結果。
export async function fetchWhere(
  range: WhereRange,
  opts: { fetch?: typeof fetch; search?: string; signal?: AbortSignal } = {},
): Promise<WhereResponse | null> {
  const doFetch = opts.fetch ?? fetch;
  const search = opts.search ?? globalThis.location?.search ?? "";
  try {
    const res = await doFetch(whereUrl(search, range), opts.signal ? { signal: opts.signal } : undefined);
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isWhere(body) ? body : null;
  } catch {
    return null;
  }
}
