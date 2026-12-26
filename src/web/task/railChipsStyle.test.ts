import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

const rules: Array<{ selectors: string[]; body: string }> = [];
for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  rules.push({ selectors: m[1]!.split(",").map((s) => s.trim()), body: m[2]! });
}
const bodyOf = (selector: string): string =>
  rules
    .filter((r) => r.selectors.includes(selector))
    .map((r) => r.body)
    .join("\n");

describe("右欄「這筆任務」的 chip 列樣式", () => {
  it("值那一側可換行", () => {
    expect(bodyOf(".info-facts dd")).toMatch(/flex-wrap:\s*wrap/);
  });

  it("欄位名不換行", () => {
    expect(bodyOf(".info-facts dt")).toMatch(/white-space:\s*nowrap/);
  });

  it("chip 不從中間斷開", () => {
    expect(bodyOf(".info-facts .chip")).toMatch(/white-space:\s*nowrap/);
  });
});
