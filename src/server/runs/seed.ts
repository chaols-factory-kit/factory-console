import { join } from "node:path";
import type { Station } from "../../shared/model.ts";
import { RUN_LOG_MAX_BYTES, RUNS_LIST_MAX, type RunEntry, type RunLogResult, type RunsResult } from "../../shared/run-log.ts";
import { readJsonCached } from "../local/fs-cache.ts";
import { isSeedSwitched } from "../poll/overlay.ts";
import { defaultReadTail, processLog, type ReadTail } from "./run-logs.ts";

// 預覽用。source 為 seed 時讀 seed/run-logs/，不碰真的 .factory/runs/。
// index.json：以任務編號為鍵，值是輪的清單，最舊在前，n 由位置補。
// 每一項：{ file: "<stem>", station, started_at, result, log: "saved|none|unreadable" }。

const STATIONS = new Set<string>(["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"]);
const STEM_RE =/^\d{8}-\d{6}-fac-[a-z0-9-]+-\d+$/;
const UNREADABLE: RunsResult = { status: "unreadable", reason: "初始資料讀不到" };

export interface SeedRun {
  file: string;
  entry: Omit<RunEntry, "n">;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// 解不開回 undefined。
function parseRun(raw: unknown): SeedRun | undefined {
  if (!isObj(raw)) return undefined;
  if (typeof raw.file !== "string" || !STEM_RE.test(raw.file)) return undefined;
  if (typeof raw.station !== "string" || !STATIONS.has(raw.station)) return undefined;
  if (raw.log !== "saved" && raw.log !== "none" && raw.log !== "unreadable") return undefined;
  const r = raw.result;
  if (r !== null && r !== "success" && r !== "failure" && r !== "other") return undefined;
  const started = typeof raw.started_at === "string" && !Number.isNaN(Date.parse(raw.started_at)) ? raw.started_at : null;
  return {
    file: raw.file,
    entry: { station: raw.station as Station, started_at: started, result: r, log: raw.log },
  };
}

// 這一筆任務的輪，最舊在前。沒有這筆任務的鍵就是沒有輪。壞掉回 null。
export function seedRuns(seedDir: string, task: number): SeedRun[] | null {
  let data: unknown;
  try {
    data = readJsonCached(join(seedDir, "run-logs", "index.json"));
  } catch {
    return null;
  }
  if (!isObj(data)) return null;
  const list = data[String(task)];
  if (list === undefined) return [];
  if (!Array.isArray(list)) return null;
  const out: SeedRun[] = [];
  for (const raw of list) {
    const r = parseRun(raw);
    if (r === undefined) return null;
    // when_switched：這一輪要等 /api/poll 套了「算進行中」才出現（預覽模擬紀錄晚幾秒才寫）。
    if (isObj(raw) && raw.when_switched === true && !isSeedSwitched(task)) continue;
    out.push(r);
  }
  return out;
}

export function listSeedRuns(seedDir: string, task: number): RunsResult {
  const all = seedRuns(seedDir, task);
  if (all === null) return UNREADABLE;
  const first = Math.max(0, all.length - RUNS_LIST_MAX);
  const runs: RunEntry[] = [];
  for (let i = all.length - 1; i >= first; i--) runs.push({ n: i + 1, ...all[i]!.entry });
  return { status: "ok", runs, more: first > 0 };
}

export function readSeedRunLog(
  seedDir: string,
  task: number,
  n: number,
  readTail: ReadTail = defaultReadTail,
): RunLogResult | null {
  const all = seedRuns(seedDir, task);
  if (all === null) return { status: "unreadable", reason: "初始資料讀不到" };
  if (!Number.isSafeInteger(n) || n < 1) return null;
  const run = all[n - 1];
  if (run === undefined) return null;
  if (run.entry.log === "none") return { status: "none" };
  if (run.entry.log === "unreadable") return { status: "unreadable", reason: "沒有讀取權限" };
  let read;
  try {
    read = readTail(join(seedDir, "run-logs", `${run.file}.log`), RUN_LOG_MAX_BYTES);
  } catch {
    return { status: "unreadable", reason: "讀不到這個檔案" };
  }
  return processLog(read.bytes, read.size > read.bytes.length);
}
