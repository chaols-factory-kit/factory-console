import { describe, expect, it } from "vitest";
import { createCachedSource } from "./cached.ts";
import { createGithubSource, type OctokitLike } from "./github.ts";

type Handler = (params: Record<string, unknown>) => unknown;

function fake(handlers: Record<string, Handler>) {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: OctokitLike = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      const h = handlers[route];
      if (!h) throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
      return { data: h(params) };
    },
  };
  return { octokit, calls };
}

const RULES = "GET /repos/{owner}/{repo}/rules/branches/{branch}";
const GQL = "POST /graphql";
const RUNS = "GET /repos/{owner}/{repo}/actions/runs";

const queueData = (nodes: unknown[]) => ({
  data: { repository: { defaultBranchRef: { name: "main" }, mergeQueue: { entries: { nodes } } } },
});

describe("getMergeQueue", () => {
  it("ok：帶清單與位置", async () => {
    const { octokit } = fake({
      [GQL]: () =>
        queueData([
          { position: 1, state: "AWAITING_CHECKS", pullRequest: { number: 10 } },
          { position: 2, state: "QUEUED", pullRequest: { number: 11 } },
        ]),
      [RULES]: () => [{ type: "pull_request" }, { type: "merge_queue" }],
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.getMergeQueue()).toEqual({
      status: "ok",
      entries: [
        { pull: 10, position: 1, state: "AWAITING_CHECKS" },
        { pull: 11, position: 2, state: "QUEUED" },
      ],
    });
  });

  it("off：規則裡沒有 merge_queue", async () => {
    const { octokit } = fake({ [GQL]: () => queueData([]), [RULES]: () => [{ type: "pull_request" }] });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.getMergeQueue()).toEqual({ status: "off" });
  });

  it("讀規則失敗是 unreadable，不是 off", async () => {
    const { octokit } = fake({
      [GQL]: () => queueData([]),
      [RULES]: () => {
        throw Object.assign(new Error("HTTP 502"), { status: 502 });
      },
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.getMergeQueue()).toEqual({ status: "unreadable", reason: "HTTP 502" });
  });

  it("GraphQL 失敗或回 errors 是 unreadable", async () => {
    const a = fake({
      [GQL]: () => {
        throw new Error("boom");
      },
      [RULES]: () => [{ type: "merge_queue" }],
    });
    expect(await createGithubSource({ octokit: a.octokit, owner: "o", repo: "r" }).getMergeQueue()).toEqual({
      status: "unreadable",
      reason: "boom",
    });
    const b = fake({
      [GQL]: () => ({ errors: [{ message: "Resource not accessible" }] }),
      [RULES]: () => [{ type: "merge_queue" }],
    });
    expect(await createGithubSource({ octokit: b.octokit, owner: "o", repo: "r" }).getMergeQueue()).toEqual({
      status: "unreadable",
      reason: "Resource not accessible",
    });
  });
});

describe("getMergeQueue：排進去的時間", () => {
  it("查詢多要 enqueuedAt；有值就帶 enqueued_at，沒有就不放欄位，請求數不變", async () => {
    const { octokit, calls } = fake({
      [GQL]: () =>
        queueData([
          { position: 1, state: "QUEUED", enqueuedAt: "2026-12-14T01:00:00Z", pullRequest: { number: 10 } },
          { position: 2, state: "QUEUED", enqueuedAt: null, pullRequest: { number: 11 } },
        ]),
      [RULES]: () => [{ type: "merge_queue" }],
    });
    const q = await createGithubSource({ octokit, owner: "o", repo: "r" }).getMergeQueue();
    if (q.status !== "ok") throw new Error("unreachable");
    expect(q.entries[0]?.enqueued_at).toBe("2026-12-14T01:00:00Z");
    expect(q.entries[1] && "enqueued_at" in q.entries[1]).toBe(false);
    expect(String(calls.find((c) => c.route === GQL)?.params.query)).toContain("enqueuedAt");
    expect(calls).toHaveLength(2);
  });
});

describe("getMergeCheckDurations", () => {
  const run = (branch: string, started: string, updated: string, conclusion: string | null = "success") => ({
    head_branch: branch,
    run_started_at: `2026-12-14T${started}Z`,
    updated_at: `2026-12-14T${updated}Z`,
    conclusion,
  });

  it("同一個 head_branch 算一次：最早開始到最晚更新，新的在前", async () => {
    const { octokit, calls } = fake({
      [RUNS]: () => ({
        workflow_runs: [
          run("q/pr-1", "01:00:00", "01:05:00"),
          run("q/pr-2", "02:00:30", "02:07:00"),
          run("q/pr-2", "02:00:00", "02:03:00"),
        ],
      }),
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.getMergeCheckDurations!()).toEqual([420_000, 300_000]);
    expect(calls).toEqual([{ route: RUNS, params: { owner: "o", repo: "r", event: "merge_group", per_page: 100 } }]);
  });

  it("有一個沒通過（失敗、取消、略過、還在跑）就整次不算", async () => {
    const bad = ["failure", "cancelled", "skipped", null];
    const { octokit } = fake({
      [RUNS]: () => ({
        workflow_runs: [
          ...bad.flatMap((c, i) => [
            run(`q/pr-${i}`, "01:00:00", "01:05:00"),
            run(`q/pr-${i}`, "01:00:00", "01:06:00", c),
          ]),
          run("q/pr-9", "03:00:00", "03:04:00"),
        ],
      }),
    });
    expect(await createGithubSource({ octokit, owner: "o", repo: "r" }).getMergeCheckDurations!()).toEqual([240_000]);
  });

  it("讀不到丟例外", async () => {
    const { octokit } = fake({});
    await expect(createGithubSource({ octokit, owner: "o", repo: "r" }).getMergeCheckDurations!()).rejects.toThrow();
  });
});

describe("請求預算：合併檢查用時", () => {
  const MAX_REQUESTS_PER_TTL = 1;

  it("10 分鐘內重讀 60 次最多打 1 次；滿 10 分鐘才再讀", async () => {
    let clock = 0;
    const { octokit, calls } = fake({ [RUNS]: () => ({ workflow_runs: [] }) });
    const cached = createCachedSource(createGithubSource({ octokit, owner: "o", repo: "r" }), () => clock);
    for (let i = 0; i < 60; i++) {
      clock = i * 10_000;
      await cached.getMergeCheckDurations!();
    }
    expect(calls.length).toBeLessThanOrEqual(MAX_REQUESTS_PER_TTL);
    clock = 10 * 60_000;
    await cached.getMergeCheckDurations!();
    expect(calls).toHaveLength(2);
  });

  it("讀失敗也記 10 分鐘，不會每一輪重試", async () => {
    let clock = 0;
    const { octokit, calls } = fake({});
    const cached = createCachedSource(createGithubSource({ octokit, owner: "o", repo: "r" }), () => clock);
    for (let i = 0; i < 60; i++) {
      clock = i * 10_000;
      await expect(cached.getMergeCheckDurations!()).rejects.toThrow();
    }
    expect(calls).toHaveLength(MAX_REQUESTS_PER_TTL);
  });
});

describe("getQueueTrail", () => {
  const trailData = (nodes: unknown[]) => ({ data: { repository: { pullRequest: { timelineItems: { nodes } } } } });
  const events = [
    { __typename: "AddedToMergeQueueEvent", createdAt: "2026-12-14T01:00:00Z" },
    { __typename: "RemovedFromMergeQueueEvent", createdAt: "2026-12-14T02:02:00Z", reason: "FAILED_CHECKS" },
    { __typename: "AddedToMergeQueueEvent", createdAt: "2026-12-14T03:00:00Z" },
    { __typename: "RemovedFromMergeQueueEvent", createdAt: "2026-12-14T03:10:00Z", reason: "MANUAL" },
  ];

  it("failed_checks 那一列帶 ci_url，其他列不帶", async () => {
    const { octokit } = fake({
      [GQL]: () => trailData(events),
      [RUNS]: () => ({
        workflow_runs: [
          { head_branch: "gh-readonly-queue/main/pr-7-abc", created_at: "2026-12-14T01:05:00Z", html_url: "https://ci/1" },
          { head_branch: "gh-readonly-queue/main/pr-8-abc", created_at: "2026-12-14T02:03:00Z", html_url: "https://ci/other" },
          { head_branch: "gh-readonly-queue/main/pr-7-def", created_at: "2026-12-14T02:03:30Z", html_url: "https://ci/2" },
        ],
      }),
    });
    const trail = await createGithubSource({ octokit, owner: "o", repo: "r" }).getQueueTrail(7);
    expect(trail).toMatchObject({ status: "ok", enqueued: 2, removed: 2 });
    if (trail.status !== "ok") throw new Error("unreachable");
    expect(trail.events.map((e) => [e.kind, e.reason, e.ci_url])).toEqual([
      ["enqueued", null, null],
      ["removed", "FAILED_CHECKS", "https://ci/2"],
      ["enqueued", null, null],
      ["removed", "MANUAL", null],
    ]);
  });

  it("找不到 CI 時 ci_url 是 null；run 清單讀不到也一樣，經過照給", async () => {
    const none = fake({ [GQL]: () => trailData(events), [RUNS]: () => ({ workflow_runs: [] }) });
    const t1 = await createGithubSource({ octokit: none.octokit, owner: "o", repo: "r" }).getQueueTrail(7);
    expect(t1.status === "ok" && t1.events[1]?.ci_url).toBeNull();
    const broken = fake({ [GQL]: () => trailData(events) }); // RUNS 會 404
    const t2 = await createGithubSource({ octokit: broken.octokit, owner: "o", repo: "r" }).getQueueTrail(7);
    expect(t2.status).toBe("ok");
    expect(t2.status === "ok" && t2.events[1]?.ci_url).toBeNull();
  });

  it("傳了 runs 就不再打執行清單的請求，結果與自己讀的相同", async () => {
    const handlers = {
      [GQL]: () => trailData(events),
      [RUNS]: () => ({
        workflow_runs: [
          { head_branch: "gh-readonly-queue/main/pr-7-def", created_at: "2026-12-14T02:03:30Z", html_url: "https://ci/2" },
        ],
      }),
    };
    const own = fake(handlers);
    const ownTrail = await createGithubSource({ octokit: own.octokit, owner: "o", repo: "r" }).getQueueTrail(7);
    expect(own.calls.filter((c) => c.route === RUNS)).toHaveLength(1);

    const shared = fake(handlers);
    const src = createGithubSource({ octokit: shared.octokit, owner: "o", repo: "r" });
    const runs = src.getMergeGroupRuns!();
    const before = shared.calls.filter((c) => c.route === RUNS).length;
    const sharedTrail = await src.getQueueTrail(7, runs);
    expect(shared.calls.filter((c) => c.route === RUNS)).toHaveLength(before);
    expect(sharedTrail).toEqual(ownTrail);
  });

  it("已合併的帶 merged_at，同一次查詢拿到；沒合併的不帶欄位", async () => {
    const data = (mergedAt: string | null) => ({
      data: { repository: { pullRequest: { mergedAt, timelineItems: { nodes: [] } } } },
    });
    const done = fake({ [GQL]: () => data("2026-12-14T04:00:00Z"), [RUNS]: () => ({ workflow_runs: [] }) });
    const trail = await createGithubSource({ octokit: done.octokit, owner: "o", repo: "r" }).getQueueTrail(7);
    expect(trail).toMatchObject({ status: "ok", merged_at: "2026-12-14T04:00:00Z" });
    const queries = done.calls.filter((c) => c.route === GQL);
    expect(queries).toHaveLength(1);
    expect(String(queries[0]?.params.query)).toContain("mergedAt");
    expect(done.calls).toHaveLength(2);

    const open = fake({ [GQL]: () => data(null), [RUNS]: () => ({ workflow_runs: [] }) });
    const t = await createGithubSource({ octokit: open.octokit, owner: "o", repo: "r" }).getQueueTrail(7);
    expect("merged_at" in t).toBe(false);
  });

  it("getMergeGroupRuns 請求失敗回空清單，不丟例外", async () => {
    const broken = fake({}); // RUNS 會 404
    const src = createGithubSource({ octokit: broken.octokit, owner: "o", repo: "r" });
    expect(await src.getMergeGroupRuns!()).toEqual([]);
  });

  it("從沒進過是空陣列；時間線讀不到是 unreadable", async () => {
    const empty = fake({ [GQL]: () => trailData([]), [RUNS]: () => ({ workflow_runs: [] }) });
    expect(await createGithubSource({ octokit: empty.octokit, owner: "o", repo: "r" }).getQueueTrail(7)).toEqual({
      status: "ok",
      events: [],
      enqueued: 0,
      removed: 0,
    });
    const bad = fake({
      [GQL]: () => {
        throw new Error("讀不到");
      },
      [RUNS]: () => ({ workflow_runs: [] }),
    });
    expect(await createGithubSource({ octokit: bad.octokit, owner: "o", repo: "r" }).getQueueTrail(7)).toEqual({
      status: "unreadable",
      reason: "讀不到",
    });
  });
});

describe("PullInfo.behind", () => {
  function pullWith(state: unknown) {
    return fake({
      "GET /repos/{owner}/{repo}/pulls/{pull_number}": () => ({
        number: 5,
        title: "t",
        state: "open",
        head: { sha: "abc", ref: "task/5" },
        ...(state === undefined ? {} : { mergeable_state: state }),
      }),
      "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews": () => [],
      "GET /repos/{owner}/{repo}/issues/{issue_number}/comments": () => [],
      "GET /repos/{owner}/{repo}/commits/{ref}/check-runs": () => ({ check_runs: [] }),
      "GET /repos/{owner}/{repo}/commits/{ref}/status": () => ({ statuses: [] }),
    });
  }
  it("behind 才是 true；unknown、clean、沒有都是 false", async () => {
    for (const [state, want] of [["behind", true], ["unknown", false], ["clean", false], [undefined, false]] as const) {
      const { octokit } = pullWith(state);
      const p = await createGithubSource({ octokit, owner: "o", repo: "r" }).getPull(5);
      expect(p?.behind, String(state)).toBe(want);
    }
  });
});

describe("請求預算：佇列清單", () => {
  // 輪詢 N 輪，佇列清單的 GraphQL 恰好 N 次，ruleset 恰好 N 次。上限寫死，超過就紅。
  const ROUNDS = 5;
  const MAX_GRAPHQL_PER_ROUND = 1;
  const MAX_REQUESTS_PER_ROUND = 2;

  it("N 輪恰好 N 次，而且走快取層也不多不少", async () => {
    const { octokit, calls } = fake({
      [GQL]: () => queueData([{ position: 1, state: "QUEUED", pullRequest: { number: 1 } }]),
      [RULES]: () => [{ type: "merge_queue" }],
    });
    const github = createGithubSource({ octokit, owner: "o", repo: "r" });
    const cached = createCachedSource(github, () => 0);
    for (let i = 0; i < ROUNDS; i++) await cached.getMergeQueue();
    const graphql = calls.filter((c) => c.route === GQL).length;
    expect(graphql).toBe(ROUNDS);
    expect(graphql).toBeLessThanOrEqual(ROUNDS * MAX_GRAPHQL_PER_ROUND);
    expect(calls.filter((c) => c.route === RULES).length).toBe(ROUNDS);
    expect(calls.length).toBeLessThanOrEqual(ROUNDS * MAX_REQUESTS_PER_ROUND);
  });

  it("開一次詳細頁恰好兩次：時間線一次、merge_group 的 run 清單一次", async () => {
    const MAX_REQUESTS_PER_DETAIL = 2;
    const { octokit, calls } = fake({
      [GQL]: () => ({
        data: {
          repository: {
            pullRequest: {
              timelineItems: { nodes: [{ __typename: "RemovedFromMergeQueueEvent", createdAt: "2026-12-14T02:02:00Z", reason: "FAILED_CHECKS" }] },
            },
          },
        },
      }),
      [RUNS]: () => ({ workflow_runs: [] }),
    });
    const cached = createCachedSource(createGithubSource({ octokit, owner: "o", repo: "r" }), () => 0);
    await cached.getQueueTrail(7);
    expect(calls.map((c) => c.route).sort()).toEqual([GQL, RUNS].sort());
    expect(calls.length).toBeLessThanOrEqual(MAX_REQUESTS_PER_DETAIL);
  });
});
