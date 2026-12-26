import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { PollResponse, Task } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import { createGithubSource, type OctokitLike } from "../source/github.ts";
import { createSeedSource } from "../source/seed.ts";
import type { ReadSource } from "../source/types.ts";
import { slimClosed } from "./slim.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);
const NOW = "2026-02-01T00:00:00Z";
const OLD = "2026-01-01T00:00:00Z";

function line(traces: () => { get: () => never[] } = () => ({ get: () => [] })) {
  return {
    table,
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces,
  };
}

function make(reader: ReadSource | undefined, over: { source?: "seed" | "github"; traces?: () => never } = {}) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source: over.source ?? "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => NOW,
    seedDir,
    ...(reader ? { reader, line: line(over.traces) } : {}),
  });
}
const get = (app: ReturnType<typeof make>, path: string, headers: Record<string, string> = { Host: HOST }) =>
  app.request(path, { headers });

describe("GET /api/poll（A 輪詢讀取 1.4）", () => {
  it("200 有 now、tasks、gaps，不快取", async () => {
    const res = await get(make(createSeedSource(seedDir)), "/api/poll");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as PollResponse;
    expect(body.now).toBe(NOW);
    expect(body.tasks.length).toBeGreaterThan(0);
    expect(body.gaps).toEqual([]);
  });

  it("帳號是 null：輪詢送出的開著的任務帶 account_unknown", async () => {
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source: "seed",
      hasCredential: () => false,
      webRoot: "/nonexistent",
      now: () => NOW,
      seedDir,
      reader: createSeedSource(seedDir),
      line: { ...line(), account: null },
    });
    const body = (await (await get(app as ReturnType<typeof make>, "/api/poll")).json()) as PollResponse;
    const open = body.tasks.filter((t) => t.state === "open");
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((t) => t.account_unknown === true)).toBe(true);
  });

  it("tasks 與同一份資料的 /api/tasks 一致（place 也是）", async () => {
    const app = make(createSeedSource(seedDir));
    const poll = (await (await get(app, "/api/poll")).json()) as PollResponse;
    const all = (await (await get(app, "/api/tasks")).json()) as { tasks: Task[] };
    // /api/poll 只有開著的；開著的每一筆與 /api/tasks 的同一筆相同
    const open = all.tasks.filter((t) => t.state === "open");
    expect(poll.tasks.length).toBeGreaterThan(0);
    expect(poll.tasks.map((t) => t.place)).toEqual(open.map((t) => t.place));
    expect(poll.tasks).toEqual(slimClosed(open));
  });

  it("規格讀失敗：gaps 含 specs，tasks 仍在", async () => {
    const seed = createSeedSource(seedDir);
    const reader: ReadSource = {
      ...seed,
      listSpecFilesLight: async () => {
        throw new Error("規格壞了");
      },
    };
    const body = (await (await get(make(reader), "/api/poll")).json()) as PollResponse;
    expect(body.gaps).toEqual([{ key: "specs", reason: "規格壞了" }]);
    expect(body.tasks.length).toBeGreaterThan(0);
  });

  it("動作紀錄讀失敗：gaps 含 traces，tasks 仍在", async () => {
    const app = make(createSeedSource(seedDir), {
      traces: () => {
        throw new Error("紀錄壞了");
      },
    });
    const body = (await (await get(app, "/api/poll")).json()) as PollResponse;
    expect(body.gaps).toEqual([{ key: "traces", reason: "紀錄壞了" }]);
    expect(body.tasks.length).toBeGreaterThan(0);
  });

  it.each(["listOpenTasks", "listPulls", "getTimeline"] as const)("%s 失敗：502「讀取失敗：…」", async (name) => {
    const seed = createSeedSource(seedDir);
    const reader = {
      ...seed,
      [name]: async () => {
        throw new Error("斷線");
      },
    } as ReadSource;
    const res = await get(make(reader), "/api/poll");
    expect(res.status).toBe(502);
    expect(await res.text()).toBe("讀取失敗：斷線");
  });

  it("沒有讀取來源：404", async () => {
    const res = await get(make(undefined), "/api/poll");
    expect(res.status).toBe(404);
  });

  it("Content-Security-Policy 仍是 default-src 'self'", async () => {
    const res = await get(make(createSeedSource(seedDir)), "/api/poll");
    expect(res.headers.get("Content-Security-Policy")).toMatch(/^default-src 'self'/);
  });

  it("Host 不對被 guard 擋掉", async () => {
    const res = await get(make(createSeedSource(seedDir)), "/api/poll", { Host: "evil.example:4870" });
    expect(res.status).toBe(403);
  });

  it("不收 POST", async () => {
    const res = await make(createSeedSource(seedDir)).request("/api/poll", {
      method: "POST",
      headers: {
        Host: HOST,
        Origin: `http://${HOST}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    expect(res.status).not.toBe(200);
  });
});

describe("GET /api/poll 的額度（github-budget 2）", () => {
  const RATE = { remaining: 77, reset: "2026-02-01T01:00:00.000Z" };
  const seed = createSeedSource(seedDir);

  it("有額度時回應帶 rate", async () => {
    const body = (await (await get(make({ ...seed, rateLimit: () => RATE }), "/api/poll")).json()) as PollResponse;
    expect(body.rate).toEqual(RATE);
  });

  it("沒有額度時回應物件沒有 rate 這個鍵", async () => {
    const body = (await (await get(make({ ...seed, rateLimit: () => undefined }), "/api/poll")).json()) as object;
    expect("rate" in body).toBe(false);
  });

  it("seed 模式不帶 rate", async () => {
    const body = (await (await get(make(seed), "/api/poll")).json()) as object;
    expect("rate" in body).toBe(false);
  });

  it.each([403, 429])("%i 的失敗：502 帶 X-GitHub-Reset，內文維持純文字", async (status) => {
    let rate: typeof RATE | undefined;
    const octokit: OctokitLike = {
      request: async () => {
        rate = { remaining: 0, reset: "2026-02-01T01:00:00.000Z" };
        throw Object.assign(new Error("限速"), {
          status,
          response: {
            headers: {
              "x-ratelimit-remaining": "0",
              "x-ratelimit-reset": String(Date.parse("2026-02-01T01:00:00Z") / 1000),
              authorization: "token SECRET",
            },
          },
        });
      },
    };
    const res = await get(make(createGithubSource({ octokit, owner: "o", repo: "r" }), { source: "github" }), "/api/poll");
    expect(res.status).toBe(502);
    expect(res.headers.get("X-GitHub-Reset")).toBe(rate?.reset);
    expect(await res.text()).toBe("讀取失敗：限速");
    expect(res.headers.get("authorization")).toBeNull();
  });

  it("失敗但額度沒用完：不帶 X-GitHub-Reset", async () => {
    const reader = {
      ...seed,
      rateLimit: () => RATE,
      listOpenTasks: async () => {
        throw new Error("斷線");
      },
    } as ReadSource;
    const res = await get(make(reader), "/api/poll");
    expect(res.status).toBe(502);
    expect(res.headers.get("X-GitHub-Reset")).toBeNull();
  });

  it("回應標頭與內文都不含 authorization", async () => {
    const res = await get(make({ ...seed, rateLimit: () => RATE }), "/api/poll");
    expect([...res.headers.keys()].some((k) => k.toLowerCase() === "authorization")).toBe(false);
    expect((await res.text()).toLowerCase()).not.toContain("authorization");
  });
});

// 假的 GitHub：120 筆任務（兩頁）、三個開著的 PR、兩個已合併的 PR、三個規格檔案。
function fakeGithub() {
  const calls: string[] = [];
  const issues = Array.from({ length: 120 }, (_, i) => ({
    number: i + 1,
    title: `任務 ${i + 1}`,
    body: "",
    state: i < 39 ? "open" : "closed",
    labels: i < 39 ? [{ name: "fac-ready" }] : [],
    created_at: OLD,
    updated_at: OLD,
    ...(i < 39 ? {} : { closed_at: OLD }),
  }));
  const pulls = [1, 2, 3, 4, 5].map((n) => ({
    number: 200 + n,
    title: `PR ${n}`,
    body: "",
    state: n <= 3 ? "open" : "closed",
    merged_at: n <= 3 ? null : OLD,
    updated_at: OLD,
    head: { sha: `h${n}`, ref: `task/${n}` },
  }));
  const files = ["specs/a/requirements.md", "specs/a/design.md", "specs/a/tasks.md"];
  const octokit: OctokitLike = {
    request: async (route, params = {}) => {
      calls.push(route);
      switch (route) {
        case "GET /repos/{owner}/{repo}":
          return { data: { default_branch: "main" } };
        case "GET /repos/{owner}/{repo}/issues": {
          const page = Number(params.page ?? 1);
          return { data: issues.slice((page - 1) * 100, page * 100) };
        }
        case "GET /repos/{owner}/{repo}/pulls":
          return { data: pulls };
        case "GET /repos/{owner}/{repo}/issues/{issue_number}/timeline":
          return { data: [] };
        case "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews":
        case "GET /repos/{owner}/{repo}/issues/{issue_number}/comments":
          return { data: [] };
        case "GET /repos/{owner}/{repo}/commits/{ref}/check-runs":
          return { data: { check_runs: [] } };
        case "GET /repos/{owner}/{repo}/commits/{ref}/status":
          return { data: { statuses: [] } };
        // 合併佇列：清單一次、ruleset 一次。spec 分支查詢一次。兩種 GraphQL 共用這一份回應。
        case "POST /graphql":
          return {
            data: {
              data: {
                repository: {
                  defaultBranchRef: { name: "main", target: { oid: "M1" } },
                  mergeQueue: { entries: { nodes: [] } },
                  refs: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
                },
              },
            },
          };
        case "GET /repos/{owner}/{repo}/rules/branches/{branch}":
          return { data: [{ type: "merge_queue" }] };
        case "GET /repos/{owner}/{repo}/git/trees/{tree_sha}":
          return { data: { truncated: false, tree: files.map((path) => ({ path, type: "blob", sha: `sha-${path}` })) } };
        case "GET /repos/{owner}/{repo}/git/blobs/{file_sha}":
          return { data: { content: Buffer.from("內容").toString("base64") } };
      }
      throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
    },
  };
  return { octokit, calls };
}

describe("重讀的 GitHub 呼叫數（A 輪詢讀取 1.4）", () => {
  const github = () => {
    const { octokit, calls } = fakeGithub();
    const app = make(createGithubSource({ octokit, owner: "o", repo: "r" }), { source: "github" });
    return { app, calls };
  };

  it("穩定狀態每次 20 次（含 spec 分支清單 1 次、合併佇列 2 次），每小時 120 次共 2400 次，小於 5000", async () => {
    const { app, calls } = github();
    expect((await get(app, "/api/poll")).status).toBe(200); // 暫存冷的那一次
    calls.length = 0;
    const res = await get(app, "/api/poll");
    expect(res.status).toBe(200);
    const perRead = calls.length;
    expect(perRead).toBeLessThanOrEqual(25);
    expect(perRead).toBe(20);
    expect(perRead * 120).toBe(2400);
    expect(perRead * 120).toBeLessThan(5000);
  });

  it("穩定狀態沒有時間線、規格內容、已合併 PR 細節的呼叫", async () => {
    const { app, calls } = github();
    await get(app, "/api/poll");
    calls.length = 0;
    await get(app, "/api/poll");
    expect(calls.filter((c) => c.endsWith("/timeline"))).toHaveLength(0);
    expect(calls.filter((c) => c.includes("/git/blobs/"))).toHaveLength(0);
  });

  it("開著的 PR 的細節每次都重讀", async () => {
    const { app, calls } = github();
    await get(app, "/api/poll");
    calls.length = 0;
    await get(app, "/api/poll");
    expect(calls.filter((c) => c.endsWith("/pulls/{pull_number}/reviews"))).toHaveLength(3);
    expect(calls.filter((c) => c.endsWith("/commits/{ref}/status"))).toHaveLength(3);
  });

  it("第一次（暫存冷的）會讀時間線與規格內容", async () => {
    const { app, calls } = github();
    await get(app, "/api/poll");
    expect(calls.filter((c) => c.endsWith("/timeline")).length).toBe(120);
    expect(calls.filter((c) => c.includes("/git/blobs/")).length).toBe(3);
  });

  it("只收到 GET，沒有任何呼叫寫入", async () => {
    const { app, calls } = github();
    await get(app, "/api/poll");
    await get(app, "/api/poll");
    expect(calls.length).toBeGreaterThan(0);
    // 唯一的 POST 是 GraphQL 查詢（query，不是 mutation），每次輪詢恰好兩次：合併佇列清單、spec 分支清單。
    expect(calls.every((c) => c.startsWith("GET ") || c === "POST /graphql")).toBe(true);
    expect(calls.filter((c) => c === "POST /graphql")).toHaveLength(4);
  });
});
