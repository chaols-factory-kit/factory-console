import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string): string => readFileSync(join(import.meta.dirname, rel), "utf8");
const rule = (css: string, selector: string): string =>
  new RegExp(`(?:^|\\n)${selector.replace(/[.>[\]:()]/g, "\\$&")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";

// 設計稿 docs/design/return-bar：不能按的主要按鈕是灰底灰字，「看過了」是紫底白字
describe("主要按鈕的顏色", () => {
  const css = read("./ActionButton.module.css");
  it("不能按的主要按鈕是灰底灰字，不吃紫底", () => {
    const r = rule(css, ".btn.pri:disabled");
    expect(r).toMatch(/background:\s*var\(--mantine-color-gray-1\)/);
    expect(r).toMatch(/color:\s*var\(--mantine-color-gray-6\)/);
  });
  it("已送出的綠底不被灰蓋掉", () => {
    const sent = css.indexOf(".btn.sent:disabled");
    const gray = css.indexOf(".btn.pri:disabled");
    expect(gray).toBeGreaterThan(-1);
    expect(sent).toBeGreaterThan(gray);
  });
  it("「看過了」是主要按鈕（紫底）", () => {
    expect(read("../decide/Reviewed.tsx")).toMatch(/\n\s+primary\b/);
  });
});
