import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "styles.css"), "utf8");

describe("按鈕游標", () => {
  it("能按的 Mantine 按鈕滑上去是手指", () => {
    expect(css).toMatch(/\.mantine-Button-root:not\(:disabled\):not\(\[data-disabled\]\)[^{]*\{[^}]*cursor:\s*pointer/);
  });

  it("UnstyledButton 與 ActionIcon 也是手指，而且排除 aria-disabled", () => {
    const m = css.match(/([^{}]*)\{[^}]*cursor:\s*pointer[^}]*\}/);
    const head = css.slice(0, css.indexOf("}") + 1);
    expect(m).not.toBeNull();
    for (const k of ["mantine-Button-root", "mantine-UnstyledButton-root", "mantine-ActionIcon-root"]) {
      expect(head).toContain(`.${k}:not(:disabled):not([data-disabled]):not([aria-disabled="true"])`);
    }
  });

  it("不能按的按鈕不被這條規則碰到（維持 Mantine 的禁止符號）", () => {
    expect(css).not.toMatch(/\.mantine-Button-root\s*\{[^}]*cursor:\s*pointer/);
  });
});
