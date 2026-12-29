import { join } from "node:path";
import type { Hono } from "hono";
import type { Source } from "../config.ts";
import { defaultDockerRun, type DockerRun } from "../docker/docker.ts";
import { dockerLogOf, findRunContainer, type RunContainer } from "../docker/run-state.ts";
import { stationOfSkill } from "../line/table.ts";
import { readJsonCached } from "../local/fs-cache.ts";
import { createTypicalCache, type TypicalStats } from "../local/typical-cache.ts";
import { readStoredRound, ROUND_LIMITS, roundAtResult } from "../runs/round-at.ts";
import { defaultReadTail, scanRuns, type ReadTail, type RunFile } from "../runs/run-logs.ts";
import { readRunRecord, startedAtOf, type FoundRound } from "../runs/run-record.ts";
import { readSeedRound, readSeedRunRecord } from "../runs/run-record-seed.ts";
import { RUN_KEY_RE } from "../../shared/run-position.ts";
import type { RunAlive, RunRecordResult } from "../../shared/run-record.ts";

export interface RunRecordRouteOptions {
  source: Source;
  seedDir?: string;
  // .factory/runs/。由 main.ts 注入；沒給就當沒有存檔。
  dirs?: { runsDir: string; traceDir: string };
  // 測試用：注入讀檔函式來數次數。
  readTail?: ReadTail;
  // 測試用：注入假的 docker。只會下 ps、inspect、logs。
  docker?: DockerRun;
  // 派工記的 dispatch-running.json。在輔機跑的那一輪靠它認。沒給就一律問 Docker。
  runningFile?: string;
  // 各站平常的快取。app.ts 傳站內時間那一份；沒給就自己建一個。
  typical?: { stats(): TypicalStats };
}

const DIGITS = /^\d+$/;
const SKILL_RE = /^\d{8}-\d{6}-(fac-[a-z0-9-]+)-\d+$/;
// key 開頭的「YYYYMMDD-HHMMSS-」，後面整段是 skill 名。
const KEY_TIME_LENGTH = 16;

// 派工記的紀錄說這一筆這一站在輔機跑。主機的 Docker 沒有它的 container。
// 讀不到、壞掉、缺欄位都當成不是，照舊問 Docker。
function onHelper(runningFile: string | undefined, task: number, skill: string): boolean {
  if (runningFile === undefined) return false;
  let data: unknown;
  try {
    data = readJsonCached(runningFile);
  } catch {
    return false;
  }
  const record = (data as Record<string, unknown> | null)?.[String(task)];
  if (typeof record !== "object" || record === null) return false;
  const { skill: running, machine, remote_id } = record as Record<string, unknown>;
  return running === skill && typeof machine === "string" && machine !== "" && typeof remote_id === "string" && remote_id !== "";
}

// 「還在不在跑」。兩支路由共用。found 是問到的容器；沒問 Docker 是 null。
async function runStateOf(
  runs: RunFile[],
  index: number,
  task: number,
  docker: DockerRun,
  runningFile: string | undefined,
): Promise<{ alive: RunAlive; found: RunContainer | null }> {
  const run = runs[index]!;
  // 同一站後面已經有新的一輪：這一輪算做完。
  // 工人容器用 --rm 起，這一輪的已經不在。現在找得到的是新那一輪的，所以不問 Docker。
  if (runs.slice(index + 1).some((r) => r.station === run.station)) return { alive: "gone", found: null };
  const skill = SKILL_RE.exec(run.stem)?.[1] ?? "";
  // 在輔機跑的：連不上時紀錄還在，照樣是正在跑。
  if (onHelper(runningFile, task, skill)) return { alive: "running", found: null };
  const found = await findRunContainer(task, skill, startedAtOf(run.stem), docker);
  const alive: RunAlive = found.status === "unreadable" ? "unknown" : found.status === "found" && found.running ? "running" : "gone";
  return { alive, found };
}

// 同一次請求裡，同一個檔案只開一次：重讀（Docker 退路）時拿記下來的結果。
function memoReadTail(inner: ReadTail): ReadTail {
  const seen = new Map<string, { ok: true; v: ReturnType<ReadTail> } | { ok: false; e: unknown }>();
  return (path, maxBytes) => {
    let hit = seen.get(path);
    if (hit === undefined) {
      try {
        hit = { ok: true, v: inner(path, maxBytes) };
      } catch (e) {
        hit = { ok: false, e };
      }
      seen.set(path, hit);
    }
    if (!hit.ok) throw hit.e;
    return hit.v;
  };
}

// 只有 GET。不依賴 reader，沒有 GitHub 憑證也註冊。不送任何 GitHub 事件。
// query 字串一律忽略。seed 模式不呼叫 Docker。
export function registerRunRecordRoutes(app: Hono, opts: RunRecordRouteOptions): void {
  app.get("/api/tasks/:number/runs/:n/record", async (c) => {
    const rawTask = c.req.param("number");
    const rawN = c.req.param("n");
    if (!DIGITS.test(rawTask) || !DIGITS.test(rawN)) return c.text("編號不合法", 400);
    const task = Number(rawTask);
    const n = Number(rawN);
    if (!Number.isSafeInteger(task) || !Number.isSafeInteger(n) || n < 1) return c.text("編號不合法", 400);

    c.header("Cache-Control", "no-store");
    const readTail = memoReadTail(opts.readTail ?? defaultReadTail);
    let result: RunRecordResult | null;

    if (opts.source === "seed") {
      result = readSeedRunRecord(opts.seedDir ?? "", task, n, readTail);
    } else if (!opts.dirs) {
      result = null;
    } else {
      const runsDir = opts.dirs.runsDir;
      let runs: RunFile[] | null = null;
      try {
        runs = scanRuns(runsDir, task).runs;
      } catch {
        // 讀不到目錄：交給 readRunRecord 回 unreadable。
      }
      if (runs === null) {
        result = readRunRecord(runsDir, task, n, { alive: "unknown", dockerLines: null }, readTail);
      } else if (runs[n - 1] === undefined) {
        result = null;
      } else {
        const docker = opts.docker ?? defaultDockerRun;
        const { alive, found } = await runStateOf(runs, n - 1, task, docker, opts.runningFile);
        result = readRunRecord(runsDir, task, n, { alive, dockerLines: null }, readTail);
        // 兩個檔案都空、而且找得到容器，才多一次 logs。
        if (result?.status === "no-record" && found?.status === "found") {
          const log = await dockerLogOf(found.id, docker);
          if (log.status === "ok") result = readRunRecord(runsDir, task, n, { alive, dockerLines: log.lines }, readTail);
        }
      }
    }

    if (result === null) return c.text("沒有這一輪", 404);
    return c.json(result);
  });

  // 讀指定的一輪：照檔名認，不用第幾輪。seed 模式讀 seed/traces/，不叫 Docker。
  const traceDir = opts.source === "seed" ? join(opts.seedDir ?? "", "traces") : (opts.dirs?.traceDir ?? null);
  const typicalCache = opts.typical ?? (traceDir === null ? null : createTypicalCache(traceDir));

  app.get("/api/tasks/:number/rounds/:key", async (c) => {
    const rawTask = c.req.param("number");
    const key = c.req.param("key");
    const task = Number(rawTask);
    if (!DIGITS.test(rawTask) || !Number.isSafeInteger(task)) return c.text("編號不合法", 400);
    if (!RUN_KEY_RE.test(key)) return c.text("輪的寫法不合法", 400);
    const station = stationOfSkill(key.slice(KEY_TIME_LENGTH));
    if (station === null) return c.text("沒有這一站", 400);

    c.header("Cache-Control", "no-store");
    const stem = `${key}-${task}`;
    const readTail = opts.readTail ?? defaultReadTail;
    let found: FoundRound = { status: "gone" };
    if (opts.source === "seed") {
      found = readSeedRound(opts.seedDir ?? "", task, stem, ROUND_LIMITS, readTail);
    } else if (opts.dirs) {
      const docker = opts.docker ?? defaultDockerRun;
      const aliveOf = async (runs: RunFile[], index: number) => (await runStateOf(runs, index, task, docker, opts.runningFile)).alive;
      found = await readStoredRound(opts.dirs.runsDir, task, stem, aliveOf, readTail);
    }

    const typical = typicalCache === null ? null : () => typicalCache.stats();
    return c.json(roundAtResult({ station, stem, found, traceDir, typical }));
  });
}
