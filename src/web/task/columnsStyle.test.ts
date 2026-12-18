import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

const rules: Array<{ selectors: string[]; body: string }> = [];
for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  rules.push({ selectors: m[1].split(",").map((s) => s.trim()), body: m[2] });
}
const bodyOf = (selector: string): string =>
  rules
    .filter((r) => r.selectors.includes(selector))
    .map((r) => r.body)
    .join("\n");
const bg = (selector: string): string | undefined =>
  bodyOf(selector).match(/(?:^|[;\s])background:\s*([^;]+);/)?.[1].trim();

describe("任務頁三欄的區分樣式", () => {
  it.each([".three-col-left", ".three-col-mid", ".three-col-right"])("%s 有底色與邊框", (sel) => {
    expect(bg(sel), sel).toBeDefined();
    expect(bodyOf(sel), sel).toMatch(/border:\s*1px solid var\(--mantine-color-default-border\)/);
  });

  it("左右欄的底色跟中間欄不同", () => {
    expect(bg(".three-col-left")).not.toBe(bg(".three-col-mid"));
    expect(bg(".three-col-right")).not.toBe(bg(".three-col-mid"));
  });

  it("顏色吃主題變數，兩個主題都跟著變", () => {
    for (const sel of [".three-col-left", ".three-col-mid", ".three-col-right"]) {
      expect(bodyOf(sel), sel).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    }
  });
});
