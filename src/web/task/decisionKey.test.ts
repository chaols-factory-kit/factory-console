import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { decisionKey } from "./decisionKey.ts";
import { ACTION, STATION, WHO } from "./decisionLine.ts";

const at = "2026-12-20T00:19:00";
const a = { station: "spec", at, what: "x", result: "a", who: "auto" } as const;
const b = { station: "spec", at, what: "x", result: "b", who: "owner" } as const;

describe("decisionKey", () => {
  it("同一時間的兩筆決定得到不同的 key", () => {
    const task = { decisions: [a, b] } as unknown as Task;
    expect(decisionKey(task, a)).toBe("d-0");
    expect(decisionKey(task, b)).toBe("d-1");
  });
  it("decisions 是 undefined 時不丟錯", () => {
    const task = {} as unknown as Task;
    expect(() => decisionKey(task, a)).not.toThrow();
  });
  it("三張表匯出", () => {
    expect(STATION.spec).toBe("規格");
    expect(ACTION.verify).toBe("合併");
    expect(WHO.unknown).toBe("");
  });
});
