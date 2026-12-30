import { describe, expect, it } from "vitest";
import type { QueueEvent } from "../../shared/queue.ts";
import type { IssueRef, MergeGroupRun, PullInfo, ReadSource } from "../source/types.ts";
import { readQueueInput } from "./queue.ts";

const issue = (n: number): IssueRef => ({
  number: n,
  title: `任務 ${n}`,
  body: "",
  state: "open",
  labels: ["fac-evidence"],
  created_at: "2026-12-14T00:00:00Z",
});

const pull = (n: number): PullInfo => ({
  number: n + 1000,
  title: "",
  body: "",
  branch: `task/${n}`,
  state: "open",
  head_sha: "abc1234",
  ci: "success",
  reviews: [],
  comments: [],
});

const REMOVED_AT = "2026-12-14T02:00:00Z";

// 假的讀取來源：經過的 ci_url 從 runs 比對（與 github.ts 同一條規則的簡化版），這樣共用與不共用能逐個比。
function fakeReader(opts: { runs?: MergeGroupRun[]; runsFail?: boolean; withRuns?: boolean }) {
  const counts = { getMergeGroupRuns: 0, getQueueTrail: 0, sharedPassed: 0 };
  const readRuns = async (): Promise<MergeGroupRun[]> => {
    counts.getMergeGroupRuns++;
    if (opts.runsFail) return [];
    return opts.runs ?? [];
  };
  const reader = {
    getMergeQueue: async () => ({ status: "ok" as const, entries: [] }),
    getQueueTrail: async (n: number, shared?: Promise<MergeGroupRun[]>) => {
      counts.getQueueTrail++;
      if (shared) counts.sharedPassed++;
      const runs = await (shared ?? readRuns());
      const run = runs.find((r) => r.branch.includes(`/pr-${n}-`));
      const events: QueueEvent[] = [
        { at: "2026-12-14T01:00:00Z", kind: "enqueued", reason: null, ci_url: null },
        { at: REMOVED_AT, kind: "removed", reason: "FAILED_CHECKS", ci_url: run?.url ?? null },
      ];
      return { status: "ok" as const, events, enqueued: 1, removed: 1 };
    },
    ...(opts.withRuns === false ? {} : { getMergeGroupRuns: readRuns }),
  } as unknown as ReadSource;
  return { reader, counts };
}

const tasks = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

describe("readQueueInput：合併檢查用時", () => {
  const FIVE = [6, 6, 7, 8, 9].map((m) => m * 60_000);

  function reader(entries: number[], durations: () => Promise<number[]>) {
    const counts = { durations: 0 };
    const r = {
      getMergeQueue: async () => ({
        status: "ok" as const,
        entries: entries.map((p, i) => ({ pull: p, position: i + 1, state: "QUEUED" })),
      }),
      getMergeCheckDurations: () => {
        counts.durations++;
        return durations();
      },
    } as unknown as ReadSource;
    return { r, counts };
  }

  it("沒有 PR 在佇列就不讀", async () => {
    const { r, counts } = reader([], async () => FIVE);
    const input = await readQueueInput(r, [issue(1)], [pull(1)]);
    expect(counts.durations).toBe(0);
    expect(input?.state).toEqual({ status: "ok", entries: [] });
  });

  it("佇列裡只有已經不是開著的 PR，也不讀", async () => {
    const { r, counts } = reader([1001], async () => FIVE);
    await readQueueInput(r, [issue(1)], [{ ...pull(1), state: "merged" }]);
    expect(counts.durations).toBe(0);
  });

  it("有開著的 PR 在佇列：讀一次，state 帶 typical", async () => {
    const { r, counts } = reader([1001, 1002], async () => FIVE);
    const input = await readQueueInput(r, [issue(1), issue(2)], [pull(1), pull(2)]);
    expect(counts.durations).toBe(1);
    expect(input?.state).toMatchObject({ status: "ok", typical: { min: 6, max: 9 } });
  });

  it("不到 5 次：不放 typical", async () => {
    const { r } = reader([1001], async () => FIVE.slice(1));
    const input = await readQueueInput(r, [issue(1)], [pull(1)]);
    expect(input?.state && "typical" in input.state).toBe(false);
  });

  it("用時讀失敗：佇列照樣是 ok，不放 typical", async () => {
    const { r } = reader([1001], () => Promise.reject(new Error("boom")));
    const input = await readQueueInput(r, [issue(1)], [pull(1)]);
    expect(input?.state.status).toBe("ok");
    expect(input?.state && "typical" in input.state).toBe(false);
  });
});

describe("readQueueInput：執行清單只讀一次", () => {
  for (const count of [1, 3, 10]) {
    it(`要讀經過的 PR 為 ${count} 個時，執行清單只讀 1 次`, async () => {
      const { reader, counts } = fakeReader({});
      const input = await readQueueInput(reader, tasks(count).map(issue), tasks(count).map(pull));
      expect(counts.getMergeGroupRuns).toBe(1);
      expect(counts.getQueueTrail).toBe(count);
      expect(counts.sharedPassed).toBe(count);
      expect(input?.trails.size).toBe(count);
    });
  }

  it("0 個時不讀執行清單", async () => {
    const { reader, counts } = fakeReader({});
    await readQueueInput(reader, [], []);
    expect(counts.getMergeGroupRuns).toBe(0);
    expect(counts.getQueueTrail).toBe(0);
  });

  it("執行清單讀失敗時經過照常，ci_url 為空", async () => {
    const { reader } = fakeReader({ runsFail: true });
    const input = await readQueueInput(reader, [issue(1)], [pull(1)]);
    const events = input?.trails.get(1001);
    expect(events).toHaveLength(2);
    expect(events?.[1]?.ci_url).toBeNull();
  });

  it("執行清單的 Promise 拒絕時也不丟例外", async () => {
    const reader = {
      getMergeQueue: async () => ({ status: "ok" as const, entries: [] }),
      getMergeGroupRuns: () => Promise.reject(new Error("boom")),
      getQueueTrail: async () => ({ status: "ok" as const, events: [], enqueued: 0, removed: 0 }),
    } as unknown as ReadSource;
    const input = await readQueueInput(reader, [issue(1)], [pull(1)]);
    expect(input?.trails.get(1001)).toEqual([]);
  });

  it("經過帶合併時間的 PR 收進 merged；沒帶的不收", async () => {
    const reader = {
      getMergeQueue: async () => ({ status: "ok" as const, entries: [] }),
      getQueueTrail: async (n: number) => ({
        status: "ok" as const,
        events: [],
        enqueued: 0,
        removed: 0,
        ...(n === 1001 ? { merged_at: REMOVED_AT } : {}),
      }),
    } as unknown as ReadSource;
    const input = await readQueueInput(reader, [issue(1), issue(2)], [pull(1), pull(2)]);
    expect([...(input?.merged ?? [])]).toEqual([[1001, REMOVED_AT]]);
  });

  it("共用與不共用，逐個 PR 的事件相同", async () => {
    const runs: MergeGroupRun[] = [1, 2, 3].map((n) => ({
      branch: `gh-readonly-queue/main/pr-${n + 1000}-abc`,
      at: "2026-12-14T02:01:00Z",
      url: `https://ci/${n}`,
    }));
    const shared = fakeReader({ runs });
    const solo = fakeReader({ runs, withRuns: false });
    const a = await readQueueInput(shared.reader, tasks(3).map(issue), tasks(3).map(pull), 0);
    const b = await readQueueInput(solo.reader, tasks(3).map(issue), tasks(3).map(pull), 0);
    expect(shared.counts.getMergeGroupRuns).toBe(1);
    expect(solo.counts.getMergeGroupRuns).toBe(3);
    expect([...(a?.trails ?? [])]).toEqual([...(b?.trails ?? [])]);
    expect(a?.trails.get(1002)?.[1]?.ci_url).toBe("https://ci/2");
  });
});
