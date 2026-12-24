// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Text } from "../Text.tsx";
import { TITLE_MAP, displayNote, tocOf } from "./titles.ts";

const mm = vi.hoisted(() => ({
  loads: 0,
  rendered: [] as string[],
  blobs: [] as Blob[],
  revoked: [] as string[],
}));
vi.mock("mermaid", () => {
  mm.loads++;
  return {
    default: {
      initialize: vi.fn(),
      render: async (_id: string, src: string) => {
        mm.rendered.push(src);
        if (src.includes("BAD")) throw new Error("Parse error on line 1");
        return { svg: "<svg data-ok='1'></svg>" };
      },
    },
  };
});

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  URL.createObjectURL = (b: Blob | MediaSource) => {
    mm.blobs.push(b as Blob);
    return "blob:mmd-" + mm.blobs.length;
  };
  URL.revokeObjectURL = (u: string) => {
    mm.revoked.push(u);
  };
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const html = (md: string, spec = false): string => renderToStaticMarkup(<Text spec={spec}>{md}</Text>);

async function mount(md: string, spec = false): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<MantineProvider><Text spec={spec}>{md}</Text></MantineProvider>);
  });
  await act(async () => {});
  return host;
}

describe("Text：表格", () => {
  const table = "| a | b |\n|---|---|\n| 1 | 2 |\n";
  it("表格畫成 table", () => expect(html(table)).toContain("<table"));
  it("風險說明、證據說明、任務內文（不傳 spec）也得到表格", () => {
    expect(html(table, false)).toContain("<td>1</td>");
  });
});

describe("Text：流程圖", () => {
  it("沒有流程圖的文件不載入 mermaid", async () => {
    await mount("# 標題\n\n```ts\nconst a = 1;\n```\n");
    expect(mm.loads).toBe(0);
  });
  it("有流程圖才載入，並用 blob 網址的圖片顯示，不把 svg 插進頁面", async () => {
    const host = await mount("```mermaid\ngraph TD\n  A-->B\n```\n");
    expect(mm.loads).toBe(1);
    const img = host.querySelector("img");
    expect(img?.getAttribute("src")).toBe("blob:mmd-1");
    expect(img?.getAttribute("alt")).toBeTruthy();
    expect(host.querySelector("svg")).toBeNull();
    expect(mm.rendered[0]).toContain("A-->B");
    expect(mm.blobs).toHaveLength(1);
  });
  it("離開畫面時釋放網址", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(<MantineProvider><Text>{"```mermaid\ngraph TD\n  A-->B\n```\n"}</Text></MantineProvider>);
    });
    await act(async () => {});
    await act(async () => {
      root.render(<MantineProvider><Text>{"沒有圖"}</Text></MantineProvider>);
    });
    expect(mm.revoked.length).toBeGreaterThan(0);
  });
  it("畫不出來：顯示原始碼與原因", async () => {
    const host = await mount("```mermaid\nBAD\n```\n");
    expect(host.textContent).toContain("流程圖畫不出來");
    expect(host.textContent).toContain("Parse error");
    expect(host.querySelector("code")?.textContent).toContain("BAD");
  });
});

describe("Text：原始 HTML", () => {
  it("不執行", () => {
    const out = html("<script>alert(1)</script>\n\n<b onclick=x>y</b>");
    expect(out).not.toMatch(/<script/i);
    expect(out).not.toMatch(/<b /i);
  });
});

describe("Text spec：標題與編號", () => {
  for (const [en, zh] of Object.entries(TITLE_MAP)) {
    it(`${en} → ${zh}`, () => {
      const out = html(`## ${en}\n`, true);
      expect(out).toContain(`>${zh.replace("&", "&amp;")}</h2>`);
      expect(html(`## ${en}\n`, false)).toContain(en.replace("&", "&amp;"));
    });
  }
  it("有編號的標題：編號留著，字換成中文", () => {
    expect(html("## 1. Overview\n", true)).toContain(">1. 概述</h2>");
    expect(html("## 2. Boundary Commitments\n", true)).toContain(">2. 分成哪幾部分</h2>");
    expect(html("## 1. Overview\n", false)).toContain("1. Overview");
  });
  it("有編號而對照表沒有的標題照原樣", () => {
    expect(html("### 6.1 A. rerun 路由（Full Block）\n", true)).toContain("6.1 A. rerun 路由（Full Block）");
  });
  it("目錄與標題一致", () => {
    const toc = tocOf("## 1. Overview\n", true);
    expect(toc[0]!.text).toBe("1. 概述");
    expect(html("## 1. Overview\n", true)).toContain(`id="${toc[0]!.id}"`);
  });
  it("任務標記：Requirements、Boundary 換成中文，值不變", () => {
    expect(displayNote("_Requirements: 1.1, 2.3_")).toBe("對應需求：1.1, 2.3");
    expect(displayNote("_Boundary: Web UI_")).toBe("屬於哪一部分：Web UI");
    expect(displayNote("細節一")).toBe("細節一");
  });
  it("任務頁內容：子項底下的 Requirements、Boundary 換成中文，值不變", () => {
    const md = "- [ ] 1. 做事\n  - [ ] 1.1 子項\n    - 細節\n    - _Requirements: 1.1, 2.3_\n    - _Boundary: Web UI_\n";
    const out = html(md, true);
    expect(out).toContain("對應需求：1.1, 2.3");
    expect(out).toContain("屬於哪一部分：Web UI");
    expect(out).not.toContain("Requirements:");
    expect(out).not.toContain("Boundary:");
    expect(html(md, false)).toContain("Requirements: 1.1, 2.3");
  });
  it("Requirement N: 標題 → 需求 N：標題", () => {
    expect(html("### Requirement 10: 文件怎麼顯示\n", true)).toContain("需求 10：文件怎麼顯示</h3>");
  });
  it("驗收條件顯示 N.k，句子不動", () => {
    const sentence1 = "The 控制台 shall 畫出表格。";
    const sentence2 = "When 點了, the 系統 shall 展開。";
    const md = `### Requirement 3: 某事\n\n#### Acceptance Criteria\n\n1. ${sentence1}\n2. ${sentence2}\n`;
    const copy = String(md);
    const out = html(md, true);
    expect(out).toContain("3.1 ");
    expect(out).toContain("3.2 ");
    expect(out).toContain(sentence1);
    expect(out).toContain(sentence2.replace(",", ","));
    expect(md).toBe(copy);
  });
  it("不傳 spec：任務內文的標題與清單不被改", () => {
    const out = html("## Overview\n\n1. a\n", false);
    expect(out).toContain("Overview");
    expect(out).not.toContain("概述");
    expect(out).not.toMatch(/\d\.\d /);
  });
});
