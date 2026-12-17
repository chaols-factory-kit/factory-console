import { describe, expect, it } from "vitest";
import { formatCost, formatSpan, formatTokens, tokenTotal } from "./run-text.ts";

describe("run-text", () => {
  it("token 四個欄位都加", () => {
    expect(tokenTotal({ input: 1, output: 2, cache_read: 30, cache_creation: 400 })).toBe(433);
  });
  it("缺值回「沒有」，不是 0", () => {
    expect(formatCost(null)).toBe("沒有");
    expect(formatTokens(null)).toBe("沒有");
    expect(formatSpan(null)).toBe("沒有");
  });
  it("0 是 0，不是「沒有」", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatSpan(0)).toBe("0 分 0 秒");
  });
  it("費用永遠帶「約」", () => {
    expect(formatCost(1.234)).toBe("約 $1.23");
    expect(formatCost(0.004)).toBe("約 $0.00");
    expect(formatCost(0)).toBe("約 $0.00");
  });
  it("token 千分位", () => {
    expect(formatTokens(1234567)).toBe("1,234,567");
  });
  it("跑多久寫成分與秒", () => {
    expect(formatSpan(125_000)).toBe("2 分 5 秒");
    expect(formatSpan(59_400)).toBe("0 分 59 秒");
  });
});
