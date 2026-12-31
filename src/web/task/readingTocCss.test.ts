import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(import.meta.dirname, "../styles.css"), "utf8");

function rule(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`找不到 ${selector}`);
  return css.slice(start, css.indexOf("}", start));
}

function z(selector: string): number {
  const m = /z-index:\s*(\d+)/.exec(rule(selector));
  if (m === null) throw new Error(`${selector} 沒有 z-index`);
  return Number(m[1]);
}

describe("目錄按鈕在右上角", () => {
  it("目錄的 z-index 大於 ReturnBar、.action-dock、.answer-bar", () => {
    const toc = z(".reading-toc-float");
    const bar = readFileSync(resolve(import.meta.dirname, "ReturnBar.module.css"), "utf8");
    expect(toc).toBeGreaterThan(Number(/z-index:\s*(\d+)/.exec(bar)![1]));
    expect(toc).toBeGreaterThan(z(".action-dock"));
    expect(toc).toBeGreaterThan(z(".answer-bar"));
  });

  it("捲動後離頁首下緣 12px，與中欄內距一樣，不貼頂", () => {
    expect(rule(".reading-toc-float")).toContain("top: calc(var(--page-top, 0px) + 12px);");
  });

  it("按鈕靠右", () => {
    expect(rule(".reading-toc-button")).toMatch(/margin-left:\s*auto/);
  });

  it("選單靠右展開", () => {
    const r = rule(".reading-toc");
    expect(r).toMatch(/right:\s*0/);
    expect(r).toMatch(/left:\s*auto/);
  });

  it("目錄外框的下一個兄弟右邊留 44px", () => {
    expect(rule(".reading-toc-float + *")).toMatch(/padding-right:\s*44px/);
  });
});

// 「@media (max-width: 768px) {」到對應的右大括號之間。可能有好幾段。
function narrowBlocks(source: string): string {
  const head = "@media (max-width: 768px) {";
  let out = "";
  for (let at = source.indexOf(head); at >= 0; at = source.indexOf(head, at + 1)) {
    let depth = 1;
    let i = at + head.length;
    for (; i < source.length && depth > 0; i++) depth += source[i] === "{" ? 1 : source[i] === "}" ? -1 : 0;
    out += source.slice(at + head.length, i - 1);
  }
  return out;
}

describe("窄螢幕開著的選單不被底部的列蓋住", () => {
  const mobile = readFileSync(resolve(import.meta.dirname, "../mobile/mobile.css"), "utf8");
  const zOf = (selector: string): number => {
    const start = mobile.indexOf(`\n${selector} {`);
    if (start < 0) throw new Error(`找不到 ${selector}`);
    return Number(/z-index:\s*(\d+)/.exec(mobile.slice(start, mobile.indexOf("}", start)))![1]);
  };
  const openRule = /\.reading-toc-float\[data-open="true"\] \{([^}]*)\}/.exec(narrowBlocks(css));

  it("768px 以下、選單開著時層級是 40", () => {
    expect(openRule?.[1]).toMatch(/z-index:\s*40;/);
  });

  it.each([".m-tabs", ".m-shell .answer-bar", ".m-shell .spec-bar", ".m-shell .m-wontdo-bar", ".m-shell .next-bar:not([data-flow])", ".m-float"])("高過 %s", (selector) => {
    expect(Number(/z-index:\s*(\d+)/.exec(openRule?.[1] ?? "")?.[1])).toBeGreaterThan(zOf(selector));
  });

  it("選單沒開時仍是原本的值", () => {
    expect(z(".reading-toc-float")).toBe(8);
    expect(narrowBlocks(css)).not.toMatch(/\.reading-toc-float \{/);
  });
});
