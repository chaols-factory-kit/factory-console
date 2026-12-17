import type { Station, StationView, TraceRound } from "./model.ts";
import type { RunEntry } from "./run-log.ts";

// 右欄的一列：輪的清單（RunEntry）加上 task.line.stations[].trace 裡配得上的那一輪。
// 合併在前端做，不發請求。

// RunEntry.started_at 是檔名（秒），TraceRound.started_at 是 span 的開始時間。差超過這麼多毫秒不配。
export const MATCH_WINDOW_MS = 120_000;

export interface RunRow {
  n: number;
  station: Station;
  started_at: string | null;
  result: "success" | "failure" | "other" | null;
  log: "saved" | "none" | "unreadable";
  duration_ms: number | null;
  tokens: number | null;
  tokens_high: boolean;
  duration_high: boolean;
  repeated_failure: boolean;
}

function ms(iso: string | null): number | null {
  if (iso === null) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

// 同一站內一對一配：差在窗口內、取最近、一個 TraceRound 只配一次。回傳 RunEntry 的 n 對配到的 TraceRound。
function matchStation(runs: RunEntry[], rounds: TraceRound[]): Map<number, TraceRound> {
  const pairs: { n: number; ri: number; diff: number }[] = [];
  for (const run of runs) {
    const rt = ms(run.started_at);
    if (rt === null) continue;
    rounds.forEach((round, ri) => {
      const t = ms(round.started_at);
      if (t === null) return;
      const diff = Math.abs(rt - t);
      if (diff <= MATCH_WINDOW_MS) pairs.push({ n: run.n, ri, diff });
    });
  }
  // 最近的先配；同樣近就讓較舊的輪先配，結果才固定。
  pairs.sort((a, b) => a.diff - b.diff || a.n - b.n || a.ri - b.ri);
  const out = new Map<number, TraceRound>();
  const usedRounds = new Set<number>();
  for (const p of pairs) {
    if (out.has(p.n) || usedRounds.has(p.ri)) continue;
    out.set(p.n, rounds[p.ri] as TraceRound);
    usedRounds.add(p.ri);
  }
  return out;
}

// 新的在上。正在跑的那一輪（result 是 null、而且是最新的一輪）固定排最上面。
export function runRows(runs: RunEntry[], stations: StationView[]): RunRow[] {
  const matched = new Map<number, TraceRound>();
  const repeated = new Set<Station>();
  const stationKeys = new Set(runs.map((r) => r.station));
  for (const key of stationKeys) {
    const trace = stations.find((s) => s.station === key)?.trace ?? null;
    if (trace === null) continue;
    if (trace.repeated_failure) repeated.add(key);
    const here = runs.filter((r) => r.station === key);
    for (const [n, round] of matchStation(here, trace.rounds)) matched.set(n, round);
  }

  const rows = runs.map<RunRow>((r) => {
    const round = matched.get(r.n) ?? null;
    return {
      n: r.n,
      station: r.station,
      started_at: r.started_at,
      result: r.result,
      log: r.log,
      duration_ms: round?.duration_ms ?? null,
      tokens: round?.tokens ?? null,
      tokens_high: round?.tokens_high ?? false,
      duration_high: round?.duration_high ?? false,
      repeated_failure: r.result === "failure" && repeated.has(r.station),
    };
  });
  // 正在跑的那一輪就是 n 最大的那一輪，所以 n 大的在上，它自然在最上面。
  rows.sort((a, b) => b.n - a.n);
  return rows;
}
