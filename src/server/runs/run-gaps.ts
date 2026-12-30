import type { RunAlive, RunGap, RunGapKind, RunSaid, RunTimes } from "../../shared/run-record.ts";

// 動作之間的空檔、三個總計、還在跑時正在做哪一種（specs/run-log-gaps/design.md）。
// 純函式：只看已經讀進來的事件，不讀檔。回傳只有數字與固定的值，不帶紀錄裡的字。

export const GAP_MIN_MS = 10_000;

export interface RunGapsInput {
  events: readonly Record<string, unknown>[];
  // 每一筆 result 一格：列得出來的是那一次說的話，沒有文字的是 null。
  stops: readonly (RunSaid | null)[];
  // record.said。
  said: readonly RunSaid[];
  alive: RunAlive;
  // .jsonl 只讀了尾端。
  cut: boolean;
}

export interface RunGapsResult {
  gaps: RunGap[];
  times: RunTimes | null;
  idle: RunGapKind | null;
}

type Span = [number, number];

interface Call {
  start: number | null;
  end: number | null;
  returned: boolean;
}

interface Stop {
  at: number | null;
  // 它前面有幾個動作。
  after_calls: number;
  // 到這一次（含）為止列進 said 的筆數。
  said_before: number;
  // 它之後第一個回應開始、第一個動作開始、下一次停下來。
  answered: number | null;
  called: number | null;
  stopped: number | null;
}

// 秒換成毫秒。讀不到是 null。
function ms(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? Math.round(v * 1000) : null;
}

function union(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last !== undefined && from <= last[1]) last[1] = Math.max(last[1], to);
    else if (to > from) out.push([from, to]);
  }
  return out;
}

const length = (spans: Span[]): number => spans.reduce((sum, [from, to]) => sum + (to - from), 0);

// 這一段跟 spans（已經聯集過）重疊多長。
const overlap = (from: number, to: number, spans: Span[]): number =>
  spans.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(to, b) - Math.max(from, a)), 0);

export function runGaps({ events, stops, said, alive, cut }: RunGapsInput): RunGapsResult {
  const calls: Call[] = [];
  const byId = new Map<string, Call>();
  const stopped: Stop[] = [];
  let listed = 0;
  let first: number | null = null;
  let last: number | null = null;
  // 最後一筆 result 之後有沒有事件、有沒有動作。
  let tail = false;
  let tailCall = false;

  for (const ev of events) {
    const t = ms(ev.t);
    if (t !== null) {
      first = first === null ? t : Math.min(first, t);
      last = last === null ? t : Math.max(last, t);
    }
    if (ev.type !== "result") tail = true;
    const prev = stopped[stopped.length - 1];
    if (ev.type === "tool_use") {
      tailCall = true;
      const call: Call = { start: t, end: null, returned: false };
      calls.push(call);
      if (typeof ev.id === "string") byId.set(ev.id, call);
      if (prev !== undefined) prev.called ??= t;
    } else if (ev.type === "tool_result") {
      const call = typeof ev.id === "string" ? byId.get(ev.id) : undefined;
      if (call !== undefined && !call.returned) {
        call.returned = true;
        call.end = t;
      }
    } else if (ev.type === "turn") {
      if (prev !== undefined) prev.answered ??= ms(ev.start);
    } else if (ev.type === "result") {
      if (prev !== undefined) prev.stopped = t;
      if ((stops[stopped.length] ?? null) !== null) listed += 1;
      stopped.push({ at: t, after_calls: calls.length, said_before: Math.min(listed, said.length), answered: null, called: null, stopped: null });
      tail = false;
      tailCall = false;
    }
  }

  const pending = calls.some((c) => !c.returned);
  const idle: RunGapKind | null = alive !== "running" || pending ? null : stopped.length > 0 && !tailCall ? "wait" : "prep";

  // 有一個動作或一次停下來讀不到時間：整輪照原本顯示。
  if (calls.some((c) => c.start === null) || stopped.some((s) => s.at === null)) return { gaps: [], times: null, idle };

  // 所有等背景工作（不論長短），結束取三個裡最早的。還沒結束的不算。
  const waits = stopped.flatMap((s) => {
    const ends = [s.answered, s.called, s.stopped].filter((v): v is number => v !== null);
    if (ends.length === 0) return [];
    const from = s.at!;
    return [{ from, to: Math.max(from, Math.min(...ends)), after_calls: s.after_calls, said_before: s.said_before }];
  });
  const long = waits.filter((w) => w.to - w.from >= GAP_MIN_MS);
  const gaps: RunGap[] = long.map((w) => ({ kind: "wait", duration_ms: w.to - w.from, after_calls: w.after_calls, said_before: w.said_before }));

  const allWaits = union(waits.map((w): Span => [w.from, w.to]));
  let latestEnd: number | null = null;
  calls.forEach((call, i) => {
    const before = calls[i - 1];
    if (before !== undefined) {
      // 前一個沒有結束時間，這一段不算。
      if (before.end !== null && latestEnd !== null && call.start! > latestEnd) {
        const duration = call.start! - latestEnd - overlap(latestEnd, call.start!, allWaits);
        if (duration >= GAP_MIN_MS) {
          gaps.push({ kind: "prep", duration_ms: duration, after_calls: i, said_before: said.filter((s) => s.after_calls <= i).length });
        }
      }
    }
    if (call.end !== null) latestEnd = latestEnd === null ? call.end : Math.max(latestEnd, call.end);
  });
  // 穩定排序：同一個位置，wait 照發生順序在前，prep 在後。
  gaps.sort((a, b) => a.after_calls - b.after_calls);

  const unfinished = calls.some((c) => c.end === null);
  const unsure = alive === "unknown" && (stopped.length === 0 || tail);
  if (alive === "running" || cut || unsure || unfinished || first === null || last === null) return { gaps, times: null, idle };

  const actions = union(calls.map((c): Span => [c.start!, c.end!]));
  const waited = union(long.map((w): Span => [w.from, w.to]));
  const wait_ms = long.length === 0 ? null : length(waited) - waited.reduce((sum, [from, to]) => sum + overlap(from, to, actions), 0);
  const action_ms = length(actions);
  return { gaps, times: { wait_ms, action_ms, prep_ms: Math.max(0, last - first - action_ms - (wait_ms ?? 0)) }, idle };
}
