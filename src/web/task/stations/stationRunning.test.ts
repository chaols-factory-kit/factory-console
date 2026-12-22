import { describe, expect, it } from "vitest";
import type { Task } from "../../../shared/model.ts";
import { stationRunning } from "./stationRunning.ts";

// specs/station-running-log/design.md 6.1 的表。
const NAME = { implement: "實作", review: "審查", verify: "驗證" } as const;
const KEYS = ["implement", "review", "verify"] as const;

function taskAt(current: string, state: "running" | "queued" | null): Task {
  return {
    number: 1,
    title: "t",
    body: "",
    status_labels: [],
    place: state === null ? null : { box: current, state, since: null },
    line: { current, stations: [{ station: current, visited: true, current: true }], edges: [] },
  } as unknown as Task;
}

describe("stationRunning", () => {
  for (const key of KEYS) {
    describe(NAME[key], () => {
      it("現在站是這一站而且在跑：true", () => {
        expect(stationRunning(taskAt(NAME[key], "running"), key)).toBe(true);
      });
      it("現在站是這一站但待派工：false", () => {
        expect(stationRunning(taskAt(NAME[key], "queued"), key)).toBe(false);
      });
      it("在跑的是別站：false", () => {
        const other = KEYS.find((k) => k !== key)!;
        expect(stationRunning(taskAt(NAME[other], "running"), key)).toBe(false);
      });
      it("place 為 null：false", () => {
        expect(stationRunning(taskAt(NAME[key], null), key)).toBe(false);
      });
    });
  }
});
