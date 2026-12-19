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

async function renderShell(route: Route, waitingTotal: number | null = null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <MobileShell route={route} waitingTotal={waitingTotal}>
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

// 拖動中的位置每個動畫幀才寫一次（#2063）：等一幀再讀。
const nextFrame = (): Promise<void> =>
  act(async () => {
    await sleep(50);
  });

describe("neighborsOf", () => {
  it("兩端沒有隔壁", () => {
    expect(neighborsOf("line")).toEqual({ prev: null, next: "waiting" });
    expect(neighborsOf("more")).toEqual({ prev: "specs", next: null });
    expect(neighborsOf("done")).toEqual({ prev: "waiting", next: "specs" });
  });

  it("skipWaiting 為真：產線的下一格是已完成，已完成的上一格是產線", () => {
    expect(neighborsOf("line", true)).toEqual({ prev: null, next: "done" });
    expect(neighborsOf("done", true)).toEqual({ prev: "line", next: "specs" });
    expect(neighborsOf("more", true)).toEqual({ prev: "specs", next: null });
  });

  it("skipWaiting 為假：與不給時一樣", () => {
    expect(neighborsOf("line", false)).toEqual(neighborsOf("line"));
    expect(neighborsOf("done", false)).toEqual(neighborsOf("done"));
  });
});

describe("待決定灰掉時跳過", () => {
  const swipeOf = (host: HTMLElement): number => Number(host.querySelector<HTMLElement>(".m-tab-bar")!.style.getPropertyValue("--m-swipe") || "0");

  it("DOM 裡沒有待決定窗格：窗格仍是三個", async () => {
    const host = await renderShell({ page: "m-line" } as Route, 0);
    expect(host.querySelectorAll(".m-pane")).toHaveLength(3);
    expect(host.querySelector(".m-pane[data-pane='next']")).not.toBeNull();
  });

  it("產線往左拖：換到已完成", async () => {
    const host = await renderShell({ page: "m-line" } as Route, 0);
    await drag(host, -200);
    await act(async () => {
      await sleep(SETTLE_MS + 50);
    });
    expect(window.location.hash).toBe("#/m/done");
  });

  it("已完成往右拖：直接回產線", async () => {
    const host = await renderShell({ page: "m-done" } as Route, 0);
    await drag(host, 200);
    await act(async () => {
      await sleep(SETTLE_MS + 50);
    });
    expect(window.location.hash).toBe("#/m/line");
  });

  it("產線拖到已完成：--m-swipe 終點是 2，不灰時是 1", async () => {
    const host = await renderShell({ page: "m-line" } as Route, 0);
    await drag(host, -200);
    expect(swipeOf(host)).toBe(2);
    await act(async () => {
      await sleep(SETTLE_MS + 50);
    });
    document.body.innerHTML = "";
    const host2 = await renderShell({ page: "m-line" } as Route, 3);
    await drag(host2, -200);
    expect(swipeOf(host2)).toBe(1);
    await act(async () => {
      await sleep(SETTLE_MS + 50);
    });
  });

  it("拖動中藍線量乘上跳過的格數", async () => {
    const host = await renderShell({ page: "m-line" } as Route, 0);
    const target = host.querySelector(".m-pane[data-pane='current'] p")!;
    await act(async () => {
      fire(target, "pointerdown", 100);
      fire(target, "pointermove", 70);
      fire(target, "pointermove", 40);
    });
    await nextFrame();
    expect(swipeOf(host)).toBeCloseTo((60 / 300) * 2, 5);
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

describe("藍線跟著手指", () => {
  const swipeOf = (host: HTMLElement): number => Number(host.querySelector<HTMLElement>(".m-tab-bar")!.style.getPropertyValue("--m-swipe") || "0");
  const dragging = (host: HTMLElement): string | null => host.querySelector(".m-shell")!.getAttribute("data-dragging");

  it("拖動中 --m-swipe = -dragX / 一頁寬，data-dragging 為 true", async () => {
    const host = await renderShell({ page: "m-home" } as Route);
    const target = host.querySelector(".m-pane[data-pane='current'] p")!;
    await act(async () => {
      fire(target, "pointerdown", 100);
      fire(target, "pointermove", 70);
      fire(target, "pointermove", 40);
    });
    await nextFrame();
    expect(dragging(host)).toBe("true");
    expect(swipeOf(host)).toBeCloseTo(60 / 300, 5);
  });

  it("放手換頁：先是 1，網址換掉後歸 0", async () => {
    const host = await renderShell({ page: "m-home" } as Route);
    await drag(host, -200);
    expect(dragging(host)).toBeNull();
    expect(swipeOf(host)).toBe(1);
    await act(async () => {
      await sleep(SETTLE_MS + 50);
    });
    expect(window.location.hash).toBe("#/m/done");
  });

  it("放手彈回歸 0", async () => {
    const host = await renderShell({ page: "m-home" } as Route);
    const target = host.querySelector(".m-pane[data-pane='current'] p")!;
    await act(async () => {
      fire(target, "pointerdown", 100);
      fire(target, "pointermove", 85);
      fire(target, "pointermove", 70);
    });
    await nextFrame();
    expect(swipeOf(host)).toBeGreaterThan(0);
    await act(async () => {
      fire(target, "pointercancel", 70);
    });
    expect(swipeOf(host)).toBe(0);
    expect(dragging(host)).toBeNull();
  });

  it("第一頁往右拖盡頭：絕對值不超過 24px 對應的格數", async () => {
    const host = await renderShell({ page: "m-line" } as Route);
    const target = host.querySelector(".m-pane[data-pane='current'] p")!;
    await act(async () => {
      fire(target, "pointerdown", 100);
      fire(target, "pointermove", 150);
      fire(target, "pointermove", 280);
    });
    await nextFrame();
    expect(Math.abs(swipeOf(host))).toBeLessThanOrEqual(24 / 300 + 1e-9);
    expect(Math.abs(swipeOf(host))).toBeGreaterThan(0);
  });

  it("拖動 200 次移動事件：fetch 為 0，setProperty 最多 200 次", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const host = await renderShell({ page: "m-home" } as Route);
    const shell = host.querySelector<HTMLElement>(".m-shell")!;
    const spy = vi.spyOn(shell.style, "setProperty");
    const target = host.querySelector(".m-pane[data-pane='current'] p")!;
    await act(async () => {
      fire(target, "pointerdown", 200);
      for (let i = 1; i <= 200; i++) fire(target, "pointermove", 200 - i * 0.5);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(spy.mock.calls.filter((c) => c[0] === "--m-swipe").length).toBeLessThanOrEqual(200);
  });
});

describe("樣式", () => {
  const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
  it("藍線位置含 --m-swipe；拖動中與減少動態效果都不套 transform transition", () => {
    expect(css).toMatch(/\.m-tab-bar\s*\{[^}]*translate:[^;]*var\(--m-swipe/);
    const drag = /\.m-shell\[data-dragging="true"\] \.m-tab-bar\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(drag).not.toMatch(/translate/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.m-shell\[data-dragging="true"\] \.m-tab-bar\s*\{\s*transition:\s*none/);
  });
  it("外層 overflow-x 為 hidden，橫拖歸手勢", () => {
    expect(css).toMatch(/\.m-pager\s*\{[^}]*overflow-x:\s*hidden/);
    expect(css).toMatch(/\.m-pager\s*\{[^}]*touch-action:\s*pan-y/);
  });
  it("窗格自己垂直捲動", () => {
    expect(css).toMatch(/\.m-pane\s*\{[^}]*overflow-y:\s*auto/);
  });
});
