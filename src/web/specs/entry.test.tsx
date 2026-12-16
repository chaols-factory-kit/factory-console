import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Home } from "../Home.tsx";
import { parseRoute } from "../route.ts";
import { Shell } from "../Shell.tsx";
import { TestShell } from "../testing.tsx";

describe("更新日誌的入口", () => {
  it("首頁經 Shell 的主導覽連到更新日誌；內容區沒有單獨的 <nav aria-label=\"規格\">", () => {
    const html = renderToStaticMarkup(
      <TestShell>
        <Shell info={{ repo: "seed/example", has_credential: false } as never} route={{ page: "home" }}>
          <Home tasks={[]} />
        </Shell>
      </TestShell>,
    );
    expect(html).toMatch(/<nav aria-label="主導覽"[^>]*>.*?href="#\/update-log".*?<\/nav>/s);
    expect(html).not.toContain('aria-label="規格"');
    const alone = renderToStaticMarkup(
      <TestShell>
        <Home tasks={[]} />
      </TestShell>,
    );
    expect(alone).not.toContain('aria-label="規格"');
    expect(alone).not.toContain('href="#/update-log"');
  });

  it("路由：空、更新日誌、單一規格功能、編碼過的名稱", () => {
    expect(parseRoute("")).toEqual({ page: "home" });
    expect(parseRoute("#/")).toEqual({ page: "home" });
    expect(parseRoute("#/specs")).toEqual({ page: "update-log" });
    expect(parseRoute("#/specs/console-ui")).toEqual({ page: "spec", name: "console-ui" });
    expect(parseRoute("#/specs/a%20b")).toEqual({ page: "spec", name: "a b" });
    expect(parseRoute("#/nope")).toEqual({ page: "home" });
  });
});
