import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MantineProvider } from "@mantine/core";
import { describe, expect, it } from "vitest";
import { ActionButton } from "./ActionButton.tsx";

const read = (rel: string): string => readFileSync(join(import.meta.dirname, rel), "utf8");
const rule = (css: string, selector: string): string =>
  new RegExp(`(?:^|\\n)${selector.replace(/[.>[\]]/g, "\\$&")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";

const html = (decide: boolean | undefined): string =>
  renderToStaticMarkup(
    <MantineProvider>
      <ActionButton label="核准" decide={decide} />
    </MantineProvider>,
  );

describe("決定按鈕統一大小", () => {
  it("ActionButton 帶 decide 才有 decide 的 class", () => {
    expect(html(true)).toMatch(/class="[^"]*decide/);
    expect(html(undefined)).not.toMatch(/decide/);
  });
  it(".decide 高 44px、寬至少 9em、不伸縮", () => {
    const r = rule(read("./ActionButton.module.css"), ".decide");
    expect(r).toMatch(/min-height:\s*44px/);
    expect(r).toMatch(/min-width:\s*9em/);
    expect(r).toMatch(/flex:\s*none/);
  });
  it("審查、驗證的按鈕列是 flex、可換行、間距 8px，沒有線", () => {
    const css = read("../styles.css");
    for (const s of [".review-decide", ".verify-decide"]) {
      const r = rule(css, s);
      expect(r).toMatch(/display:\s*flex/);
      expect(r).toMatch(/flex-wrap:\s*wrap/);
      expect(r).toMatch(/gap:\s*8px/);
      expect(r).not.toMatch(/border-top/);
    }
  });
  it("「送出回答」維持 9em、44px", () => {
    const r = rule(read("../styles.css"), ".triage-buttons > button");
    expect(r).toMatch(/width:\s*9em/);
    expect(r).toMatch(/min-height:\s*44px/);
  });
  it("四處決定按鈕的原始碼都帶 decide", () => {
    const src = (p: string): string => read(p);
    expect(src("../task/stations/SpecBar.tsx").match(/\n\s+decide\b/g)?.length).toBe(3);
    expect(src("../decide/Reviewed.tsx")).toMatch(/\n\s+decide\b/);
    expect(src("../task/ActionDock.tsx")).toMatch(/\n\s+decide\b/);
    expect(src("../actions/Merge.tsx")).toMatch(/\n\s+decide\b/);
  });
});
