import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Box } from "../../shared/model.ts";
import { Icon } from "./Icon.tsx";
import { BoxIcon } from "./index.ts";
import { StationName } from "./StationName.tsx";

const boxes = Object.keys(BoxIcon) as Box[];
const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");

function rule(selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = css.match(new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`));
  return m?.[1] ?? "";
}

describe("StationName", () => {
  it("十五個框各渲染一次：含 BoxIcon 對應的 svg，aria-hidden，站名的字查得到", () => {
    expect(boxes).toHaveLength(15);
    for (const box of boxes) {
      const html = renderToStaticMarkup(<StationName box={box} />);
      const svg = renderToStaticMarkup(<Icon of={BoxIcon[box]} />);
      expect(html).toContain(svg);
      expect(svg).toContain('aria-hidden="true"');
      expect(html).toContain(`<span class="station-name-text">${box}</span>`);
      expect(html.indexOf("<svg")).toBeLessThan(html.indexOf(box));
    }
  });

  it("帶 children 時字接在站名後面，同一個文字 span 裡", () => {
    const html = renderToStaticMarkup(<StationName box="審查">站（現在）</StationName>);
    expect(html).toContain('<span class="station-name-text">審查站（現在）</span>');
  });

  it("沒有 label 與 role：圖示只是裝飾", () => {
    const html = renderToStaticMarkup(<StationName box="實作" />);
    expect(html).not.toContain("role=");
    expect(html).not.toContain("aria-label");
  });

  it("執行時拿到未知的框：只印字，不印圖示，不丟例外", () => {
    const html = renderToStaticMarkup(<StationName box={"不存在" as Box} />);
    expect(html).not.toContain("<svg");
    expect(html).toContain("不存在");
  });

  it("樣式：inline-flex、圖示 flex: none、文字截斷", () => {
    expect(rule(".station-name")).toMatch(/display:\s*inline-flex/);
    expect(rule(".station-name svg")).toMatch(/flex:\s*none/);
    const text = rule(".station-name-text");
    expect(text).toMatch(/text-overflow:\s*ellipsis/);
    expect(text).toMatch(/white-space:\s*nowrap/);
    expect(text).toMatch(/min-width:\s*0/);
  });
});
