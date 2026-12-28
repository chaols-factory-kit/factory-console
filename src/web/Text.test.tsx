// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { rewriteEvidenceSrc, Text } from "./Text.tsx";

const render = (md: string, pull?: number): string =>
  renderToStaticMarkup(pull === undefined ? <Text>{md}</Text> : <Text pull={pull}>{md}</Text>);

// 載入得了的圖片與影片，外框帶 Mantine 的按鈕，所以要有 MantineProvider（應用程式裡本來就有）。
const renderMedia = (md: string, pull: number): string =>
  renderToStaticMarkup(
    <MantineProvider>
      <Text pull={pull}>{md}</Text>
    </MantineProvider>,
  );

describe("Text：註腳與連結", () => {
  const md = "字[^1]。\n\n[外部](https://example.com)\n\n[^1]: 說明";
  const hrefs = (html: string): string[] => [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);

  it("註腳參照與返回連結留在頁面內，沒有 target", () => {
    const anchors = hrefs(render(md)).filter((a) => /href="#/.test(a));
    expect(anchors.length).toBe(2);
    for (const a of anchors) expect(a).not.toMatch(/target=/);
  });

  it("外部連結仍開新分頁", () => {
    const ext = hrefs(render(md)).find((a) => a.includes("example.com")) ?? "";
    expect(ext).toContain('target="_blank"');
  });

  it("兩個 Text 的 id 不重複，# 連結的目標在同一個 Text 裡", () => {
    const html = renderToStaticMarkup(
      <>
        <Text>{md}</Text>
        <Text>{md}</Text>
      </>,
    );
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    const parts = html.split('<div class="text"').slice(1);
    expect(parts.length).toBe(2);
    for (const part of parts) {
      for (const m of part.matchAll(/href="#([^"]+)"/g)) {
        expect(part).toContain(`id="${m[1]}"`);
      }
    }
  });

  it("大標 5、6、分隔線、刪除線照樣畫出", () => {
    const html = render("##### a\n\n###### b\n\n---\n\n~~x~~");
    for (const t of ["<h5", "<h6", "<hr", "<del"]) expect(html).toContain(t);
  });
});

describe("Text：有圖的段落", () => {
  const paragraph = (md: string): HTMLParagraphElement => {
    const host = document.createElement("div");
    host.innerHTML = renderMedia(md, 7);
    return host.querySelector("p")!;
  };
  const shape = (p: Element): string[] =>
    [...p.children].map((c) => (c.hasAttribute("data-read") ? `字:${c.textContent}` : c.querySelector("img, video") ? "圖" : c.tagName));

  it("文字下一行就是圖：段落帶 data-has-media，文字包在 data-read，圖沒有被包", () => {
    const p = paragraph("前面的字\n![一](shots/a.png)\n後面的**字**");
    expect(p.hasAttribute("data-has-media")).toBe(true);
    expect(shape(p)).toEqual(["字:前面的字\n", "圖", "字:\n後面的字"]);
    expect(p.querySelector("[data-read] img")).toBeNull();
    expect(p.textContent).toBe("前面的字\n\n後面的字");
  });

  it("錄影與包著圖的連結也算", () => {
    expect(paragraph("看 ![錄影](run.webm)").hasAttribute("data-has-media")).toBe(true);
    const p = paragraph("看 [![一](a.png)](https://example.com) 這張");
    expect(p.hasAttribute("data-has-media")).toBe(true);
    expect(shape(p)).toEqual(["字:看 ", "圖", "字: 這張"]);
    expect(p.querySelector("[data-read] a")).toBeNull();
  });

  it("沒有圖、只有被擋下的外部圖：輸出照舊", () => {
    expect(renderMedia("只有**字**與[連結](https://example.com)", 7)).not.toMatch(/data-has-media|data-read/);
    const blocked = renderMedia("前面 ![外](https://evil.example/x.png)", 7);
    expect(blocked).not.toMatch(/data-has-media|data-read/);
    expect(blocked).toContain('<p>前面 <span class="blocked-img">');
  });

  it("標原文行號時，data-src 照留", () => {
    const html = renderToStaticMarkup(
      <MantineProvider>
        <Text pull={7} lineMarks>
          {"字\n![一](a.png)"}
        </Text>
      </MantineProvider>,
    );
    expect(html).toMatch(/<p data-src="1-2" data-has-media="">/);
  });
});

describe("Text：待辦清單", () => {
  const items = (html: string): string[] => [...html.matchAll(/<li [^>]*task-list-item[^>]*>/g)].map((m) => m[0]);

  it("未勾選與已勾選：只有已勾選帶 task-done，input 都是 disabled，文字在 task-text", () => {
    const html = render("- [ ] a\n- [x] b");
    const lis = items(html);
    expect(lis.length).toBe(2);
    expect(lis[0]).not.toContain("task-done");
    expect(lis[1]).toContain("task-done");
    expect([...html.matchAll(/<input [^>]*>/g)].every((m) => m[0].includes("disabled"))).toBe(true);
    expect(html).toContain('<span class="task-text">a</span>');
    expect(html).toContain('<span class="task-text">b</span>');
  });

  it("巢狀待辦：子 ul 在 task-text 外面，子項目也是 task-list-item", () => {
    const html = render("- [x] 父\n  - [ ] 子");
    expect(items(html).length).toBe(2);
    const text = html.match(/<span class="task-text">([\s\S]*?)<\/span>/)?.[1] ?? "";
    expect(text).toContain("父");
    expect(text).not.toContain("<ul");
    expect(html).toMatch(/<\/span><ul class="contains-task-list">/);
  });

  it("後面沒有字：不報錯（remark-gfm 不把它當待辦，照一般項目畫）", () => {
    const html = render("- [ ] ");
    expect(html).toContain("<li>");
    expect(html).not.toContain("task-text");
  });

  it("鬆散清單：input 在 p 裡，找不到頂層 input 就照舊畫，不報錯", () => {
    const html = render("- [ ] a\n\n- [x] b");
    expect(items(html).length).toBe(2);
  });

  it("一般清單的 li 沒有 task-text", () => {
    const html = render("- a\n- b");
    expect(html).not.toContain("task-text");
    expect(html).toContain("<li>a</li>");
  });
});

describe("Text：shortPaths", () => {
  const table = "| 檔 |\n|---|\n| `a/b/c.png` |\n\n`x/y.png`\n\n| 檔 |\n|---|\n| `plain.png` |";
  const short = (md: string): string => renderToStaticMarkup(<Text shortPaths>{md}</Text>);

  it("表格裡的路徑只顯示檔名，title 是完整路徑", () => {
    const html = short(table);
    expect(html).toContain('<code title="a/b/c.png">c.png</code>');
  });

  it("表格外的路徑與沒有 / 的原樣", () => {
    const html = short(table);
    expect(html).toContain("<code>x/y.png</code>");
    expect(html).toContain("<code>plain.png</code>");
  });

  it("不傳參數：全部原樣", () => {
    const html = render(table);
    expect(html).toContain("<code>a/b/c.png</code>");
    expect(html).not.toContain("title=");
  });
});

describe("Text：進來的東西是資料", () => {
  it("內文含 <script>：輸出裡沒有 script 元素", () => {
    const html = render("你好\n\n<script>alert(1)</script>\n\n<img src=\"https://evil.example/x.png\">");
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expect(html).toContain("&lt;script&gt;");
  });

  it("外部圖片不載入：沒有指向外部網域的 img", () => {
    const html = render("![x](https://evil.example/x.png)", 7);
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toContain("evil.example");
    expect(html).toContain("圖片未載入");
  });

  it("協定相對的位址（//host）也不載入", () => {
    expect(render("![x](//evil.example/x.png)", 7)).not.toMatch(/<img/i);
  });

  it("證據位址留在證據路徑上", () => {
    const html = renderMedia("![截圖](/api/pulls/7/evidence/shot.png)", 7);
    expect(html).toContain('src="/api/pulls/7/evidence/shot.png"');
  });

  it("相對檔名改寫成 /api/pulls/:number/evidence/*", () => {
    expect(renderMedia("![截圖](shot.png)", 7)).toContain('src="/api/pulls/7/evidence/shot.png"');
  });

  it("錄影畫成 video，位址一樣改寫", () => {
    const html = renderMedia("![錄影](run.webm)", 7);
    expect(html).toContain("<video");
    expect(html).toContain('src="/api/pulls/7/evidence/run.webm"');
  });

  it("別的 PR 的證據路徑、跑出目錄的路徑、沒有 PR 編號時，一律不載入", () => {
    expect(rewriteEvidenceSrc("/api/pulls/8/evidence/shot.png", 7)).toBeNull();
    expect(rewriteEvidenceSrc("../secret.png", 7)).toBeNull();
    expect(rewriteEvidenceSrc("/api/pulls/7/evidence/../x.png", 7)).toBeNull();
    expect(rewriteEvidenceSrc("/etc/passwd", 7)).toBeNull();
    expect(rewriteEvidenceSrc("shot.png", undefined)).toBeNull();
  });

  it("javascript: 連結不會變成 href", () => {
    expect(render("[點我](javascript:alert(1))")).not.toMatch(/href="javascript:/i);
  });
});

describe("Text：lineMarks 原文行標記", () => {
  const md = "# 標題\n\n第一段。\n\n- 項一\n- 項二\n\n> 引用\n\n| a | b |\n|---|---|\n| 1 | 2 |\n";
  const marked = (m: string): string => renderToStaticMarkup(<Text lineMarks>{m}</Text>);
  const srcs = (html: string, tag: string): string[] =>
    [...html.matchAll(new RegExp(`<${tag}[^>]*data-src="([^"]+)"`, "g"))].map((x) => x[1]);

  it("段落、標題、清單項、引用、表格列都帶正確的起訖行", () => {
    const html = marked(md);
    expect(srcs(html, "h1")).toEqual(["1-1"]);
    expect(srcs(html, "p")).toContain("3-3");
    expect(srcs(html, "li")).toEqual(["5-5", "6-6"]);
    expect(srcs(html, "blockquote")).toEqual(["8-8"]);
    expect(srcs(html, "tr")).toEqual(["10-10", "12-12"]);
  });

  it("規格模式與 h2 也帶標記", () => {
    const html = renderToStaticMarkup(
      <Text spec lineMarks>
        {"## 二\n\n字"}
      </Text>,
    );
    expect(srcs(html, "h2")).toEqual(["1-1"]);
    expect(marked("## 二")).toContain('data-src="1-1"');
  });

  it("巢狀清單：外層只算到巢狀清單之前", () => {
    const html = marked("- 外\n  - 內\n- 次");
    expect(srcs(html, "li")).toEqual(["1-1", "2-2", "3-3"]);
  });

  it("沒開時沒有 data-src，輸出與以前相同", () => {
    expect(render(md)).not.toContain("data-src");
    expect(render(md)).toBe(renderToStaticMarkup(<Text lineMarks={false}>{md}</Text>));
  });
});

describe("Text：廠主的引用畫名牌列", () => {
  const owner = "> 選項怎麼長這樣?\n>\n> —— 廠主，2026-12-22 對話";
  const other = "> 別人的引用";

  it("命中：有名牌列，出現「廠主」與出處，沒有記號行文字，原話還在", () => {
    const html = render(owner);
    expect(html).toContain('class="owner-quote"');
    expect(html).toContain('data-owner="2026-12-22 對話"');
    expect(html).toMatch(/<div class="owner-quote-who">[^]*廠主[^]*2026-12-22 對話[^]*<\/div>/);
    expect(html).toContain("選項怎麼長這樣?");
    expect(html).not.toContain("——");
    expect(html).not.toContain("廠主，");
  });

  it("沒命中：仍是單純的 <blockquote>", () => {
    expect(render(other)).toBe("<div class=\"text\" data-article-root=\"\"><blockquote>\n<p>別人的引用</p>\n</blockquote></div>");
    expect(render("> —— 廠主，只有記號")).not.toContain("owner-quote");
  });

  it("lineMarks 開關各跑一次，兩種引用都帶 data-src", () => {
    const on = (m: string): string => renderToStaticMarkup(<Text lineMarks>{m}</Text>);
    expect(on(owner)).toMatch(/<blockquote[^>]*class="owner-quote"[^>]*data-src="1-3"|<blockquote[^>]*data-src="1-3"[^>]*class="owner-quote"/);
    expect(on(other)).toContain('<blockquote data-src="1-1">');
    expect(render(owner)).not.toContain("data-src");
  });

  it("spec、shortPaths、taskLinks 的組合都畫得出名牌列", () => {
    for (const props of [{ spec: true }, { shortPaths: true }, { taskLinks: true }, { spec: true, taskLinks: true, shortPaths: true }]) {
      const html = renderToStaticMarkup(<Text {...props}>{owner}</Text>);
      expect(html, JSON.stringify(props)).toContain("owner-quote-who");
    }
  });

  it("出處含 HTML 標記：當純文字，DOM 裡沒有對應的元素", () => {
    const html = render("> 話\n>\n> —— 廠主，<script>alert(1)</script><b>粗</b>");
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<b>/i);
    expect(html).toContain("&lt;b&gt;粗&lt;/b&gt;");
    expect(html).toContain("owner-quote-who");
  });

  it("引用以外的內文，輸出與有沒有外掛無關", () => {
    const md = "# 標題\n\n段落 [連結](#a)\n\n- 項\n\n| a | b |\n|---|---|\n| 1 | 2 |\n";
    expect(render(md)).not.toContain("owner-quote");
  });
});
