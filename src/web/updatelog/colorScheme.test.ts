// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/web/updatelog/updatelog.css"), "utf8");

describe("更新日誌的顏色跟控制台的外觀設定走", () => {
  it("不看作業系統的 prefers-color-scheme", () => {
    expect(css).not.toMatch(/prefers-color-scheme/);
  });

  it("暗色變數掛在控制台的暗色設定底下", () => {
    const m = /:root\[data-mantine-color-scheme="dark"\]\s*\.update-log\s*\{([^}]*)\}/.exec(css);
    expect(m).not.toBeNull();
    expect(m![1]).toMatch(/--ul-bg:\s*#1a1b1e/);
    expect(m![1]).toMatch(/--ul-fg:\s*#e9ecef/);
  });

  it("燈箱維持暗色，不依外觀設定", () => {
    expect(/\.ul-lb\s*\{[^}]*background:\s*#101113/.test(css)).toBe(true);
  });
});
