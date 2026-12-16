// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SpecFeature } from "../../shared/model.ts";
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
  shipped_at: NOW,
  spec: null,
  minor: false,
  missing: false,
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

const ok = (list: unknown[]) => new Response(JSON.stringify({ items: list }), { status: 200 });

async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("手機更新日誌清單", () => {
  it("一般的則連 #/m/specs/<規格名>，只讀一次 /api/update-log", async () => {
    const f = stub(() => ok(items));
    window.location.hash = "#/m/specs";
    const host = await mount(<MobileSpecs />);
    expect(host.querySelector("h1")?.textContent).toBe("更新日誌");
    const links = [...host.querySelectorAll("a")].filter((a) => a.getAttribute("href")?.startsWith("#/m/specs/"));
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "#/m/specs/alpha",
      "#/m/specs/" + encodeURIComponent("手 機"),
    ]);
    expect(host.innerHTML).not.toContain("#/m/spec/");
    expect(host.textContent).toContain("說明1");
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]![0]).toBe("/api/update-log");
    await wait(200);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("篩選與搜尋跟桌面同一份邏輯", async () => {
    stub(() => ok(items));
    window.location.hash = "#/m/specs";
    const host = await mount(<MobileSpecs />);
    const bug = [...host.querySelectorAll("button")].find((b) => b.textContent === "修錯")!;
    await act(async () => {
      bug.click();
    });
    expect(host.textContent).toContain("壞掉的修好了");
    expect(host.textContent).not.toContain("第一則");
    await act(async () => {
      [...host.querySelectorAll("button")].find((b) => b.textContent === "全部")!.click();
    });
    await typeInto(host.querySelector("input")!, "第一");
    expect(host.textContent).toContain("第一則");
    expect(host.textContent).not.toContain("壞掉的修好了");
    await typeInto(host.querySelector("input")!, "不存在的字");
    expect(host.textContent).toContain("沒有符合的更新");
  });

  it("小事收在一天底下的按鈕裡", async () => {
    stub(() => ok(items));
    window.location.hash = "#/m/specs";
    const host = await mount(<MobileSpecs />);
    expect(host.textContent).toContain("另外修了 1 件小事");
  });

  it("讀取失敗寫讀不到與原因", async () => {
    stub(() => new Response("x", { status: 500 }));
    const host = await mount(<MobileSpecs />);
    expect(host.textContent).toContain("讀不到：HTTP 500");
  });

  it("空清單寫還沒有更新", async () => {
    stub(() => ok([]));
    const host = await mount(<MobileSpecs />);
    expect(host.textContent).toContain("還沒有更新");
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

describe("手機更新日誌內頁", () => {
  it("三道狀態與三份文件都出現，沒有 button 與 textarea，第一個元素是返回連結", async () => {
    const f = stub(
      () =>
        new Response(
          JSON.stringify(
            feature({
              "requirements.md": { content: "需求全文", sha: "1" },
              "design.md": { content: "設計全文", sha: "2" },
              "tasks.md": { content: "任務全文", sha: "3" },
            }),
          ),
          { status: 200 },
        ),
    );
    const host = await mount(<MobileSpecView name="console" />);
    for (const t of ["需求全文", "設計全文", "任務全文"]) expect(host.textContent).toContain(t);
    expect(host.querySelectorAll("[data-gate]")).toHaveLength(3);
    expect(host.querySelectorAll("button")).toHaveLength(0);
    expect(host.querySelectorAll("textarea")).toHaveLength(0);
    const first = host.querySelector("a")!;
    expect(first.getAttribute("href")).toBe("#/m/specs");
    expect(first.textContent).toBe("‹ 更新日誌");
    expect(host.textContent).not.toContain("spec.json");
    expect(f).toHaveBeenCalledTimes(1);
    await wait(200);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("某份文件讀不到只那一節寫讀不到這份文件", async () => {
    stub(() => new Response(JSON.stringify(feature({ "requirements.md": { content: "需求全文", sha: "1" } })), { status: 200 }));
    const host = await mount(<MobileSpecView name="console" />);
    expect(host.textContent).toContain("需求全文");
    expect(host.textContent?.match(/讀不到這份文件/g)).toHaveLength(2);
  });

  it("讀取失敗寫原因，仍有返回連結", async () => {
    stub(() => new Response("x", { status: 404 }));
    const host = await mount(<MobileSpecView name="console" />);
    expect(host.textContent).toContain("讀不到：HTTP 404");
    expect(host.querySelector("a")!.getAttribute("href")).toBe("#/m/specs");
  });
});
