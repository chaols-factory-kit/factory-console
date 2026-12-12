import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { PollResponse } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import { createGithubSource, type OctokitLike } from "../source/github.ts";
import { overPollBudget, warmPollBudgetForIssues } from "./budget.ts";

// 上限。寫死在這裡，不從別處算。規格：specs/poll-slim/design.md 6.3。
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_WARM_MS = 1000;

const TOTAL = 356;
const CLOSED = 347;

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4871;
const HOST = `127.0.0.1:${PORT}`;
const NOW = "2026-02-01T00:00:00Z";
const OLD = "2026-01-01T00:00:00Z";
const table = loadDispatchTable(ROOT);

const STATUS_PATH = ["fac-triage", "fac-ready", "fac-in-pr", "fac-review-clean", "fac-evidence"];

// 已關掉的任務帶時間線：貼撕狀態標籤、每站留言。不瘦身時整份超過上限，瘦身才驗得到。
function closedTimeline(n: number) {
  const events: Record<string, unknown>[] = [];
  STATUS_PATH.forEach((label, i) => {
    const at = `2025-12-${String(10 + i).padStart(2, "0")}T00:00:00Z`;
    if (i > 0) events.push({ event: "unlabeled", label: { name: STATUS_PATH[i - 1] }, created_at: at, actor: { login: "bot" } });
    events.push({ event: "labeled", label: { name: label }, created_at: at, actor: { login: "bot" } });
    events.push({
      event: "commented",
      body: `任務 ${n} 第 ${i} 站的留言。`.padEnd(1500, "字"),
      created_at: at,
      user: { login: "bot" },
    });
  });
  events.push({ event: "closed", created_at: OLD, actor: { login: "bot" } });
  return events;
}

function fakeGithub() {
  const calls: string[] = [];
  const issues = Array.from({ length: TOTAL }, (_, i) => {
    const closed = i < CLOSED;
    return {
      number: i + 1,
      title: `任務 ${i + 1}`,
      body: "",
      state: closed ? "closed" : "open",
      labels: closed ? [] : [{ name: "fac-ready" }],
      created_at: OLD,
      updated_at: OLD,
      ...(closed ? { closed_at: OLD } : {}),
    };
  });
  const octokit: OctokitLike = {
    request: async (route, params = {}) => {
      calls.push(route);
      switch (route) {
        case "GET /repos/{owner}/{repo}":
          return { data: { default_branch: "main" } };
        case "GET /repos/{owner}/{repo}/issues": {
          const page = Number(params.page ?? 1);
          const list = params.state === "open" ? issues.filter((x) => x.state === "open") : issues;
          return { data: list.slice((page - 1) * 100, page * 100) };
        }
        case "GET /repos/{owner}/{repo}/issues/{issue_number}/timeline":
          return { data: Number(params.page ?? 1) > 1 ? [] : closedTimeline(Number(params.issue_number)) };
        case "GET /repos/{owner}/{repo}/pulls":
          return { data: [] };
        case "GET /repos/{owner}/{repo}/branches":
          return { data: [] };
        case "GET /repos/{owner}/{repo}/git/trees/{tree_sha}":
          return { data: { truncated: false, tree: [] } };
      }
      throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
    },
  };
  return { octokit, calls };
}

function makeApp() {
  const { octokit, calls } = fakeGithub();
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => NOW,
    seedDir: join(ROOT, "seed"),
    reader: createGithubSource({ octokit, owner: "o", repo: "r" }),
    line: {
      table,
      account: "seed-owner",
      dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir: join(ROOT, "seed") })),
      traces: () => ({ get: () => [] }),
    },
  });
  return { app, calls };
}

const poll = (app: ReturnType<typeof makeApp>["app"]) => app.request("/api/poll", { headers: { Host: HOST } });

describe("/api/poll 的大小與時間（poll-slim 2）", () => {
  it(`${TOTAL} 筆任務、${CLOSED} 筆已關掉：回應 ≤ ${MAX_BYTES} 位元組、暖的最快一次 ≤ ${MAX_WARM_MS} ms、打 GitHub 不超預算`, async () => {
    const { app, calls } = makeApp();
    const cold = await poll(app); // 把暫存暖起來
    expect(cold.status).toBe(200);

    const budget = warmPollBudgetForIssues(TOTAL);
    let fastest = Infinity;
    let bytes = 0;
    let worstCalls = 0;
    let overCalls: ReturnType<typeof overPollBudget> = null;
    for (let i = 0; i < 3; i++) {
      calls.length = 0;
      const start = performance.now();
      const res = await poll(app);
      const text = await res.text();
      const ms = performance.now() - start;
      expect(res.status).toBe(200);
      fastest = Math.min(fastest, ms);
      bytes = Buffer.byteLength(text, "utf8");
      if (calls.length > worstCalls) worstCalls = calls.length;
      overCalls ??= overPollBudget(calls, budget);
    }

    const body = JSON.parse(await (await poll(app)).text()) as PollResponse;
    // 只讀開著的：已關的不在回應裡（上限測試由 poll-open-only 第 3 塊改寫）
    expect(body.tasks).toHaveLength(TOTAL - CLOSED);
    expect(body.tasks.filter((t) => t.state === "closed")).toHaveLength(0);

    expect(bytes, `回應 ${bytes} 位元組，上限 ${MAX_BYTES}`).toBeLessThanOrEqual(MAX_BYTES);
    expect(fastest, `暖的最快一次 ${Math.round(fastest)} ms，上限 ${MAX_WARM_MS} ms`).toBeLessThanOrEqual(MAX_WARM_MS);
    expect(
      overCalls,
      overCalls ? `打 GitHub ${overCalls.count} 次，上限 ${overCalls.budget} 次\n${overCalls.paths.join("\n")}` : "",
    ).toBeNull();
    expect(worstCalls).toBeGreaterThan(0);
  });

  it("夾具有效：不瘦身的完整版超過上限，瘦身才驗得到", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/tasks", { headers: { Host: HOST } });
    expect(res.status).toBe(200);
    const full = Buffer.byteLength(await res.text(), "utf8");
    expect(full, `完整版 ${full} 位元組，要大於上限 ${MAX_BYTES}`).toBeGreaterThan(MAX_BYTES);
  });

  it("暖的預算隨 issues 頁數：356 筆是 4 頁，8 次", () => {
    expect(warmPollBudgetForIssues(TOTAL)).toBe(8);
    expect(warmPollBudgetForIssues(100)).toBe(5);
  });
});
