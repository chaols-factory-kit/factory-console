import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { DispatchRecord, Task } from "../../shared/model.ts";
import { createLineContext } from "../main.ts";
import type { LineContext } from "../routes/read.ts";
import type { PullInfo, ReadSource } from "../source/types.ts";
import { lightReadAll as lightRead } from "./light-read.ts";
import { createMemo } from "./memo.ts";
import { slimClosed } from "./slim.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const OLD = "2026-01-01T00:00:00Z";
const NEW = "2026-01-02T00:00:00Z";
const NOW = "2026-01-10T12:00:00Z";
const base = createLineContext({ source: "seed", local_path: ROOT }, ROOT);

function issue(number: number, state: "open" | "closed", updated_at = OLD) {
  return {
    number,
    title: `任務 ${number}`,
    body: "內文",
    state,
    labels: state === "open" ? ["fac-in-pr"] : ["fac-kind-bug"],
    created_at: OLD,
    updated_at,
    ...(state === "closed" ? { closed_at: OLD } : {}),
  };
}

function pull(number: number, branch: string, updated_at = OLD): PullInfo {
  return {
    number,
    title: `PR ${number}`,
    body: "",
    branch,
    state: "merged",
    head_sha: "abc",
    ci: { state: "none", checks: [] } as never,
    reviews: [],
    comments: [],
    updated_at,
  };
}

// 可以在測試中途改的世界。builds = 這一輪整理了幾筆（toTask 每次都讀一次派工紀錄）。
function world() {
  const w = {
    issues: [issue(1, "closed"), issue(2, "closed"), issue(3, "open")],
    pulls: [] as PullInfo[],
    records: {} as Record<number, DispatchRecord>,
    traced: new Set<number>(),
    dispatchReads: 0,
    timelineReads: 0,
  };
  const reader = {
    listTasks: async () => w.issues,
    getTimeline: async () => {
      w.timelineReads++;
      return [];
    },
    listPulls: async () => w.pulls,
    listSpecFiles: async () => [],
  } as unknown as ReadSource;
  const line: LineContext = {
    ...base,
    dispatchRecords: () => {
      w.dispatchReads++;
      return w.records;
    },
    traces: () => ({ get: (task) => (w.traced.has(task) ? [{ round: 1, tools: [], tokens: null, duration_ms: null } as never] : []) }),
  };
  const memo = createMemo();
  // 回傳這一輪整理了幾筆。每一輪先讀一次派工紀錄做指紋，其餘每整理一筆讀一次（開著的任務永遠整理）。
  async function poll(): Promise<{ tasks: Task[]; built: number }> {
    w.dispatchReads = 0;
    const r = await lightRead(reader, line, NOW, memo);
    return { tasks: r.tasks, built: w.dispatchReads - 1 };
  }
  return { w, poll };
}

describe("slimClosed", () => {
  it("開著的任務是同一個物件；關掉的帶 slim，stations 與 edges 是空的", () => {
    const open = fullTask(3, "open");
    const closed = fullTask(1, "closed");
    const out = slimClosed([closed, open]);
    expect(out[1]).toBe(open);
    expect(out[0]?.slim).toBe(true);
    expect(out[0]?.line.stations).toEqual([]);
    expect(out[0]?.line.edges).toEqual([]);
    expect(closed.line.stations.length).toBe(1); // 輸入沒被改
  });

  it("summary 等於舊算法對完整版算出的兩個數字；開著的沒有 summary；沒有紀錄得 0、0", () => {
    const closed = fullTask(1, "closed");
    closed.line.stations = [{ station: "a", visited: true }, { station: "b", visited: true }, { station: "c", visited: false }] as never;
    closed.line.edges = [
      { from: "a", to: "b", required: true, count: 5 },
      { from: "b", to: "a", required: false, count: 2 },
      { from: "c", to: "a", required: false, count: 3 },
    ] as never;
    const visited = closed.line.stations.filter((s) => s.visited).length;
    const back = closed.line.edges.filter((e) => !e.required).reduce((n, e) => n + e.count, 0);
    const empty = fullTask(2, "closed");
    empty.line.stations = [];
    empty.line.edges = [];
    const open = fullTask(3, "open");
    const out = slimClosed([closed, empty, open]);
    expect(out[0]?.line.summary).toEqual({ visited, back });
    expect(out[0]?.line.summary).toEqual({ visited: 2, back: 5 });
    expect(out[1]?.line.summary).toEqual({ visited: 0, back: 0 });
    expect(out[2]).toBe(open);
    expect(out[2]?.line.summary).toBeUndefined();
  });

  it("lightRead 的輸出：關掉的瘦、開著的完整", async () => {
    const { poll } = world();
    const { tasks } = await poll();
    expect(tasks.filter((t) => t.slim).map((t) => t.number)).toEqual([1, 2]);
    expect(tasks.find((t) => t.number === 3)?.line.stations.length).toBeGreaterThan(0);
  });

  it("Requirement 1.1 列的欄位逐一與完整版相等", () => {
    const { line, ...rest } = fullTask(1, "closed");
    const [slim] = slimClosed([{ ...rest, line }]);
    const s = slim as Task;
    for (const k of ["number", "title", "state", "status_labels", "kind_labels", "severity", "place", "closed_at"] as const) {
      expect(s[k]).toBe(rest[k]);
    }
    // pulls：除了 rounds（只在完整版）之外逐欄相同。
    expect(s.pulls).toEqual(rest.pulls.map(({ rounds: _r, ...p }) => p));
    const { stations: _s, edges: _e, ...keep } = line;
    // summary 是精簡版多帶的（design 6.1），不在「逐欄相同」的範圍
    const { stations: _s2, edges: _e2, summary: _sum, ...kept } = s.line;
    expect(kept).toEqual(keep);
  });
});

function fullTask(n: number, state: "open" | "closed"): Task {
  return {
    number: n,
    title: "t",
    body: "b",
    state,
    status_labels: ["x"],
    kind_labels: ["fac-kind-bug"],
    severity: { level: "normal" } as never,
    line: {
      stations: [{ station: "分辨" } as never],
      edges: [{ from: "a", to: "b" } as never],
      current: null,
      previous_state: null,
      anomaly: false,
      anomaly_reasons: [],
      unknown_labels: [],
      waiting: [],
      waiting_items: [],
    },
    label_events: [],
    place: null,
    pulls: [],
    ...(state === "closed" ? { closed_at: OLD } : {}),
  };
}

describe("已關掉任務的暫存", () => {
  it("沒變就不重算：暖的第二次只整理開著的，也沒有再讀時間線", async () => {
    const { w, poll } = world();
    const first = await poll();
    expect(first.built).toBe(3);
    const reads = w.timelineReads;
    const second = await poll();
    expect(second.built).toBe(1);
    expect(w.timelineReads).toBe(reads);
    expect(second.tasks).toEqual(first.tasks);
  });

  it("updated_at 變了就重算", async () => {
    const { w, poll } = world();
    await poll();
    w.issues[0] = issue(1, "closed", NEW);
    expect((await poll()).built).toBe(2);
  });

  it("state 變了就重算（關掉 → 開著）", async () => {
    const { w, poll } = world();
    await poll();
    w.issues[0] = issue(1, "open");
    const r = await poll();
    expect(r.built).toBe(2);
    expect(r.tasks[0]?.slim).toBeUndefined();
  });

  it("動作紀錄新增就重算", async () => {
    const { w, poll } = world();
    await poll();
    w.traced.add(1);
    expect((await poll()).built).toBe(2);
  });

  it("派工紀錄變了就重算", async () => {
    const { w, poll } = world();
    await poll();
    w.records[2] = { raw: "x" };
    expect((await poll()).built).toBe(2);
  });

  it("PR 變了就重算", async () => {
    const { w, poll } = world();
    await poll();
    w.pulls = [pull(101, "task/1")];
    expect((await poll()).built).toBe(2);
    w.pulls = [pull(101, "task/1", NEW)];
    expect((await poll()).built).toBe(2);
  });

  it("沒給 memo（seed 模式）每一輪都全部整理", async () => {
    const { w } = world();
    let reads = 0;
    const line: LineContext = { ...base, dispatchRecords: () => (reads++, w.records) };
    const reader = { listTasks: async () => w.issues, getTimeline: async () => [], listPulls: async () => [], listSpecFiles: async () => [] } as unknown as ReadSource;
    await lightRead(reader, line, NOW);
    await lightRead(reader, line, NOW);
    expect(reads).toBe(6);
  });
});
