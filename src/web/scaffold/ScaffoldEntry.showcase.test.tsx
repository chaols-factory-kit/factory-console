// @vitest-environment jsdom
// 展示版沒有升級的提示與升級卡，也不讀查差異的資料。scaffold-diff 9.5。
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FactoryLogPage } from "../factorylog/FactoryLogPage.tsx";
import { MobileHome } from "../mobile/MobileHome.tsx";
import { Providers } from "../Providers.tsx";
import { WaitingList } from "../standing/WaitingList.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

vi.mock("../showcase/flag.ts", () => ({ SHOWCASE: true }));

const NOW = "2026-01-10T12:00:00Z";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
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
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const stopped = { ok: false, reason: "x", checkedAt: null, card: { issue: 1, state: "stopped", why: "停了" } };

const pages: [string, ReactNode][] = [
  ["外迴圈紀錄頁", <FactoryLogPage key="log" />],
  ["電腦待決定", <WaitingList key="list" tasks={[]} now={NOW} />],
  ["手機待決定", <MobileHome key="home" tasks={[]} now={NOW} failure={null} specs={[]} />],
];

describe("展示版", () => {
  it.each(pages)("%s：不畫提示與卡片，不讀查差異", async (_name, page) => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      calls.push(path);
      if (path === "/api/scaffold-diff") return new Response(JSON.stringify(stopped));
      return new Response(JSON.stringify({ ok: true, entries: [] }));
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(<Providers forceColorScheme="light">{page}</Providers>);
    });
    for (let i = 0; i < 5; i += 1) await act(async () => {});
    expect(host.querySelector("a[data-scaffold-door], a[data-scaffold-card]")).toBeNull();
    expect(host.textContent).not.toContain("腳手架");
    expect(calls).not.toContain("/api/scaffold-diff");
  });
});
