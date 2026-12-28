import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// 任務頁中間欄的文章寬度。規則表見 specs/article-wide-blocks/design.md 第 6 節。
// 測試環境不排版：這裡只看規則有沒有寫、掛在哪裡。實際寬高在預覽裡量。

const WEB = resolve(import.meta.dirname, "..");
const css = readFileSync(join(WEB, "task/articleWidth.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const squash = (s: string): string => s.replace(/\s+/g, " ").trim();
const rules = new Map([...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [squash(m[1]!), squash(m[2]!)]));
function rule(selector: string): string {
  const body = rules.get(selector);
  expect(body, `找不到 ${selector}`).toBeDefined();
  return body!;
}

const CHILD = ".article :where(:global(.text), [data-chapter]) >";
const WIDE = `${CHILD} :is(:global(.text-scroll), pre, :global(.mermaid-failed), :global(.article-media-diagram), [data-chapter="record"])`;
const IN_TEXT = ".article :global(.text)";

describe("文章寬度：規則表的每一列", () => {
  it("--read 是 40 個字 × 17px，不用 em", () => {
    expect(rule(".article")).toContain("--read: calc(40 * 17px);");
  });

  it(".text 本身不限寬", () => {
    const styles = readFileSync(join(WEB, "styles.css"), "utf8");
    const block = /\n\.three-col-mid \.text \{([^}]*)\}/.exec(styles)![1]!;
    expect(block).not.toContain("max-width");
    expect(rules.has(IN_TEXT)).toBe(false);
  });

  it("直接子元素（.text 與章節外框兩層）最多 --read", () => {
    expect(rule(`${CHILD} *`)).toBe("max-width: var(--read);");
  });

  it("表格容器、pre、畫不出來的流程圖框、流程圖外框、「驗證紀錄」照內容變寬", () => {
    const body = rule(WIDE);
    expect(body).toContain("width: fit-content;");
    expect(body).toContain("min-width: min(var(--read), 100%);");
    expect(body).toContain("max-width: 100%;");
  });

  it("放寬容器裡的表格：width auto，最小 --read", () => {
    const body = rule(`${CHILD} :global(.text-scroll) > table`);
    expect(body).toContain("width: auto;");
    expect(body).toContain("min-width: min(var(--read), 100%);");
  });

  it("任何一格最多 --read", () => {
    expect(rule(`${IN_TEXT} :is(td, th)`)).toBe("max-width: var(--read);");
  });

  it("「待確認」外框照內容變寬，最小寬度多 38px", () => {
    const body = rule(`${IN_TEXT} > [data-chapter="ask"]`);
    expect(body).toContain("width: fit-content;");
    expect(body).toContain("min-width: min(calc(var(--read) + 38px), 100%);");
    expect(body).toContain("max-width: 100%;");
  });

  it("有圖的段落放寬，裡面的文字段另外限寬", () => {
    expect(rule(`${IN_TEXT} p[data-has-media]`)).toBe("max-width: 100%;");
    const read = rule(`${IN_TEXT} [data-read]`);
    expect(read).toContain("display: block;");
    expect(read).toContain("max-width: var(--read);");
  });

  it("圖片最高畫面的八成，寬照比例", () => {
    const body = rule(`${IN_TEXT} [data-media-frame] img`);
    expect(body).toContain("max-height: 80vh;");
    expect(body).toContain("width: auto;");
  });

  it("錄影的寬同時受八成高限制，蓋過元素上寫死的寬", () => {
    expect(rule(`${IN_TEXT} video`)).toBe("width: min(var(--video-width), calc(80vh * var(--video-ratio))) !important;");
  });

  it("全部靠左，不置中", () => {
    expect(css).not.toMatch(/auto\s*;?\s*margin|margin[^;]*:\s*[^;]*auto|text-align:\s*center|justify-/);
  });

  it("目錄按鈕後面的每一個兄弟右邊留 44px", () => {
    expect(rule(".article :global(.reading-toc-float) ~ *")).toBe("padding-right: 44px;");
  });
});

describe("文章寬度：掛在哪裡", () => {
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : [],
    );

  it("只有任務頁掛它，掛在中間欄；手機版、規格頁、更新日誌沒有", () => {
    const users = sources(WEB).filter((f) => /from "[^"]*articleWidth\.module\.css"/.test(readFileSync(f, "utf8")));
    expect(users).toEqual([join(WEB, "task/TaskPage.tsx")]);
    expect(readFileSync(users[0]!, "utf8")).toMatch(/className=\{`handling-tabpanel three-col-mid \$\{widthCss\.article\}`\}/);
  });
});
