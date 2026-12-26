import type { OctokitLike } from "../source/github.ts";

// 上限測試的夾具（poll-open-only 6.3）。任務與 PR 各有一部分開著、其餘已關。
// 已關的任務帶很長的時間線：讀了全部就超過大小與時間的上限，只讀開著的才過。
// 編號：已關的任務 1..closed，開著的接在後面；已關的 PR 1000 起，開著的 PR 2000 起。

export interface OpenFixtureSize {
  tasks: number;
  openTasks: number;
  pulls: number;
  openPulls: number;
}

// 規格 poll-open-only 需求 3.1：496 筆任務（10 開著）、543 個 PR（2 開著）。
export const SMALL_FIXTURE: OpenFixtureSize = { tasks: 496, openTasks: 10, pulls: 543, openPulls: 2 };
// 已關增到 2000 筆，開著的不變。
export const LARGE_FIXTURE: OpenFixtureSize = { tasks: 2000 + 10, openTasks: 10, pulls: 543, openPulls: 2 };

export interface OpenFixtureCounts {
  openTasks: number;
  closedTasks: number;
  openPulls: number;
  closedPulls: number;
}

export const OLD = "2026-01-01T00:00:00Z";
const STATUS_PATH = ["fac-triage", "fac-ready", "fac-in-pr", "fac-review-clean", "fac-evidence"];

export function fixtureCounts(size: OpenFixtureSize): OpenFixtureCounts {
  return {
    openTasks: size.openTasks,
    closedTasks: size.tasks - size.openTasks,
    openPulls: size.openPulls,
    closedPulls: size.pulls - size.openPulls,
  };
}

export const firstOpenTask = (size: OpenFixtureSize): number => size.tasks - size.openTasks + 1;

function closedTimeline(n: number): Record<string, unknown>[] {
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

export function openFixture(size: OpenFixtureSize) {
  const calls: string[] = [];
  const closedTasks = size.tasks - size.openTasks;
  const issues = Array.from({ length: size.tasks }, (_, i) => {
    const closed = i < closedTasks;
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
  const closedPulls = size.pulls - size.openPulls;
  const pulls = Array.from({ length: size.pulls }, (_, i) => {
    const closed = i < closedPulls;
    const number = closed ? 1000 + i : 2000 + (i - closedPulls);
    return {
      number,
      title: `PR ${number}`,
      body: "",
      state: closed ? "closed" : "open",
      merged_at: closed ? OLD : null,
      head: { sha: `sha${number}`, ref: `task/${number}` },
      updated_at: OLD,
    };
  });
  const page = <T>(list: T[], params: Record<string, unknown>): T[] => {
    const p = Number(params.page ?? 1);
    return list.slice((p - 1) * 100, p * 100);
  };
  const octokit: OctokitLike = {
    request: async (route, params = {}) => {
      calls.push(route);
      switch (route) {
        case "GET /repos/{owner}/{repo}":
          return { data: { default_branch: "main" } };
        case "GET /repos/{owner}/{repo}/issues":
          return { data: page(params.state === "open" ? issues.filter((x) => x.state === "open") : issues, params) };
        case "GET /repos/{owner}/{repo}/issues/{issue_number}": {
          const found = issues.find((x) => x.number === Number(params.issue_number));
          if (!found) throw Object.assign(new Error("Not Found"), { status: 404 });
          return { data: found };
        }
        case "GET /repos/{owner}/{repo}/issues/{issue_number}/timeline": {
          if (Number(params.page ?? 1) > 1) return { data: [] };
          const n = Number(params.issue_number);
          return { data: n <= closedTasks ? closedTimeline(n) : [] };
        }
        case "GET /repos/{owner}/{repo}/pulls":
          return { data: page(params.state === "open" ? pulls.filter((x) => x.state === "open") : pulls, params) };
        case "GET /repos/{owner}/{repo}/pulls/{pull_number}": {
          const found = pulls.find((x) => x.number === Number(params.pull_number));
          if (!found) throw Object.assign(new Error("Not Found"), { status: 404 });
          return { data: found };
        }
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
          return { data: { truncated: false, tree: [] } };
      }
      throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
    },
  };
  return { octokit, calls };
}
