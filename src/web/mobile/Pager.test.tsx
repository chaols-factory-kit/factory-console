// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import type { Route } from "../route.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileShell } from "./MobileShell.tsx";
import { neighborsOf, SETTLE_MS } from "./Pager.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 300 });
});

beforeEach(() => {
  window.location.hash = "";
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const ROOTS: Route[] = [{ page: "m-line" }, { page: "m-home" }, { page: "m-done" }, { page: "m-specs" }, { page: "m-more" }] as Route[];
const OTHERS = ["m-task", "m-spec", "m-answer", "m-review", "m-verify", "m-learn", "m-new-task", "m-dispatch", "m-spec-view"];

async function renderShell(route: Route): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <MobileShell route={route}>
          <p>內容</p>
        </MobileShell>
      </Providers>,
    );
  });
  return host;
}

function fire(el: Element, type: string, x: number, y = 0): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
}

async function drag(host: HTMLElement, dx: number): Promise<void> {
  const target = host.querySelector(".m-pane[data-pane='current'] p")!;
  await act(async () => {
    fire(target, "pointerdown", 100);
    fire(target, "pointermove", 100 + dx / 2);
    fire(target, "pointermove", 100 + dx);
  });
  await act(async () => {
    fire(target, "pointerup", 100 + dx);
  });
}

const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));

describe("neighborsOf", () => {
  it("兩端沒有隔壁", () => {
    expect(neighborsOf("line")).toEqual({ prev: null, next: "waiting" });
    expect(neighborsOf("more")).toEqual({ prev: "specs", next: null });
    expect(neighborsOf("done")).toEqual({ prev: "waiting", next: "specs" });
  });
});

describe("橫帶只在五個根路由", () => {
  it.each(ROOTS.map((r) => r.page))("%s 有橫帶", async (page) => {
    const host = await renderShell({ page } as Route);
    expect(host.querySelector(".m-pager")).not.toBeNull();
    expect(host.querySelectorAll(".m-pane")).toHaveLength(3);
  });

  it.each(OTHERS)("%s 沒有橫帶，拖動不回應", async (page) => {
    const host = await renderShell({ page } as Route);
    expect(host.querySelector(".m-pager")).toBeNull();
    const before = window.location.hash;
    const target = host.querySelector(".m-main p")!;
    await act(async () => {
      fire(target, "pointerdown", 100);
      fire(target, "pointermove", -100);
      fire(target, "pointerup", -100);
    });
    expect(window.location.hash).toBe(before);
  });
});

describe("窗格", () => {
  it("隔壁窗格是空殼：inert、aria-hidden", async () => {
    const host = await renderShell({ page: "m-home" } as Route);
    for (const side of ["prev", "next"]) {
      const pane = host.querySelector(`.m-pane[data-pane='${side}']`)!;
      expect(pane.hasAttribute("inert")).toBe(true);
      expect(pane.getAttribute("aria-hidden")).toBe("true");
      expect(pane.childElementCount).toBe(0);
    }
  });

  it("通知泡泡、頂端、分頁列在窗格外面", async () => {
    const host = await renderShell({ page: "m-home" } as Route);
    expect(host.querySelector(".m-pager .m-header")).toBeNull();
    expect(host.querySelector(".m-pager .m-tabs")).toBeNull();
    expect(host.querySelector(".m-pane[data-pane='current'] p")!.textContent).toBe("內容");
  });
});

describe("換頁", () => {
  it("往左拖過三分之一放手：動畫結束後網址換成下一格，aria-current 在新的一格", async () => {
    const host = await renderShell({ page: "m-home" } as Route);
    await drag(host, -200);
    await act(async () => {
      await sleep(SETTLE_MS + 50);
    });
    expect(window.location.hash).toBe("#/m/done");
  });

  it("往右拖：換到上一格", async () => {
    const host = await renderShell({ page: "m-home" } as Route);
    await drag(host, 200);
    await act(async () => {
      await sleep(SETTLE_MS + 50);
    });
    expect(window.location.hash).toBe("#/m/line");
  });

  it("aria-current 隨路由換到新的一格", async () => {
    const host = await renderShell({ page: "m-done" } as Route);
    const current = host.querySelector(".m-tabs a[aria-current='page']")!;
    expect(current.getAttribute("href")).toBe("#/m/done");
  });

  it("第一頁往右拖不換頁，並出現細線", async () => {
    const host = await renderShell({ page: "m-line" } as Route);
    const target = host.querySelector(".m-pane[data-pane='current'] p")!;
    await act(async () => {
      fire(target, "pointerdown", 100);
      fire(target, "pointermove", 150);
      fire(target, "pointermove", 250);
    });
    expect(host.querySelector(".m-pager")!.getAttribute("data-edge")).toBe("start");
    await act(async () => {
      fire(target, "pointerup", 250);
    });
    await act(async () => {
      await sleep(SETTLE_MS + 50);
    });
    expect(window.location.hash).toBe("");
  });

  it("按分頁列照舊直接換網址", async () => {
    const host = await renderShell({ page: "m-home" } as Route);
    const a = host.querySelectorAll<HTMLAnchorElement>(".m-tabs a")[3]!;
    expect(a.getAttribute("href")).toBe("#/m/specs");
  });
});

describe("樣式", () => {
  const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
  it("外層 overflow-x 為 hidden，橫拖歸手勢", () => {
    expect(css).toMatch(/\.m-pager\s*\{[^}]*overflow-x:\s*hidden/);
    expect(css).toMatch(/\.m-pager\s*\{[^}]*touch-action:\s*pan-y/);
  });
  it("窗格自己垂直捲動", () => {
    expect(css).toMatch(/\.m-pane\s*\{[^}]*overflow-y:\s*auto/);
  });
});
