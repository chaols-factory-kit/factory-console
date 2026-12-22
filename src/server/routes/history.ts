import type { Hono } from "hono";
import type { HistoryResponse } from "../../shared/history.ts";
import type { QueueTrail } from "../../shared/queue.ts";
import type { RunsResult } from "../../shared/run-log.ts";
import type { Source } from "../config.ts";
import { buildHistory, type HistoryInput, type Part } from "../history/build.ts";
import { matchPulls } from "../line/pull.ts";
import { readQueueInput } from "../line/queue.ts";
import { listRuns } from "../runs/run-logs.ts";
import { listSeedRuns } from "../runs/seed.ts";
import type { ReadSource } from "../source/types.ts";
import { queueReader, toTask, type LineContext } from "./read.ts";

export interface HistoryRouteOptions {
  reader: ReadSource | undefined;
  line: LineContext | undefined;
  source: Source;
  seedDir?: string;
  // .factory/runs/ 與 .factory/traces/。沒給就當沒有存檔。
  dirs?: { runsDir: string; traceDir: string };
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
      const task = toTask(issue, timeline, pulls, specs, line, line.traces(), queue);
      const matched = matchPulls(number, pulls);
      pullsForQueue = matched.map((p) => p.number);
      return { task, timeline, pulls: matched };
    });
    const queues = await part(() =>
      Promise.all(
        pullsForQueue.map(async (pull) => ({ pull, trail: await reader.getQueueTrail(pull).catch((e: unknown): QueueTrail => ({ status: "unreadable", reason: reasonOf(e) })) })),
      ),
    );
    return c.json(await compose(opts, number, core, queues));
  });
}

async function compose(
  opts: HistoryRouteOptions,
  number: number,
  core: HistoryInput["core"],
  queues: HistoryInput["queues"],
): Promise<HistoryResponse> {
  const runs = await part<RunsResult>(() =>
    opts.source === "seed"
      ? listSeedRuns(opts.seedDir ?? "", number)
      : opts.dirs
        ? listRuns(opts.dirs.runsDir, opts.dirs.traceDir, number)
        : { status: "ok", runs: [], more: false },
  );
  return buildHistory({ core, queues, runs, account: opts.line?.account ?? null, table: opts.line!.table });
}
