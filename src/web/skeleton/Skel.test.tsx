import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Skel } from "./Skel.tsx";

const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function rule(selector: string): string {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    if (m[1]!.split(",").map((s) => s.trim()).includes(selector)) return m[2]!;
  }
  return "";
}

describe("Skel 元件", () => {
  it("渲染 span.skel，帶 aria-hidden", () => {
    const html = renderToStaticMarkup(<Skel />);
    expect(html).toMatch(/^<span /);
    expect(html).toContain('class="skel"');
    expect(html).toContain('aria-hidden="true"');
  });
  it("w、h 寫進 style，round 加 class", () => {
    const html = renderToStaticMarkup(<Skel w={120} h="1em" round />);
    expect(html).toContain("width:120px");
    expect(html).toContain("height:1em");
    expect(html).toContain("skel round");
  });
});

describe("Skel 三種形狀（2.1–2.5）", () => {
  it("rect 與沒給 shape 一樣，只有 skel", () => {
    expect(renderToStaticMarkup(<Skel shape="rect" />)).toContain('class="skel"');
  });
  it("pill 帶 skel pill，round 保留舊 class（樣式與 pill 一樣）", () => {
    expect(renderToStaticMarkup(<Skel shape="pill" />)).toContain('class="skel pill"');
    expect(renderToStaticMarkup(<Skel round />)).toContain('class="skel round"');
  });
  it("circle 帶 skel circle，寬等於高", () => {
    const html = renderToStaticMarkup(<Skel shape="circle" size={20} />);
    expect(html).toContain('class="skel circle"');
    expect(html).toContain("width:20px");
    expect(html).toContain("height:20px");
  });
  it("circle 沒給 size 用 1em，寬高一樣", () => {
    const html = renderToStaticMarkup(<Skel shape="circle" />);
    expect(html).toContain("width:1em");
    expect(html).toContain("height:1em");
  });
});

describe("skel 形狀樣式（5.1、5.2）", () => {
  it(".skel.pill 與 .skel.round 用 9999px", () => {
    expect(rule(".skel.pill")).toMatch(/border-radius:\s*9999px;/);
    expect(rule(".skel.round")).toMatch(/border-radius:\s*9999px;/);
  });
  it("只有 .skel.circle 用 50%", () => {
    expect(rule(".skel.circle")).toMatch(/border-radius:\s*50%;/);
    expect(rule(".skel")).not.toMatch(/border-radius:[^;]*%/);
    expect(rule(".skel.pill")).not.toMatch(/border-radius:[^;]*%/);
    expect(rule(".skel.round")).not.toMatch(/border-radius:[^;]*%/);
  });
  it(".skel.pill、.skel.circle 不排在第一條 prefers-reduced-motion 之前", () => {
    const first = css.indexOf("prefers-reduced-motion");
    expect(css.indexOf(".skel.pill")).toBeGreaterThan(first);
    expect(css.indexOf(".skel.circle")).toBeGreaterThan(first);
  });
});

describe("skel 樣式（3.1、3.2、3.4）", () => {
  it(".skel 有淡色底、圓角與動畫", () => {
    const b = rule(".skel");
    expect(b).toMatch(/background[^;]*;/);
    expect(b).toMatch(/border-radius:/);
    expect(b).toMatch(/animation:\s*skel-sweep\b/);
  });
  it("有 skel-sweep keyframes", () => {
    expect(css).toMatch(/@keyframes\s+skel-sweep\s*\{/);
  });
  it("減少動態時 .skel animation: none", () => {
    const all = [...css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?\})\s*\}/g)];
    expect(all.some((m) => /\.skel\s*\{[^}]*animation:\s*none;/.test(m[1]!))).toBe(true);
  });
});
