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

// 色碼照 docs/design/update-log-tier-colors/README.md。改進與修正借 styles.css 的 --chip-*，那一組的值由 chipKind.test.ts 守著。
describe("類型標籤的底、框、字", () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: m[1]!.split(",").map((s) => s.trim()), body: m[2]! }));
  const bodyOf = (selector: string): string =>
    rules
      .filter((r) => r.selectors.includes(selector))
      .map((r) => r.body)
      .join("\n");

  it.each([
    ["亮色", ".update-log", "#e6f7ea", "#9fdcae", "#1e6b33"],
    ["深色", ':root[data-mantine-color-scheme="dark"] .update-log', "#17301e", "#2f7d43", "#8ce99a"],
  ])("%s：新增那一組色碼", (_name, selector, bg, line, fg) => {
    const body = bodyOf(selector);
    expect(body).toContain(`--ul-added-bg: ${bg};`);
    expect(body).toContain(`--ul-added-line: ${line};`);
    expect(body).toContain(`--ul-added-fg: ${fg};`);
  });

  it.each([
    ["added", "--ul-added"],
    ["improved", "--chip-station"],
    ["feature", "--chip-station"],
    ["copy", "--chip-station"],
    ["fixed", "--chip-queue"],
    ["bug", "--chip-queue"],
  ])("%s 的底、框、字用 %s-*", (cls, vars) => {
    const body = bodyOf(`.ul-kind-${cls}`);
    expect(body).toMatch(new RegExp(`(^|[\\s;])background:\\s*var\\(${vars}-bg\\);`));
    expect(body).toMatch(new RegExp(`border-color:\\s*var\\(${vars}-line\\);`));
    expect(body).toMatch(new RegExp(`(^|[\\s;])color:\\s*var\\(${vars}-fg\\);`));
  });

  it("沒有小圓點；字的大小與內距不變", () => {
    expect(plain).not.toMatch(/\.ul-kind[\w-]*::(before|after)/);
    const body = bodyOf(".ul-kind");
    expect(body).toMatch(/font-size:\s*12px;/);
    expect(body).toMatch(/padding:\s*1px 9px;/);
    expect(body).not.toMatch(/font-weight/);
  });
});
