import type { TimelineRange, TimelineResponse } from "../../../shared/model.ts";

export const TIMELINE_RANGES: readonly TimelineRange[] = ["24h", "7d", "all"];

// 預覽情境開關：網址的 seed-timeline 只放行這些值，其餘丟掉。做法照 where/api.ts。
export const SEED_TIMELINE_VALUES = [
  "empty",
  "single",
  "no-rounds-file",
  "fail-traces",
  "fail-dispatch",
  "fail-changes",
  "few-samples",
  "extreme",
  "slow",
  "helpers",
  "helpers-two",
  "helpers-ongoing",
  "helpers-clean",
  "helpers-many",
  "helpers-no-log",
  "helpers-fail",
] as const;

// compare 是改動的時間戳（毫秒），只放行正整數。
export function timelineUrl(search: string, range: TimelineRange, compare: number | null = null): string {
  const r: TimelineRange = TIMELINE_RANGES.includes(range) ? range : "7d";
  let url = `/api/usage/timeline?range=${r}`;
  if (compare !== null && Number.isInteger(compare) && compare > 0) url += `&compare=${compare}`;
  const raw = new URLSearchParams(search).get("seed-timeline");
  if (raw === null) return url;
  const ok = raw.split(",").filter((v) => (SEED_TIMELINE_VALUES as readonly string[]).includes(v));
  return ok.length === 0 ? url : `${url}&seed-timeline=${ok.join(",")}`;
}

function isTimeline(x: unknown): x is TimelineResponse {
  if (typeof x !== "object" || x === null) return false;
  const t = x as Record<string, unknown>;
  return (
    typeof t.range === "string" &&
    typeof t.now === "string" &&
    typeof t.sources === "object" &&
    t.sources !== null &&
    typeof t.usage === "object" &&
    t.usage !== null &&
    typeof t.workers === "object" &&
    t.workers !== null &&
    typeof t.quota === "object" &&
    t.quota !== null &&
    typeof t.machine === "object" &&
    t.machine !== null &&
    typeof t.limit_hits === "object" &&
    t.limit_hits !== null &&
    typeof t.changes === "object" &&
    t.changes !== null &&
    typeof t.compare === "object" &&
    t.compare !== null
  );
}

export type TimelineFetcher = typeof fetchTimeline;

// 讀不到、讀不懂一律回 null。呼叫的人決定保留上一次的結果。
export async function fetchTimeline(
  range: TimelineRange,
  compare: number | null,
  opts: { fetch?: typeof fetch; search?: string; signal?: AbortSignal } = {},
): Promise<TimelineResponse | null> {
  const doFetch = opts.fetch ?? fetch;
  const search = opts.search ?? globalThis.location?.search ?? "";
  try {
    const res = await doFetch(timelineUrl(search, range, compare), opts.signal ? { signal: opts.signal } : undefined);
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isTimeline(body) ? body : null;
  } catch {
    return null;
  }
}
