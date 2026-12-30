import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 待決定是紫色（#732），不是橘黃色（#3437）。色碼見 docs/design/severity-waiting-colors/ 的「待決定」那一節。

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function bodyOf(css: string, selector: string): string {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].split(",").some((s) => s.trim() === selector))
    .map((m) => m[2])
    .join("\n");
}

const styles = read("./styles.css");
const decide = read("./task/decide/decide.module.css");

describe("待決定的顏色是紫色", () => {
  it("任務頁 stepper 的待決定圓點：紫框、淡紫底、紫圖示", () => {
    const body = bodyOf(styles, '.step-tab[data-status="waiting"] .step-dot');
    expect(body).toMatch(/border-color:\s*var\(--wait-accent\)\s*;/);
    expect(body).toMatch(/background:\s*var\(--map-waiting-bg\)\s*;/);
    expect(body).toMatch(/(?<![\w-])color:\s*var\(--wait-accent\)\s*;/);
  });

  it("首頁產線圖上下兩帶的底色：亮色與深色", () => {
    expect(bodyOf(styles, ":root")).toMatch(/--map-band-owner:\s*#faf8ff\s*;/);
    expect(bodyOf(styles, ':root[data-mantine-color-scheme="dark"]')).toMatch(/--map-band-owner:\s*#211e2b\s*;/);
  });

  it("中間欄大標題左邊的線是紫色，工人失敗的那一種照舊是紅色", () => {
    expect(bodyOf(decide, ".title")).toMatch(/border-left:\s*4px solid var\(--wait-accent\)\s*;/);
    expect(bodyOf(decide, ".titleRed")).toMatch(/border-left-color:\s*var\(--mantine-color-red-7\)\s*;/);
  });

  it("「等待子任務」裡的待決定字樣", () => {
    expect(bodyOf(styles, ".mc-owner")).toMatch(/(?<![\w-])color:\s*var\(--wait-accent\)\s*;/);
  });
});
