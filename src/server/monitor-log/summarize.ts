import { readTextCached } from "../local/fs-cache.ts";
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
    if (l.kind !== "") {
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
    by_time: [...groups.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([start, g]) => ({ start: new Date(start).toISOString(), count: g.count, by_route: g.by_route })),
    first_5xx_at: first === null ? null : new Date(first).toISOString(),
    last_5xx_at: last === null ? null : new Date(last).toISOString(),
    skipped_lines: s.skipped,
  };
}

export function trafficReport(s: Summary, w: Window) {
  const by_route: Record<string, number> = {};
  for (const l of s.lines) bump(by_route, l.path);
  return {
    source: "traffic" as const,
    since: new Date(w.since).toISOString(),
    until: new Date(w.until).toISOString(),
    log: s.log,
    skipped_lines: s.skipped,
    by_route,
  };
}
