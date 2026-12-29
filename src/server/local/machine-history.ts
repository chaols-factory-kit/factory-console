import { machineLabel } from "../../shared/machines.ts";
import type { TimelineHelper, TimelineOutage, TimelineRange } from "../../shared/model.ts";
import { GAP_MS } from "../../shared/timeline.ts";
import type { MachineLogRead, MachineLogRow } from "./machine-log.ts";

// 用量頁的輔機：每一台的線與連不上的時段（specs/machine-history design 第 6 節）。
// 純函式：不讀檔、不看時鐘、不改輸入。機器名稱只拿來對紀錄，不放進回傳值。

const DAY = 24 * 60 * 60_000;
const CELLS = 240;
const MAX_BREAKS = 240;
const MAX_OUTAGES = 300;

const iso = (ms: number): string => new Date(ms).toISOString();

interface Span {
  from: number;
  to: number | null; // ongoing 是 null
  end: TimelineOutage["end"];
}

function outagesOf(rows: MachineLogRow[], nowMs: number): Span[] {
  const spans: Span[] = [];
  let from: number | null = null;
  let prevAt = 0;
  for (const r of rows) {
    if (from !== null && r.at - prevAt > GAP_MS) {
      spans.push({ from, to: prevAt, end: "unasked" });
      from = null;
    }
    if (r.reachable === false) from ??= r.at;
    else if (r.reachable === true && from !== null) {
      spans.push({ from, to: r.at, end: "recovered" });
      from = null;
    }
    prevAt = r.at;
  }
  if (from !== null) {
    if (nowMs - prevAt <= GAP_MS) spans.push({ from, to: null, end: "ongoing" });
    else spans.push({ from, to: prevAt, end: "unasked" });
  }
  return spans;
}

// 沒數字的段：連續幾行沒有這一項的數字。超過 240 段只留最長的。回傳留下來那些行的位置。
function breaksOf(rows: MachineLogRow[], key: "cpu" | "mem"): Set<number> {
  const runs: { start: number; end: number; ms: number }[] = [];
  const near = (i: number): boolean => i > 0 && i < rows.length && rows[i]!.at - rows[i - 1]!.at <= GAP_MS;
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i]![key] !== null) continue;
    const start = i;
    while (near(i + 1) && rows[i + 1]![key] === null) i += 1;
    const until = near(i + 1) ? rows[i + 1]!.at : rows[i]!.at;
    runs.push({ start, end: i, ms: until - rows[start]!.at });
  }
  if (runs.length > MAX_BREAKS) runs.sort((a, b) => b.ms - a.ms);
  const kept = new Set<number>();
  for (const run of runs.slice(0, MAX_BREAKS)) for (let i = run.start; i <= run.end; i += 1) kept.add(i);
  return kept;
}

// 範圍切成 240 格，每格取最高值。有數字與沒數字的行不併成一點，cpu、mem 分開看。
function pointsOf(rows: MachineLogRow[], from: number, to: number): TimelineHelper["points"] {
  const width = (to - from) / CELLS;
  const cpuBreaks = breaksOf(rows, "cpu");
  const memBreaks = breaksOf(rows, "mem");
  const out: TimelineHelper["points"] = [];
  let cur: { cell: string; at: number; cpu: number | null; mem: number | null } | null = null;
  const flush = (): void => {
    if (cur !== null) out.push({ at: iso(cur.at), cpu: cur.cpu, mem: cur.mem });
    cur = null;
  };
  const max = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : Math.max(a, b));
  rows.forEach((r, i) => {
    if (i > 0 && r.at - rows[i - 1]!.at > GAP_MS) {
      flush();
      if (out.length > 0 && out[out.length - 1] !== null) out.push(null);
    }
    const cpuCut = cpuBreaks.has(i);
    const memCut = memBreaks.has(i);
    // 兩項都沒數字、而且兩段都被丟掉：這一行不自己成點。
    if (r.cpu === null && r.mem === null && !cpuCut && !memCut) return;
    const index = width > 0 ? Math.min(CELLS - 1, Math.max(0, Math.floor((r.at - from) / width))) : 0;
    const cell = `${index},${cpuCut},${memCut}`;
    if (cur !== null && cur.cell === cell) {
      cur.cpu = max(cur.cpu, r.cpu);
      cur.mem = max(cur.mem, r.mem);
    } else {
      flush();
      cur = { cell, at: r.at, cpu: r.cpu, mem: r.mem };
    }
  });
  flush();
  return out;
}

export function buildHelpers(
  read: MachineLogRead,
  helpers: { name: string }[], // 登記順序
  opts: { range: TimelineRange; nowMs: number },
): TimelineHelper[] {
  const { range, nowMs } = opts;
  const lower = range === "24h" ? nowMs - DAY : range === "7d" ? nowMs - 7 * DAY : null;

  const byName = new Map<string, MachineLogRow[]>(helpers.map((h) => [h.name, []]));
  if (read.state === "ok") {
    for (const r of read.rows) if (r.at <= nowMs) byName.get(r.name)?.push(r);
  }

  return helpers.map((h, i): TimelineHelper => {
    const rows = byName.get(h.name)!.sort((a, b) => a.at - b.at);
    const shown = lower === null ? rows : rows.filter((r) => r.at >= lower);
    // 時段看整份紀錄：起點早於範圍時，照實寫真的起點。
    const spans = outagesOf(rows, nowMs).filter((s) => lower === null || (s.to ?? nowMs) >= lower);
    return {
      key: `h${i}`,
      label: machineLabel(i, helpers.length),
      log: read.state === "failed" ? "failed" : shown.length === 0 && spans.length === 0 ? "empty" : "ok",
      points: shown.length === 0 ? [] : pointsOf(shown, lower ?? shown[0]!.at, nowMs),
      outages: spans.slice(-MAX_OUTAGES).map((s) => ({ from: iso(s.from), to: s.to === null ? null : iso(s.to), end: s.end })),
      outage_count: spans.length,
    };
  });
}
