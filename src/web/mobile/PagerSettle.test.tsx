// @vitest-environment jsdom
import { act, Profiler, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { ReadyRegistry, ReadyWhen } from "../ready/ReadyRegistry.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { Tab } from "./MobileShell.tsx";
import { Pager, SETTLE_MS } from "./Pager.tsx";

// 換頁那一幀就是靜止位置，換頁前後同一頁不重掛（specs/mobile-swipe-smooth 第 2 塊）。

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

let frames = new Map<number, FrameRequestCallback>();
let nextFrame = 1;

beforeEach(() => {
  window.location.hash = "";
  frames = new Map();
  nextFrame = 1;
  mounts.clear();
  unmounts.clear();
  loadingTabs.clear();
  snapshots.length = 0;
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

const mounts = new Map<Tab, number>();
const unmounts = new Map<Tab, number>();
// 讀取中的分頁：頁面畫讀取畫面，不是空的。
const loadingTabs = new Set<Tab>();
const bump = (m: Map<Tab, number>, t: Tab): void => void m.set(t, (m.get(t) ?? 0) + 1);

// 隔壁與目前共用同一個頁面元件：App 的 pageForTab 也是這樣。
function Page({ tab }: { tab: Tab }): ReactNode {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    bump(mounts, tab);
    return () => bump(unmounts, tab);
  }, [tab]);
  if (loadingTabs.has(tab)) return <p className="probe-loading">讀取中</p>;
  return (
    <div className="probe" data-tab={tab}>
      <ReadyWhen k={`page-${tab}`} done />
      <button type="button" onClick={() => setOpen(true)}>
        展開
      </button>
      {open ? <p className="expanded">已展開</p> : null}
    </div>
  );
}

interface Snapshot {
  settling: string | null;
  transform: string;
  currentHtml: string;
}
const snapshots: Snapshot[] = [];

function Harness(): ReactNode {
  const [tab, setTab] = useState<Tab>("done");
  useEffect(() => {
    const onHash = (): void => {
      const next = window.location.hash.slice(2);
      if (["line", "waiting", "done", "specs", "more"].includes(next)) setTab(next as Tab);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return (
    <Profiler
      id="pager"
      onRender={() => {
        const strip = document.querySelector<HTMLElement>(".m-pager-strip");
        const current = document.querySelector(".m-pane[data-pane='current']");
        if (strip === null || current === null) return;
        snapshots.push({ settling: strip.getAttribute("data-settling"), transform: strip.style.transform, currentHtml: current.innerHTML });
      }}
    >
      <Pager tab={tab} hrefOf={(t) => `#/${t}`} ready renderTab={(t) => <Page tab={t} />}>
        <Page tab={tab} />
      </Pager>
    </Profiler>
  );
}

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <ReadyRegistry routeKey="a">
          <Harness />
        </ReadyRegistry>
      </Providers>,
    );
  });
  return host;
}

function fire(el: Element, type: string, x: number, y = 0): void {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
}

const paneOf = (host: HTMLElement, role: string): HTMLElement => host.querySelector<HTMLElement>(`.m-pane[data-pane='${role}']`)!;
const stripOf = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>(".m-pager-strip")!;

// 往左拖過門檻放手，推到網址換掉、tab 變成 specs 為止。
async function swipeToNext(host: HTMLElement): Promise<void> {
  const target = paneOf(host, "current").querySelector(".probe, .probe-loading")!;
  await act(async () => {
    fire(target, "pointerdown", 250);
    fire(target, "pointermove", 235);
    fire(target, "pointermove", 100);
  });
  await pushFrames(1);
  await act(async () => {
    fire(target, "pointerup", 100);
  });
  await act(async () => {
    await new Promise((r) => window.setTimeout(r, SETTLE_MS + 100));
  });
}

describe("不重掛", () => {
  it("放手、推 200ms、網址換掉之後，隔壁頁的 mount 仍是 1、unmount 是 0", async () => {
    const host = await mount();
    expect(mounts.get("specs"), "隔壁頁要先掛上").toBe(1);
    await swipeToNext(host);
    expect(window.location.hash).toBe("#/specs");
    expect(paneOf(host, "current").querySelector(".probe")?.getAttribute("data-tab")).toBe("specs");
    expect(mounts.get("specs")).toBe(1);
    expect(unmounts.get("specs") ?? 0).toBe(0);
  });
});

describe("換頁那一幀", () => {
  it("網址換掉的同一次 render，橫帶沒有 data-settling、位移是 -100%", async () => {
    const host = await mount();
    await swipeToNext(host);
    const first = snapshots.find((s) => s.currentHtml.includes('data-tab="specs"'));
    expect(first, "要有換頁後的第一次 render").toBeDefined();
    expect(first!.settling).toBeNull();
    expect(first!.transform).toBe("translateX(-100%)");
    expect(stripOf(host).getAttribute("data-settling")).toBeNull();
  });
});

describe("捲動與展開保留", () => {
  it("隔壁窗格內已展開的元件換頁後是同一個節點、展開狀態不變", async () => {
    const host = await mount();
    const probe = paneOf(host, "next").querySelector<HTMLElement>(".probe")!;
    Object.defineProperty(probe, "scrollTop", { configurable: true, value: 77 });
    await act(async () => {
      probe.querySelector("button")!.click();
    });
    expect(probe.querySelector(".expanded")).not.toBeNull();
    await swipeToNext(host);
    const after = paneOf(host, "current").querySelector<HTMLElement>(".probe")!;
    expect(after).toBe(probe);
    expect(after.scrollTop).toBe(77);
    expect(after.querySelector(".expanded")).not.toBeNull();
  });
});

describe("隔壁讀取中", () => {
  it("隔壁頁讀取中時換頁，目前窗格第一個畫面是讀取畫面，不是空的", async () => {
    loadingTabs.add("specs");
    const host = await mount();
    expect(paneOf(host, "next").textContent).toContain("讀取中");
    await swipeToNext(host);
    const first = snapshots.find((s) => s.currentHtml.includes("讀取中") && s.settling === null && s.transform === "translateX(-100%)");
    expect(first, "換頁後的第一個畫面要是讀取畫面").toBeDefined();
    expect(snapshots.some((s) => s.currentHtml === "")).toBe(false);
  });
});
