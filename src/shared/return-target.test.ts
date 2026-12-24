import { describe, expect, it } from "vitest";
import { returnTarget } from "./return-target.ts";

describe("returnTarget", () => {
  it("審查與驗證的三個標籤回 fac-ready，不管 previous 是什麼", () => {
    for (const current of ["fac-review-clean", "fac-review-flagged", "fac-evidence"]) {
      expect(returnTarget(current, "fac-in-pr")).toBe("fac-ready");
      expect(returnTarget(current, null)).toBe("fac-ready");
    }
  });

  it("其他標籤回 previous", () => {
    expect(returnTarget("fac-in-pr", "fac-ready")).toBe("fac-ready");
    expect(returnTarget("fac-needs-decision", "fac-triage")).toBe("fac-triage");
    expect(returnTarget("fac-in-pr", null)).toBeNull();
  });
});
