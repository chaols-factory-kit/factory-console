import { describe, expect, it } from "vitest";
import { decisionTarget } from "./decision-target.ts";

describe("decisionTarget", () => {
  it("fac-ready 回 fac-ready，fac-needs-spec 回 fac-needs-spec", () => {
    expect(decisionTarget("fac-ready")).toBe("fac-ready");
    expect(decisionTarget("fac-needs-spec")).toBe("fac-needs-spec");
  });

  it("其他與 null 回 fac-triage", () => {
    expect(decisionTarget("fac-triage")).toBe("fac-triage");
    expect(decisionTarget("fac-in-pr")).toBe("fac-triage");
    expect(decisionTarget(null)).toBe("fac-triage");
  });
});
