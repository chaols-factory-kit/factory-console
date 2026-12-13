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

describe("skel 樣式（3.1、3.2、3.4）", () => {
  it(".skel 有淡色底、圓角與動畫", () => {
    const b = rule(".skel");
    expect(b).toMatch(/background[^;]*;/);
    expect(b).toMatch(/border-radius:/);
    expect(b).toMatch(/animation:\s*skel-sweep\b/);
  });
  it(".skel.round 是開關那種圓角，不用 50%（長方形會變橢圓）", () => {
    const b = rule(".skel.round");
    expect(b).toMatch(/border-radius:\s*9999px/);
    expect(b).not.toMatch(/50%/);
  });
  it("有 skel-sweep keyframes", () => {
    expect(css).toMatch(/@keyframes\s+skel-sweep\s*\{/);
  });
  it("減少動態時 .skel animation: none", () => {
    const all = [...css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?\})\s*\}/g)];
    expect(all.some((m) => /\.skel\s*\{[^}]*animation:\s*none;/.test(m[1]!))).toBe(true);
  });
});
