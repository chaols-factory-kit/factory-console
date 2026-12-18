import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import type { GetTaskResult, IssueRef, ReadSource } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

const issue: IssueRef = {
  number: 7,
  title: "開著的任務",
  body: "內文",
  state: "open",
  labels: ["fac-ready", "fac-kind-bug", "fac-sev-normal"],
  created_at: "2026-01-01T00:00:00Z",
};

// 計數的假來源：每個介面被叫幾次都記下來。
function make(getTask: () => Promise<GetTaskResult>, counts: Record<string, number> = {}) {
  const base = createSeedSource(join(ROOT, "seed"));
  const tick = <T>(k: string, v: T): T => ((counts[k] = (counts[k] ?? 0) + 1), v);
  const reader = {
    ...base,
    listTasks: async () => tick("listTasks", [issue]),
    getTask: async () => (tick("getTask", 0), getTask()),
    listPulls: async () => tick("listPulls", []),
    listSpecFiles: async () => tick("listSpecFiles", []),
    getTimeline: async () => tick("getTimeline", []),
    getMergeQueue: async () => tick("getMergeQueue", { status: "off" as const }),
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

const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });

describe("GET /api/tasks/:number 的請求預算", () => {
  it("T1：listTasks 0，其他各不超過 1", async () => {
    const counts: Record<string, number> = {};
    const res = await get(make(async () => ({ kind: "found", issue }), counts), "/api/tasks/7");
    expect(res.status).toBe(200);
    const max: Record<string, number> = {
      listTasks: 0,
      getTask: 1,
      listSpecFiles: 1,
      listPulls: 1,
      getTimeline: 1,
      getMergeQueue: 1,
    };
    for (const [k, limit] of Object.entries(max)) expect(counts[k] ?? 0, k).toBeLessThanOrEqual(limit);
    // 該讀的有讀：getTask 一定要叫到，不然上面的「不超過」是空的。
    expect(counts.getTask).toBe(1);
  });

  it("T2：deleted 與 moved 回 404，例外回 502", async () => {
    for (const kind of ["deleted", "moved"] as const) {
      const res = await get(make(async () => ({ kind })), "/api/tasks/7");
      expect(res.status).toBe(404);
    }
    const res = await get(make(() => Promise.reject(new Error("壞了"))), "/api/tasks/7");
    expect(res.status).toBe(502);
  });

  it("T3：清單版與單筆版組出的 Task 逐欄相等", async () => {
    const app = make(async () => ({ kind: "found", issue }));
    const list = (await (await get(app, "/api/tasks")).json()) as { tasks: Task[] };
    const one = (await (await get(app, "/api/tasks/7")).json()) as Task;
    expect(list.tasks.find((t) => t.number === 7)).toEqual(one);
  });
});
