import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Text } from "../Text.tsx";

const css = readFileSync("src/web/styles.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// 閱讀排版：樣式都掛在 .three-col-mid 底下，表格自己捲。
describe("閱讀排版", () => {
  it("Text 畫出的 table 外有 .text-scroll", () => {
    const html = renderToStaticMarkup(<Text>{"| a | b |\n|---|---|\n| 1 | 2 |"}</Text>);
    expect(html).toMatch(/<div class="text-scroll"><table>/);
  });

  it("閱讀樣式的選擇器全部以 .three-col-mid 開頭", () => {
    const reading = [...css.matchAll(/([^{}]+)\{[^}]*\}/g)]
      .map((m) => m[1]!.trim())
      .filter((sel) => /\.three-col-mid\b.*\.(text|text-scroll)\b/.test(sel));
    expect(reading.length).toBeGreaterThan(0);
    for (const group of reading) {
      for (const sel of group.split(",").map((s) => s.trim())) expect(sel.startsWith(".three-col-mid")).toBe(true);
    }
  });

  it("字級 17px、行高 1.9，表格容器 overflow-x: auto", () => {
    const block = (sel: string): string => new RegExp(`${sel.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    expect(block(".three-col-mid .text")).toMatch(/font-size:\s*17px/);
    expect(block(".three-col-mid .text")).toMatch(/line-height:\s*1\.9/);
    // markdown-elements 第 1 塊：表格自己捲搬到不分頁面的 .text-scroll
    expect(block("\n.text-scroll")).toMatch(/overflow-x:\s*auto/);
  });
});
