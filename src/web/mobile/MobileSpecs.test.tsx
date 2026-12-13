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

const items = [
  { name: "alpha", issue: 1, phase: "design" },
  { name: "手 機", issue: null, phase: null },
];

function stub(res: () => Response | Promise<Response>) {
  const fn = vi.fn(async () => res());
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

describe("手機規格書清單", () => {
  it("筆數等於回的筆數，每一筆連 #/m/specs/<name>", async () => {
    const f = stub(() => new Response(JSON.stringify({ specs: items }), { status: 200 }));
    const host = await mount(<MobileSpecs />);
    const links = [...host.querySelectorAll("a")].filter((a) => a.getAttribute("href")?.startsWith("#/m/specs/"));
    expect(links).toHaveLength(2);
    expect(links[0]!.getAttribute("href")).toBe("#/m/specs/alpha");
    expect(links[1]!.getAttribute("href")).toBe("#/m/specs/" + encodeURIComponent("手 機"));
    expect(host.innerHTML).not.toContain("#/m/spec/");
    expect(f).toHaveBeenCalledTimes(1);
    await wait(200);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("讀取失敗寫讀不到與原因", async () => {
    stub(() => new Response("x", { status: 500 }));
    const host = await mount(<MobileSpecs />);
    expect(host.textContent).toContain("讀不到：HTTP 500");
  });

  it("空清單寫沒有規格", async () => {
    stub(() => new Response(JSON.stringify({ specs: [] }), { status: 200 }));
    const host = await mount(<MobileSpecs />);
    expect(host.textContent).toContain("沒有規格");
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

describe("手機規格書內頁", () => {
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
    expect(first.textContent).toBe("‹ 規格書");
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
