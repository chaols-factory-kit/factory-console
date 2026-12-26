import { describe, expect, it } from "vitest";
import { isQueueChecking } from "../../shared/handling.ts";
import type { QueueInput } from "../line/queue.ts";
import type { DispatchTable } from "../line/table.ts";
import type { IssueRef, PullInfo } from "../source/types.ts";
import { toTask, type LineContext } from "./read.ts";

// 任務帶 queue_check 的條件（specs/load-queue-late/design.md Boundary A）。
const table: DispatchTable = {
  entries: { "fac-evidence": ["fac-ship", "evidence"] },
  statusLabels: new Set(["fac-evidence", "fac-in-pr"]),
  nodeOf: (label: string) => ({ kind: "station", station: label === "fac-in-pr" ? "審查" : "驗證" }),
} as unknown as DispatchTable;

const line: LineContext = { table, dispatchRecords: () => ({}), account: "bot", traces: () => ({ get: () => [] }) };

const issue = (label: string): IssueRef =>
  ({ number: 7, title: "t", body: "", state: "open", labels: [label], comments: [] }) as unknown as IssueRef;

const pull = (state: "open" | "merged"): PullInfo =>
  ({ number: 9, branch: "task/7", body: "", state, ci: "success", head_sha: "abc", comments: [] }) as unknown as PullInfo;

const input = (state: QueueInput["state"]): QueueInput => ({ state, trails: new Map(), now: 0 });

const build = (queue: QueueInput | undefined, label = "fac-evidence", pulls = [pull("open")]) =>
  toTask(issue(label), [], pulls, [], line, { get: () => [] }, queue);

describe("toTask 的 queue_check", () => {
  it("還沒讀到：帶 pending，PR 上沒有 queue", () => {
    const task = build(input({ status: "pending" }));
    expect(task.queue_check).toEqual({ status: "pending" });
    expect(task.pulls[0]).not.toHaveProperty("queue");
    expect(task.place?.box).toBe("驗證關卡");
    expect(isQueueChecking(task)).toBe(true);
  });

  it("讀失敗：帶 unreadable 與原因，不算還沒定", () => {
    const task = build(input({ status: "unreadable", reason: "502 Bad Gateway" }));
    expect(task.queue_check).toEqual({ status: "unreadable", reason: "502 Bad Gateway" });
    expect(isQueueChecking(task)).toBe(false);
  });

  it("讀到了：沒有這個欄位", () => {
    expect(build(input({ status: "ok", entries: [] }))).not.toHaveProperty("queue_check");
  });

  it("沒有合併佇列：沒有這個欄位", () => {
    expect(build(input({ status: "off" }))).not.toHaveProperty("queue_check");
  });

  it("讀取來源沒有讀佇列的能力：沒有這個欄位", () => {
    expect(build(undefined)).not.toHaveProperty("queue_check");
  });

  it("不在驗證關卡：沒有這個欄位", () => {
    expect(build(input({ status: "pending" }), "fac-in-pr")).not.toHaveProperty("queue_check");
  });

  it("沒有開著的 PR：沒有這個欄位", () => {
    expect(build(input({ status: "pending" }), "fac-evidence", [pull("merged")])).not.toHaveProperty("queue_check");
    expect(build(input({ status: "unreadable", reason: "x" }), "fac-evidence", [])).not.toHaveProperty("queue_check");
  });
});
