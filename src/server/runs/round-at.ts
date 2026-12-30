import type { Station } from "../../shared/model.ts";
import type { RoundAtResult } from "../../shared/run-position.ts";
import type { RunAlive, RunRecord } from "../../shared/run-record.ts";
import { readRunDuration } from "../local/traces.ts";
import type { TypicalStats } from "../local/typical-cache.ts";
import { defaultReadTail, scanRuns, type ReadTail, type RunFile } from "./run-logs.ts";
import { composeRun, startedAtOf, type ComposeLimits, type FoundRound } from "./run-record.ts";

// 只讀。照檔名（<key>-<任務>）找一輪、合成。這個檔案不碰 Docker。

// 只給讀指定的一輪用：要停得到任何一個動作、任何一句話，所以比現有的上限大。
export const ROUND_LIMITS: ComposeLimits = {
  fileBytes: 16 * 1024 * 1024,
  inputChars: 20_000,
  summaryChars: 200_000,
};

// stem 只拿來跟 scanRuns 列出的檔名比對，不拿它拼路徑。
export async function readStoredRound(
  runsDir: string,
  task: number,
  stem: string,
  aliveOf: (runs: RunFile[], index: number) => Promise<RunAlive>,
  readTail: ReadTail = defaultReadTail,
  // 一次要讀很多輪時，呼叫端給自己掃好的那一次，資料夾就不用每一輪重列。
  scan: () => ReturnType<typeof scanRuns> = () => scanRuns(runsDir, task),
): Promise<FoundRound> {
  let scanned: ReturnType<typeof scanRuns>;
  try {
    scanned = scan();
  } catch {
    return { status: "unreadable", reason: "讀不到 .factory/runs/" };
  }
  const index = scanned.runs.findIndex((r) => r.stem === stem);
  if (index < 0) return { status: "gone" };
  const alive = await aliveOf(scanned.runs, index);
  const composed = composeRun(
    runsDir,
    scanned.runs[index]!,
    scanned.logs.has(stem),
    { alive, dockerLines: null },
    readTail,
    ROUND_LIMITS,
  );
  return { status: "found", composed, alive };
}

export interface RoundAtInput {
  station: Station;
  stem: string;
  found: FoundRound;
  // 動作紀錄的目錄與各站平常。沒給就當沒有。
  traceDir: string | null;
  typical: (() => TypicalStats) | null;
}

export function roundAtResult({ station, stem, found, traceDir, typical }: RoundAtInput): RoundAtResult {
  const head = { station, started_at: startedAtOf(stem) };
  if (found.status === "gone") return { ...head, status: "gone" };
  if (found.status === "unreadable") return { ...head, status: "unreadable", reason: found.reason };

  const { composed, alive } = found;
  if (composed.read_error !== null) return { ...head, status: "unreadable", reason: composed.read_error };

  let record: RunRecord;
  if (composed.result.status === "ok") {
    record = composed.result.record;
  } else if (alive === "running") {
    // 剛起的那一輪，兩個檔都還沒有內容。
    record = { ...head, model: null, outcome: null, summary: null, total: null, alive, source: "files", steps: [], docker_lines: null, said: [] };
  } else {
    return { ...head, status: "gone" };
  }

  // 跟算平常同一個量法。沒有那個動作紀錄檔才用執行紀錄自報的總計。
  const traced = traceDir === null ? undefined : readRunDuration(traceDir, stem);
  const stats = typical?.();
  return {
    ...head,
    status: "ok",
    record,
    cut: composed.cut,
    duration_ms: traced === undefined ? (record.total?.duration_ms ?? null) : traced,
    typical: {
      duration_ms: stats?.duration_ms[station] ?? null,
      tokens: stats?.tokens[station] ?? null,
    },
  };
}
