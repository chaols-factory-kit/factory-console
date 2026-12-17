import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 從 styles.css 讀橫幅的色彩值，量次要字色對底色的對比（WCAG 相對亮度），亮暗各量。
const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");

function vars(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {\n  --banner-`);
  if (start < 0) return {};
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--banner-([a-z-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
}

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const MODES = {
  light: vars(":root"),
  dark: vars(':root[data-mantine-color-scheme="dark"]'),
} as const;
const LEVELS = ["heavy", "medium", "out", "light"] as const;

describe("橫幅色彩值（R1.6、R2.3）", () => {
  for (const [mode, v] of Object.entries(MODES)) {
    it(`${mode}：四組各有底色、主句色、次要色；重、中、額度用完另有框色`, () => {
      for (const l of LEVELS) {
        for (const k of ["bg", "main", "sub"]) expect(v[`${l}-${k}`], `${l}-${k}`).toBeDefined();
      }
      for (const l of ["heavy", "medium", "out"]) expect(v[`${l}-border`], `${l}-border`).toBeDefined();
    });

    for (const l of LEVELS) {
      it(`${mode}：${l} 次要字對底色至少 4.5:1`, () => {
        expect(ratio(v[`${l}-sub`]!, v[`${l}-bg`]!)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("四條橫幅的舊樣式沒有左粗線，也沒有各自寫一份的框", () => {
    for (const sel of [".retry-bar", ".cred-banner", ".load-gap", ".stale-banner"]) {
      const blocks = [...css.matchAll(new RegExp(`^(?:\\.banner)?${sel.replace(".", "\\.")}\\s*\\{[^}]*\\}`, "gm"))].map((m) => m[0]);
      for (const b of blocks) {
        expect(b, sel).not.toMatch(/border-left-width/);
        expect(b, sel).not.toMatch(/border:/);
        expect(b, sel).not.toMatch(/color-mix/);
      }
    }
    expect(css).not.toMatch(/border-left-width:\s*6px/);
  });

  it("橫幅自己沒有下方 margin，手機規格頁的間距在容器上", () => {
    const rule = css.match(/^\.banner\.stale-banner\s*\{[^}]*\}/m)![0];
    expect(rule).not.toMatch(/margin-bottom/);
    expect(rule).toMatch(/align-items:\s*center/);
    const mobileCss = readFileSync(join(import.meta.dirname, "..", "mobile", "mobile.css"), "utf8");
    expect(mobileCss).toMatch(/\.m-spec-banners\s*\{[^}]*margin-bottom:\s*12px/);
  });

  it("ratio 量得出差別：淡灰對白低於 4.5", () => {
    expect(ratio("#cccccc", "#ffffff")).toBeLessThan(4.5);
  });
});
