import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MapLegend } from "./MapLegend.tsx";

const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// 取出選擇器清單裡含 selector 的規則內文，全部串起來。
function block(selector: string): string {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  let out = "";
  while ((m = re.exec(css)) !== null) {
    const sels = m[1]!.split(",").map((s) => s.trim());
    if (sels.includes(selector)) out += m[2]!;
  }
  return out;
}

function bg(selector: string): string | undefined {
  return /background:\s*([^;]+);/.exec(block(selector))?.[1]?.trim();
}

function color(selector: string): string | undefined {
  return /(?<![-\w])color:\s*([^;]+);/.exec(block(selector))?.[1]?.trim();
}

const DARK = ':root[data-mantine-color-scheme="dark"]';

describe("圖例第一組", () => {
  it("依序是進行中、待決定、待派工、等待中、關聯未知，文字都在", () => {
    const html = renderToStaticMarkup(
      <MantineProvider>
        <MapLegend />
      </MantineProvider>,
    );
    const group = html.split('class="legend-group"')[1]!;
    const states = Array.from(group.matchAll(/class="state-icon ([a-z]+)/g)).map((m) => m[1]);
    expect(states).toEqual(["running", "waiting", "queued", "holding", "unlinked"]);
    expect(group).toContain("等待中");
    expect(group).toContain("關聯未知");
  });
});

describe("圖例組數", () => {
  it("只有狀態與等級兩組，沒有天與時", () => {
    const html = renderToStaticMarkup(
      <MantineProvider>
        <MapLegend />
      </MantineProvider>,
    );
    expect(html.match(/class="legend-group"/g)).toHaveLength(2);
    expect(html).not.toContain("age-badge");
    expect(html).not.toContain("≥");
  });
});

// 色碼照 docs/design/queued-icon/README.md。
describe("待派工與等待中的顏色", () => {
  it("等待中的底色與圖示色，亮色與深色都不變", () => {
    expect(bg(".state-icon.holding .state-glyph")).toBe("#868e96");
    expect(color(".state-glyph")).toBe("#ffffff");
    expect(color(".state-icon.holding .state-glyph")).toBeUndefined();
    expect(bg(`${DARK} .state-icon.holding .state-glyph`)).toBe("#adb5bd");
    expect(color(`${DARK} .state-icon .state-glyph`)).toBe("#101113");
    expect(color(`${DARK} .state-icon.holding .state-glyph`)).toBeUndefined();
  });

  it("待派工亮色是淺灰底深色圖示，深色是深灰底淺色圖示", () => {
    expect(bg(".state-icon.queued .state-glyph")).toBe("#dee2e6");
    expect(color(".state-icon.queued .state-glyph")).toBe("#212529");
    expect(bg(`${DARK} .state-icon.queued .state-glyph`)).toBe("#495057");
    expect(color(`${DARK} .state-icon.queued .state-glyph`)).toBe("#f1f3f5");
  });

  it("關聯未知的藍綠色不動", () => {
    expect(bg(".state-icon.unlinked .state-glyph")).toBe("#0b7285");
    expect(bg(`${DARK} .state-icon.unlinked .state-glyph`)).toBe("#66d9e8");
  });
});
