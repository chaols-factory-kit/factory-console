// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// 「還有 N 則」與每一則的標題是按鈕，`.update-log button` 的重設不可以蓋掉它們的樣式。
// 樣式照 docs/design/update-log-rest/README.md。
const css = readFileSync(join(process.cwd(), "src/web/updatelog/updatelog.css"), "utf8");
const sheet = document.createElement("style");
sheet.textContent = css;

function styleOf(rootClass: string, html: string): CSSStyleDeclaration {
  document.body.innerHTML = `<div class="${rootClass}">${html}</div>`;
  return getComputedStyle(document.body.querySelector("button")!);
}

const REST = '<button type="button" class="ul-rest" aria-expanded="false">還有 4 則</button>';
const title = (row: string): string => `<div class="${row}"><button type="button" class="ul-x ul-t" aria-expanded="false">標題</button></div>`;

describe("更新日誌的「還有 N 則」與標題", () => {
  beforeAll(() => document.head.append(sheet));
  afterAll(() => {
    sheet.remove();
    document.body.innerHTML = "";
  });

  it("那一列高 44px、字 14px，箭頭的欄位對齊各則", () => {
    const s = styleOf("update-log", REST);
    expect(s.display).toBe("flex");
    expect(s.minHeight).toBe("44px");
    expect(s.fontSize).toBe("14px");
    // 一則的左內距 16 ＋ 類型欄 60 ＋ 間隔 16
    expect(s.paddingLeft).toBe("92px");
  });

  it("手機那一列左邊內距 12px", () => {
    const s = styleOf("update-log ul-m", REST);
    expect(s.paddingLeft).toBe("12px");
    expect(s.fontSize).toBe("14px");
  });

  it.each(["update-log", "update-log ul-m"])("%s：標題粗體 15px", (root) => {
    const s = styleOf(root, title("ul-row"));
    expect(s.fontWeight).toBe("600");
    expect(s.fontSize).toBe("15px");
  });

  it.each(["update-log", "update-log ul-m"])("%s：小事的標題照舊一般粗細 14px", (root) => {
    const s = styleOf(root, title("ul-row minor"));
    expect(s.fontWeight).toBe("400");
    expect(s.fontSize).toBe("14px");
  });

  it("箭頭跟標題的是同一個，展開朝下", () => {
    expect(css).toMatch(/\.ul-t::before,\s*\.ul-rest::before\s*\{[^}]*transform:\s*rotate\(-45deg\)/);
    expect(css).toMatch(/\.ul-t\[aria-expanded="true"\]::before,\s*\.ul-rest\[aria-expanded="true"\]::before\s*\{[^}]*transform:\s*rotate\(45deg\)/);
  });
});
