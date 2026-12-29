// @vitest-environment jsdom
// 展示版不收「工廠外迴圈」：直接打網址轉回首頁，不讀外迴圈。outer-loop-page 11.1。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

vi.mock("../showcase/flag.ts", () => ({ SHOWCASE: true }));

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

describe("展示版", () => {
  it.each([
    ["電腦", 1280, "#/outer-loop"],
    ["手機", 390, "#/m/outer-loop"],
  ])("%s：直接打網址轉回首頁，不讀外迴圈", async (_name, w, hash) => {
    width = w;
    Object.defineProperty(window, "innerWidth", { configurable: true, get: () => width });
    window.history.replaceState(null, "", `/${hash}`);
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      calls.push(path);
      if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
      return new Response("沒有預備回應", { status: 404 });
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <App />
        </Providers>,
      );
    });
    await act(async () => {});
    // 手機的首頁沒有親自決定的任務時，照舊換到產線頁。
    if (w === 390) await vi.waitFor(() => expect(window.location.hash).toBe("#/m/line"));
    expect(host.textContent).not.toContain("工廠外迴圈");
    expect(calls).not.toContain("/api/outer-loop");
  });
});
