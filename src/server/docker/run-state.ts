import type { ContainerLog } from "../../shared/model.ts";
import { type DockerResult, type DockerRun, ID_RE, failedReason, readLog, runErrorReason } from "./docker.ts";

// 只讀。這個檔案問 Docker 的只有三個子指令：ps、inspect、logs。
// 沒有任何函式接受「子指令」當參數。不寫、不刪、不停任何容器。

const TIMEOUT_MS = 5000;
const MAX_BYTES = 8 * 1024 * 1024;
// 容器可能比 .jsonl 檔名上的時間早一點點起來。
const EARLY_SLACK_MS = 60_000;
// 這幾種狀態都算還在。
const ALIVE_STATUS = new Set(["running", "restarting", "paused", "created"]);

export type RunContainer =
  | { status: "found"; id: string; running: boolean }
  | { status: "absent" }
  | { status: "unreadable"; reason: string };

interface InspectRow {
  Id?: unknown;
  Config?: { Labels?: Record<string, unknown> | null } | null;
  State?: { Status?: unknown; StartedAt?: unknown };
}

// 找這一輪的容器。一組 ps 加 inspect，不下 logs。
export async function findRunContainer(
  task: number,
  skill: string,
  startedAt: string | null,
  run: DockerRun,
): Promise<RunContainer> {
  const want = String(task);

  let ps: DockerResult;
  try {
    ps = await run(["ps", "-a", "--no-trunc", "--filter", `label=fac.task=${want}`, "--format", "{{.ID}}"], {
      timeoutMs: TIMEOUT_MS,
      maxBytes: MAX_BYTES,
    });
  } catch (e) {
    return { status: "unreadable", reason: runErrorReason(e) };
  }
  if (ps.code !== 0) return { status: "unreadable", reason: failedReason(ps) };

  // id 只用 Docker 回的值，而且要合格式。
  const ids = [...new Set(ps.stdout.split("\n").map((l) => l.trim()).filter((l) => ID_RE.test(l)))];
  if (ids.length === 0) return { status: "absent" };

  let ins: DockerResult;
  try {
    ins = await run(["inspect", ...ids], { timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES });
  } catch (e) {
    return { status: "unreadable", reason: runErrorReason(e) };
  }
  let rows: unknown;
  try {
    rows = JSON.parse(ins.stdout);
  } catch {
    rows = undefined;
  }
  if (!Array.isArray(rows)) {
    if (ins.code !== 0 && ins.stdout.trim() === "") return { status: "unreadable", reason: failedReason(ins) };
    return { status: "unreadable", reason: "看不懂 Docker 的回應" };
  }

  const parsedStart = startedAt === null ? NaN : Date.parse(startedAt);
  const floor = Number.isNaN(parsedStart) ? null : parsedStart - EARLY_SLACK_MS;
  const wanted = new Set(ids);

  let best: { id: string; ms: number; running: boolean } | null = null;
  for (const r of rows as InspectRow[]) {
    if (typeof r !== "object" || r === null) continue;
    if (typeof r.Id !== "string" || !wanted.has(r.Id)) continue;
    if (r.Config?.Labels?.["fac.task"] !== want) continue;
    if (r.Config?.Labels?.["fac.skill"] !== skill) continue;
    const started = r.State?.StartedAt;
    const ms = typeof started === "string" && !started.startsWith("0001") ? Date.parse(started) : NaN;
    if (Number.isNaN(ms)) continue;
    if (floor !== null && ms < floor) continue;
    if (best === null || ms < best.ms) {
      const status = r.State?.Status;
      best = { id: r.Id, ms, running: typeof status === "string" && ALIVE_STATUS.has(status) };
    }
  }

  return best === null ? { status: "absent" } : { status: "found", id: best.id, running: best.running };
}

// Docker 退路：兩個檔案都空時讀容器 log，最後 200 行。
export function dockerLogOf(id: string, run: DockerRun): Promise<ContainerLog> {
  return readLog(id, run);
}
