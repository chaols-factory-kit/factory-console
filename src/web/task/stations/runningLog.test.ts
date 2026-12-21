import { describe, expect, it } from "vitest";
import { RUNNING_LOG_FALLBACK_AT, runningLogMode } from "./runningLog.ts";

describe("runningLogMode", () => {
  it("沒有動作、很少動作：整份", () => {
    expect(runningLogMode(0)).toBe("full");
    expect(runningLogMode(1)).toBe("full");
  });
  it("剛好在退回線：整份", () => {
    expect(runningLogMode(RUNNING_LOG_FALLBACK_AT)).toBe("full");
  });
  it("多一個：退回最近的動作", () => {
    expect(runningLogMode(RUNNING_LOG_FALLBACK_AT + 1)).toBe("recent");
  });
  it("退回線不低於 50（低於就整個放最近的動作，要改規格寫的做法）", () => {
    expect(RUNNING_LOG_FALLBACK_AT).toBeGreaterThanOrEqual(50);
  });
});
