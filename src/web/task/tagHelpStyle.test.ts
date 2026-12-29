import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 選單的樣式在 tagHelp.module.css，標籤按鈕與掛位置的那一列在 styles.css。
function parse(url: string): Array<{ selectors: string[]; body: string }> {
  const css = readFileSync(new URL(url, import.meta.url), "utf8");
  return [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1]!.split(",").map((s) => s.trim()),
    body: m[2]!,
  }));
}
const menu = parse("./tagHelp.module.css");
const global = parse("../styles.css");
const bodyIn = (rules: typeof menu, selector: string): string =>
  rules
    .filter((r) => r.selectors.includes(selector))
    .map((r) => r.body)
    .join("\n");
const bodyOf = (selector: string): string => bodyIn(menu, selector);
const LINE = /1px solid var\(--mantine-color-default-border\)/;

describe("選單的樣式（tagHelp.module.css）", () => {
  const body = bodyOf(".pop");

  it("陰影、底色、外框、圓角用產品的變數", () => {
    expect(body).toMatch(/box-shadow:\s*var\(--mantine-shadow-md\)/);
    expect(body).toMatch(/background:\s*var\(--mantine-color-body\)/);
    expect(body).toMatch(new RegExp(`border:\\s*${LINE.source}`));
    expect(body).toMatch(/border-radius:\s*8px/);
  });

  it("離標籤那一列 6px，往上開也是", () => {
    expect(body).toMatch(/top:\s*calc\(100% \+ 6px\)/);
    expect(bodyOf('.pop[data-flip="up"]')).toMatch(/bottom:\s*calc\(100% \+ 6px\)/);
  });

  it("絕對定位、左右貼齊列的兩邊、浮在選單那一層，放不下在裡面捲", () => {
    expect(body).toMatch(/position:\s*absolute/);
    expect(body).toMatch(/left:\s*0/);
    expect(body).toMatch(/right:\s*0/);
    expect(body).toMatch(/z-index:\s*300/);
    expect(body).toMatch(/box-sizing:\s*border-box/);
    expect(body).toMatch(/overflow-y:\s*auto/);
  });

  it("開頭的說明是淡色的一段，下面一條細線", () => {
    const lead = bodyOf(".lead");
    expect(lead).toMatch(/color:\s*var\(--mantine-color-dimmed\)/);
    expect(lead).toMatch(/padding:\s*10px 12px/);
    expect(lead).toMatch(new RegExp(`border-bottom:\\s*${LINE.source}`));
  });

  it("兩欄格線：標籤那一欄等寬，意思那一欄吃剩下的", () => {
    expect(bodyOf(".opts")).toMatch(/grid-template-columns:\s*max-content minmax\(0,\s*1fr\)/);
    const opt = bodyOf(".opt");
    expect(opt).toMatch(/grid-column:\s*1\s*\/\s*-1/);
    expect(opt).toMatch(/grid-template-columns:\s*subgrid/);
    expect(opt).toMatch(/padding:\s*10px 12px/);
  });

  it("格與格之間一條細線", () => {
    expect(bodyOf(".opt + .opt")).toMatch(new RegExp(`border-top:\\s*${LINE.source}`));
  });

  it("字大小：意思 13px、條件 12px 淡色另起一行", () => {
    expect(bodyOf(".means")).toMatch(/font-size:\s*13px/);
    const side = bodyOf(".side");
    expect(side).toMatch(/display:\s*block/);
    expect(side).toMatch(/font-size:\s*12px/);
    expect(side).toMatch(/color:\s*var\(--mantine-color-dimmed\)/);
  });

  it("說明可以折行", () => {
    for (const r of menu) expect(r.body).not.toMatch(/white-space:\s*nowrap/);
  });

  it("現在的值：底色加左邊藍線，不用粗體", () => {
    const now = bodyOf('.opt[data-now="true"]');
    expect(now).toMatch(/background:\s*var\(--mantine-color-default-hover\)/);
    expect(now).toMatch(/box-shadow:\s*inset 3px 0( 0)? var\(--mantine-color-anchor\)/);
    for (const r of menu) expect(r.body).not.toMatch(/font-weight/);
  });

  it("沒有動畫", () => {
    expect(menu.length).toBeGreaterThan(0);
    for (const r of [...menu, ...global.filter((g) => g.selectors.some((s) => s.includes(".tag-trigger")))])
      expect(r.body).not.toMatch(/transition|animation/);
  });

  it("styles.css 不再留舊的選單樣式", () => {
    expect(global.filter((r) => r.selectors.some((s) => s.includes(".tag-help")))).toEqual([]);
  });
});

describe("標籤按鈕（.tag-trigger）", () => {
  it("平常有透明外框，滑過與鍵盤聚焦換成預設外框色", () => {
    expect(bodyIn(global, ".tag-trigger")).toMatch(/border:\s*1px solid transparent/);
    expect(bodyIn(global, ".tag-trigger")).toMatch(/cursor:\s*pointer/);
    expect(bodyIn(global, ".tag-trigger:hover")).toMatch(/border-color:\s*var\(--mantine-color-default-border\)/);
    expect(bodyIn(global, ".tag-trigger:focus-visible")).toMatch(/border-color:\s*var\(--mantine-color-default-border\)/);
  });
});

describe("掛位置", () => {
  it(".info-row 是定位的基準", () => {
    expect(bodyIn(global, ".info-facts .info-row")).toMatch(/position:\s*relative/);
  });
});
