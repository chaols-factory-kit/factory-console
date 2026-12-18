import { describe, expect, it } from "vitest";
import { rereadDelayMs } from "./backoff.ts";

describe("rereadDelayMs", () => {
  it("0 次失敗回 baseMs", () => {
    expect(rereadDelayMs(0, 10_000)).toBe(10_000);
  });
  it("負數當 0", () => {
    expect(rereadDelayMs(-1, 10_000)).toBe(10_000);
  });
  it("1、2、3 次失敗：20、40、80 秒", () => {
    expect(rereadDelayMs(1, 10_000)).toBe(20_000);
    expect(rereadDelayMs(2, 10_000)).toBe(40_000);
    expect(rereadDelayMs(3, 10_000)).toBe(80_000);
  });
  it("超過 5 分鐘回 300 秒", () => {
    expect(rereadDelayMs(5, 10_000)).toBe(300_000);
    expect(rereadDelayMs(50, 10_000)).toBe(300_000);
  });
  it("baseMs 大於 300 秒：回 baseMs，不縮短", () => {
    expect(rereadDelayMs(0, 400_000)).toBe(400_000);
    expect(rereadDelayMs(3, 400_000)).toBe(400_000);
  });
});
