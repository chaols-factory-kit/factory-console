import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// 標註卡片往下打開，會蓋到貼底的按鈕列。卡片要畫在它上面（任務 #3021）。
const css = readFileSync(resolve(import.meta.dirname, "../styles.css"), "utf8");
const bar = readFileSync(resolve(import.meta.dirname, "../task/ReturnBar.module.css"), "utf8");

function rule(source: string, selector: string): string {
  const start = source.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`找不到 ${selector}`);
  return source.slice(start, source.indexOf("}", start));
}

function z(source: string, selector: string): number {
  const m = /z-index:\s*(\d+)/.exec(rule(source, selector));
  if (m === null) throw new Error(`${selector} 沒有 z-index`);
  return Number(m[1]);
}

describe("標註卡片的層次", () => {
  it("大於貼底的 ReturnBar、.action-dock、.answer-bar", () => {
    const card = z(css, ".annotate-card");
    expect(card).toBeGreaterThan(z(bar, ".bar"));
    expect(card).toBeGreaterThan(z(css, ".action-dock"));
    expect(card).toBeGreaterThan(z(css, ".answer-bar"));
  });

  it("小於右上角的目錄，目錄照舊蓋在卡片上", () => {
    expect(z(css, ".annotate-card")).toBeLessThan(z(css, ".reading-toc-float"));
  });

  it("按鈕那一排捲進畫面時，下面留卡片的內距", () => {
    expect(rule(css, ".annotate-actions")).toMatch(/scroll-margin-bottom:\s*12px/);
  });
});
