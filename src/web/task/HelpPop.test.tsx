import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HelpButton, HelpPop } from "./HelpPop.tsx";
import { RAIL_HELP } from "./railHelp.ts";

const html = (node: React.ReactElement) => renderToStaticMarkup(<MantineProvider>{node}</MantineProvider>);

describe("HelpPop", () => {
  it("一句說明加每個可能的值", () => {
    const out = html(<HelpPop helpKey="sev" current={[]} />);
    expect(out).toContain(RAIL_HELP.sev.p);
    for (const v of RAIL_HELP.sev.v) {
      expect(out).toContain(v.name);
      expect(out).toContain(v.means);
    }
    expect((out.match(/<li/g) ?? []).length).toBe(RAIL_HELP.sev.v.length);
  });
  it("現在的值加 data-now，其他不加", () => {
    const out = html(<HelpPop helpKey="sev" current={["重大"]} />);
    expect((out.match(/data-now="true"/g) ?? []).length).toBe(1);
    expect(out).toMatch(/data-now="true"[^>]*>(?:(?!<li).)*<b>重大<\/b>/);
  });
  it("current 為空時沒有任何一項有 data-now", () => {
    expect(html(<HelpPop helpKey="kind" current={[]} />)).not.toContain("data-now");
  });
  it("current 對不上任何值時也沒有 data-now", () => {
    expect(html(<HelpPop helpKey="kind" current={["還沒分類"]} />)).not.toContain("data-now");
  });
  it("不畫小標", () => {
    const out = html(<HelpPop helpKey="ci" current={["失敗"]} />);
    expect(out).not.toContain("簡短說明");
    expect(out).not.toContain("可能的值");
    expect(out).not.toMatch(/<h\d/);
  });
  it("不用 position: absolute，也沒有行內樣式", () => {
    const out = html(<HelpPop helpKey="pr" current={[]} />);
    expect(out).not.toContain("absolute");
    expect(out).not.toMatch(/\sstyle=/);
  });
});

describe("HelpButton", () => {
  it("aria-label 是說明，aria-expanded 跟著 open", () => {
    const closed = html(<HelpButton helpKey="who" open={false} onToggle={() => {}} />);
    const opened = html(<HelpButton helpKey="who" open={true} onToggle={() => {}} />);
    expect(closed).toContain('aria-label="說明"');
    expect(closed).toContain('aria-expanded="false"');
    expect(opened).toContain('aria-expanded="true"');
    expect(closed).toContain('type="button"');
  });
});
