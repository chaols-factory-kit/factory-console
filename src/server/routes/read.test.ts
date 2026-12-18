import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createCachedSource } from "../source/cached.ts";
import { createSeedSource } from "../source/seed.ts";
import type { GetTaskResult, IssueRef, PullInfo, PullMemo, ReadSource } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

const closed: IssueRef = {
  number: 1,
  title: "關著的任務",
  body: "",
  state: "closed",
  labels: [],
  created_at: "2026-01-01T00:00:00Z",
  closed_at: "2026-01-05T08:30:00Z",
};
const open: IssueRef = { ...closed, number: 2, title: "開著的任務", state: "open" };
delete open.closed_at;

function make() {
  const reader = {
    ...createSeedSource(join(ROOT, "seed")),
    listTasks: async () => [closed, open],
    listPulls: async () => [],
    listSpecFiles: async () => [],
    getTimeline: async () => [],
  } as ReadSource;
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}

const STOP = "派工：autopilot 沒有合併這一筆，等你。\n\n理由：要你看差異圖\n";

function makeStopped(counts?: Record<string, number>) {
  const tick = (k: string) => (counts ? (counts[k] = (counts[k] ?? 0) + 1) : 0);
  const a: IssueRef = { ...open, number: 10, labels: ["fac-evidence"] };
  const b: IssueRef = { ...open, number: 11, labels: ["fac-evidence"] };
  const c: IssueRef = { ...closed, number: 12, labels: ["fac-evidence"] };
  const labeled = { type: "labeled", label: "fac-evidence", at: "2026-12-01T10:00:00Z", actor: "seed-owner" } as const;
  const reader = {
    ...createSeedSource(join(ROOT, "seed")),
    listTasks: async () => (tick("listTasks"), [a, b, c]),
    listPulls: async () => (tick("listPulls"), []),
    listSpecFiles: async () => (tick("listSpecFiles"), []),
    getTimeline: async (n: number) => {
      tick("getTimeline");
      const stop = (actor: string) => ({ type: "commented", body: STOP, at: "2026-12-01T11:00:00Z", actor }) as const;
      if (n === 10) return [labeled, stop("seed-owner")];
      if (n === 11) return [labeled, stop("someone-else")];
      return [labeled, stop("seed-owner")];
    },
  } as ReadSource;
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}

describe("GET /api/tasks 的 dispatch_stopped", () => {
  it("停手留言晚於標籤：帶 at 與理由", async () => {
    const res = await makeStopped().request("/api/tasks", { headers: { Host: HOST } });
    const { tasks } = (await res.json()) as { tasks: Task[] };
    expect(tasks.find((t) => t.number === 10)?.dispatch_stopped).toEqual({ at: "2026-12-01T11:00:00Z", reason: "要你看差異圖" });
  });

  it("沒有停手留言（作者不對）的任務沒有這個欄位", async () => {
    const res = await makeStopped().request("/api/tasks", { headers: { Host: HOST } });
    const { tasks } = (await res.json()) as { tasks: Task[] };
    expect("dispatch_stopped" in (tasks.find((t) => t.number === 11) as Task)).toBe(false);
    expect("dispatch_stopped" in (tasks.find((t) => t.number === 2 || t.number === 1) ?? {})).toBe(false);
  });

  it("已關掉的任務不填", async () => {
    const res = await makeStopped().request("/api/tasks", { headers: { Host: HOST } });
    const { tasks } = (await res.json()) as { tasks: Task[] };
    expect("dispatch_stopped" in (tasks.find((t) => t.number === 12) as Task)).toBe(false);
  });

  it("請求預算：三筆任務，來源各讀一次、時間線每筆一次，沒有多的", async () => {
    const counts: Record<string, number> = {};
    await makeStopped(counts).request("/api/tasks", { headers: { Host: HOST } });
    expect(counts).toEqual({ listTasks: 1, listPulls: 1, listSpecFiles: 1, getTimeline: 3 });
  });
});

function makeDetail(result: () => Promise<GetTaskResult>, counts: Record<string, number> = {}) {
  const tick = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
  const reader = {
    ...createSeedSource(join(ROOT, "seed")),
    listTasks: async () => (tick("listTasks"), [open]),
    getTask: async () => (tick("getTask"), result()),
    listPulls: async () => [],
    listSpecFiles: async () => [],
    getTimeline: async () => [],
  } as ReadSource;
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}

describe("GET /api/tasks/:number 的讀法", () => {
  it("找到：listTasks 0 次、getTask 1 次", async () => {
    const counts: Record<string, number> = {};
    const res = await makeDetail(async () => ({ kind: "found", issue: open }), counts).request("/api/tasks/2", { headers: { Host: HOST } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Task).number).toBe(2);
    expect(counts).toEqual({ getTask: 1 });
  });

  it("deleted 與 moved 回 404", async () => {
    for (const kind of ["deleted", "moved"] as const) {
      const res = await makeDetail(async () => ({ kind })).request("/api/tasks/2", { headers: { Host: HOST } });
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("找不到");
    }
  });

  it("例外回 502", async () => {
    const res = await makeDetail(async () => Promise.reject(new Error("壞了"))).request("/api/tasks/2", { headers: { Host: HOST } });
    expect(res.status).toBe(502);
  });
});

// 過快取層的假來源：PR 細節與時間軸各自計數，細節可以加固定延遲。
function makeCached(opts: { pulls: PullInfo[]; tasks: IssueRef[]; delay?: number }) {
  const calls: Record<string, number> = {};
  const hit = (k: string) => (calls[k] = (calls[k] ?? 0) + 1);
  const inner = {
    ...createSeedSource(join(ROOT, "seed")),
    listTasks: async () => opts.tasks,
    getTask: async (n: number): Promise<GetTaskResult> => {
      const issue = opts.tasks.find((t) => t.number === n);
      return issue ? { kind: "found", issue } : { kind: "deleted" };
    },
    listPulls: async () => [],
    listPullsLight: async (memo: PullMemo) =>
      Promise.all(
        opts.pulls.map((p) =>
          memo.pull(p.number, p.updated_at, p.state, async () => {
            hit(`pullDetail${p.number}`);
            if (opts.delay) await new Promise((r) => setTimeout(r, opts.delay));
            return p;
          }),
        ),
      ),
    listSpecFiles: async () => [],
    getTimeline: async () => (hit("getTimeline"), []),
    getMergeQueue: async () => ({ status: "off" as const }),
  } as ReadSource;
  const reader = createCachedSource(inner, () => 0);
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
  return { app, calls };
}

const pullOf = (number: number, state: PullInfo["state"], updated_at: string): PullInfo => ({
  number,
  title: "",
  body: "",
  branch: "b",
  state,
  head_sha: "s",
  ci: "none",
  reviews: [],
  comments: [],
  updated_at,
});

describe("GET /api/tasks/:number 暖的時候的讀法", () => {
  const detail = (app: ReturnType<typeof createApp>) => app.request("/api/tasks/2", { headers: { Host: HOST } });

  it("T7：已合併 PR 的 updated_at 沒變，第二次不重讀細節；開著的 PR 每次讀", async () => {
    const { app, calls } = makeCached({
      tasks: [open],
      pulls: [pullOf(7, "merged", "u1"), pullOf(8, "open", "x")],
    });
    expect((await detail(app)).status).toBe(200);
    expect((await detail(app)).status).toBe(200);
    expect(calls.pullDetail7).toBe(1);
    expect(calls.pullDetail8).toBe(2);
  });

  it("T7：開著任務的時間軸每次都讀", async () => {
    const { app, calls } = makeCached({ tasks: [open], pulls: [] });
    await detail(app);
    await detail(app);
    expect(calls.getTimeline).toBe(2);
  });

  it("T8：兩個開著的 PR 的細節同時讀，總時間小於兩個延遲", async () => {
    const D = 200;
    const { app, calls } = makeCached({ tasks: [open], pulls: [pullOf(7, "open", "a"), pullOf(8, "open", "b")], delay: D });
    const t0 = performance.now();
    expect((await detail(app)).status).toBe(200);
    const elapsed = performance.now() - t0;
    expect(calls.pullDetail7).toBe(1);
    expect(calls.pullDetail8).toBe(1);
    expect(elapsed).toBeGreaterThanOrEqual(D - 20);
    expect(elapsed).toBeLessThan(2 * D);
  });
});

describe("GET /api/tasks 的 closed_at", () => {
  it("關閉的任務帶 closed_at，等於來源給的", async () => {
    const res = await make().request("/api/tasks", { headers: { Host: HOST } });
    const { tasks } = (await res.json()) as { tasks: Task[] };
    expect(tasks.find((t) => t.number === 1)?.closed_at).toBe("2026-01-05T08:30:00Z");
  });

  it("開著的任務沒有 closed_at 這個欄位", async () => {
    const res = await make().request("/api/tasks", { headers: { Host: HOST } });
    const { tasks } = (await res.json()) as { tasks: Task[] };
    const t = tasks.find((x) => x.number === 2) as Task;
    expect("closed_at" in t).toBe(false);
  });
});
