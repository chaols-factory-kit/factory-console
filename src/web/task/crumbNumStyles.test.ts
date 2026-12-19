import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

const bodyOf = (selector: string): string => {
  const out: string[] = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].split(",").map((s) => s.trim()).includes(selector)) out.push(m[2]);
  }
  return out.join("\n");
};

describe("標題列的編號標籤垂直置中", () => {
  it("標籤框在列裡置中，框內的數字也置中", () => {
    expect(bodyOf(".crumb-self")).toMatch(/align-items:\s*center/);
    const body = bodyOf(".crumb-num");
    expect(body).toMatch(/align-items:\s*center/);
    expect(body).toMatch(/justify-content:\s*center/);
  });

  it("標籤往下推 1px，補英文小寫的中線比框低的那一段", () => {
    expect(bodyOf(".crumb-num")).toMatch(/transform:\s*translateY\(1px\)/);
  });
});
