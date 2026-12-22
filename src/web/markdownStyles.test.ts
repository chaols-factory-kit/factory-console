import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

// 回傳 [選擇器清單, 宣告] 的陣列。styles.css 沒有巢狀規則，單層切就夠。
const rules: Array<{ selectors: string[]; body: string }> = [];
for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  rules.push({ selectors: m[1].split(",").map((s) => s.trim()), body: m[2] });
}
const bodyOf = (selector: string): string =>
  rules
    .filter((r) => r.selectors.includes(selector))
    .map((r) => r.body)
    .join("\n");

describe("markdown 元件樣式：外觀在 .text 底下", () => {
  it.each([
    ".text h5",
    ".text h6",
    ".text hr",
    ".text blockquote",
    ".text pre",
    ".text-scroll table",
    ".text section[data-footnotes]",
  ])("%s 存在", (sel) => {
    expect(bodyOf(sel)).not.toBe("");
  });

  it("底色與邊線宣告在 .text 底下", () => {
    expect(bodyOf(".text pre")).toMatch(/background:/);
    expect(bodyOf(".text code")).toMatch(/background:/);
    expect(bodyOf(".text blockquote")).toMatch(/border-left:/);
    expect(bodyOf(".text-scroll td")).toMatch(/border-bottom:/);
    expect(bodyOf(".text hr")).toMatch(/border-top:/);
  });

  it(".text-scroll 自己左右捲，不分頁面", () => {
    expect(bodyOf(".text-scroll")).toMatch(/overflow-x:\s*auto/);
    expect(bodyOf(".text-scroll")).toMatch(/min-width:\s*0/);
  });

  it(".three-col-mid .text 底下只留尺寸，沒有 background、border、color", () => {
    for (const r of rules) {
      for (const s of r.selectors) {
        if (!s.startsWith(".three-col-mid .text")) continue;
        expect(r.body, s).not.toMatch(/(^|[;\s])(background|border[\w-]*|color|border-radius):/);
      }
    }
  });

  it("待辦清單：去圓點、勾選框自畫、已勾選劃掉", () => {
    expect(bodyOf(".text ul.contains-task-list")).toMatch(/list-style:\s*none/);
    const li = bodyOf(".text li.task-list-item");
    expect(li).not.toBe("");
    expect(bodyOf(".text li.task-list-item > input")).toMatch(/appearance:\s*none/);
    expect(bodyOf(".text li.task-list-item > input")).toMatch(/pointer-events:\s*none/);
    expect(bodyOf(".text li.task-list-item > input:checked")).toMatch(/background:/);
    const done = bodyOf(".text .task-done > .task-text");
    expect(done).toMatch(/line-through/);
    expect(done).toMatch(/color:/);
  });

  it("廠主的引用：名牌列有框線、圓角、底色，出處換行不撐破外框，不寫死色碼", () => {
    const box = bodyOf(".text .owner-quote");
    expect(box).toMatch(/border:/);
    expect(box).toMatch(/border-radius:/);
    const who = bodyOf(".text .owner-quote-who");
    expect(who).toMatch(/background:/);
    expect(who).toMatch(/overflow-wrap:/);
    expect(bodyOf(".text .owner-quote-who::before")).toMatch(/border-radius:/);
    for (const sel of [".text .owner-quote", ".text .owner-quote-who", ".text .owner-quote-who::before", ".text .owner-quote-name"]) {
      expect(bodyOf(sel), sel).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    }
  });

  it("顏色吃主題變數，不寫死色碼", () => {
    for (const sel of [".text h6", ".text a", ".text section[data-footnotes]", ".text hr"]) {
      expect(bodyOf(sel), sel).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    }
  });
});
