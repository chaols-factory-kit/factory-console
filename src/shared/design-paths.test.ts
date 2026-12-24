import { describe, expect, it } from "vitest";
import { designKind, isDesignPath, parseDesignPaths } from "./design-paths.ts";

const body = (section: string) => `說明\n\n## 廠主附的設計稿\n\n${section}\n\n## 別的\n\n- 在哪：docs/design/outside/x.html\n`;

describe("parseDesignPaths", () => {
  it("「在哪」與「路徑」兩種開頭都收", () => {
    const b = body("- 在哪：`docs/design/a/a.html`\n- 路徑: docs/design/a/b.png");
    expect(parseDesignPaths(b)).toEqual(["docs/design/a/a.html", "docs/design/a/b.png"]);
  });
  it("「名分」那一行不收", () => {
    expect(parseDesignPaths(body("- 名分：首頁\n- 在哪：docs/design/a.md"))).toEqual(["docs/design/a.md"]);
  });
  it("那一節以外的路徑不收", () => {
    expect(parseDesignPaths("- 在哪：docs/design/x.html\n")).toEqual([]);
    expect(parseDesignPaths(body("- 在哪：docs/design/in.html"))).toEqual(["docs/design/in.html"]);
  });
  it("沒有那一節回空陣列", () => {
    expect(parseDesignPaths("")).toEqual([]);
    expect(parseDesignPaths("## 別的\n- 在哪：docs/design/x.html")).toEqual([]);
  });
  it("同一個路徑出現兩次只回一個", () => {
    expect(parseDesignPaths(body("- 在哪：docs/design/a.md\n- 路徑：docs/design/a.md"))).toEqual(["docs/design/a.md"]);
  });
  it("任一階標題都認，遇到同階或更高階才結束", () => {
    const b = "### 廠主附的設計稿\n- 在哪：docs/design/a.md\n#### 小節\n- 在哪：docs/design/b.md\n### 下一節\n- 在哪：docs/design/c.md";
    expect(parseDesignPaths(b)).toEqual(["docs/design/a.md", "docs/design/b.md"]);
  });
});

describe("parseDesignPaths 舊寫法與資料夾", () => {
  it("#2197：資料夾加說明，說明裡沒有 / 的片段不收", () => {
    const b = body("- 在哪：`docs/design/article-annotate/` 加說明，說明裡有 `README.md`、`article.html`");
    expect(parseDesignPaths(b)).toEqual(["docs/design/article-annotate/"]);
  });
  it("#2245：一個反引號片段加後面的文字", () => {
    expect(parseDesignPaths(body("- 在哪：`docs/design/article-annotate/README.md` 第一節"))).toEqual([
      "docs/design/article-annotate/README.md",
    ]);
  });
  it("#1998：兩個片段用「、」隔開", () => {
    expect(parseDesignPaths(body("- 在哪：`docs/design/a/x.html`、`docs/design/a/y.png`"))).toEqual([
      "docs/design/a/x.html",
      "docs/design/a/y.png",
    ]);
  });
  it("#1988：一個片段加括號裡的另一個片段", () => {
    expect(parseDesignPaths(body("- 在哪：`docs/design/a/x.html`（另見 `docs/design/a/y.md`）"))).toEqual([
      "docs/design/a/x.html",
      "docs/design/a/y.md",
    ]);
  });
  it("沒有反引號的舊寫法結果不變", () => {
    expect(parseDesignPaths(body("- 路徑: docs/design/a.md"))).toEqual(["docs/design/a.md"]);
  });
  it("反引號片段都沒有 / 就只收第一個", () => {
    expect(parseDesignPaths(body("- 在哪：`a.md` 與 `b.md`"))).toEqual(["a.md"]);
  });
  it("空內文與沒有那一節回空陣列", () => {
    expect(parseDesignPaths("")).toEqual([]);
    expect(parseDesignPaths("沒有設計稿")).toEqual([]);
  });
});

describe("designKind", () => {
  it("結尾 / 是 folder", () => {
    expect(designKind("docs/design/a/")).toBe("folder");
  });
  it("http 與 https 是 link", () => {
    expect(designKind("http://a.test/x.html")).toBe("link");
    expect(designKind("https://a.test/x.png")).toBe("link");
  });
  it("副檔名不分大小寫", () => {
    expect(designKind("docs/design/a.HTML")).toBe("html");
    expect(designKind("docs/design/a.htm")).toBe("html");
    expect(designKind("docs/design/a.PNG")).toBe("image");
    expect(designKind("docs/design/a.svg")).toBe("image");
    expect(designKind("docs/design/a.Md")).toBe("md");
  });
  it("其他是 unsupported", () => {
    expect(designKind("docs/design/a.pdf")).toBe("unsupported");
    expect(designKind("docs/design/a")).toBe("unsupported");
  });
});

describe("isDesignPath", () => {
  it("docs/design/ 底下收", () => {
    expect(isDesignPath("docs/design/a/b.html")).toBe(true);
  });
  it("資料夾收，docs/design/ 本身不收", () => {
    expect(isDesignPath("docs/design/x/")).toBe(true);
    expect(isDesignPath("docs/design/")).toBe(false);
  });
  it.each([
    "docs/other/a.html",
    "/docs/design/a.html",
    "docs/design/../a.html",
    "docs/design/a%2e.html",
    "docs/design\\a.html",
    "docs/design//a.html",
    "docs/design/a\0.html",
    `docs/design/${"a".repeat(300)}.html`,
  ])("不收 %s", (p) => {
    expect(isDesignPath(p)).toBe(false);
  });
});
