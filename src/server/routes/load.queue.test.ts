// 佇列改在進去之後讀。見 specs/load-queue-late/design.md B。
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { LoadEvent, Task } from "../../shared/model.ts";
import type { QueueState } from "../../shared/queue.ts";
import { loadDispatchTable } from "../line/table.ts";
import type { RoundRead, TraceIndex } from "../local/traces.ts";
import { LOAD_TIMING_PATH, type MonitorLogLine } from "../monitor-log/record.ts";
import type { MonitorLogWriter } from "../monitor-log/writer.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, PullInfo, ReadSource, SpecFile } from "../source/types.ts";
import { registerLoadRoutes, SEED_QUEUE_SLOW_MAX, seedQueueSlowMs } from "./load.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const table = loadDispatchTable(ROOT);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const issue = (number: number, labels: string[] = []): IssueRef => ({
  number,
  title: `任務 ${number}`,
  body: "",
  state: "open",
  labels,
  created_at: "2026-01-01T00:00:00Z",
});
const pull = (task: number): PullInfo => ({
  number: task + 100,
  title: `PR ${task + 100}`,
  body: "",
  branch: `task/${task}`,
  state: "open",
  head_sha: "a".repeat(40),
  ci: "none",
  reviews: [],
  comments: [],
});
// 任務 2 有一道規格寫好還沒核准，讀到規格檔案才看得出它在等廠主。
const gateSpec: SpecFile = {
  path: "specs/a/spec.json",
  content: JSON.stringify({ issue: 2, approvals: { requirements: { generated: true, approved: false } } }),
  sha: "s",
};
const round: RoundRead = {
  id: "r1",
  started_at: "2026-01-02T00:00:00Z",
  result: "success",
  turns: 3,
  model: "m",
  tokens: 10,
  cost: 0.1,
  blocked: 0,
  duration_ms: 1000,
  tools: [],
};
// 任務 1 停在驗證關卡、PR #101 開著，排在佇列第 1 位。
const inQueue: QueueState = { status: "ok", entries: [{ pull: 101, position: 1, state: "QUEUED" }] };

interface Fake {
  queue?: () => Promise<QueueState>;
  queueDelayMs?: number;
  specDelayMs?: number;
  timelineDelayMs?: number;
  noQueueReader?: boolean;
}

function fakeReader(f: Fake = {}) {
  const calls = { queue: 0 };
  const tasks = [issue(1, ["fac-evidence"]), issue(2, ["fac-needs-spec"])];
  const reader = {
    ...createSeedSource(join(ROOT, "seed")),
    listTasks: async () => tasks,
    listOpenTasks: async () => tasks,
    listPulls: async () => [pull(1)],
    listSpecFiles: async () => {
      if (f.specDelayMs) await sleep(f.specDelayMs);
      return [gateSpec];
    },
    getTimeline: async () => {
      if (f.timelineDelayMs) await sleep(f.timelineDelayMs);
      return [];
    },
    getRelations: async () => ({ sub_issues: [], blocked_by: [], mentioned_by: [] }),
    getMergeQueue: async () => {
      calls.queue += 1;
      if (f.queueDelayMs) await sleep(f.queueDelayMs);
      return f.queue ? f.queue() : inQueue;
    },
    getQueueTrail: async () => ({ status: "ok", events: [], enqueued: 0, removed: 0 }),
    // 這裡驗的是載入順序與位次，不帶初始資料的檢查用時。
    getMergeCheckDurations: async () => [],
  } as unknown as ReadSource;
  if (f.noQueueReader) delete (reader as { getMergeQueue?: unknown }).getMergeQueue;
  return { reader, calls };
}

function make(
  reader: ReadSource,
  opts: { source?: "seed" | "github"; monitorLog?: MonitorLogWriter; traces?: () => TraceIndex } = {},
): Hono {
  const app = new Hono();
  const source = opts.source ?? "seed";
  registerLoadRoutes(app, {
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: opts.traces ?? (() => ({ get: () => [round] })) },
    consoleInfo: () => ({ repo: "a/b", has_credential: false, source, now: "2026-02-01T00:00:00Z", started_at: "2026-02-01T00:00:00Z" }),
    source,
    ...(opts.monitorLog ? { monitorLog: opts.monitorLog } : {}),
  });
  return app;
}

async function events(app: Hono, query = ""): Promise<LoadEvent[]> {
  const text = await (await app.request(`/api/load${query}`)).text();
  return text.split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as LoadEvent);
}

// 讀到第一個符合的事件就停，串流不必關。
async function until(app: Hono, hit: (e: LoadEvent) => boolean, query = ""): Promise<LoadEvent[]> {
  const res = await app.request(`/api/load${query}`);
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  const seen: LoadEvent[] = [];
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return seen;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const l of lines) {
      const e = JSON.parse(l) as LoadEvent;
      seen.push(e);
      if (hit(e)) {
        await reader.cancel();
        return seen;
      }
    }
  }
}

const at = (evs: LoadEvent[], type: string, key?: string): number =>
  evs.findIndex((e) => e.type === type && (key === undefined || ("key" in e && e.key === key)));
const readyTasks = (evs: LoadEvent[]): Task[] => {
  const r = evs.find((e) => e.type === "ready");
  if (r?.type !== "ready") throw new Error("沒有 ready");
  return r.tasks;
};
// 畫面最後拿到的那一份清單。
const lastTasks = (evs: LoadEvent[]): Task[] => {
  const all = evs.flatMap((e) => (e.type === "ready" || e.type === "tasks" ? [e.tasks] : []));
  const last = all.at(-1);
  if (!last) throw new Error("沒有任務清單");
  return last;
};
const task = (tasks: Task[], n: number): Task => {
  const t = tasks.find((x) => x.number === n);
  if (!t) throw new Error(`沒有任務 ${n}`);
  return t;
};

describe("GET /api/load：ready 不等合併佇列", () => {
  it("佇列卡住不回，ready 照樣送出，停在驗證關卡的那一筆帶 pending", async () => {
    const { reader } = fakeReader({ queue: () => new Promise<never>(() => {}) });
    const evs = await until(make(reader), (e) => e.type === "ready");
    expect(at(evs, "ready")).toBeGreaterThan(-1);
    expect(task(readyTasks(evs), 1).queue_check).toEqual({ status: "pending" });
    expect(task(readyTasks(evs), 1).pulls[0]?.queue).toBeUndefined();
    expect(task(readyTasks(evs), 2).queue_check).toBeUndefined();
  });

  it("佇列後回：先送 tasks，再送 queue 的 done", async () => {
    const evs = await events(make(fakeReader({ queueDelayMs: 60 }).reader));
    const ready = at(evs, "ready");
    const later = evs.map((e, i) => (e.type === "tasks" && i > ready ? i : -1)).filter((i) => i >= 0);
    expect(later).toHaveLength(1);
    expect(at(evs, "run", "queue")).toBeLessThan(ready);
    expect(at(evs, "done", "queue")).toBe(later[0]! + 1);
    expect(evs).toContainEqual({ type: "done", key: "queue", total: 1 });
    expect(task(lastTasks(evs), 1).queue_check).toBeUndefined();
    expect(task(lastTasks(evs), 1).pulls[0]?.queue).toEqual({ position: 1, state: "QUEUED" });
  });

  it("佇列先回：ready 就帶結果，只送 queue 的 done，不多送 tasks", async () => {
    const evs = await events(make(fakeReader({ timelineDelayMs: 60 }).reader));
    expect(at(evs, "done", "queue")).toBeLessThan(at(evs, "ready"));
    expect(task(readyTasks(evs), 1).queue_check).toBeUndefined();
    expect(task(readyTasks(evs), 1).pulls[0]?.queue).toEqual({ position: 1, state: "QUEUED" });
    expect(at(evs, "tasks")).toBe(-1);
  });

  it("queue 的 run 在任務與 PR 讀完之後", async () => {
    const evs = await events(make(fakeReader().reader));
    expect(at(evs, "run", "queue")).toBeGreaterThan(at(evs, "done", "tasks"));
    expect(at(evs, "run", "queue")).toBeGreaterThan(at(evs, "done", "pulls"));
  });

  // 佇列比 ready 先後、比規格快慢，最後一份清單都同時帶三樣。
  it.each([
    ["佇列比 ready 早、比規格快", { queueDelayMs: 0, timelineDelayMs: 40, specDelayMs: 100 }],
    ["佇列比 ready 早、比規格慢", { queueDelayMs: 30, timelineDelayMs: 100, specDelayMs: 0 }],
    ["佇列比 ready 晚、比規格快", { queueDelayMs: 40, timelineDelayMs: 0, specDelayMs: 100 }],
    ["佇列比 ready 晚、比規格慢", { queueDelayMs: 100, timelineDelayMs: 0, specDelayMs: 40 }],
  ])("%s：最後一份清單帶規格、動作紀錄、佇列，佇列只讀 1 次", async (_name, delays) => {
    const { reader, calls } = fakeReader(delays);
    const evs = await events(make(reader));
    const tasks = lastTasks(evs);
    expect(task(tasks, 2).line.waiting).toContain("核准或退回 requirements");
    expect(task(tasks, 1).line.stations.some((s) => s.trace !== null)).toBe(true);
    expect(task(tasks, 1).pulls[0]?.queue).toEqual({ position: 1, state: "QUEUED" });
    expect(task(tasks, 1).queue_check).toBeUndefined();
    expect(evs.some((e) => e.type === "fail")).toBe(false);
    expect(calls.queue, "一次 /api/load 讀合併佇列剛好 1 次").toBe(1);
  });

  it("done 的數量：沒有合併佇列是 0，任務不帶 queue_check", async () => {
    const evs = await events(make(fakeReader({ queue: async () => ({ status: "off" }), queueDelayMs: 40 }).reader));
    expect(evs).toContainEqual({ type: "done", key: "queue", total: 0 });
    expect(task(lastTasks(evs), 1).queue_check).toBeUndefined();
  });

  it("讀取來源沒有讀佇列的能力：ready 不帶 pending，queue 那一行照樣結束", async () => {
    const evs = await events(make(fakeReader({ noQueueReader: true }).reader));
    expect(evs).toContainEqual({ type: "done", key: "queue", total: 0 });
    expect(task(readyTasks(evs), 1).queue_check).toBeUndefined();
  });

  it("佇列讀失敗仍進得去：queue 的 fail 帶原因，任務帶 unreadable，沒有別的 fail", async () => {
    const queue = async (): Promise<QueueState> => {
      throw new Error("佇列讀不了");
    };
    for (const delays of [{ queueDelayMs: 40 }, { timelineDelayMs: 40 }]) {
      const evs = await events(make(fakeReader({ queue, ...delays }).reader));
      expect(at(evs, "ready")).toBeGreaterThan(-1);
      expect(evs.filter((e) => e.type === "fail")).toEqual([{ type: "fail", key: "queue", reason: "佇列讀不了" }]);
      expect(task(lastTasks(evs), 1).queue_check).toEqual({ status: "unreadable", reason: "佇列讀不了" });
    }
  });

  it("佇列讀完後再組任務丟例外：tasks 的 fail，queue 那一行照樣結束", async () => {
    let armed = false;
    const queue = async (): Promise<QueueState> => {
      armed = true;
      return inQueue;
    };
    const traces = (): TraceIndex => ({
      get: () => {
        if (armed) throw new Error("組不起來");
        return [];
      },
    });
    const evs = await events(make(fakeReader({ queue, queueDelayMs: 40 }).reader, { traces }));
    expect(evs).toContainEqual({ type: "fail", key: "tasks", reason: "組不起來" });
    expect(at(evs, "done", "queue")).toBeGreaterThan(at(evs, "fail", "tasks"));
  });
});

describe("GET /api/load：用時行（佇列在後面）", () => {
  it("佇列比 ready 慢：等佇列讀完才寫一行，只有時間、固定路徑、狀態碼與兩個毫秒數", async () => {
    const lines: MonitorLogLine[] = [];
    const writer = { write: (l: MonitorLogLine) => void lines.push(l) } as MonitorLogWriter;
    await events(make(fakeReader({ queueDelayMs: 80 }).reader, { monitorLog: writer }));
    expect(lines).toHaveLength(1);
    const row = lines[0] as unknown as Record<string, unknown>;
    expect(Object.keys(row).sort()).toEqual(["assemble_ms", "kind", "path", "queue_ms", "status", "t"]);
    expect(row.path).toBe(LOAD_TIMING_PATH);
    expect(row.queue_ms as number).toBeGreaterThanOrEqual(70);
  });
});

describe("GET /api/load：seed-queue-slow（預覽情境：合併佇列還沒讀到）", () => {
  it("seed 模式：只放慢合併佇列，ready 先到", async () => {
    const evs = await events(make(fakeReader().reader), "?seed-queue-slow=150");
    expect(at(evs, "done", "queue")).toBeGreaterThan(at(evs, "ready"));
    expect(at(evs, "done", "timeline")).toBeLessThan(at(evs, "ready"));
    expect(task(readyTasks(evs), 1).queue_check).toEqual({ status: "pending" });
  });

  it("GitHub 模式帶了沒有作用", async () => {
    const started = Date.now();
    await events(make(fakeReader().reader, { source: "github" }), "?seed-queue-slow=60000");
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("超過 60000 收成 60000，不是整數當沒有", () => {
    expect(SEED_QUEUE_SLOW_MAX).toBe(60_000);
    expect(seedQueueSlowMs("999999")).toBe(60_000);
    expect(seedQueueSlowMs("30000")).toBe(30_000);
    expect(seedQueueSlowMs("-1")).toBe(0);
    expect(seedQueueSlowMs("1.5")).toBe(0);
    expect(seedQueueSlowMs(undefined)).toBe(0);
  });
});
