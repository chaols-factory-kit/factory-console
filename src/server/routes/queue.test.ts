import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { QueueTrail } from "../../shared/queue.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, PullInfo, ReadSource } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4874;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

const issue: IssueRef = {
  number: 20,
  title: "有 PR 的任務",
  body: "",
  state: "open",
  labels: ["fac-evidence"],
  created_at: "2026-12-01T00:00:00Z",
};
const pull = (number: number, state: "open" | "closed"): PullInfo =>
  ({ number, title: "t", state, head_sha: "abc", branch: `task/${issue.number}`, body: "", comments: [], ci: "pending" }) as unknown as PullInfo;

const OK: QueueTrail = {
  status: "ok",
  events: [{ at: "2026-12-14T02:02:00Z", kind: "removed", reason: "FAILED_CHECKS", ci_url: "https://ci/1" }],
  enqueued: 1,
  removed: 1,
};

function make(opts: { pulls: PullInfo[]; trail: QueueTrail | Error; source?: "seed" | "github"; asked?: number[]; labels?: string[] }) {
  const reader = {
    ...createSeedSource(join(ROOT, "seed")),
    listTasks: async () => [opts.labels ? { ...issue, labels: opts.labels } : issue],
    getTask: async () => ({ kind: "found" as const, issue: opts.labels ? { ...issue, labels: opts.labels } : issue }),
    listPulls: async () => opts.pulls,
    listSpecFiles: async () => [],
    getTimeline: async () => [],
    getQueueTrail: async (n: number) => {
      opts.asked?.push(n);
      if (opts.trail instanceof Error) throw opts.trail;
      return opts.trail;
    },
  } as ReadSource;
  return createApp({
    port: PORT,
    repo: "a/b",
    source: opts.source ?? "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}

const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });

describe("GET /api/tasks/:n/queue", () => {
  it("ok：回經過，而且只問 GitHub 一次那個開著的 PR", async () => {
    const asked: number[] = [];
    const app = make({ pulls: [pull(5, "closed"), pull(6, "open")], trail: OK, asked });
    const res = await get(app, "/api/tasks/20/queue");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(OK);
    expect(asked).toEqual([6]);
  });

  it("unreadable：照回，不是 502 也不是空陣列", async () => {
    const trail: QueueTrail = { status: "unreadable", reason: "GraphQL 回 403" };
    const res = await get(make({ pulls: [pull(6, "open")], trail }), "/api/tasks/20/queue");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(trail);
  });

  it("來源丟錯：回 unreadable 與原因", async () => {
    const res = await get(make({ pulls: [pull(6, "open")], trail: new Error("斷線") }), "/api/tasks/20/queue");
    expect(await res.json()).toEqual({ status: "unreadable", reason: "斷線" });
  });

  it("沒有 PR：從沒進過，不問 GitHub", async () => {
    const asked: number[] = [];
    const res = await get(make({ pulls: [], trail: OK, asked }), "/api/tasks/20/queue");
    expect(await res.json()).toEqual({ status: "ok", events: [], enqueued: 0, removed: 0 });
    expect(asked).toEqual([]);
  });

  it("只有關著的 PR：讀最近的那一個", async () => {
    const asked: number[] = [];
    await get(make({ pulls: [pull(5, "closed"), pull(7, "closed")], trail: OK, asked }), "/api/tasks/20/queue");
    expect(asked).toEqual([7]);
  });

  it("seed-fail=queue 只有 seed 模式才算", async () => {
    const seed = await get(make({ pulls: [pull(6, "open")], trail: OK }), "/api/tasks/20/queue?seed-fail=queue");
    expect(((await seed.json()) as QueueTrail).status).toBe("unreadable");
    const gh = await get(make({ pulls: [pull(6, "open")], trail: OK, source: "github" }), "/api/tasks/20/queue?seed-fail=queue");
    expect(((await gh.json()) as QueueTrail).status).toBe("ok");
  });

  // #1314：停在驗證關卡、PR 開著、沒排在佇列裡的任務，清單要讀經過才判得出「被踢」。其他任務不讀。
  it("輪詢用的 /api/tasks 不讀經過（任務不在驗證關卡）", async () => {
    const asked: number[] = [];
    const app = make({ pulls: [pull(6, "open")], trail: OK, asked, labels: ["fac-in-pr"] });
    await get(app, "/api/tasks");
    await get(app, "/api/tasks/20");
    expect(asked).toEqual([]);
  });

  it("輪詢用的 /api/tasks 只為驗證關卡的任務讀經過，每一次請求一次", async () => {
    const asked: number[] = [];
    const app = make({ pulls: [pull(6, "open")], trail: OK, asked });
    await get(app, "/api/tasks");
    await get(app, "/api/tasks/20");
    expect(asked).toEqual([6, 6]);
  });

  it("編號不合法 400；任務不存在 404；不快取", async () => {
    const app = make({ pulls: [], trail: OK });
    expect((await get(app, "/api/tasks/abc/queue")).status).toBe(400);
    expect((await get(app, "/api/tasks/99/queue")).status).toBe(404);
    expect((await get(app, "/api/tasks/20/queue")).headers.get("Cache-Control")).toBe("no-store");
  });
});
