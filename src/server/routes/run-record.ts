import type { Hono } from "hono";
import type { Source } from "../config.ts";
import { defaultDockerRun, type DockerRun } from "../docker/docker.ts";
import { dockerLogOf, findRunContainer } from "../docker/run-state.ts";
import { defaultReadTail, scanRuns, type ReadTail } from "../runs/run-logs.ts";
import { readRunRecord, startedAtOf } from "../runs/run-record.ts";
import { readSeedRunRecord } from "../runs/run-record-seed.ts";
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
}

const DIGITS = /^\d+$/;
const SKILL_RE = /^\d{8}-\d{6}-(fac-[a-z0-9-]+)-\d+$/;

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
      let stem: string | undefined;
      // 同一站後面已經有新的一輪：這一輪算做完。
      let superseded = false;
      let scanFailed = false;
      try {
        const runs = scanRuns(runsDir, task).runs;
        stem = runs[n - 1]?.stem;
        superseded = runs.slice(n).some((r) => r.station === runs[n - 1]?.station);
      } catch {
        scanFailed = true;
      }
      if (scanFailed) {
        result = readRunRecord(runsDir, task, n, { alive: "unknown", dockerLines: null }, readTail);
      } else if (stem === undefined) {
        result = null;
      } else if (superseded) {
        // 工人容器用 --rm 起，這一輪的已經不在。現在找得到的是新那一輪的，所以不問 Docker。
        result = readRunRecord(runsDir, task, n, { alive: "gone", dockerLines: null }, readTail);
      } else {
        const docker = opts.docker ?? defaultDockerRun;
        const skill = SKILL_RE.exec(stem)?.[1] ?? "";
        const found = await findRunContainer(task, skill, startedAtOf(stem), docker);
        const alive: RunAlive = found.status === "unreadable" ? "unknown" : found.status === "found" && found.running ? "running" : "gone";
        result = readRunRecord(runsDir, task, n, { alive, dockerLines: null }, readTail);
        // 兩個檔案都空、而且找得到容器，才多一次 logs。
        if (result?.status === "no-record" && found.status === "found") {
          const log = await dockerLogOf(found.id, docker);
          if (log.status === "ok") result = readRunRecord(runsDir, task, n, { alive, dockerLines: log.lines }, readTail);
        }
      }
    }

    if (result === null) return c.text("沒有這一輪", 404);
    return c.json(result);
  });
}
