import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import type { QueueEvent, QueueState, QueueTrail } from "../../shared/queue.ts";
import { ROUND_MS } from "../../shared/queue.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, PullInfo, ReadSource } from "../source/types.ts";
import { NO_HANDLING_CTX, taskHandling } from "../../shared/handling.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

const base: IssueRef = {
  number: 20,
  title: "在驗證關卡",
  body: "",
  state: "open",
  labels: ["fac-evidence"],
  created_at: "2026-01-01T00:00:00Z",
};

function pull(number: number, branch: string, state: PullInfo["state"] = "open"): PullInfo {
  return { number, title: "", body: "", branch, state, head_sha: "abc1234", ci: "success", reviews: [], comments: [] };
}

const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();

function make(opts: {
  queue: QueueState;
  pulls: PullInfo[];
  trail?: QueueTrail;
  counts?: Record<string, number>;
}) {
  const tick = (k: string) => {
    if (opts.counts) opts.counts[k] = (opts.counts[k] ?? 0) + 1;
  };
  const reader = {
    ...createSeedSource(join(ROOT, "seed")),
    listTasks: async () => [base],
    getTask: async () => ({ kind: "found" as const, issue: base }),
    listPulls: async () => opts.pulls,
    listSpecFiles: async () => [],
    getTimeline: async () => [{ type: "labeled", label: "fac-evidence", at: "2026-12-01T10:00:00Z", actor: "x" }],
    getMergeQueue: async () => (tick("getMergeQueue"), opts.queue),
    getQueueTrail: async () => (tick("getQueueTrail"), opts.trail ?? { status: "ok", events: [], enqueued: 0, removed: 0 }),
    // 這裡驗的是位次與待決定，不帶初始資料的檢查用時。
    getMergeCheckDurations: async () => [],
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

async function taskOf(app: ReturnType<typeof make>, url = "/api/tasks"): Promise<Task> {
  const res = await app.request(url, { headers: { Host: HOST } });
  const { tasks } = (await res.json()) as { tasks: Task[] };
  return tasks.find((t) => t.number === 20) as Task;
}

const okQueue: QueueState = { status: "ok", entries: [{ pull: 200, position: 2, state: "QUEUED" }] };
const mine = pull(200, "task/20");

function removed(msAgo: number): QueueEvent[] {
  return [
    { at: ago(msAgo + 60_000), kind: "enqueued", reason: null, ci_url: null },
    { at: ago(msAgo), kind: "removed", reason: "failed_checks", ci_url: null },
  ];
}

describe("GET /api/tasks 帶佇列狀態", () => {
  it("排在佇列、PR 開著：pulls[].queue.position 有值", async () => {
    const t = await taskOf(make({ queue: okQueue, pulls: [mine] }));
    expect(t.pulls[0]?.queue).toEqual({ position: 2, state: "QUEUED" });
  });

  it("佇列沒開或讀不到：queue 缺", async () => {
    for (const queue of [{ status: "off" }, { status: "unreadable", reason: "掛了" }] as QueueState[]) {
      const t = await taskOf(make({ queue, pulls: [mine] }));
      expect(t.pulls[0] && "queue" in t.pulls[0]).toBe(false);
    }
  });

  it("PR 已合併或關閉：不帶 queue", async () => {
    for (const state of ["merged", "closed"] as const) {
      const t = await taskOf(make({ queue: okQueue, pulls: [pull(200, "task/20", state)] }));
      expect(t.pulls[0] && "queue" in t.pulls[0]).toBe(false);
    }
  });

  it("單筆路由也帶", async () => {
    const res = await make({ queue: okQueue, pulls: [mine] }).request("/api/tasks/20", { headers: { Host: HOST } });
    const t = (await res.json()) as Task;
    expect(t.pulls[0]?.queue?.position).toBe(2);
  });
});

describe("預覽的初始資料：佇列資料", () => {
  it("#108 的 PR 帶 enqueued_at 與 typical 6 到 9 分鐘", async () => {
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source: "seed",
      hasCredential: () => false,
      webRoot: "/nonexistent",
      reader: createSeedSource(join(ROOT, "seed")),
      line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
    });
    const res = await app.request("/api/tasks/108", { headers: { Host: HOST } });
    const t = (await res.json()) as Task;
    expect(t.pulls.find((p) => p.number === 202)?.queue).toEqual({
      position: 1,
      state: "QUEUED",
      enqueued_at: "2026-12-04T11:55:00Z",
      typical: { min: 6, max: 9 },
    });
  });
});

describe("排在佇列裡不算待決定", () => {
  it("等廠主的項目是空的，place 不是 waiting（待決定卡、頁、標題、通知都吃它）", async () => {
    const t = await taskOf(make({ queue: okQueue, pulls: [mine] }));
    expect(t.line.waiting).toEqual([]);
    expect(t.line.waiting_items).toEqual([]);
    expect(t.place?.state).not.toBe("waiting");
  });

  it("不在佇列裡的同一筆任務照舊：等廠主", async () => {
    const t = await taskOf(make({ queue: { status: "ok", entries: [] }, pulls: [mine] }));
    expect(t.line.waiting.length).toBeGreaterThan(0);
    expect(t.place?.state).toBe("waiting");
  });

  it("讀不到佇列：照原本的判斷，不新增項目", async () => {
    const t = await taskOf(make({ queue: { status: "unreadable", reason: "x" }, pulls: [mine] }));
    expect(t.line.waiting_items?.map((i) => i.text)).toEqual(["看證據，然後合併或退回"]);
  });
});

describe("被移出沒人接手算親自決定", () => {
  const ok: QueueState = { status: "ok", entries: [] };

  it("移出超過一輪、PR 還開著：加一條 hold 的項目，taskHandling 回 owner", async () => {
    const t = await taskOf(
      make({ queue: ok, pulls: [mine], trail: { status: "ok", events: removed(ROUND_MS + 60_000), enqueued: 1, removed: 1 } }),
    );
    const item = t.line.waiting_items?.find((i) => i.hold === true);
    expect(item?.text).toBe("合併佇列把它移出來了，沒有人接手");
    expect(taskHandling(t, NO_HANDLING_CTX)).toBe("owner");
  });

  it("一輪內：照原本的分類，沒有新項目", async () => {
    const t = await taskOf(
      make({ queue: ok, pulls: [mine], trail: { status: "ok", events: removed(ROUND_MS - 60_000), enqueued: 1, removed: 1 } }),
    );
    expect(t.line.waiting_items?.some((i) => i.hold === true)).toBe(false);
  });

  it("PR 已關：不算", async () => {
    const t = await taskOf(
      make({
        queue: ok,
        pulls: [pull(200, "task/20", "closed")],
        trail: { status: "ok", events: removed(ROUND_MS + 60_000), enqueued: 1, removed: 1 },
      }),
    );
    expect(t.line.waiting_items?.some((i) => i.hold === true)).toBe(false);
  });

  it("經過讀不到：不猜它被踢過", async () => {
    const t = await taskOf(make({ queue: ok, pulls: [mine], trail: { status: "unreadable", reason: "x" } }));
    expect(t.line.waiting_items?.some((i) => i.hold === true)).toBe(false);
  });
});

describe("請求預算", () => {
  it("一次 /api/tasks：佇列清單恰好一次；在佇列裡的不讀經過", async () => {
    const counts: Record<string, number> = {};
    await taskOf(make({ queue: okQueue, pulls: [mine], counts }));
    expect(counts).toEqual({ getMergeQueue: 1 });
  });

  it("不在佇列的驗證關卡任務：經過讀一次", async () => {
    const counts: Record<string, number> = {};
    await taskOf(make({ queue: { status: "ok", entries: [] }, pulls: [mine], counts }));
    expect(counts).toEqual({ getMergeQueue: 1, getQueueTrail: 1 });
  });
});

// PR 清單比合併佇列先讀。兩次讀之間合併完成：清單還寫開著、佇列裡已經沒有它。
describe("合併那一刻不閃回看證據", () => {
  const ok: QueueState = { status: "ok", entries: [] };
  const MERGED_AT = "2026-12-14T02:00:00Z";
  const merged: QueueTrail = { status: "ok", events: [], enqueued: 1, removed: 0, merged_at: MERGED_AT };

  it("經過寫已合併：任務是等上線，沒有「看證據」", async () => {
    for (const url of ["/api/tasks", "/api/tasks/20"]) {
      const app = make({ queue: ok, pulls: [mine], trail: merged });
      const res = await app.request(url, { headers: { Host: HOST } });
      const body = (await res.json()) as Task & { tasks?: Task[] };
      const t = body.tasks ? (body.tasks.find((x) => x.number === 20) as Task) : body;
      expect(t.place?.ship).toBe("waiting");
      expect(t.place?.box).toBe("上線");
      expect(t.place?.since).toBe(MERGED_AT);
      expect(t.pulls[0]?.state).toBe("merged");
      expect(t.line.waiting).toEqual([]);
      expect(t.line.waiting_items).toEqual([]);
    }
  });

  it("經過讀失敗：跟今天一樣", async () => {
    const t = await taskOf(make({ queue: ok, pulls: [mine], trail: { status: "unreadable", reason: "x" } }));
    expect(t.place?.ship).toBeUndefined();
    expect(t.pulls[0]?.state).toBe("open");
    expect(t.line.waiting_items?.map((i) => i.text)).toEqual(["看證據，然後合併或退回"]);
  });

  it("佇列讀不到或沒開：不讀經過，跟今天一樣", async () => {
    for (const queue of [{ status: "unreadable", reason: "x" }, { status: "off" }] as QueueState[]) {
      const counts: Record<string, number> = {};
      const t = await taskOf(make({ queue, pulls: [mine], trail: merged, counts }));
      expect(counts).toEqual({ getMergeQueue: 1 });
      expect(t.place?.ship).toBeUndefined();
      expect(t.line.waiting_items?.map((i) => i.text)).toEqual(["看證據，然後合併或退回"]);
    }
  });

  it("請求預算：一次組任務，經過照舊只讀一次", async () => {
    const counts: Record<string, number> = {};
    await taskOf(make({ queue: ok, pulls: [mine], trail: merged, counts }));
    expect(counts).toEqual({ getMergeQueue: 1, getQueueTrail: 1 });
  });
});

describe("?seed-fail=queue", () => {
  it("seed 模式：讀不到佇列，卡片不帶 queue", async () => {
    const t = await taskOf(make({ queue: okQueue, pulls: [mine] }), "/api/tasks?seed-fail=queue");
    expect(t.pulls[0] && "queue" in t.pulls[0]).toBe(false);
  });
});
