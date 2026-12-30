import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dayOf, formatClock, formatTime } from "./time.ts";
import { versionLabel } from "./version/versionLabel.ts";

const ISO = "2026-12-11T23:30:00Z";

describe("本地時間格式化（跨日）", () => {
  let before: string | undefined;
  beforeEach(() => {
    before = process.env.TZ;
  });
  afterEach(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });

  it("TZ=Asia/Taipei：UTC 23:30 是隔天 07:30", () => {
    process.env.TZ = "Asia/Taipei";
    expect(formatTime(ISO)).toBe("2026-12-12 07:30");
    expect(formatClock(ISO)).toBe("07:30");
    expect(versionLabel(ISO)).toBe("12-12 07:30");
    expect(dayOf(ISO)).toBe("2026-12-12");
  });

  it("TZ=America/Los_Angeles：UTC 23:30 是同日 15:30", () => {
    process.env.TZ = "America/Los_Angeles";
    expect(formatTime(ISO)).toBe("2026-12-11 15:30");
    expect(formatClock(ISO)).toBe("15:30");
    expect(versionLabel(ISO)).toBe("12-11 15:30");
    expect(dayOf(ISO)).toBe("2026-12-11");
  });

  it("輸出不含 UTC", () => {
    for (const s of [formatTime(ISO), formatClock(ISO), versionLabel(ISO), dayOf(ISO)]) {
      expect(s).not.toContain("UTC");
    }
  });

  it("讀不懂的字串原樣回；dayOf(null) 回「—」", () => {
    expect(formatTime("abc")).toBe("abc");
    expect(formatClock("abc")).toBe("abc");
    expect(versionLabel("abc")).toBe("abc");
    expect(dayOf("abc")).toBe("abc");
    expect(dayOf(null)).toBe("—");
  });
});
