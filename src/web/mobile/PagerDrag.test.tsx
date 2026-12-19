// @vitest-environment jsdom
import { act, Profiler } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { ReadyRegistry, ReadyWhen } from "../ready/ReadyRegistry.tsx";
import type { Route } from "../route.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileShell, type Tab } from "./MobileShell.tsx";

// 拖動期間 React 不重畫：位置直接寫 DOM（specs/mobile-swipe-smooth 第 1 塊）。

// 寫死的上限：鎖橫、放手各一次。
const PAGER_RENDER_BUDGET = 2;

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

// 動畫幀自己推，數得準。
let frames = new Map<number, FrameRequestCallback>();
let nextFrame = 1;

beforeEach(() => {
  window.location.hash = "";
  frames = new Map();
  nextFrame = 1;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback): number => {
    const id = nextFrame++;
    frames.set(id, cb);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number): void => {
    frames.delete(id);
  });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function pushFrames(n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    const batch = [...frames.values()];
    frames.clear();
    await act(async () => {
      for (const cb of batch) cb(0);
    });
  }
}

const counts = { current: 0, neighbor: 0, renderTab: 0, commits: 0 };

function CurrentPage(): ReactNode {
  counts.current++;
  return (
    <>
      <ReadyWhen k="current" done />
      <p>內容</p>
    </>
  );
}

function NeighborPage({ tab }: { tab: Tab }): ReactNode {
  counts.neighbor++;
  return <p>隔壁 {tab}</p>;
}

function renderTab(tab: Tab): ReactNode {
  counts.renderTab++;
  return <NeighborPage tab={tab} />;
}

async function mount(): Promise<HTMLElement> {
  counts.current = 0;
  counts.neighbor = 0;
  counts.renderTab = 0;
  counts.commits = 0;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <ReadyRegistry routeKey="a">
          <Profiler id="pager" onRender={() => void counts.commits++}>
            <MobileShell route={{ page: "m-home" } as Route} renderTab={renderTab}>
              <CurrentPage />
            </MobileShell>
          </Profiler>
        </ReadyRegistry>
      </Providers>,
    );
  });
  return host;
}

function fire(el: Element, type: string, x: number, y = 0): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
}

const currentOf = (host: HTMLElement): Element => host.querySelector(".m-pane[data-pane='current'] p")!;
const stripOf = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>(".m-pager-strip")!;
const shellOf = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>(".m-shell")!;
const barOf = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>(".m-tab-bar")!;

// 從 inline style 或 transform 字串讀出拖動的像素量。jsdom 會把 `+ -120px` 正規化成 `- 120px`。
function dragPx(text: string): number | null {
  const m = /calc\(-100%\s*([+-])\s*(-?[\d.]+)px\)/.exec(text);
  return m === null ? null : Number(m[2]) * (m[1] === "-" ? -1 : 1);
}

// 按下、移動到鎖橫。dx = -30 過了鎖橫門檻。
async function lockX(host: HTMLElement): Promise<Element> {
  const target = currentOf(host);
  await act(async () => {
    fire(target, "pointerdown", 100);
    fire(target, "pointermove", 85);
    fire(target, "pointermove", 70);
  });
  await pushFrames(1);
  return target;
}

describe("拖動不重畫", () => {
  it("鎖橫後 200 次移動、60 幀：renderTab 與兩頁都沒有重畫，Pager 不超過預算", async () => {
    const host = await mount();
    expect(counts.neighbor, "隔壁窗格要先掛上").toBeGreaterThan(0);
    const target = await lockX(host);
    const before = { ...counts };
    await act(async () => {
      for (let i = 0; i < 200; i++) fire(target, "pointermove", 70 - i * 0.5);
    });
    await pushFrames(60);
    expect(counts.renderTab - before.renderTab).toBe(0);
    expect(counts.neighbor - before.neighbor).toBe(0);
    expect(counts.current - before.current).toBe(0);
    expect(counts.commits - before.commits).toBeLessThanOrEqual(PAGER_RENDER_BUDGET);
    await act(async () => {
      fire(target, "pointerup", -30);
    });
  });
});

describe("位置跟上手指", () => {
  it("移動到 dx = -120 推一幀：橫帶 transform 含 -120px", async () => {
    const host = await mount();
    const target = await lockX(host);
    await act(async () => {
      fire(target, "pointermove", -20);
    });
    await pushFrames(1);
    expect(dragPx(stripOf(host).style.transform)).toBe(-120);
    await act(async () => {
      fire(target, "pointerup", -20);
    });
  });

  it("連續移動：同一幀內只取最後一個位置", async () => {
    const host = await mount();
    const target = await lockX(host);
    await act(async () => {
      fire(target, "pointermove", 40);
      fire(target, "pointermove", 10);
      fire(target, "pointermove", -10);
    });
    expect(frames.size, "同一幀內只排一個").toBe(1);
    await pushFrames(1);
    expect(dragPx(stripOf(host).style.transform)).toBe(-110);
    await act(async () => {
      fire(target, "pointerup", -10);
    });
  });
});

describe("放手接續", () => {
  it("放手位置先寫進橫帶，之後才是目標位置，不經過起點", async () => {
    const host = await mount();
    const target = await lockX(host);
    const strip = stripOf(host);
    const seen: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const r of records) seen.push(r.oldValue ?? "");
    });
    observer.observe(strip, { attributes: true, attributeOldValue: true, attributeFilter: ["style"] });
    // 這次移動還沒被幀處理，就放手。
    await act(async () => {
      fire(target, "pointermove", -100);
      fire(target, "pointerup", -100);
    });
    seen.push(...observer.takeRecords().map((r) => r.oldValue ?? ""));
    observer.disconnect();
    const sequence = [...seen.slice(1), strip.getAttribute("style") ?? ""];
    expect(sequence.some((s) => dragPx(s) === -200)).toBe(true);
    const last = sequence[sequence.length - 1]!;
    expect(last).not.toContain("px");
    expect(sequence.every((s) => !/translateX\(-100%\)/.test(s))).toBe(true);
    expect(strip.getAttribute("data-settling")).toBe("true");
    await act(async () => {
      await new Promise((r) => window.setTimeout(r, 300));
    });
  });
});

describe("藍線不碰外殼", () => {
  it("拖動中 .m-shell 的 style 沒有 --m-swipe，.m-tab-bar 有", async () => {
    const host = await mount();
    const target = await lockX(host);
    await act(async () => {
      fire(target, "pointermove", 40);
    });
    await pushFrames(1);
    expect(shellOf(host).style.getPropertyValue("--m-swipe")).toBe("");
    expect(Number(barOf(host).style.getPropertyValue("--m-swipe"))).toBeCloseTo(60 / 300, 5);
    expect(shellOf(host).getAttribute("data-dragging")).toBe("true");
    await act(async () => {
      fire(target, "pointerup", 40);
    });
    await act(async () => {
      await new Promise((r) => window.setTimeout(r, 300));
    });
  });
});
