import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const desktop = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
const mobile = readFileSync(join(ROOT, "src/web/mobile/mobile.css"), "utf8");

// 取出選擇器剛好等於 sel 的那一塊宣告。
function block(css: string, sel: string): string {
  const escaped = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "m").exec(css);
  return m ? m[1] : "";
}

describe("單選題寬度置中", () => {
  it("電腦：.choice-question 最大寬度與文章的字同一個基準（40 × 17px），靠左對齊標題", () => {
    const b = block(desktop, ".choice-question");
    const text = block(desktop, ".three-col-mid .text");
    const article = readFileSync(join(ROOT, "src/web/task/articleWidth.module.css"), "utf8");
    expect(article).toMatch(/--read:\s*calc\(\s*40\s*\*\s*17px\s*\)/);
    expect(text).toMatch(/font-size:\s*17px/);
    expect(text).not.toMatch(/margin:[^;]*auto/);
    expect(b).toMatch(/width:\s*100%/);
    expect(b).toMatch(/max-width:\s*calc\(\s*40\s*\*\s*17px\s*\)/);
    expect(b).not.toMatch(/margin(-inline)?:[^;]*auto/);
  });

  it("電腦：單選群組也撐滿欄寬，選項文字換行", () => {
    expect(block(desktop, ".choice-question .mantine-Radio-root")).toMatch(/width:\s*100%/);
    expect(block(desktop, ".choice-question label")).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("手機：.m-shell .choice-question 撐滿欄寬、置中，沒有寫死的最大寬度", () => {
    const b = block(mobile, ".m-shell .choice-question");
    expect(b).toMatch(/width:\s*100%/);
    expect(b).toMatch(/margin(-inline)?:[^;]*auto/);
    expect(b).not.toMatch(/max-width/);
  });

  it("手機：長選項仍換行，點擊高度仍是 44px", () => {
    expect(block(mobile, ".m-shell .choice-question label")).toMatch(/overflow-wrap:\s*anywhere/);
    expect(block(mobile, ".m-shell .choice-question .mantine-Radio-root")).toMatch(/min-height:\s*44px/);
  });
});
