import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCachedSource } from "./cached.ts";
import { createGithubSource, type OctokitLike } from "./github.ts";
import { createSeedSource } from "./seed.ts";
import type { ReadSource } from "./types.ts";

// 升級與略過的請求不是產品產線的任務。見 specs/scaffold-diff/design.md 6.1「升級任務」。

const issue = (number: number, state: "open" | "closed", labels: string[]) => ({
  number,
  state,
  labels,
  title: `t${number}`,
  body: `b${number}`,
  created_at: `2026-12-0${number}T00:00:00Z`,
});

// 1 是一般任務；2 到 4 是請求，開的關的都有。
const ISSUES = [
  issue(1, "open", ["fac-ready"]),
  issue(2, "open", ["fac-upgrade", "fac-upgrade-confirm"]),
  issue(3, "closed", ["fac-upgrade-skip"]),
  issue(4, "closed", ["fac-upgrade"]),
  issue(5, "closed", []),
];

function github(): { source: ReadSource; routes: string[] } {
  const routes: string[] = [];
  const octokit: OctokitLike = {
    request: async (route, params = {}) => {
      routes.push(route);
      if (route === "GET /repos/{owner}/{repo}/issues/{issue_number}") {
        return { data: ISSUES.find((i) => i.number === params.issue_number) };
      }
      if (route !== "GET /repos/{owner}/{repo}/issues") throw new Error(`沒有假的 ${route}`);
      // GitHub 的 labels 是「全部都要有」。
      const wanted = typeof params.labels === "string" ? params.labels.split(",") : [];
      const data = ISSUES.filter(
        (i) => (params.state === "all" || i.state === params.state) && wanted.every((l) => i.labels.includes(l)),
      );
      return { data };
    },
  };
  return { source: createGithubSource({ octokit, owner: "o", repo: "r" }), routes };
}

const numbers = (list: { number: number }[]): number[] => list.map((t) => t.number);

const requests = [
  { number: 2, state: "open", labels: ["fac-upgrade", "fac-upgrade-confirm"], title: "t2", body: "b2" },
  { number: 3, state: "closed", labels: ["fac-upgrade-skip"], title: "t3", body: "b3" },
  { number: 4, state: "closed", labels: ["fac-upgrade"], title: "t4", body: "b4" },
];

describe("github 來源", () => {
  it("三種任務清單都不回升級與略過的請求", async () => {
    const { source } = github();
    expect(numbers(await source.listTasks())).toEqual([1, 5]);
    expect(numbers(await source.listOpenTasks())).toEqual([1]);
    expect(numbers(await source.listTasksSince!("2026-01-01T00:00:00Z"))).toEqual([5]);
  });

  it("單筆讀取回 deleted", async () => {
    const { source } = github();
    for (const n of [2, 3, 4]) expect(await source.getTask(n)).toEqual({ kind: "deleted" });
    expect(await source.getTask(1)).toMatchObject({ kind: "found" });
  });

  it("listUpgradeRequests 開的關的都回，依編號，只用 GET", async () => {
    const { source, routes } = github();
    expect(await source.listUpgradeRequests()).toEqual(requests);
    expect(routes.every((r) => r.startsWith("GET "))).toBe(true);
  });

  it("快取層照樣轉交，增量讀清單也不帶出請求", async () => {
    let now = 1_000_000;
    const cached = createCachedSource(github().source, () => now);
    expect(numbers(await cached.listTasks())).toEqual([1, 5]);
    now += 1000;
    // 增量讀回來的照建立時間由新到舊排。
    expect(numbers(await cached.listTasks())).toEqual([5, 1]);
    expect(await cached.listUpgradeRequests()).toEqual(requests);
    expect(await cached.getTask(2)).toEqual({ kind: "deleted" });
  });
});

describe("seed 來源", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "seed-upgrade-"));
    mkdirSync(join(dir, "issues"));
    for (const i of ISSUES) {
      writeFileSync(join(dir, "issues", `${i.number}.json`), JSON.stringify({ ...i, timeline: [] }));
    }
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("任務清單與單筆讀取一樣排掉", async () => {
    const source = createSeedSource(dir);
    expect(numbers(await source.listTasks()).sort()).toEqual([1, 5]);
    expect(numbers(await source.listOpenTasks())).toEqual([1]);
    expect(await source.getTask(2)).toEqual({ kind: "deleted" });
  });

  it("沒有預覽的升級檔就沒有請求", async () => {
    expect(await createSeedSource(dir).listUpgradeRequests()).toEqual([]);
  });
});
