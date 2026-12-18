// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { SpecFeature } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { SpecDocs } from "./SpecDocs.tsx";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const approvals = {
  requirements: { generated: true, approved: true },
  design: { generated: true, approved: false },
  tasks: { generated: false, approved: false },
};
const feature = (files: SpecFeature["files"]): SpecFeature => ({
  name: "demo",
  issue: 1,
  spec_json: { content: JSON.stringify({ approvals }), sha: "x" },
  files,
});
const f = (content: string) => ({ content, sha: "s" });
const FULL = {
  "requirements.md": f("## Overview\n\n### Requirement 1: 甲\n"),
  "design.md": f("## Architecture\n"),
  "tasks.md": f("- [ ] 1. 做\n"),
};

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<MantineProvider>{node}</MantineProvider>);
  });
  return host;
}
const tabs = (h: HTMLElement): string[] => [...h.querySelectorAll('[role="tab"]')].map((t) => t.textContent ?? "");

describe("SpecDocs", () => {
  it("四個分頁（有畫面時）與右側目錄、狀態字", async () => {
    const h = await mount(<SpecDocs feature={feature({ ...FULL, "ui/a.html": f("<p>")})} narrow={false} />);
    expect(tabs(h)).toEqual(["需求已核准", "畫面", "設計等你核准", "拆單還沒寫"]);
    expect(h.querySelector('[data-toc="side"]')?.textContent).toContain("概述");
    expect(h.querySelector('[data-toc="side"]')?.textContent).toContain("需求 1：甲");
  });
  it("toc={false}：不畫自己的目錄；不傳時照舊畫", async () => {
    const off = await mount(<SpecDocs feature={feature(FULL)} narrow={false} toc={false} />);
    expect(off.querySelector(".spec-toc")).toBeNull();
    const on = await mount(<SpecDocs feature={feature(FULL)} narrow={false} />);
    expect(on.querySelector(".spec-toc")).not.toBeNull();
  });
  it("沒有 ui/*.html：沒有畫面分頁", async () => {
    const h = await mount(<SpecDocs feature={feature(FULL)} narrow={false} />);
    expect(tabs(h).some((t) => t.startsWith("畫面"))).toBe(false);
  });
  it("文件讀取失敗：寫讀不到與原因", async () => {
    const files = { ...FULL } as SpecFeature["files"];
    const h = await mount(<SpecDocs feature={feature(files)} errors={{ requirements: "HTTP 500" }} narrow={false} />);
    expect(h.querySelector('[role="tabpanel"]')?.textContent).toContain("讀不到：HTTP 500");
  });
  it("檔案缺：寫讀不到，不是空白", async () => {
    const { "design.md": _d, ...rest } = FULL;
    const h = await mount(<SpecDocs feature={feature(rest)} narrow={false} initial="design" />);
    expect(h.querySelector('[role="tabpanel"]')?.textContent).toContain("讀不到");
  });
  it("窄螢幕：目錄在文件上方，且是收合的 details", async () => {
    const h = await mount(<SpecDocs feature={feature(FULL)} narrow />);
    const toc = h.querySelector('[data-toc="top"]') as HTMLDetailsElement;
    expect(toc.tagName).toBe("DETAILS");
    expect(toc.open).toBe(false);
    const body = h.querySelector(".spec-docs-body")!;
    expect(body.firstElementChild).toBe(toc);
  });
});
