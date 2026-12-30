// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SpecFeature } from "../../shared/model.ts";
import { withSpecLoad } from "../load/specLoadStub.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { MobileSpecs, MobileSpecView } from "./MobileSpecs.tsx";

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
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const NOW = "2026-12-10T12:00:00";
const mk = (issue: number, title: string, over: Record<string, unknown> = {}) => ({
  issue,
  title,
  summary: `說明${issue}`,
  kind: "feature",
  tier: null,
  severity: null,
  shipped_at: NOW,
  spec: null,
  minor: false,
  missing: false,
  evidence: [],
  ...over,
});
const items = [mk(1, "第一則", { spec: "alpha" }), mk(2, "壞掉的修好了", { kind: "bug", spec: "手 機" }), mk(3, "一件小事", { minor: true })];

function stub(res: () => Response | Promise<Response>) {
  const fn = vi.fn(async (..._args: unknown[]) => res());
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
  return host;
}

const wait = async (ms: number): Promise<void> => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
};

// 子元素依序的 ul- 類別（一個元素取它的第一個 ul- 開頭的類別，不看 Mantine 加的）。
const order = (el: Element): (string | undefined)[] =>
  [...el.children].map((c) => ["ul-head", "ul-t", "ul-ms", "ul-body", "ul-kind", "ul-go"].find((k) => c.classList.contains(k)));

const ok = (list: unknown[]) => new Response(JSON.stringify({ items: list, built_at: NOW }), { status: 200 });

describe("手機更新日誌清單", () => {
  it("看規格連 #/m/specs/<規格名>，只讀一次 /api/update-log", async () => {
    const f = stub(() => ok(items));
    window.location.hash = "#/m/specs";
    const host = await mount(<MobileSpecs />);
    const links = [...host.querySelectorAll("a.ul-go")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(["#/m/specs/alpha", "#/m/specs/" + encodeURIComponent("手 機"), "#/m/task/3"]);
    expect(host.innerHTML).not.toContain("#/m/spec/");
    expect(host.innerHTML).not.toContain("#/update-log/");
    const gets = (): number => f.mock.calls.filter((c) => String(c[0]) === "/api/update-log").length;
    expect(gets()).toBe(1);
    await wait(200);
    expect(gets()).toBe(1);
  });

  it("一列的結構順序：類型、看規格（右上）在同一行，然後標題，然後縮圖", async () => {
    stub(() => ok([mk(1, "第一則", { spec: "alpha" })]));
    window.location.hash = "#/m/specs";
    const host = await mount(<MobileSpecs />);
    const row = host.querySelector(".ul-row") as HTMLElement;
    expect(row.getAttribute("data-mobile")).toBe("true");
    expect(order(row)).toEqual(["ul-head", "ul-t", "ul-ms"]);
    const head = row.firstElementChild as HTMLElement;
    expect(order(head)).toEqual(["ul-kind", "ul-go"]);
    expect(head.querySelector(".ul-kind")!.textContent).toBe("功能");
    expect(row.querySelector(".ul-t")!.textContent).toBe("第一則");
  });

  it("沒有規格的一則有「看任務」連到手機任務頁；沒有看得到的頁面標題；有篩選列", async () => {
    stub(() => ok([mk(3, "沒規格的", { spec: null })]));
    window.location.hash = "#/m/specs";
    const host = await mount(<MobileSpecs />);
    const go = host.querySelector(".ul-head a.ul-go")!;
    expect(go.textContent).toBe("看任務");
    expect(go.getAttribute("href")).toBe("#/m/task/3");
    expect(host.querySelector("h1")!.className).toContain("VisuallyHidden");
    expect(host.querySelector('input[type="search"]')).not.toBeNull();
    expect(host.querySelector(".update-log")!.classList.contains("ul-m")).toBe(true);
  });

  it("展開一列的說明出現在標題之後", async () => {
    stub(() => ok([mk(1, "第一則", { spec: "alpha" })]));
    window.location.hash = "#/m/specs";
    const host = await mount(<MobileSpecs />);
    await act(async () => {
      (host.querySelector("button.ul-t") as HTMLButtonElement).click();
    });
    const row = host.querySelector(".ul-row") as HTMLElement;
    expect(order(row)).toEqual(["ul-head", "ul-t", "ul-body", "ul-ms"]);
    expect(row.textContent).toContain("說明1");
  });

  it("讀取失敗寫讀不到，空清單寫還沒有更新", async () => {
    stub(() => new Response("x", { status: 500 }));
    const host = await mount(<MobileSpecs />);
    expect(host.querySelector("[role='alert']")).not.toBeNull();
    document.body.innerHTML = "";
    stub(() => ok([]));
    const h2 = await mount(<MobileSpecs />);
    expect(h2.textContent).toContain("還沒有更新");
  });
});

function feature(files: SpecFeature["files"]): SpecFeature {
  return {
    name: "console",
    issue: 7,
    spec_json: {
      content: JSON.stringify({
        approvals: {
          requirements: { generated: true, approved: true },
          design: { generated: true, approved: false },
          tasks: { generated: false, approved: false },
        },
      }),
      sha: "SJ",
    },
    files,
  };
}

// 規格與更新日誌兩支 API 分開回。
function stubDetail(f: SpecFeature | "fail", list: unknown[] = []) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/update-log") return ok(list);
      return withSpecLoad(() => (f === "fail" ? new Response("x", { status: 404 }) : new Response(JSON.stringify(f), { status: 200 })))(url);
    }),
  );
}

describe("手機更新日誌內頁", () => {
  it("四個分頁在、目錄放文件上方並收合、沒有核准列，第一個元素是返回連結", async () => {
    stubDetail(
      feature({
        "requirements.md": { content: "# 需求\n\n## 小節\n\n內文", sha: "1" },
        "design.md": { content: "設計全文", sha: "2" },
        "tasks.md": { content: "任務全文", sha: "3" },
      }),
      [mk(7, "已上線的", { spec: "console" })],
    );
    const host = await mount(<MobileSpecView name="console" />);
    await wait(50);
    const first = host.querySelector("a")!;
    expect(first.getAttribute("href")).toBe("#/m/specs");
    expect(first.textContent).toBe("‹ 更新日誌");
    const tabs = [...host.querySelectorAll("[role='tab']")].map((t) => t.textContent);
    expect(tabs).toHaveLength(3);
    const toc = host.querySelector("details.spec-toc") as HTMLDetailsElement;
    expect(toc.getAttribute("data-toc")).toBe("top");
    expect(toc.open).toBe(false);
    const panel = host.querySelector("[role='tabpanel']") as HTMLElement;
    expect(toc.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.querySelector(".spec-bar")).toBeNull();
    expect(host.querySelectorAll("textarea")).toHaveLength(0);
  });

  it("沒有在更新日誌裡的規格也顯示規格", async () => {
    stubDetail(feature({ "requirements.md": { content: "需求全文", sha: "1" } }), []);
    const host = await mount(<MobileSpecView name="console" />);
    await wait(50);
    expect(host.textContent).toContain("需求全文");
    expect(host.querySelector("a")!.getAttribute("href")).toBe("#/m/specs");
  });

  it("讀取失敗寫原因，仍有返回連結", async () => {
    stubDetail("fail", [mk(7, "已上線的", { spec: "console" })]);
    const host = await mount(<MobileSpecView name="console" />);
    await wait(50);
    expect(host.textContent).toContain("讀不到：");
    expect(host.textContent).toContain("404");
    expect(host.querySelector("a")!.getAttribute("href")).toBe("#/m/specs");
  });
});

describe("手機三處不橫向捲動（寬度斷言）", () => {
  const mobileCss = readFileSync(resolve(process.cwd(), "src/web/mobile/mobile.css"), "utf8");
  const logCss = readFileSync(resolve(process.cwd(), "src/web/updatelog/updatelog.css"), "utf8");

  it("外殼不橫向捲、每個元素不超出外殼", () => {
    // clip 一樣不橫向捲，而且不讓外殼變成捲動範圍，頁首才黏得住（specs/sticky-header 6.2）。
    expect(/\.m-shell\s*\{[^}]*overflow-x:\s*clip/.test(mobileCss)).toBe(true);
    expect(/\.m-shell \*[^{]*\{[^}]*max-width:\s*100%/.test(mobileCss)).toBe(true);
  });

  it("更新日誌的一列在手機是單欄、長字折行", () => {
    expect(/\.ul-m \.ul-row\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(logCss)).toBe(true);
    expect(/\.ul-m\s*\{[^}]*overflow-x:\s*hidden/.test(logCss)).toBe(true);
    expect(/\.ul-m\s*\{[^}]*overflow-wrap:\s*anywhere/.test(logCss)).toBe(true);
  });

  it("手機更新日誌兩邊不再自己留 20px，只留外殼的 16px", () => {
    expect(/\.ul-m\.update-log\s*\{[^}]*padding-left:\s*0[^}]*padding-right:\s*0/.test(logCss)).toBe(true);
    expect(/\.update-log\s*\{[^}]*padding:\s*16px 20px 48px/.test(logCss)).toBe(true);
  });

  it("證據縮圖的框線不被 .update-log button 的 border: 0 蓋掉", () => {
    expect(/\.update-log button\.ul-thumb\s*\{[^}]*border:\s*1px solid var\(--ul-line/.test(logCss)).toBe(true);
  });

  it("規格頁與規格站的表格、程式碼在自己裡面捲", () => {
    expect(/\.update-log-detail\.ul-m pre[^{]*\{[^}]*overflow-x:\s*auto/.test(logCss)).toBe(true);
    expect(/\.m-shell \.spec-docs pre[^{]*\{[^}]*overflow-x:\s*auto/.test(mobileCss)).toBe(true);
  });

  it("手機燈箱：單欄，底下的縮圖列在自己裡面捲", () => {
    const css = (name: string): string => readFileSync(resolve(process.cwd(), `src/web/updatelog/${name}.module.css`), "utf8");
    expect(css("Lightbox")).toMatch(/\.layout:is\(\[data-view="upright"\], \[data-view="wide"\]\)\s*\{[^}]*\/\s*minmax\(0,\s*1fr\)\s*;/);
    expect(css("Filmstrip")).toMatch(/\.strip\s*\{[^}]*overflow-x:\s*auto/);
  });
});
