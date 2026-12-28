import { basename, join } from "node:path";
import type { LogLine } from "../../shared/model.ts";
import type { RunAlive, RunRecordResult } from "../../shared/run-record.ts";
import { listDirCached, readJsonCached } from "../local/fs-cache.ts";
import { composeRun, type ComposeLimits, type FoundRound } from "./run-record.ts";
import { defaultReadTail, type ReadTail } from "./run-logs.ts";
import { seedRuns } from "./seed.ts";

// 預覽用。source 為 seed 時讀 seed/run-records/，不碰 .factory/runs/，也不呼叫 Docker。
// 檔名沿用 seed/run-logs/index.json 的鍵：<stem>.jsonl、<stem>.log。
// docker.json：以 <stem> 為鍵，值是 { alive, lines }，是事先寫好的「還在不在」與 Docker 退路的行。

const ALIVE = new Set<string>(["running", "gone", "unknown"]);

interface DockerEntry {
  alive: RunAlive;
  lines: LogLine[];
  // 預覽專用：寫了就把這一輪當成讀不到，理由是這串字。
  unreadable: string | null;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function dockerEntryOf(dir: string, stem: string): DockerEntry {
  let doc: unknown;
  try {
    doc = readJsonCached(join(dir, "docker.json"));
  } catch {
    return { alive: "gone", lines: [], unreadable: null };
  }
  const e = isObj(doc) ? doc[stem] : undefined;
  if (!isObj(e)) return { alive: "gone", lines: [], unreadable: null };
  const alive = typeof e.alive === "string" && ALIVE.has(e.alive) ? (e.alive as RunAlive) : "gone";
  const lines: LogLine[] = [];
  if (Array.isArray(e.lines)) {
    for (const l of e.lines) {
      if (isObj(l) && typeof l.text === "string") lines.push({ at: typeof l.at === "string" ? l.at : null, text: l.text });
    }
  }
  return { alive, lines, unreadable: typeof e.unreadable === "string" ? e.unreadable : null };
}

// 沒有這一輪回 null（路由回 404）。
export function readSeedRunRecord(
  seedDir: string,
  task: number,
  n: number,
  readTail: ReadTail = defaultReadTail,
): RunRecordResult | null {
  const all = seedRuns(seedDir, task);
  if (all === null) return { status: "unreadable", reason: "初始資料讀不到" };
  if (!Number.isSafeInteger(n) || n < 1) return null;
  const run = all[n - 1];
  if (run === undefined) return null;

  const dir = join(seedDir, "run-records");
  let names: readonly string[] = [];
  try {
    names = listDirCached(dir).names;
  } catch {
    // 目錄不在：這一輪沒有紀錄，下面兩個檔案都讀不到。
  }
  const docker = dockerEntryOf(dir, run.file);
  if (docker.unreadable !== null) return { status: "unreadable", reason: docker.unreadable };
  return composeRun(
    dir,
    { stem: run.file, station: run.entry.station },
    names.includes(`${run.file}.log`),
    { alive: docker.alive, dockerLines: docker.lines },
    readTail,
  ).result;
}

// 照檔名找初始資料的一輪。不走 Docker 退路的行。
// index.json 列了而 run-records/ 沒有的檔，當成沒有內容，不算讀失敗。
export function readSeedRound(
  seedDir: string,
  task: number,
  stem: string,
  limits: ComposeLimits,
  readTail: ReadTail = defaultReadTail,
): FoundRound {
  const all = seedRuns(seedDir, task);
  if (all === null) return { status: "unreadable", reason: "初始資料讀不到" };
  const run = all.find((r) => r.file === stem);
  if (run === undefined) return { status: "gone" };

  const dir = join(seedDir, "run-records");
  let names: readonly string[] = [];
  try {
    names = listDirCached(dir).names;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") return { status: "unreadable", reason: "初始資料讀不到" };
  }
  const docker = dockerEntryOf(dir, stem);
  if (docker.unreadable !== null) return { status: "unreadable", reason: docker.unreadable };
  const listed = new Set(names);
  const composed = composeRun(
    dir,
    { stem, station: run.entry.station },
    listed.has(`${stem}.log`),
    { alive: docker.alive, dockerLines: null },
    (path, max) => (listed.has(basename(path)) ? readTail(path, max) : { bytes: Buffer.alloc(0), size: 0 }),
    limits,
  );
  return { status: "found", composed, alive: docker.alive };
}
