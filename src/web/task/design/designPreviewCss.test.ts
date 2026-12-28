import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// 設計稿區的灰底與貼在頂端。規則表見 specs/design-preview-open/design.md 6.3。
// 測試環境不排版：這裡只看規則有沒有寫、掛在哪裡。實際樣子在預覽裡看。

const WEB = resolve(import.meta.dirname, "../..");
const read = (file: string): string => readFileSync(join(WEB, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const squash = (s: string): string => s.replace(/\s+/g, " ").trim();

const css = read("task/design/DesignPreview.module.css");

// 不含 @media 裡的規則；@media 另外切出來看。
const MEDIA = /@media \(max-width: 600px\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g;
const parse = (source: string): Map<string, string> =>
  new Map([...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [squash(m[1]!), squash(m[2]!)]));
const base = parse(css.replace(MEDIA, ""));
const narrow = parse([...css.matchAll(MEDIA)].map((m) => m[1]).join("\n"));
function rule(selector: string, rules = base): string {
  const body = rules.get(selector);
  expect(body, `找不到 ${selector}`).toBeDefined();
  return body!;
}

const DARK = ':global(:root[data-mantine-color-scheme="dark"]) .paper';
const OPEN = 'button.toggle[aria-expanded="true"]';

describe("灰底", () => {
  it("底色與電腦寬度的留白", () => {
    expect(rule(".paper")).toContain("background: var(--mantine-color-default-hover);");
    expect(rule(".paper")).toContain("padding: 16px 20px;");
  });

  it("寬 600px 以下四邊 12px", () => {
    expect(rule(".paper", narrow)).toContain("padding: 12px;");
  });

  it("有灰底的內容區不再有原本的內距，灰底貼齊那一列", () => {
    expect(rule(".body:has(> .paper)")).toBe("padding: 0;");
  });

  it("行內程式碼與程式碼區塊的底色換成頁面的底色", () => {
    expect(rule(".paper :global(.text) :is(pre, code)")).toBe("background: var(--mantine-color-body);");
  });

  it("灰色小字：亮色 gray-7，深色 dark-1；深色的框線 dark-3", () => {
    expect(rule(".paper")).toContain("--mantine-color-dimmed: var(--mantine-color-gray-7);");
    expect(rule(DARK)).toContain("--mantine-color-dimmed: var(--mantine-color-dark-1);");
    expect(rule(DARK)).toContain("--mantine-color-default-border: var(--mantine-color-dark-3);");
  });

  it("顏色全部用 Mantine 的變數；網頁框原本的白底以外不寫色碼", () => {
    expect(css.replace(/\.frame\s*\{[^}]*\}/, "")).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});

describe("貼在頂端", () => {
  it("設計稿區自成一層，裡面的層級不跟外面的目錄按鈕、決定列比", () => {
    expect(rule(".section")).toContain("isolation: isolate;");
  });

  // 最後一列的下外距要算在區裡，撐最低高度時才不會差那一截。
  it("設計稿區自己包住裡面的外距", () => {
    expect(rule(".section")).toContain("display: flow-root;");
  });

  it("打開中的那一條：sticky、照深度往下疊、外層蓋內層、固定高度、不透的底色、下框線", () => {
    const body = rule(OPEN);
    expect(body).toContain("position: sticky;");
    expect(body).toContain("top: calc(var(--sticky-base, 0px) + var(--head-h) * var(--depth, 0));");
    expect(body).toContain("z-index: calc(100 - var(--depth, 0));");
    expect(body).toContain("height: var(--head-h);");
    expect(body).toContain("background: var(--mantine-color-body);");
    expect(body).toContain("border-bottom: 1px solid var(--mantine-color-default-border);");
  });

  it("檔案內容不再畫上框線", () => {
    expect(rule(".body")).not.toContain("border-top");
  });

  it("--sticky-base 不在設計稿區裡給值（會蓋掉抽屜給的）；抽屜自己捲的那一層是 -12px", () => {
    expect(css).not.toMatch(/--sticky-base\s*:/);
    const drawer = parse(read("taskDrawer/TaskLinkDrawer.module.css"));
    expect(rule(".body", drawer)).toContain("--sticky-base: -12px;");
    expect(rule(".body", drawer)).toContain("padding: 12px;");
  });

  it("灰底裡的標題有 scroll-margin-top，跳過去不藏在貼住的列下面", () => {
    expect(rule(".paper :global(.text) :is(h1, h2, h3, h4, h5, h6)")).toBe(
      "scroll-margin-top: calc(var(--sticky-base, 0px) + var(--head-h) * (var(--depth, 0) + 1));",
    );
  });

  it("目錄按鈕後面的設計稿區右邊留 44px（寫在任務頁的文章寬度那一支）", () => {
    const article = parse(read("task/articleWidth.module.css"));
    expect(rule(".article :global(.reading-toc-float) ~ *", article)).toBe("padding-right: 44px;");
  });
});

describe("手機外殼", () => {
  const mobile = parse(read("mobile/mobile.css"));
  const SHELL = '.m-shell:has([data-block="design-preview"])';

  it("三條規則只選到有設計稿區的 .m-shell", () => {
    expect(rule(SHELL, mobile)).toBe("overflow-x: clip;");
    expect(rule(`${SHELL} .m-header`, mobile)).toBe("position: relative;");
    expect(rule(`${SHELL} .reading-toc-float`, mobile)).toBe("position: relative; top: 0;");
  });

  it("原本的 .m-shell 規則不改", () => {
    expect(rule(".m-shell", mobile)).toContain("overflow-x: hidden;");
    expect(rule(".m-header", mobile)).toContain("position: sticky;");
  });
});
