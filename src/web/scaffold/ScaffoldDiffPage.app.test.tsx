// @vitest-environment jsdom
// 「與腳手架差異」接在整個 App 上：兩個網址、麵包屑、開頁紀錄。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

let width = 1280;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  window.matchMedia = ((query: string) => {
    const m = /^\(max-width:\s*([\d.]+)px\)$/.exec(query);
    return {
      get matches() {
        return m ? width <= Number(m[1]) : false;
      },
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  }) as typeof window.matchMedia;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const info: Console = { repo: "o/r", has_credential: false, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks: [] },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

describe("接在 App 上", () => {
  it.each([
    ["電腦", 1280, "#/scaffold-diff", "#/", "#/outer-loop-log", "nav[aria-label=\"主導覽\"]", "外迴圈"],
    ["手機", 390, "#/m/scaffold-diff", "#/m/line", "#/m/outer-loop-log", "nav[aria-label=\"主要\"]", "更多"],
  ] as const)("%s：網址開到這一頁，麵包屑三段，只亮一格，開一次記一次", async (_name, w, hash, home, log, navSel, lit) => {
    width = w;
    Object.defineProperty(window, "innerWidth", { configurable: true, get: () => width });
    window.history.replaceState(null, "", `/${hash}`);
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
      if (path === "/api/scaffold-diff") return new Response(JSON.stringify({ ok: false, reason: "派工還沒查過", checkedAt: null, card: null }));
      return new Response("沒有預備回應", { status: 404 });
    });
    const recordOpen = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <App recordOpen={recordOpen} />
        </Providers>,
      );
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(host.textContent).toContain("派工還沒查過");
    });
    const crumbs = [...host.querySelectorAll('nav[aria-label="麵包屑"] li')].map((li) => [li.textContent, li.querySelector("a")?.getAttribute("href") ?? null]);
    expect(crumbs).toEqual([
      ["產線", home],
      ["外迴圈紀錄", log],
      ["與腳手架差異", null],
    ]);
    expect([...host.querySelectorAll(`${navSel} [aria-current="page"]`)].map((a) => a.textContent)).toEqual([lit]);
    expect(recordOpen.mock.calls).toEqual([[w === 1280 ? "desktop" : "mobile", "scaffold-diff"]]);
  });
});
