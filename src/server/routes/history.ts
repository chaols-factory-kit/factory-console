import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Hono } from "hono";
import type { CiCache } from "../history/cache.ts";
import type { DeployStatus } from "../history/specs.ts";
import type { HistoryResponse } from "../../shared/history.ts";
import { listable } from "../../shared/outer-loop.ts";
import type { QueueTrail } from "../../shared/queue.ts";
import type { RunsResult } from "../../shared/run-log.ts";
import type { Source } from "../config.ts";
import { buildHistory, type HistoryInput, type Part } from "../history/build.ts";
import { matchPulls } from "../line/pull.ts";
import { readQueueInput } from "../line/queue.ts";
import { listRuns } from "../runs/run-logs.ts";
import { listSeedRuns } from "../runs/seed.ts";
import type { ReadSource } from "../source/types.ts";
import { lineFor, queueReader, toTask, type LineContext } from "./read.ts";

export interface HistoryRouteOptions {
  reader: ReadSource | undefined;
  line: LineContext | undefined;
  source: Source;
  seedDir?: string;
  // .factory/runs/ 與 .factory/traces/。沒給就當沒有存檔。
  dirs?: { runsDir: string; traceDir: string };
  // 跑完的 CI 的快取。與失敗 log 路由共用同一份，只存記憶體。
  ciCache: CiCache;
}

const reasonOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

async function part<T>(read: () => Promise<T> | T): Promise<Part<T>> {
  try {
    return { ok: true, value: await read() };
  } catch (e) {
    return { ok: false, reason: reasonOf(e) };
  }
}

// 只有 GET。不送任何 GitHub 事件，不呼叫任何寫入。每個來源各自成敗。
export function registerHistoryRoutes(app: Hono, opts: HistoryRouteOptions): void {
  app.get("/api/tasks/:number/history", async (c) => {
    const raw = c.req.param("number");
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) return c.text("任務編號不合法", 400);
    const { reader, line } = opts;
    if (!reader || !line) return c.text("找不到", 404);
    const number = Number(raw);
    c.header("Cache-Control", "no-store");

    let found: Awaited<ReturnType<ReadSource["getTask"]>>;
    try {
      found = await reader.getTask(number);
    } catch (e) {
      // 任務本身讀不到：沒有東西可以合成 task 那一組，run 照讀。
      return c.json(await compose(opts, number, { ok: false, reason: reasonOf(e) }, { ok: true, value: [] }));
    }
    if (found.kind !== "found") return c.text("找不到", 404);
    const issue = found.issue;

    let pullsForQueue: number[] = [];
    const core: HistoryInput["core"] = await part(async () => {
      const [pulls, specs] = await Promise.all([reader.listPulls(), reader.listSpecFiles()]);
      const queue = await readQueueInput(queueReader(reader, opts.source, c.req.query("seed-fail")), [issue], pulls);
      const timeline = await reader.getTimeline(number);
      const task = toTask(issue, timeline, pulls, specs, lineFor(line, opts.source, c.req.query("seed-fail")), line.traces(), queue);
      const matched = matchPulls(number, pulls);
      pullsForQueue = matched.map((p) => p.number);
      return { task, timeline, pulls: matched };
    });
    // 不在等廠主的外迴圈任務不進歷史：跟清單上的其他地方一致。
    if (core.ok && !listable(core.value.task)) return c.text("找不到", 404);
    const queues = await part(() =>
      Promise.all(
        pullsForQueue.map(async (pull) => ({ pull, trail: await reader.getQueueTrail(pull).catch((e: unknown): QueueTrail => ({ status: "unreadable", reason: reasonOf(e) })) })),
      ),
    );
    // CI 與 commit：每個 PR 各一次清單請求。跑完的 CI 的 job 讀快取。核心那一組讀不到就沒有 PR 可查，也就沒有這兩個來源的請求。
    const matched = core.ok ? core.value.pulls : [];
    const ci = reader.listCiRuns
      ? await part(() => Promise.all(matched.map(async (p) => ({ pull: p.number, runs: await opts.ciCache.runsFor(reader, p.branch) }))))
      : undefined;
    const commits = reader.listPullCommits
      ? await part(() => Promise.all(matched.map(async (p) => ({ pull: p.number, commits: await reader.listPullCommits!(p.number) }))))
      : undefined;
    return c.json(await compose(opts, number, core, queues, { ...(ci ? { ci } : {}), ...(commits ? { commits } : {}) }));
  });
}

async function readDeploy(runsDir: string): Promise<DeployStatus | null> {
  let text: string;
  try {
    text = await readFile(join(runsDir, "..", "deploy", "status.json"), "utf8");
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") return null;
    throw new Error("上線狀態檔讀不了");
  }
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error("上線狀態檔格式不對");
  }
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o.commit !== "string" || typeof o.at !== "string" || typeof o.result !== "string") throw new Error("上線狀態檔格式不對");
  const issues = Array.isArray(o.issues) ? o.issues.filter((n): n is number => typeof n === "number") : undefined;
  return { commit: o.commit, at: o.at, result: o.result, ...(issues ? { issues } : {}) };
}

async function compose(
  opts: HistoryRouteOptions,
  number: number,
  core: HistoryInput["core"],
  queues: HistoryInput["queues"],
  extra: Pick<HistoryInput, "ci" | "commits"> = {},
): Promise<HistoryResponse> {
  const runs = await part<RunsResult>(() =>
    opts.source === "seed"
      ? listSeedRuns(opts.seedDir ?? "", number)
      : opts.dirs
        ? listRuns(opts.dirs.runsDir, opts.dirs.traceDir, number)
        : { status: "ok", runs: [], more: false },
  );
  const deploy = opts.source === "github" && opts.dirs ? await part(() => readDeploy(opts.dirs!.runsDir)) : undefined;
  const built = buildHistory({
    core,
    queues,
    runs,
    ...extra,
    ...(deploy ? { deploy } : {}),
    number,
    ...(opts.line?.repo !== undefined ? { repo: opts.line.repo } : {}),
    account: opts.line?.account ?? null,
    table: opts.line!.table,
  });
  return opts.source === "github" && opts.dirs ? { ...built, runsDir: resolve(opts.dirs.runsDir) } : built;
}
