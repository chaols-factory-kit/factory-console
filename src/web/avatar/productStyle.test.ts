import { describe, expect, it } from "vitest";
import { repoInitials } from "../nav/repoInitials.ts";
import { hashName, productStyle } from "./productStyle.ts";

// docs/design/product-avatar/README.md 的「固定的對照」。算法一改這六列會紅，這是刻意的。
const TABLE = [
  ["factory-console", 3964198783, "#52bd28", 3, "#2688d9", 2, "#000", "FC"],
  ["blog-site", 678176665, "#bd6628", 3, "#4726d9", 3, "#000", "BS"],
  ["shop-admin", 50943155, "#7f28bd", 2, "#26d950", 0, "#fff", "SA"],
  ["photo-album", 1063485883, "#28bd93", 0, "#d92665", 3, "#000", "PA"],
  ["team-calendar", 3264788693, "#28bdac", 0, "#d97726", 0, "#000", "TC"],
  ["note-app", 803887142, "#bd28b8", 0, "#82d926", 3, "#fff", "NA"],
] as const;

describe("productStyle 固定對照", () => {
  for (const [name, h, base, shape, ring, pattern, ink, initials] of TABLE) {
    it(name, () => {
      expect(hashName(name)).toBe(h);
      const s = productStyle(name);
      expect(s.base).toBe(base);
      expect(s.shape).toBe(shape);
      expect(s.ring).toBe(ring);
      expect(s.pattern).toBe(pattern);
      expect(s.ink).toBe(ink);
      expect(repoInitials(name)).toBe(initials);
    });
  }
});

describe("productStyle", () => {
  it("同名同樣式", () => {
    expect(productStyle("shop-admin")).toEqual(productStyle("shop-admin"));
  });
  it("黑字花紋只變淺，白字花紋只變深", () => {
    expect(productStyle("factory-console").patternColor).toBe("#fff7");
    expect(productStyle("shop-admin").patternColor).toBe("#0004");
  });
  it("非 ASCII 照 UTF-8 位元組算，不丟錯、結果穩定", () => {
    const a = productStyle("工廠-控制台");
    expect(a).toEqual(productStyle("工廠-控制台"));
    expect(a.base).toMatch(/^#[0-9a-f]{6}$/);
    expect(hashName("工廠")).not.toBe(hashName("工"));
  });
});
