// 標題不用粗體：全站預設、例外、產線圖、待決定列表、手機待決定。specs/lighter-titles 第 1 項。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Providers } from "./Providers.tsx";
import { StatusCard } from "./standing/StatusCard.tsx";
import type { Card, CellKey } from "./standing/cells.ts";
import { theme } from "./theme.ts";

const read = (...path: string[]): string => readFileSync(join(import.meta.dirname, ...path), "utf8");
// 註解先去掉，不然它會被當成下一條規則的選擇器。
const sheet = (...path: string[]): string => read(...path).replace(/\/\*[\s\S]*?\*\//g, "");

const styles = sheet("styles.css");
const mobile = sheet("mobile", "mobile.css");
const updatelog = sheet("updatelog", "updatelog.css");

const DIMMED = "var(--mantine-color-dimmed)";

// 逗號只在最外層切：`:is(h1, h2)` 裡面的不算。
function selectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(current);
      current = "";
    } else current += ch;
  }
  out.push(current);
  return out.map((s) => s.trim().replace(/\s+/g, " "));
}

/** 這個選擇器在整份檔案裡寫到的每一個屬性，後寫的蓋前寫的。 */
function decls(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors(m[1]!).includes(selector)) continue;
    for (const d of m[2]!.split(";")) {
      const at = d.indexOf(":");
      if (at > 0) out[d.slice(0, at).trim()] = d.slice(at + 1).trim();
    }
  }
  return out;
}

const ARTICLE = ":where(.text) :is(h1, h2, h3, h4, th)";
const LOG = ":where(.update-log) :is(h1, h2, h3, h4, th)";

describe("全站預設與例外", () => {
  it.each(["h1", "h2", "h3", "h4", "h5", "h6", "th"])("%s 預設是一般粗細", (tag) => {
    expect(decls(styles, tag)["font-weight"]).toBe("400");
  });

  it("文章例外是粗的，寫在元素規則後面（兩條一樣重，後寫的贏）", () => {
    expect(decls(styles, ARTICLE)["font-weight"]).toBe("bold");
    const base = /(^|\})\s*h1,\s*h2,\s*h3,\s*h4,\s*h5,\s*h6,\s*th\s*\{/.exec(styles);
    expect(base).not.toBeNull();
    expect(styles.indexOf(":where(.text) :is(")).toBeGreaterThan(base!.index);
  });

  it("更新日誌的標題照舊粗", () => {
    expect(decls(updatelog, LOG)["font-weight"]).toBe("bold");
  });

  it("theme.headings.fontWeight 是 400", () => {
    expect(theme.headings?.fontWeight).toBe("400");
  });

  // Providers 關掉了執行時的 CSS 變數，Title 吃的是 @mantine/core/styles.css 裡寫死的 700。
  it.each([1, 2, 3, 4, 5, 6])("Mantine Title order %i 的粗細變數在 :root 蓋成 400", (order) => {
    expect(decls(styles, ":root")[`--mantine-h${order}-font-weight`]).toBe("400");
  });

  it("頁首的產品名稱仍是 600", () => {
    expect(decls(styles, ".top-bar .wordmark")["font-weight"]).toBe("600");
  });

  it("靠瀏覽器預設變粗的警示標題寫明 700", () => {
    expect(decls(styles, ".gate-alert-title")["font-weight"]).toBe("700");
  });

  it("設計規範：標題用 400，粗體只留給五種", () => {
    const doc = read("..", "..", "docs", "design-system.md");
    expect(doc).toMatch(/\| Primary Title \| `fz="md" fw=\{400\}`/);
    expect(doc).toMatch(/\| Field Label \| `fz="xs" fw=\{400\} c="dimmed"`/);
    const section = /\n## 粗細\n([\s\S]*?)(\n## |$)/.exec(doc)?.[1] ?? "";
    expect(section).toContain("標題用 400");
    expect(section).toContain("粗體只留給大數字、目前選中的那一個、按鈕、警示、等級與狀態標籤");
    expect(section).toContain("不用 500、600");
  });
});

describe("產線圖", () => {
  it("分區名細、灰、13px", () => {
    const name = decls(styles, ".band-name");
    expect(name["font-weight"]).toBe("400");
    expect(name["color"]).toBe(DIMMED);
    expect(name["font-size"]).toBe("13px");
  });

  it("分區名旁的筆數同一個灰，沒有透明度", () => {
    const sub = decls(styles, ".band-sub");
    expect(sub["color"]).toBe(DIMMED);
    expect(sub).not.toHaveProperty("opacity");
  });

  it("站名細，字級 14 照舊、不改顏色", () => {
    const name = decls(styles, ".box-name");
    expect(name["font-weight"]).toBe("400");
    expect(name["font-size"]).toBe("14px");
    expect(name).not.toHaveProperty("color");
  });

  it("站名右邊的筆數灰", () => {
    expect(decls(styles, ".box-count")["color"]).toBe(DIMMED);
  });

  it("卡片編號細、灰；灰卡的照舊蓋過它", () => {
    expect(decls(styles, ".mc-no")["font-weight"]).toBe("400");
    expect(decls(styles, ".mc-no")["color"]).toBe(DIMMED);
    expect(decls(styles, ".map-card-sent .mc-no")["color"]).toBe("inherit");
  });

  it.each([
    [".mc-age", "var(--age-text)"],
    [".mc-merging", "var(--mantine-color-blue-6)"],
    [".mc-source", undefined],
    [".mc-stage", undefined],
  ])("%s 細，顏色照舊", (selector, color) => {
    expect(decls(styles, selector)["font-weight"]).toBe("400");
    expect(decls(styles, selector)["color"]).toBe(color);
  });

  it.each([".sev", ".fam-mark", ".ui-tag", ".mc-blocker", ".mc-more", ".mc-owner"])("%s 照舊粗", (selector) => {
    expect(decls(styles, selector)["font-weight"]).toBe("700");
  });

  it.each(["waiting", "major", "running", "queued"] as CellKey[])("%s 卡：小標 400，大數字仍是 700", (key) => {
    const card = { key, label: "小標", count: 7, items: [], failed: false, max: null, blocked: 0, blockedPending: false } as unknown as Card;
    const html = renderToStaticMarkup(createElement(Providers, null, createElement(StatusCard, { card })));
    const style = (text: string): string => new RegExp(`<(?:p|div)[^>]*style="([^"]*)"[^>]*>${text}<`).exec(html)?.[1] ?? "";
    expect(style("小標")).toContain("font-weight:400");
    expect(style("7")).toContain("font-weight:700");
  });
});

describe("待決定列表", () => {
  it("標題、問號、筆數排在同一行，只掛在 .waiting-col 底下", () => {
    expect(decls(styles, ".waiting-col .heading")["display"]).toBe("flex");
    expect(decls(styles, ".waiting-col .heading")["align-items"]).toBe("center");
    expect(decls(styles, ".heading")).not.toHaveProperty("display");
  });

  it("「待決定任務」細、灰、13px", () => {
    const title = decls(styles, ".waiting-col .heading-title");
    expect(title["font-weight"]).toBe("400");
    expect(title["color"]).toBe(DIMMED);
    expect(title["font-size"]).toBe("13px");
  });

  it("筆數灰、12px，把別處的透明度拿掉", () => {
    const sub = decls(styles, ".waiting-col .heading-sub");
    expect(sub["color"]).toBe(DIMMED);
    expect(sub["font-size"]).toBe("12px");
    expect(sub["opacity"]).toBe("1");
  });

  it.each([".waiting-box", ".waiting-title", ".waiting-card .age-badge"])("%s 細", (selector) => {
    expect(decls(styles, selector)["font-weight"]).toBe("400");
  });

  it("別處的 .age-badge 照舊粗；分頁旁的筆數不動", () => {
    expect(decls(styles, ".age-badge")["font-weight"]).toBe("700");
    expect(decls(styles, ".handling-tab-count")["font-weight"]).toBe("700");
  });

  it("手機的關卡名細、灰、13px", () => {
    const kind = decls(mobile, ".m-card-kind");
    expect(kind["font-weight"]).toBe("400");
    expect(kind["color"]).toBe(DIMMED);
    expect(kind["font-size"]).toBe("13px");
  });
});
