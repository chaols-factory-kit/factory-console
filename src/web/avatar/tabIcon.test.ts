import { describe, expect, it } from "vitest";
import { repoInitials } from "../nav/repoInitials.ts";
import { productName } from "./ProductAvatar.tsx";
import { productStyle } from "./productStyle.ts";
import { tabIcon } from "./tabIcon.ts";

const HEXAGON = 'points="16,0 30.72,8 30.72,24 16,32 1.28,24 1.28,8"';
const DROP = 'd="M16 0A16 16 0 0 1 32 16V32H16A16 16 0 0 1 16 0Z"';

// 四種形狀各挑一個固定的名稱（docs/design/product-avatar/README.md「固定的對照」）。
const SHAPES = [
  { name: "photo-album", shape: 0, markup: '<circle cx="16" cy="16" r="16"' },
  { name: null, shape: 1, markup: '<rect width="32" height="32" rx="9"' },
  { name: "shop-admin", shape: 2, markup: HEXAGON },
  { name: "factory-console", shape: 3, markup: DROP },
] as const;

function nameOfShape(shape: number): string {
  for (let i = 0; ; i++) {
    const name = `product-${i}`;
    if (productStyle(name).shape === shape) return name;
  }
}

describe("tabIcon", () => {
  it("shop-admin 是紫底六角、SA、白字", () => {
    const svg = tabIcon("shop-admin");
    expect(svg).toContain('viewBox="0 0 32 32"');
    expect(svg).toContain(`<polygon ${HEXAGON} fill="#7f28bd"/>`);
    expect(svg).toMatch(/<text [^>]*fill="#fff"[^>]*>SA<\/text>/);
  });

  it("factory-console 是綠底水滴、FC、黑字", () => {
    const svg = tabIcon("factory-console");
    expect(svg).toContain(`<path ${DROP} fill="#52bd28"/>`);
    expect(svg).toMatch(/<text [^>]*fill="#000"[^>]*>FC<\/text>/);
  });

  it.each(SHAPES)("形狀 $shape 照對照畫", ({ name, shape, markup }) => {
    const used = name ?? nameOfShape(shape);
    expect(productStyle(used).shape).toBe(shape);
    expect(tabIcon(used)).toContain(markup);
  });

  it("底色、形狀、字色跟頭像同一份算法", () => {
    for (const name of ["blog-site", "team-calendar", "note-app", "x", "工廠"]) {
      const style = productStyle(name);
      const svg = tabIcon(name);
      expect(svg).toContain(`fill="${style.base}"`);
      expect(svg).toContain(SHAPES[style.shape].markup);
      expect(svg).toMatch(new RegExp(`<text [^>]*fill="${style.ink}"`));
      expect(svg).toContain(`>${repoInitials(name)}</text>`);
    }
  });

  it("不畫外圈與花紋", () => {
    for (const name of ["factory-console", "blog-site", "shop-admin", "photo-album"]) {
      const svg = tabIcon(name);
      expect(svg).not.toContain(productStyle(name).ring);
      expect(svg).not.toContain("pattern");
      // 只有一個形狀加一段字。
      expect(svg.match(/<(circle|rect|polygon|path)\b/g)).toHaveLength(1);
      expect(svg.match(/<text\b/g)).toHaveLength(1);
    }
  });

  it("不連外部資源", () => {
    for (const shape of [0, 1, 2, 3]) {
      const svg = tabIcon(nameOfShape(shape));
      expect(svg).not.toMatch(/href|<script|<image|url\(|@import/);
    }
  });

  it("一個字的縮寫字比較大", () => {
    expect(tabIcon("x")).toContain('font-size="18"');
    expect(tabIcon("shop-admin")).toContain('font-size="14"');
  });

  it("縮寫含特殊字元時跳脫", () => {
    expect(tabIcon("<a")).toContain(">&lt;A</text>");
    expect(tabIcon("a-&b")).toContain(">A&amp;</text>");
    expect(tabIcon('"q')).toContain(">&quot;Q</text>");
  });

  it("同名同文字，只有 org 不同的兩個 repo 也一樣", () => {
    expect(tabIcon("shop-admin")).toBe(tabIcon("shop-admin"));
    expect(tabIcon(productName("one/shop-admin"))).toBe(tabIcon(productName("two/shop-admin")));
  });
});
