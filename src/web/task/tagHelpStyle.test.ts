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

describe("說明視窗的樣式（.tag-help-pop）", () => {
  const body = bodyOf(".tag-help-pop");

  it("陰影、底色、外框、圓角用原稿表上的變數", () => {
    expect(body).toMatch(/box-shadow:\s*var\(--mantine-shadow-md\)/);
    expect(body).toMatch(/background:\s*var\(--mantine-color-body\)/);
    expect(body).toMatch(/border:\s*1px solid var\(--mantine-color-default-border\)/);
    expect(body).toMatch(/border-radius:\s*8px/);
  });

  it("離標籤那一列 4px，往上開也是", () => {
    expect(body).toMatch(/top:\s*calc\(100% \+ 4px\)/);
    expect(bodyOf('.tag-help-pop[data-flip="up"]')).toMatch(/bottom:\s*calc\(100% \+ 4px\)/);
  });

  it("內距 14px、字大小 14px、行高 1.6", () => {
    expect(body).toMatch(/padding:\s*14px/);
    expect(body).toMatch(/font-size:\s*14px/);
    expect(body).toMatch(/line-height:\s*1\.6/);
  });

  it("絕對定位、左右貼齊列的兩邊、浮在選單那一層", () => {
    expect(body).toMatch(/position:\s*absolute/);
    expect(body).toMatch(/left:\s*0/);
    expect(body).toMatch(/right:\s*0/);
    expect(body).toMatch(/z-index:\s*300/);
    expect(body).toMatch(/box-sizing:\s*border-box/);
  });

  it("說明與標籤不折行", () => {
    expect(body).toMatch(/white-space:\s*nowrap/);
  });

  it("現在的值：底色 default-hover、說明的字加粗", () => {
    expect(bodyOf('.tag-help-pop [data-now="true"]')).toMatch(/background:\s*var\(--mantine-color-default-hover\)/);
    expect(bodyOf('.tag-help-pop [data-now="true"] .tag-help-means')).toMatch(/font-weight:\s*(600|700|bold)/);
  });

  it("沒有動畫", () => {
    const all = rules.filter((r) => r.selectors.some((s) => s.includes(".tag-help-pop") || s.includes(".tag-trigger")));
    expect(all.length).toBeGreaterThan(0);
    for (const r of all) expect(r.body).not.toMatch(/transition|animation/);
  });
});

describe("標籤按鈕（.tag-trigger）", () => {
  it("平常有透明外框，滑過與鍵盤聚焦換成預設外框色", () => {
    expect(bodyOf(".tag-trigger")).toMatch(/border:\s*1px solid transparent/);
    expect(bodyOf(".tag-trigger")).toMatch(/cursor:\s*pointer/);
    expect(bodyOf(".tag-trigger:hover")).toMatch(/border-color:\s*var\(--mantine-color-default-border\)/);
    expect(bodyOf(".tag-trigger:focus-visible")).toMatch(/border-color:\s*var\(--mantine-color-default-border\)/);
  });
});

describe("掛位置", () => {
  it(".info-row 是定位的基準", () => {
    expect(bodyOf(".info-facts .info-row")).toMatch(/position:\s*relative/);
  });
});
