// 標題不用粗體：已完成頁、用量頁、每一頁被打開幾次。specs/lighter-titles 第 2 項。
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (...path: string[]): string => readFileSync(join(import.meta.dirname, ...path), "utf8");
// 註解先去掉，不然它會被當成下一條規則的選擇器。
const sheet = (...path: string[]): string => read(...path).replace(/\/\*[\s\S]*?\*\//g, "");

const styles = sheet("styles.css");
const done = sheet("done", "DonePage.module.css");
const pageOpens = sheet("page-opens", "PageOpens.module.css");

/** 這個選擇器在整份檔案裡寫到的每一個屬性，後寫的蓋前寫的。 */
function decls(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = m[1]!.split(",").map((s) => s.trim().replace(/\s+/g, " "));
    if (!selectors.includes(selector)) continue;
    for (const d of m[2]!.split(";")) {
      const at = d.indexOf(":");
      if (at > 0) out[d.slice(0, at).trim()] = d.slice(at + 1).trim();
    }
  }
  return out;
}

const weight = (css: string, selector: string): string | undefined => decls(css, selector)["font-weight"];

/** usage 底下每一支不是測試的 .tsx。 */
const usageFiles = readdirSync(join(import.meta.dirname, "usage"), { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
  .map((f) => ({ file: f, source: read("usage", f) }));

describe("已完成頁", () => {
  it.each([".count", ".day", ".title"])("%s 是一般粗細", (selector) => {
    expect(weight(done, selector)).toBe("400");
  });

  it("「主任務／子任務」旁的數字寫明粗體", () => {
    expect(weight(done, ".count b")).toBe("bold");
  });

  it("「不做」標籤照舊", () => {
    expect(weight(done, ".tag")).toBe("600");
  });
});

describe("用量頁", () => {
  it.each([".wk-qlbl", ".wk-concl", ".wk-num", ".where-table th"])("%s 是一般粗細", (selector) => {
    expect(weight(styles, selector)).toBe("400");
  });

  // 「讀取失敗」跟平常的結論共用 .wk-concl，整行紅的那一種是警示。
  it("結論位置寫的「讀取失敗」仍是粗的", () => {
    expect(weight(styles, ".wk-concl.wk-red")).toBe("700");
  });

  it("「所以 …」那一行照舊粗", () => {
    expect(weight(styles, ".wk-j")).toBe("700");
  });

  it.each([".where-badge", '.where-seg button[aria-pressed="true"]'])("%s 照舊", (selector) => {
    expect(weight(styles, selector)).toBe("600");
  });

  it("底下的 .tsx 只有紅字警示還寫 fw 500 或 600", () => {
    expect(usageFiles.length).toBeGreaterThan(10);
    const left = usageFiles.flatMap(({ file, source }) =>
      [...source.matchAll(/<\w[^<>]*\bfw=\{(?:500|600)\}[^<>]*>/g)].filter((m) => !/c="red\.\d"/.test(m[0])).map((m) => `${file}: ${m[0]}`),
    );
    expect(left).toEqual([]);
  });

  // Mantine 的欄位標籤預設是 600。
  it("「比較哪一次改動」這個欄位名寫明 400", () => {
    expect(read("usage", "timeline", "CompareTable.tsx")).toMatch(/label="比較哪一次改動"\s+labelProps=\{\{ fw: 400 \}\}/);
  });

  it("機器紀錄的群組名不用 b", () => {
    expect(read("usage", "timeline", "MachineHistory.tsx")).not.toContain("<b>{g.label}</b>");
  });
});

describe("每一頁被打開幾次", () => {
  it.each([".pageConcl", ".table th"])("%s 是一般粗細", (selector) => {
    expect(weight(pageOpens, selector)).toBe("400");
  });

  it("表裡的數字不動", () => {
    expect(weight(pageOpens, ".table td")).toBe("600");
  });
});
