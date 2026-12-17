import { describe, expect, it } from "vitest";
import { parseRoute } from "../route.ts";
import { stationOfStep, stepHref } from "./stepHref.ts";
import type { StepKey } from "./steps.ts";

const ALL: StepKey[] = [
  "body", "triage", "spec", "implement", "review", "verify", "ship",
  "spec-requirements", "spec-ui", "spec-design", "spec-tasks",
];

describe("stepHref", () => {
  it("各步驟的網址", () => {
    expect(stepHref(12, "body")).toBe("#/task/12/body");
    expect(stepHref(12, "spec-requirements")).toBe("#/task/12/spec/requirements");
    expect(stepHref(12, "spec-ui")).toBe("#/task/12/spec/ui");
    expect(stepHref(12, "spec-design")).toBe("#/task/12/spec/design");
    expect(stepHref(12, "spec-tasks")).toBe("#/task/12/spec/tasks");
    expect(stepHref(12, "review")).toBe("#/task/12/review");
    expect(stepHref(12)).toBe("#/task/12");
  });
  it("與 parseRoute 互轉", () => {
    for (const k of ALL) {
      expect(parseRoute(stepHref(12, k))).toEqual({ page: "task", number: 12, raw: "12", station: k });
    }
  });
  it("stationOfStep：規格四份對到規格站，內文沒有站", () => {
    expect(stationOfStep("spec-ui")).toBe("spec");
    expect(stationOfStep("body")).toBeNull();
    expect(stationOfStep("ship")).toBe("ship");
  });
});
