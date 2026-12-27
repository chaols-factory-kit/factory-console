// @vitest-environment jsdom
// 證據文章分章。見 specs/evidence-article-layout/design.md 6.3。
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Text } from "../Text.tsx";

const ARTICLE = [
  "## 證據 — abc",
  "",
  "### 待確認",
  "",
  "要判斷的事。",
  "",
  "#### 小標",
  "",
  "小標底下的細節。",
  "",
  "### 任務起源",
  "",
  "起源。",
  "",
  "### 驗證紀錄",
  "",
  "- 第一條紀錄。",
  "- 第二條紀錄。",
].join("\n");

function render(md: string, props: { chapters?: boolean; lineMarks?: boolean } = { chapters: true }): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<Text {...props}>{md}</Text>);
  return host;
}

const ask = (h: HTMLElement): HTMLElement | null => h.querySelector<HTMLElement>('div[data-chapter="ask"]');
const record = (h: HTMLElement): HTMLDetailsElement | null => h.querySelector<HTMLDetailsElement>('details[data-chapter="record"]');
const headings = (el: Element | null): string[] => [...(el?.querySelectorAll("h1,h2,h3,h4,h5,h6") ?? [])].map((h) => h.textContent ?? "");

describe("分章：章的邊界", () => {
  it("「待確認」從標題算到下一個同級標題，比它低的小標算在裡面", () => {
    const box = ask(render(ARTICLE));
    expect(headings(box)).toEqual(["待確認", "小標"]);
    expect(box?.textContent).toContain("小標底下的細節。");
    expect(box?.textContent).not.toContain("起源。");
  });

  it("「驗證紀錄」包成 details，預設收合，標題放進 summary", () => {
    const d = record(render(ARTICLE));
    expect(d).not.toBeNull();
    expect(d?.hasAttribute("open")).toBe(false);
    expect(d?.firstElementChild?.tagName).toBe("SUMMARY");
    expect(d?.querySelector("summary h3")?.textContent).toBe("驗證紀錄");
    expect(d?.querySelectorAll("li")).toHaveLength(2);
  });

  it("遇到更高級的標題就結束", () => {
    const h = render("### 驗證紀錄\n\n紀錄。\n\n## 另一份\n\n外面。");
    expect(record(h)?.textContent).toContain("紀錄。");
    expect(record(h)?.textContent).not.toContain("外面。");
    expect(h.querySelector("h2")?.textContent).toBe("另一份");
  });

  it("註腳區不算在最後一章裡", () => {
    const h = render("內文[^1]。\n\n### 驗證紀錄\n\n紀錄。\n\n[^1]: 註腳內容。");
    expect(record(h)).not.toBeNull();
    expect(record(h)?.textContent).not.toContain("註腳內容。");
    expect(h.textContent).toContain("註腳內容。");
  });
});

describe("分章：沒有那兩個標題", () => {
  it("不加框、不收合、不報錯，輸出跟沒開一樣", () => {
    const md = "## 證據 — abc\n\n### 功能展示\n\n內文。";
    const h = render(md);
    expect(ask(h)).toBeNull();
    expect(h.querySelector("details")).toBeNull();
    expect(h.innerHTML).toBe(render(md, {}).innerHTML);
  });

  it("引用裡的同名標題不算", () => {
    const h = render("> ### 待確認\n>\n> 引用的字。\n\n> ### 驗證紀錄\n>\n> 也是引用。");
    expect(ask(h)).toBeNull();
    expect(h.querySelector("details")).toBeNull();
  });

  it("只是標題裡含那幾個字不算", () => {
    const h = render("### 待確認的事\n\n甲。\n\n### 舊的驗證紀錄\n\n乙。");
    expect(ask(h)).toBeNull();
    expect(h.querySelector("details")).toBeNull();
  });
});

describe("分章：不影響別的", () => {
  it("data-src 不變，包起來的那一層沒有 data-src", () => {
    const marks = (h: HTMLElement): string[] =>
      [...h.querySelectorAll("[data-src]")].map((el) => `${el.tagName}:${el.getAttribute("data-src")}`);
    const on = render(ARTICLE, { chapters: true, lineMarks: true });
    const off = render(ARTICLE, { lineMarks: true });
    expect(marks(on)).toEqual(marks(off));
    expect(ask(on)?.hasAttribute("data-src")).toBe(false);
    expect(record(on)?.hasAttribute("data-src")).toBe(false);
  });

  it("沒開 chapters 時不加框也不收合", () => {
    const h = render(ARTICLE, {});
    expect(h.querySelector("[data-chapter]")).toBeNull();
    expect(h.querySelector("details")).toBeNull();
  });
});
