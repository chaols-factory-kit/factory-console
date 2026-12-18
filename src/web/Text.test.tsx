import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { rewriteEvidenceSrc, Text } from "./Text.tsx";

const render = (md: string, pull?: number): string =>
  renderToStaticMarkup(pull === undefined ? <Text>{md}</Text> : <Text pull={pull}>{md}</Text>);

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
    const html = render("![截圖](/api/pulls/7/evidence/shot.png)", 7);
    expect(html).toContain('src="/api/pulls/7/evidence/shot.png"');
  });

  it("相對檔名改寫成 /api/pulls/:number/evidence/*", () => {
    expect(render("![截圖](shot.png)", 7)).toContain('src="/api/pulls/7/evidence/shot.png"');
  });

  it("錄影畫成 video，位址一樣改寫", () => {
    const html = render("![錄影](run.webm)", 7);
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
