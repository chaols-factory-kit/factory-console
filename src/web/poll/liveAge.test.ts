import { describe, expect, it } from "vitest";
import { liveAgeText } from "./liveAge.ts";

const T0 = "2026-01-01T03:00:00Z";
const at = (secs: number): string => new Date(Date.parse(T0) + secs * 1000).toISOString();

describe("liveAgeText", () => {
  it("小於 60 秒寫秒", () => {
    expect(liveAgeText(at(0), T0)).toBe("0 秒前更新");
    expect(liveAgeText(at(59), T0)).toBe("59 秒前更新");
  });
  it("60 秒到不滿 1 小時寫分", () => {
    expect(liveAgeText(at(60), T0)).toBe("1 分前更新");
    expect(liveAgeText(at(3599), T0)).toBe("59 分前更新");
  });
  it("1 小時以上寫時，不往天走", () => {
    expect(liveAgeText(at(3600), T0)).toBe("1 時前更新");
    expect(liveAgeText(at(3600 * 50), T0)).toBe("50 時前更新");
  });
  it("秒數無條件捨去", () => {
    expect(liveAgeText(at(1.9), T0)).toBe("1 秒前更新");
  });
  it("lastOk 比 now 晚，當 0 秒", () => {
    expect(liveAgeText(T0, at(30))).toBe("0 秒前更新");
  });
  it("讀不懂回 null", () => {
    expect(liveAgeText("", T0)).toBeNull();
    expect(liveAgeText(T0, "")).toBeNull();
    expect(liveAgeText(T0, null)).toBeNull();
    expect(liveAgeText("壞掉", T0)).toBeNull();
  });
});
