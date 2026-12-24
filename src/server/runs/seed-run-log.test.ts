import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { RunRecord } from "../../shared/run-record.ts";
import { readSeedRunRecord } from "./run-record-seed.ts";

// task-run-log B4：預覽初始資料裡五種輪各存在，形狀對（specs/task-run-log design 10）。
const SEED = join(resolve(import.meta.dirname, "..", "..", ".."), "seed");

function record(task: number, n: number): RunRecord {
  const r = readSeedRunRecord(SEED, task, n);
  expect(r?.status).toBe("ok");
  return (r as { status: "ok"; record: RunRecord }).record;
}

describe("seed 的 task-run-log 情境", () => {
  it("做完：26 個動作、1 個失敗、1 個被擋，有 summary、model、total", () => {
    const rec = record(9701, 1);
    const calls = rec.steps.flatMap((s) => s.calls);
    expect(calls).toHaveLength(26);
    expect(calls.filter((c) => c.status === "failed")).toHaveLength(1);
    expect(calls.filter((c) => c.status === "blocked")).toHaveLength(1);
    expect(rec.summary).not.toBeNull();
    expect(rec.model).not.toBeNull();
    expect(rec.total).not.toBeNull();
    expect(rec.alive).toBe("gone");
  });

  it("工人剛起來：alive 是 running，沒有動作", () => {
    const rec = record(9702, 1);
    expect(rec.alive).toBe("running");
    expect(rec.steps.flatMap((s) => s.calls)).toHaveLength(0);
  });

  it("讀不到：unreadable", () => {
    expect(readSeedRunRecord(SEED, 9703, 1)?.status).toBe("unreadable");
  });

  it("沒有存紀錄：no-record", () => {
    expect(readSeedRunRecord(SEED, 9703, 2)?.status).toBe("no-record");
  });

  it("跑著：alive 是 running，最後一個動作是進行中", () => {
    const rec = record(9704, 1);
    expect(rec.alive).toBe("running");
    const calls = rec.steps.flatMap((s) => s.calls);
    expect(calls.at(-1)?.status).toBe("pending");
  });
});
