import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PullDetailResponse, PullDetailResult } from "../../shared/pull-detail.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, PullInfo, ReadSource } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4874;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

const issue = (number: number): IssueRef => ({ number, title: "t", body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z" });
const pull = (number: number, task: number): PullInfo => ({
  number, title: "", body: "", branch: `task/${task}`, state: "open", head_sha: "abc1234", ci: "success", reviews: [], comments: [],
});

const ok = (n: number, body: string): PullDetailResult => ({ number: n, status: "ok", body, files: [], change_request: null, round_notes: [] });

function make(opts: {
  pulls: PullInfo[];
  detail?: (n: number) => Promise<PullDetailResult>;
  counts?: number[];
  source?: "seed" | "github";
}) {
  const reader = {
    ...createSeedSource(join(ROOT, "seed")),
    listTasks: async () => [issue(30)],
    listPulls: async () => opts.pulls,
    listSpecFiles: async () => [],
    getPullDetail: async (n: number) => {
      opts.counts?.push(n);
      return opts.detail ? opts.detail(n) : ok(n, `說明 ${n}`);
    },
  } as ReadSource;
  return createApp({
    port: PORT, repo: "a/b", source: opts.source ?? "seed", hasCredential: () => false, webRoot: "/nonexistent", reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}

const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });

afterEach(() => vi.restoreAllMocks());

describe("GET /api/tasks/:number/pull-detail", () => {
  it("不合法編號 400；找不到任務 404", async () => {
    const app = make({ pulls: [] });
    expect((await get(app, "/api/tasks/abc/pull-detail")).status).toBe(400);
    expect((await get(app, "/api/tasks/999/pull-detail")).status).toBe(404);
  });

  it("兩個 PR 新的在上，各讀一次，回應 no-store", async () => {
    const counts: number[] = [];
    const app = make({ pulls: [pull(11, 30), pull(12, 30), pull(99, 31)], counts });
    const res = await get(app, "/api/tasks/30/pull-detail");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as PullDetailResponse;
    expect(body.pulls.map((p) => p.number)).toEqual([12, 11]);
    expect(counts.sort()).toEqual([11, 12]);
  });

  it("一個 PR 失敗，另一個仍是 ok（reader 丟例外也一樣）", async () => {
    const app = make({
      pulls: [pull(11, 30), pull(12, 30)],
      detail: async (n) => {
        if (n === 12) throw Object.assign(new Error("斷了"), { status: 403 });
        return ok(n, "好的");
      },
    });
    const body = (await (await get(app, "/api/tasks/30/pull-detail")).json()) as PullDetailResponse;
    expect(body.pulls[0]).toEqual({ number: 12, status: "unreadable", kind: "auth", reason: "斷了" });
    expect(body.pulls[1]).toMatchObject({ number: 11, status: "ok" });
  });

  it("沒有 PR 回 { pulls: [] }，不讀 reader", async () => {
    const counts: number[] = [];
    const app = make({ pulls: [], counts });
    expect(await (await get(app, "/api/tasks/30/pull-detail")).json()).toEqual({ pulls: [] });
    expect(counts).toEqual([]);
  });

  it("seed-fail=pull-detail：只有 seed 模式才讀，github 模式連看都不看", async () => {
    const pulls = [pull(206, 30), pull(207, 30)];
    const seeded = (await (await get(make({ pulls }), "/api/tasks/30/pull-detail?seed-fail=pull-detail")).json()) as PullDetailResponse;
    expect(seeded.pulls[0]).toMatchObject({ number: 207, status: "unreadable" });
    expect(seeded.pulls[1]).toMatchObject({ number: 206, status: "ok" });
    const gh = (await (await get(make({ pulls, source: "github" }), "/api/tasks/30/pull-detail?seed-fail=pull-detail")).json()) as PullDetailResponse;
    expect(gh.pulls.every((p) => p.status === "ok")).toBe(true);
  });

  it("只有 GET：POST 不是這條路由，也不送 GitHub 事件", async () => {
    const app = make({ pulls: [pull(11, 30)] });
    const res = await app.request("/api/tasks/30/pull-detail", { method: "POST", headers: { Host: HOST } });
    expect(res.status).not.toBe(200);
  });

  it("處理一筆有內文的 PR 之後，本機日誌輸出不含說明與檔名", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const app = make({
      pulls: [pull(11, 30)],
      detail: async (n) => ({
        number: n, status: "ok", body: "獨特說明內文XYZ", change_request: null, round_notes: [],
        files: [{ path: "src/獨特檔名ABC.ts", additions: 1, deletions: 0, anchor: "a" }],
      }),
    });
    await get(app, "/api/tasks/30/pull-detail");
    const written = [...spies.flatMap((s) => s.mock.calls), ...out.mock.calls, ...err.mock.calls].map((c) => String(c[0])).join("\n");
    expect(written).not.toContain("獨特說明內文XYZ");
    expect(written).not.toContain("獨特檔名ABC");
  });
});
