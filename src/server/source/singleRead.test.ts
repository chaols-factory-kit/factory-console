import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { matchPulls } from "../line/pull.ts";
import { createCachedSource } from "./cached.ts";
import { createGithubSource, type OctokitLike } from "./github.ts";
import { createSeedSource } from "./seed.ts";
import type { PullInfo, ReadSource } from "./types.ts";

type Row = Record<string, unknown>;

// 四種情況用的 PR：22 分支符合；33 只有內文關掉 31；44 分支與內文都有（任務 40）；任務 50 兩者都沒有。
const RAW: Row[] = [
  { number: 22, title: "a", body: "", head: { ref: "task/21", sha: "a".repeat(40) }, state: "open" },
  { number: 33, title: "b", body: "Closes #31", head: { ref: "feat/x", sha: "b".repeat(40) }, state: "open" },
  { number: 44, title: "c", body: "fixes #40", head: { ref: "task/40", sha: "c".repeat(40) }, state: "open" },
  { number: 45, title: "d", body: "fixes #40", head: { ref: "other/y", sha: "d".repeat(40) }, state: "open" },
  { number: 55, title: "e", body: "沒關任何一筆", head: { ref: "other/z", sha: "e".repeat(40) }, state: "open" },
];

const LIST = "GET /repos/{owner}/{repo}/pulls";
const PULL = "GET /repos/{owner}/{repo}/pulls/{pull_number}";
const TIMELINE = "GET /repos/{owner}/{repo}/issues/{issue_number}/timeline";
const BLOCKING = "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocking";

function githubSource(opts: { blocking?: Row[]; refs?: Record<number, number[]> } = {}) {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: OctokitLike = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      const p = params as Record<string, unknown>;
      let data: unknown;
      if (route === LIST) {
        const head = p.head as string | undefined;
        data = RAW.filter((r) => head === undefined || `o:${(r.head as Row).ref}` === head);
      } else if (route === PULL) data = RAW.find((r) => r.number === p.pull_number);
      else if (route === TIMELINE) {
        const refs = opts.refs?.[p.issue_number as number] ?? [];
        data = refs.map((n) => ({
          event: "cross-referenced",
          created_at: "2026-01-01T00:00:00Z",
          source: { issue: { number: n, pull_request: {} } },
        }));
      } else if (route === BLOCKING) data = opts.blocking ?? [];
      else if (route.endsWith("/check-runs")) data = { check_runs: [] };
      else if (route.endsWith("/status")) data = { statuses: [] };
      else data = [];
      return { data };
    },
  };
  return { src: createGithubSource({ octokit, owner: "o", repo: "r" }), calls };
}

async function allThenMatch(src: ReadSource, n: number): Promise<PullInfo[]> {
  return matchPulls(n, await src.listPulls());
}

describe("listPullsForTask（github）：與 matchPulls(全部 PR) 相同", () => {
  const cases: { name: string; task: number; refs: Record<number, number[]>; expected: number[] }[] = [
    { name: "分支符合", task: 21, refs: {}, expected: [22] },
    { name: "只有內文關掉", task: 31, refs: { 31: [33] }, expected: [33] },
    { name: "兩者都有：只回分支符合的", task: 40, refs: { 40: [44, 45] }, expected: [44] },
    { name: "都沒有", task: 99, refs: { 99: [55] }, expected: [] },
  ];
  for (const c of cases) {
    it(c.name, async () => {
      const { src } = githubSource({ refs: c.refs });
      const single = await src.listPullsForTask(c.task);
      expect(single.map((p) => p.number)).toEqual(c.expected);
      expect(single).toEqual(await allThenMatch(src, c.task));
    });
  }

  it("分支有符合就不讀時間軸，也不讀全部 PR", async () => {
    const { src, calls } = githubSource();
    await src.listPullsForTask(21);
    expect(calls.some((x) => x.route === TIMELINE)).toBe(false);
    expect(calls.filter((x) => x.route === LIST)).toHaveLength(1);
    expect(calls.find((x) => x.route === LIST)?.params.head).toBe("o:task/21");
  });
});

describe("getBlocking（github）", () => {
  it("空是空陣列", async () => {
    const { src, calls } = githubSource();
    expect(await src.getBlocking(5)).toEqual([]);
    expect(calls.some((x) => x.route === BLOCKING)).toBe(true);
  });

  it("多筆由小到大、去重、排掉別的 repo", async () => {
    const mine = "https://api.github.com/repos/o/r";
    const { src } = githubSource({
      blocking: [
        { number: 9, repository_url: mine },
        { number: 3, repository_url: mine },
        { number: 9, repository_url: mine },
        { number: 7, repository_url: "https://api.github.com/repos/x/y" },
      ],
    });
    expect(await src.getBlocking(5)).toEqual([3, 9]);
  });
});

describe("seed 來源", () => {
  const dir = mkdtempSync(join(tmpdir(), "single-read-"));
  const pull = (number: number, branch: string, body: string) => ({
    number,
    title: "t",
    body,
    branch,
    state: "open",
    head_sha: "a".repeat(40),
    ci: "none",
    reviews: [],
    comments: [],
    diff: "diff --git a b",
  });
  writeFileSync(
    join(dir, "issues.json"),
    JSON.stringify({
      issues: [
        { number: 1, title: "a", body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z", timeline: [], relations: { blocked_by: [3] } },
        { number: 2, title: "b", body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z", timeline: [], relations: { blocked_by: [3] } },
        { number: 3, title: "c", body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z", timeline: [] },
      ],
    }),
  );
  writeFileSync(
    join(dir, "pulls.json"),
    JSON.stringify({
      pulls: [pull(22, "task/21", ""), pull(33, "feat/x", "Closes #31"), pull(44, "task/40", "fixes #40"), pull(45, "o/y", "fixes #40")],
    }),
  );
  const src = createSeedSource(dir);

  for (const [name, task] of [["分支符合", 21], ["只有內文關掉", 31], ["兩者都有", 40], ["都沒有", 99]] as const) {
    it(`listPullsForTask：${name}`, async () => {
      expect(await src.listPullsForTask(task)).toEqual(await allThenMatch(src, task));
    });
  }

  it("四種結果各是預期的那幾筆", async () => {
    expect((await src.listPullsForTask(21)).map((p) => p.number)).toEqual([22]);
    expect((await src.listPullsForTask(31)).map((p) => p.number)).toEqual([33]);
    expect((await src.listPullsForTask(40)).map((p) => p.number)).toEqual([44]);
    expect(await src.listPullsForTask(99)).toEqual([]);
  });

  it("getBlocking：多筆與空", async () => {
    expect(await src.getBlocking(3)).toEqual([1, 2]);
    expect(await src.getBlocking(1)).toEqual([]);
  });
});

describe("快取層只轉接，不暫存", () => {
  it("每次都問內層", async () => {
    let pulls = 0;
    let blocking = 0;
    const inner = {
      listPullsForTask: async () => {
        pulls++;
        return [] as PullInfo[];
      },
      getBlocking: async () => {
        blocking++;
        return [4];
      },
    } as unknown as ReadSource;
    const cached = createCachedSource(inner, () => 0);
    await cached.listPullsForTask(1);
    await cached.listPullsForTask(1);
    expect(await cached.getBlocking(1)).toEqual([4]);
    await cached.getBlocking(1);
    expect(pulls).toBe(2);
    expect(blocking).toBe(2);
  });
});
