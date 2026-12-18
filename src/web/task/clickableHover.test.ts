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

const CLICKABLE_STEP = '.step-tab:not([aria-disabled="true"])';

describe("任務頁能點的地方有 hover 與手指游標", () => {
  it("左欄能點的格子是手指游標，有 hover 底色", () => {
    expect(bodyOf(CLICKABLE_STEP)).toMatch(/cursor:\s*pointer/);
    expect(bodyOf(`${CLICKABLE_STEP}:hover`)).toMatch(/background:/);
  });

  it("選中的格子 hover 也有變化", () => {
    expect(bodyOf(`.step-tab.line-tab-selected:not([aria-disabled="true"]):hover`)).toMatch(/background:/);
  });

  it("不能點的格子不設手指游標", () => {
    expect(bodyOf(".step-tab")).not.toMatch(/cursor:\s*pointer/);
  });

  it("標題列的按鈕、連結有手指游標與 hover", () => {
    expect(bodyOf(".three-col-head-goto")).toMatch(/cursor:\s*pointer/);
    expect(bodyOf(".three-col-head-goto:hover")).toMatch(/background:/);
    expect(bodyOf(".three-col-head-line a")).toMatch(/cursor:\s*pointer/);
    expect(bodyOf(".three-col-head-line a:hover")).toMatch(/background:/);
    expect(bodyOf(".parent-line")).toMatch(/cursor:\s*pointer/);
    expect(bodyOf(".parent-line:hover")).toMatch(/text-decoration:\s*underline/);
  });
});
