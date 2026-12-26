// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProductAvatar, type ProductAvatarProps } from "./ProductAvatar.tsx";

// 不需要瀏覽器：解析成 DOM 片段來看。
function draw(p: Partial<ProductAvatarProps> & { repo: string }): HTMLElement {
  const props: ProductAvatarProps = { size: 36, ring: 2.5, gap: 1.5, fontSize: 13, ...p };
  const host = new DOMParser().parseFromString(renderToStaticMarkup(<ProductAvatar {...props} />), "text/html");
  return host.body.firstElementChild as HTMLElement;
}
const layers = (el: HTMLElement): HTMLElement[] => Array.from(el.querySelectorAll<HTMLElement>(":scope > i"));
const sans = (el: HTMLElement): string => el.outerHTML;

describe("ProductAvatar", () => {
  it("org 不同、名稱相同，樣式相同", () => {
    expect(sans(draw({ repo: "a/shop" }))).toBe(sans(draw({ repo: "b/shop" })));
  });

  it("縮寫不含 org", () => {
    expect(layers(draw({ repo: "chaols-factory-kit/shop-admin" }))[2]?.textContent).toBe("SA");
  });

  it("repo 是空字串或最後一段是空的，畫灰圓、沒有三層", () => {
    for (const repo of ["", "a/"]) {
      const el = draw({ repo });
      expect(el.className).toContain("product-avatar-empty");
      expect(layers(el)).toHaveLength(0);
    }
  });

  it("容器寬高等於 size，三層的 inset 是 0、ring、ring + gap", () => {
    const el = draw({ repo: "x/factory-console", size: 32, ring: 2, gap: 1 });
    expect(el.style.width).toBe("32px");
    expect(el.style.height).toBe("32px");
    const [outer, seam, body] = layers(el);
    expect(outer?.style.inset).toBe("");
    expect(outer?.className).toContain("product-avatar-ring");
    expect(seam?.style.inset).toBe("2px");
    expect(body?.style.inset).toBe("3px");
  });

  it("縮寫字體等於 fontSize，不隨 size 縮", () => {
    expect(layers(draw({ repo: "a/shop", size: 40, fontSize: 14 }))[2]?.style.fontSize).toBe("14px");
    expect(layers(draw({ repo: "a/shop", size: 32, fontSize: 13 }))[2]?.style.fontSize).toBe("13px");
  });

  it("factory-console：綠底、水滴、點點、黑字", () => {
    const body = layers(draw({ repo: "o/factory-console" }))[2] as HTMLElement;
    expect(body.style.backgroundColor).toBe("rgb(82, 189, 40)");
    expect(body.className).toContain("product-avatar-s3");
    expect(body.className).toContain("product-avatar-p2");
    expect(body.textContent).toBe("FC");
  });

  it("dot 畫對應顏色的點，沒傳不畫", () => {
    expect(draw({ repo: "a/shop" }).querySelector("b")).toBeNull();
    expect(draw({ repo: "a/shop", dot: "credential" }).querySelector("b")?.className).toBe("product-avatar-dot product-avatar-dot-credential");
    expect(draw({ repo: "a/shop", dot: "new" }).querySelector("b")?.className).toBe("product-avatar-dot product-avatar-dot-new");
  });

  it("整顆 aria-hidden", () => {
    expect(draw({ repo: "a/shop" }).getAttribute("aria-hidden")).toBe("true");
  });
});

describe("product-avatar 樣式", () => {
  const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
  it("四種形狀、三種花紋、點的規則都在，縫跟背景色走", () => {
    for (const c of ["s0", "s1", "s2", "s3", "p1", "p2", "p3"]) expect(css).toContain(`.product-avatar-${c} {`);
    expect(css).toMatch(/\.product-avatar-gap \{\s*background: var\(--mantine-color-body\);/);
    expect(css).toMatch(/\.product-avatar-dot \{[^}]*top: -1px;[^}]*right: -1px;[^}]*border: 2px solid var\(--mantine-color-body\)/);
  });
});
