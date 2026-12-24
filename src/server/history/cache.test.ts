import { describe, expect, it } from "vitest";
import type { CiJob, CiRun, ReadSource } from "../source/types.ts";
import { createCiCache } from "./cache.ts";

function reader(runs: CiRun[]): { reader: ReadSource; calls: { runs: number; jobs: number[] } } {
  const calls = { runs: 0, jobs: [] as number[] };
  const r = {
    listCiRuns: async () => {
      calls.runs++;
      return runs;
    },
    listCiJobs: async (id: number): Promise<CiJob[]> => {
      calls.jobs.push(id);
      return [{ id: id * 10, name: "test", status: "completed", conclusion: "success", url: "" }];
    },
  } as unknown as ReadSource;
  return { reader: r, calls };
}

const run = (id: number, status: CiRun["status"]): CiRun => ({ id, workflow: "CI", status, conclusion: status === "completed" ? "success" : null, at: "2026-12-01T00:00:00Z", url: "", head_sha: "a" });

describe("CI 快取", () => {
  it("跑完的 run 第二次不再讀它的 job；還在跑的每次重讀", async () => {
    const { reader: r, calls } = reader([run(1, "completed"), run(2, "in_progress")]);
    const cache = createCiCache();
    const first = await cache.runsFor(r, "task/7");
    expect(first.map((x) => x.jobs.length)).toEqual([1, 1]);
    await cache.runsFor(r, "task/7");
    await cache.runsFor(r, "task/7");
    expect(calls.jobs.filter((id) => id === 1)).toEqual([1]);
    expect(calls.jobs.filter((id) => id === 2)).toHaveLength(3);
    // 清單本身每次一次請求。
    expect(calls.runs).toBe(3);
  });

  it("來源沒有 CI 方法：回空清單，不丟錯", async () => {
    expect(await createCiCache().runsFor({} as ReadSource, "x")).toEqual([]);
  });

  it("失敗的幾行讀到就快取；空的不快取", async () => {
    const cache = createCiCache();
    let reads = 0;
    const read = async (): Promise<string[]> => (reads++, ["FAIL a"]);
    await cache.failureFor(5, read);
    await cache.failureFor(5, read);
    expect(reads).toBe(1);
    let empties = 0;
    await cache.failureFor(6, async () => (empties++, []));
    await cache.failureFor(6, async () => (empties++, []));
    expect(empties).toBe(2);
  });
});
