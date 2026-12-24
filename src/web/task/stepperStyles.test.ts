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

describe("左欄 stepper 的 padding 與子站 L（task-head-stepper 第 3 塊）", () => {
  it("每一格上下 8、左右 10", () => {
    expect(bodyOf(".line-tab.step-tab")).toMatch(/padding:\s*8px 10px\s*;/);
  });

  it("主線 left 是 22px", () => {
    expect(bodyOf(".line-tab.step-tab::after")).toMatch(/left:\s*22px/);
    expect(bodyOf(".line-tab.step-tab::before")).toMatch(/top:\s*-6px/);
  });

  it("子站往右推 36px，圓點 margin-left 是 0", () => {
    expect(bodyOf(".line-tab.step-tab-doc")).toMatch(/padding-left:\s*36px/);
    expect(bodyOf(".step-tab-doc .step-dot")).toMatch(/margin-left:\s*0\s*;/);
  });

  it("子站的 ::before 是圓角 L，走過的換綠", () => {
    const body = bodyOf(".line-tab.step-tab-doc::before");
    expect(body).toMatch(/border-bottom-left-radius:\s*9px/);
    expect(body).toMatch(/border-left:\s*2px solid/);
    expect(body).toMatch(/border-bottom:\s*2px solid/);
    expect(bodyOf('.line-tab.step-tab-doc[data-link="done"]::before')).toMatch(/border-color:[^;]*green/);
  });

  it("中欄 stepper：時間靠右、窄容器換行、骨架樣式、按鈕貼底（task-stepper-2 第 2 塊）", () => {
    expect(bodyOf(".stepper-time")).toMatch(/margin-left:\s*auto/);
    expect(bodyOf(".stepper")).toMatch(/container-type:\s*inline-size/);
    expect(css).toMatch(/@container[^{]*max-width[^{]*\{[\s\S]*?\.stepper-time/);
    expect(bodyOf(".stepper-skel-bar")).toMatch(/animation:/);
    expect(bodyOf(".stepper-actions")).toMatch(/position:\s*sticky/);
    expect(bodyOf(".stepper-actions")).toMatch(/bottom:\s*0/);
  });

  it("輪標題的時間：箭頭與兩邊的時間垂直置中", () => {
    expect(bodyOf(".stepper-round-time")).toMatch(/align-items:\s*center\s*;/);
  });

  it("舊的橫線沒有了", () => {
    expect(css).not.toMatch(/\.step-tab-doc\s+\.step-dot::before/);
    expect(css).not.toMatch(/\.step-tab-doc\[data-out="done"\]\s+\.step-dot::before/);
  });
});
