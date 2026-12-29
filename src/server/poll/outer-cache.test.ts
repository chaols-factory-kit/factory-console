import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createLineContext } from "../main.ts";
import type { IssueRef, ReadSource } from "../source/types.ts";
import { lightReadAll } from "./light-read.ts";
import { createMemo } from "./memo.ts";

// 外迴圈任務的整理結果不暫存。specs/outer-loop-page 子任務 3。
const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const NOW = "2026-12-29T12:00:00Z";

const closed = (number: number, labels: string[]): IssueRef => ({
  number,
  title: `任務 ${number}`,
  body: "",
  state: "closed",
  labels,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-02T00:00:00Z",
});

describe("輪詢的已關任務暫存", () => {
  it("一般的任務用暫存，外迴圈任務不用", async () => {
    const reader = {
      listTasks: vi.fn(async () => [closed(1, []), closed(2, ["fac-outer"])]),
      listPulls: vi.fn(async () => []),
      listSpecFiles: vi.fn(async () => []),
      getTimeline: vi.fn(async () => []),
    } as unknown as ReadSource;
    const memo = createMemo();
    const spy = vi.spyOn(memo, "closedTask");
    await lightReadAll(reader, createLineContext({ source: "seed", local_path: ROOT }, ROOT), NOW, memo);
    expect(spy.mock.calls.map((c) => c[0])).toEqual([1]);
  });
});
