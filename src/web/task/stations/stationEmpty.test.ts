import { describe, expect, it } from "vitest";
import type { Task } from "../../../shared/model.ts";
import { stationEmpty } from "./stationEmpty.ts";

const NAME = { implement: "實作", review: "審查", verify: "驗證" } as const;
const KEYS = ["implement", "review", "verify"] as const;

function task(over: { current?: string; state?: "running" | "queued"; pulls?: number; level?: string }): Task {
  const current = over.current ?? "上線";
  return {
    number: 1,
    title: "t",
    body: "",
    status_labels: [],
    place: { box: current, state: over.state ?? "queued", since: null },
    pulls: Array.from({ length: over.pulls ?? 0 }, (_, i) => ({ number: i + 1 })),
    severity: { level: over.level ?? "normal" },
    line: { current, stations: [{ station: current, visited: true, current: true }], edges: [] },
  } as unknown as Task;
}

describe("stationEmpty", () => {
  for (const key of KEYS) {
    describe(NAME[key], () => {
      it("沒在跑、沒有 PR：true", () => {
        expect(stationEmpty(task({}), key)).toBe(true);
      });
      it("有 PR：false", () => {
        expect(stationEmpty(task({ pulls: 1 }), key)).toBe(false);
      });
      it("正在跑：false", () => {
        expect(stationEmpty(task({ current: NAME[key], state: "running" }), key)).toBe(false);
      });
    });
  }
  it("審查站難撤銷 × 大範圍：有逐行讀 diff，不算空", () => {
    expect(stationEmpty(task({ level: "major" }), "review")).toBe(false);
    expect(stationEmpty(task({ level: "major" }), "implement")).toBe(true);
  });
});
