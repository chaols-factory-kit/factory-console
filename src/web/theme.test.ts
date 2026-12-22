import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "styles.css"), "utf8");

describe("按鈕游標", () => {
  it("能按的 Mantine 按鈕滑上去是手指", () => {
    expect(css).toMatch(/\.mantine-Button-root:not\(:disabled\):not\(\[data-disabled\]\)\s*\{[^}]*cursor:\s*pointer/);
  });

  it("不能按的按鈕不被這條規則碰到（維持 Mantine 的禁止符號）", () => {
    expect(css).not.toMatch(/\.mantine-Button-root\s*\{[^}]*cursor:\s*pointer/);
  });
});
