import { readTextCached } from "../local/fs-cache.ts";
import { isReadFailureKind, type ReadFailureKind } from "./read-failure.ts";
import { checkLine, isTimingLine, type RequestLogLine, type TimingLogLine } from "./record.ts";

export interface Summary {
  log: "present" | "missing";
  // 整份日誌略過的行數，不論在不在窗內。
  skipped: number;
  // 窗內（since ≤ t < until）的合格一般行。
  lines: RequestLogLine[];
  // 窗內的用時行。不進 lines，流量與錯誤統計不會多算。
  timings: TimingLogLine[];
}

export interface Window {
  since: number;
  until: number;
}

// 檔案不存在算 missing；其他讀檔錯誤丟出，由命令決定怎麼回。
export function summarize(file: string, w: Window): Summary {
  let text: string;
  try {
    text = readTextCached(file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { log: "missing", skipped: 0, lines: [], timings: [] };
    throw e;
  }
  let skipped = 0;
  const lines: RequestLogLine[] = [];
  const timings: TimingLogLine[] = [];
  for (const raw of text.split("\n")) {
    if (raw === "") continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      skipped += 1;
      continue;
    }
    const line = checkLine(parsed);
    if (!line) {
      skipped += 1;
      continue;
    }
    const t = Date.parse(line.t);
    if (t >= w.since && t < w.until) {
      if (isTimingLine(line)) timings.push(line);
      else lines.push(line);
    }
  }
  return { log: "present", skipped, lines, timings };
}

function bump(into: Record<string, number>, key: string): void {
  into[key] = (into[key] ?? 0) + 1;
}

// 5xx 依 5 分鐘一組分。
const BUCKET_MS = 300000;

export function errorsReport(s: Summary, w: Window) {
  const by_kind: Record<string, number> = {};
  const by_route: Record<string, number> = {};
  const by_status: Record<string, number> = {};
  // 路由自己接住的讀取失敗：路徑樣板、種類、筆數。不算例外。
  const read_failures: Record<string, Partial<Record<ReadFailureKind, number>>> = {};
  let server_errors = 0;
  let exceptions = 0;
  const groups = new Map<number, { count: number; by_route: Record<string, number> }>();
  let first: number | null = null;
  let last: number | null = null;
  for (const l of s.lines) {
    if (l.status >= 500 && l.status <= 599) {
      server_errors += 1;
      bump(by_route, l.path);
      bump(by_status, String(l.status));
      const t = Date.parse(l.t);
      const start = Math.floor(t / BUCKET_MS) * BUCKET_MS;
      let g = groups.get(start);
      if (!g) {
        g = { count: 0, by_route: {} };
        groups.set(start, g);
      }
      g.count += 1;
      bump(g.by_route, l.path);
      if (first === null || t < first) first = t;
      if (last === null || t > last) last = t;
    }
    if (isReadFailureKind(l.kind)) {
      if (l.status >= 500 && l.status <= 599) bump((read_failures[l.path] ??= {}), l.kind);
    } else if (l.kind !== "") {
      exceptions += 1;
      bump(by_kind, l.kind);
    }
  }
  return {
    source: "errors" as const,
    since: new Date(w.since).toISOString(),
    until: new Date(w.until).toISOString(),
    log: s.log,
    server_errors,
    exceptions,
    by_kind,
    by_route,
    by_status,
    read_failures,
    by_time: [...groups.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([start, g]) => ({ start: new Date(start).toISOString(), count: g.count, by_route: g.by_route })),
    first_5xx_at: first === null ? null : new Date(first).toISOString(),
    last_5xx_at: last === null ? null : new Date(last).toISOString(),
    skipped_lines: s.skipped,
  };
}

export interface Latency {
  median_ms: number;
  max_ms: number;
  count: number;
}

// 偶數筆取中間兩筆的平均，四捨五入成整數。一筆都沒有回 null。
function latencyOf(values: number[]): Latency | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  const median = sorted.length % 2 === 1 ? sorted[half]! : Math.round((sorted[half - 1]! + sorted[half]!) / 2);
  return { median_ms: median, max_ms: sorted[sorted.length - 1]!, count: sorted.length };
}

export function trafficReport(s: Summary, w: Window) {
  const by_route: Record<string, number> = {};
  // 只收帶 ms 的行。沒有的路徑不會出現在 latency_by_route。
  const ms_by_route = new Map<string, number[]>();
  for (const l of s.lines) {
    bump(by_route, l.path);
    if (l.ms === undefined) continue;
    const list = ms_by_route.get(l.path);
    if (list) list.push(l.ms);
    else ms_by_route.set(l.path, [l.ms]);
  }
  const latency_by_route: Record<string, Latency> = {};
  for (const [path, values] of ms_by_route) latency_by_route[path] = latencyOf(values)!;
  return {
    source: "traffic" as const,
    since: new Date(w.since).toISOString(),
    until: new Date(w.until).toISOString(),
    log: s.log,
    skipped_lines: s.skipped,
    by_route,
    latency_by_route,
    // /api/load 的舊用時：排隊加組裝。跟 latency_by_route 的整個請求分開列。
    load_timing: latencyOf(s.timings.map((t) => t.queue_ms + t.assemble_ms)),
  };
}
