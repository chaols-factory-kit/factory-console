import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TaskState } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";
import { TestShell } from "../testing.tsx";
import { ageOf, AgeBadge } from "./AgeBadge.tsx";
import { StateIcon } from "./StateIcon.tsx";

const render = (el: ReactNode): string => renderToStaticMarkup(<TestShell>{el}</TestShell>);
const NOW = "2026-12-04T12:00:00Z";
const HOURS_AGO = (h: number): string => new Date(Date.parse(NOW) - h * 3600_000).toISOString();

describe("StateIcon：圖示加文字（R3.1、R3.2、R7.5）", () => {
  const rows: [TaskState, string][] = [
    ["running", "進行中"],
    ["waiting", "待決定"],
    ["queued", "待派工"],
  ];
  const shapeOf = (html: string): string => /<svg[^>]*class="([^"]*tabler-icon[^"]*)"/.exec(html)?.[1] ?? "";
  for (const [state, text] of rows) {
    it(`${state}：圖示庫的 svg 與文字「${text}」同時在，沒有 emoji 字元`, () => {
      const html = render(<StateIcon state={state} />);
      expect(html).toContain(`state-icon ${state}`);
      expect(html).toContain("<svg");
      expect(html).toContain("tabler-icon");
      expect(html).toContain('viewBox="0 0 24 24"');
      expect(html).toContain("currentColor");
      expect(html).toContain(`state-text">${text}`);
      for (const g of ["👤", "🕒", "▶"]) expect(html).not.toContain(g);
    });
    it(`${state}：compact 有 aria-label 與 title，svg 對報讀器隱藏`, () => {
      const html = render(<StateIcon state={state} compact />);
      expect(html).toContain(`aria-label="${text}"`);
      expect(html).toContain(`title="${text}"`);
      expect(html).toContain("<svg");
      expect(html).toContain('aria-hidden="true"');
      expect(html).not.toContain("state-text");
    });
  }
  it("五個圖示的形狀各不相同（含在等、關聯未知、問號圈）", () => {
    const shapes = [
      ...rows.map(([s]) => shapeOf(render(<StateIcon state={s} />))),
      shapeOf(render(<StateIcon state="holding" />)),
      shapeOf(render(<StateIcon state="unlinked" />)),
    ];
    for (const p of shapes) expect(p).not.toBe("");
    expect(new Set(shapes).size).toBe(5);
    expect(shapes).not.toContain("tabler-icon tabler-icon-help-circle");
  });
  it("unlinked：compact 有 aria-label「關聯未知」", () => {
    expect(render(<StateIcon state="unlinked" compact />)).toContain('aria-label="關聯未知"');
  });
  it("StateIcon.tsx 沒有手寫 <svg、<path", () => {
    const src = readFileSync(join(import.meta.dirname, "StateIcon.tsx"), "utf8");
    expect(src).not.toContain("<svg");
    expect(src).not.toContain("<path");
  });
  it("大的版本多一個 large class", () => {
    expect(render(<StateIcon state="waiting" large />)).toContain("large");
  });
});

describe("AgeBadge：等多久（R3.5–R3.7）", () => {
  it("25 小時：深色，寫 1 天 1 小時", () => {
    const a = ageOf(NOW, HOURS_AGO(25));
    expect(a).toEqual({ tone: "dark", text: "已等 1 天 1 小時" });
    expect(render(<AgeBadge now={NOW} since={HOURS_AGO(25)} />)).toContain("age-dark");
  });
  it("5 小時：淺橘", () => {
    expect(ageOf(NOW, HOURS_AGO(5))).toEqual({ tone: "orange", text: "已等 5 小時" });
    expect(render(<AgeBadge now={NOW} since={HOURS_AGO(5)} />)).toContain("age-orange");
  });
  it("1 小時：灰", () => {
    expect(ageOf(NOW, HOURS_AGO(1))).toEqual({ tone: "gray", text: "已等 1 小時" });
    expect(render(<AgeBadge now={NOW} since={HOURS_AGO(1)} />)).toContain("age-gray");
  });
  it("不到 1 小時寫分鐘", () => {
    expect(ageOf(NOW, HOURS_AGO(0.5)).text).toBe("已等 30 分鐘");
  });
  it("剛好一天與剛好 4 小時算深色與淺橘（邊界）", () => {
    expect(ageOf(NOW, HOURS_AGO(24)).tone).toBe("dark");
    expect(ageOf(NOW, HOURS_AGO(4)).tone).toBe("orange");
    expect(ageOf(NOW, HOURS_AGO(3.9)).tone).toBe("gray");
  });
  it("since 是 null：寫「不知道等多久」", () => {
    expect(ageOf(NOW, null)).toEqual({ tone: "gray", text: "不知道等多久" });
    const html = render(<AgeBadge now={NOW} since={null} />);
    expect(html).toContain("不知道等多久");
    expect(html).toContain("age-gray");
  });
  it("since 讀不懂也當成不知道", () => {
    expect(ageOf(NOW, "abc").text).toBe("不知道等多久");
  });
});

describe("Heading：主標題與副標題都要有（R7.1）", () => {
  it("兩行都畫出來", () => {
    const html = render(<Heading title="現在" sub="要你做的事" help="狀態" />);
    expect(html).toContain("現在");
    expect(html).toContain("要你做的事");
    expect(html).toContain("heading-sub");
  });
  it("help 選填：給了有問號，沒給就沒有問號", () => {
    expect(render(<Heading title="現在" sub="要你做的事" help="狀態" />)).toContain("help-button");
    expect(render(<Heading title="現在" sub="要你做的事" />)).not.toContain("help-button");
  });
  it("型別：沒給 sub 過不了型別檢查", () => {
    // @ts-expect-error sub 必填
    const bad = <Heading title="只有主標題" />;
    // @ts-expect-error title 必填
    const bad2 = <Heading sub="只有副標題" />;
    expect(bad).toBeTruthy();
    expect(bad2).toBeTruthy();
  });
});

// 三種等待標籤的顏色在亮暗兩種模式下的對比（WCAG）。
const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
function vars(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--age-([a-z-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
}
const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe("AgeBadge 的顏色（R7.5–R7.7）", () => {
  const MODES = {
    light: vars(":root"),
    dark: vars(':root[data-mantine-color-scheme="dark"]'),
  };
  for (const [mode, v] of Object.entries(MODES)) {
    it(`${mode}：只有一個字色與沒資料圓鈕的底色`, () => {
      expect(Object.keys(v).sort()).toEqual(["gray-bg", "text"]);
    });
    it(`${mode}：字色對頁面底色至少 4.5`, () => {
      expect(ratio(v["text"]!, mode === "light" ? "#ffffff" : "#1a1b1e")).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("字色照設計稿：亮 #5f3dc4、深 #d0bfff", () => {
    expect(MODES.light["text"]).toBe("#5f3dc4");
    expect(MODES.dark["text"]).toBe("#d0bfff");
  });
  it("等待時間沒有底色、粗體", () => {
    const rule = /\.age-badge\s*\{([^}]*)\}/.exec(css)![1]!;
    expect(rule).not.toMatch(/background/);
    expect(rule).toMatch(/font-weight:\s*700/);
    expect(css).not.toMatch(/\.age-(dark|orange|gray)\s*\{/);
  });
});
