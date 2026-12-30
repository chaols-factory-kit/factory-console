// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { Providers } from "../Providers.tsx";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { DrawerTask } from "./DrawerTask.tsx";
import { TaskDrawerProvider, useTaskDrawer } from "./TaskDrawerContext.tsx";
import { TaskLinkDrawer } from "./TaskLinkDrawer.tsx";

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

let fetchCalls: string[] = [];
let failTaskLoad = false;

beforeEach(() => {
  fetchCalls = [];
  failTaskLoad = false;
  window.location.hash = "";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      fetchCalls.push(String(url));
      if (failTaskLoad && String(url).includes("/load")) return new Response("讀不到這一筆", { status: 500 });
      return new Response("{}", { status: 404 });
    }),
  );
});

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  window.location.hash = "";
  vi.unstubAllGlobals();
});

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const app = createApp({
  port: 4871,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(join(ROOT, "seed")),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir: join(ROOT, "seed") })),
    traces: () => ({ get: () => [] }),
  },
});
const seedTasks = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4871" } })).json()) as { tasks: Task[] }).tasks;
const NOW = "2026-01-01T00:00:00Z";
const asking = seedTasks.find((x) => x.state === "open" && x.place?.state === "waiting" && x.status_labels.length === 1 && x.status_labels[0] === "fac-needs-info")!;
const closed = seedTasks.find((x) => x.state === "closed")!;
const running = seedTasks.find((x) => x.state === "open" && x.place?.state !== "waiting" && x.line != null && x.number !== asking.number)!;

function Probe(): ReactNode {
  const d = useTaskDrawer();
  return <output data-testid="probe" data-current={d?.current ?? ""} data-can-back={String(d?.canBack)} />;
}

function Opener({ to }: { to: number }): ReactNode {
  const d = useTaskDrawer();
  return (
    <button type="button" data-opener onClick={() => d?.open(to)}>
      open
    </button>
  );
}

async function mount(list: Task[], number: number, extra: { onReread?: () => void } = {}): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <SubtaskProvider tasks={list} relations={{ phase: "loading" }}>
          <TaskDrawerProvider repo="seed/example">
            <Probe />
            <Opener to={running.number} />
            <DrawerTask number={number} tasks={list} relations={{ phase: "loading" }} now={NOW} repo="seed/example" pollAt={null} seedQuery="" settled {...extra} />
          </TaskDrawerProvider>
        </SubtaskProvider>
      </Providers>,
    );
  });
  return host;
}

const click = (el: Element, init: MouseEventInit = {}): Promise<void> =>
  act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }));
  });
const buttonByText = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.textContent ?? "").trim() === text);

describe("抽屜裡的完整歷史", () => {
  it("點「完整歷史」打得開，不改網址；點左欄回到那一站", async () => {
    const host = await mount(seedTasks, running.number);
    await click(host.querySelector("a[data-history-link]")!);
    expect(host.querySelector("[data-history]")).not.toBeNull();
    expect(window.location.hash).toBe("");
    expect(host.querySelector('nav [role="tab"][aria-selected="true"]')).toBeNull();
    const tab = host.querySelector<HTMLElement>('nav [role="tab"]:not([aria-disabled="true"])')!;
    await click(tab);
    expect(host.querySelector("[data-history]")).toBeNull();
    expect(window.location.hash).toBe("");
  });
});

describe("抽屜裡的完整歷史：停在開頭", () => {
  it("打開歷史，抽屜的內容捲到歷史的開頭；回到某一站再打開也是，底下那一頁不動", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <SubtaskProvider tasks={seedTasks} relations={{ phase: "loading" }}>
            <TaskDrawerProvider repo="seed/example">
              <Opener to={running.number} />
              <TaskLinkDrawer tasks={seedTasks} relations={{ phase: "loading" }} now={NOW} repo="seed/example" pollAt={null} seedQuery="" settled />
            </TaskDrawerProvider>
          </SubtaskProvider>
        </Providers>,
      );
    });
    await click(host.querySelector("button[data-opener]")!);
    const body = host.querySelector<HTMLElement>("[data-drawer-scroll]")!;
    // jsdom 不排版：捲動位置自己記，歷史固定畫在抽屜內容上緣往下 800 像素。
    let top = 1000;
    Object.defineProperty(body, "scrollTop", { configurable: true, get: () => top, set: (v: number) => void (top = v) });
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return { top: this === body ? 100 : this.hasAttribute("data-history") ? 900 : 0 } as DOMRect;
    });
    const page = vi.fn();
    vi.stubGlobal("scrollTo", page);
    try {
      await click(host.querySelector("a[data-history-link]")!);
      expect(host.querySelector("[data-history]")).not.toBeNull();
      expect(top).toBe(1800);
      await click(host.querySelector('nav [role="tab"]:not([aria-disabled="true"])')!);
      top = 2500;
      await click(host.querySelector("a[data-history-link]")!);
      expect(top).toBe(3300);
      expect(page).not.toHaveBeenCalled();
    } finally {
      rect.mockRestore();
    }
  });
});

describe("抽屜裡的完整歷史：手機寬度", () => {
  const AT = "2026-01-01T01:00:00Z";
  const HISTORY = {
    entries: [{ at: AT, source: "run", text: "實作站第 1 輪，成功", run: 1, parts: [{ at: AT, text: "實作站第 1 輪，成功", ref: { kind: "github", href: "https://github.com/o/r/pull/9" } }] }],
    failed: [],
  };
  const css = readFileSync(join(import.meta.dirname, "..", "mobile", "mobile.css"), "utf8");
  let style: HTMLStyleElement;
  let desktopMatchMedia: typeof window.matchMedia;

  beforeEach(() => {
    style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    desktopMatchMedia = window.matchMedia;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) =>
        String(url).includes("/history") ? new Response(JSON.stringify(HISTORY), { status: 200 }) : new Response("{}", { status: 404 }),
      ),
    );
  });
  afterEach(() => {
    style.remove();
    window.matchMedia = desktopMatchMedia;
  });

  const phone = (): void => {
    window.matchMedia = ((query: string) => ({ ...desktopMatchMedia(query), matches: query.includes("max-width: 639") })) as typeof window.matchMedia;
  };
  const openHistory = async (): Promise<HTMLElement> => {
    const host = await mount(seedTasks, running.number);
    await click(host.querySelector("a[data-history-link]")!);
    await act(async () => {});
    expect(host.querySelectorAll("[data-history-row]")).toHaveLength(1);
    return host;
  };

  it("照手機歷史頁畫：沒有「看這一輪」，篩選與連結高 44 像素", async () => {
    phone();
    const host = await openHistory();
    const history = host.querySelector<HTMLElement>("[data-history]")!;
    expect(history.querySelector("[data-history-run]")).toBeNull();
    expect(history.textContent).not.toContain("看這一輪");
    for (const selector of ["[data-history-back]", "[data-history-filter]", 'a[data-source-kind="github"]']) {
      const el = history.querySelector<HTMLElement>(selector)!;
      expect(getComputedStyle(el).minHeight, selector).toBe("44px");
    }
  });

  it("電腦寬度的抽屜照舊：有「看這一輪」，不加高", async () => {
    const host = await openHistory();
    const history = host.querySelector<HTMLElement>("[data-history]")!;
    expect(history.querySelector("[data-history-run]")?.textContent).toBe("看這一輪");
    expect(getComputedStyle(history.querySelector<HTMLElement>("[data-history-filter]")!).minHeight).not.toBe("44px");
  });
});

describe("抽屜裡點最近的一件", () => {
  const NEW = "2026-01-01T02:00:00Z";
  const OLD = "2026-01-01T01:00:00Z";
  const one = (at: string, text: string) => ({ at, source: "decision", text, parts: [{ at, text, body: `${text}的全文`, ref: { kind: "none" } }] });
  let desktopMatchMedia: typeof window.matchMedia;
  let historyCalls = 0;

  beforeEach(() => {
    desktopMatchMedia = window.matchMedia;
    historyCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (!String(url).includes("/history")) return new Response("{}", { status: 404 });
        historyCalls += 1;
        return new Response(JSON.stringify({ entries: [one(NEW, "新的那一件"), one(OLD, "舊的那一件")], failed: [] }), { status: 200 });
      }),
    );
  });
  afterEach(() => {
    window.matchMedia = desktopMatchMedia;
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it.each([
    ["電腦寬度", false],
    ["手機寬度", true],
  ])("%s：展開那一件並停在那一件，不停在開頭；歷史只讀 1 次", async (_name, phone) => {
    if (phone) window.matchMedia = ((query: string) => ({ ...desktopMatchMedia(query), matches: query.includes("max-width: 639") })) as typeof window.matchMedia;
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <SubtaskProvider tasks={seedTasks} relations={{ phase: "loading" }}>
            <TaskDrawerProvider repo="seed/example">
              <Opener to={running.number} />
              <TaskLinkDrawer tasks={seedTasks} relations={{ phase: "loading" }} now={NOW} repo="seed/example" pollAt={null} seedQuery="" settled />
            </TaskDrawerProvider>
          </SubtaskProvider>
        </Providers>,
      );
    });
    await click(host.querySelector("button[data-opener]")!);
    await act(async () => {});
    // 捲動的先後：抽屜先捲到歷史開頭，之後捲到那一件。
    const moves: string[] = [];
    const body = host.querySelector<HTMLElement>("[data-drawer-scroll]")!;
    Object.defineProperty(body, "scrollTop", { configurable: true, get: () => 0, set: () => void moves.push("開頭") });
    (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView = function (this: HTMLElement) {
      moves.push(this.querySelector("[data-history-text]")?.textContent ?? "");
    };
    const rail = host.querySelector<HTMLElement>('[data-block="info-rail"]')!;
    const recent = rail.querySelectorAll<HTMLAnchorElement>("a[data-history-recent]");
    expect(recent).toHaveLength(2);
    expect(recent[1]!.closest('[class*="touch"]') !== null).toBe(phone);
    await click(recent[1]!);
    await act(async () => {});
    const rows = [...host.querySelectorAll<HTMLElement>("[data-history-row]")];
    expect(rows.map((r) => r.querySelector("[data-history-body]")?.textContent ?? "")).toEqual(["舊的那一件的全文", ""]);
    expect(moves).toEqual(["開頭", "舊的那一件"]);
    expect(window.location.hash).toBe("");
    // 歷史頁開著時右欄不畫最近的歷史。
    expect(host.querySelector("a[data-history-recent]")).toBeNull();
    expect(historyCalls).toBe(1);
  });
});

describe("單欄與三種狀態", () => {
  it("抽屜裡沒有 InfoToggle 的收合按鈕，右欄直接接在後面", async () => {
    const host = await mount(seedTasks, running.number);
    expect(host.querySelector('[data-part="info-toggle"]')).toBeNull();
    const rail = host.querySelector('[data-block="info-rail"]');
    expect(rail).not.toBeNull();
    expect(host.querySelector("article")?.getAttribute("data-in-drawer")).toBe("true");
    const body = host.querySelector(".three-col-body")!;
    expect(body.lastElementChild).toBe(rail);
  });

  it("讀取失敗：寫原因與重試，按下去重讀", async () => {
    failTaskLoad = true;
    const slim = { ...structuredClone(closed), slim: true } as Task;
    const host = await mount([slim], slim.number);
    await act(async () => {});
    expect(host.querySelector('[role="alert"]')?.textContent ?? "").not.toBe("");
    const loads = (): number => fetchCalls.filter((u) => u.includes("/load")).length;
    const before = loads();
    expect(before).toBeGreaterThan(0);
    await click(buttonByText(host, "重試")!);
    expect(loads()).toBeGreaterThan(before);
  });

  it("清單裡沒有的編號：找不到 #N、原因與重試，按下去呼叫 onReread", async () => {
    const onReread = vi.fn();
    const host = await mount(seedTasks, 987654, { onReread });
    expect(host.textContent).toContain("找不到 #987654");
    expect(host.textContent).toContain("清單裡沒有這一筆");
    await click(buttonByText(host, "重試")!);
    expect(onReread).toHaveBeenCalledTimes(1);
  });

  it("已關掉：寫已關掉，而且沒有任何動作按鈕", async () => {
    const host = await mount(seedTasks, closed.number);
    expect(host.querySelector('[data-part="drawer-closed"]')?.textContent).toBe("已關掉");
    expect(host.querySelector('[data-part="decide"]')).toBeNull();
    expect(host.querySelector('[data-block="spec-bar"]')).toBeNull();
  });
});

describe("導覽隔離", () => {
  it("抽屜裡點步驟，網址不變，換成那一站", async () => {
    const host = await mount(seedTasks, running.number);
    const before = window.location.hash;
    const steps = [...host.querySelectorAll<HTMLElement>('nav[aria-label="步驟"] [role="tab"]')];
    expect(steps.length).toBeGreaterThan(1);
    const other = steps.find((s) => s.getAttribute("aria-selected") !== "true" && s.getAttribute("aria-disabled") !== "true")!;
    await click(other);
    expect(window.location.hash).toBe(before);
    expect(host.querySelector('[role="tab"][aria-selected="true"]')).not.toBe(null);
  });

  it("抽屜裡點別筆任務連結：換內容、堆疊加一、修飾鍵不攔截", async () => {
    const host = await mount(seedTasks, asking.number);
    const a = document.createElement("a");
    a.href = `#/task/${running.number}`;
    a.textContent = "別筆";
    host.querySelector(".three-col-mid")!.append(a);
    const mod = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true });
    await act(async () => void a.dispatchEvent(mod));
    expect(mod.defaultPrevented).toBe(false);
    expect(host.querySelector('[data-testid="probe"]')?.getAttribute("data-current")).toBe("");
    // jsdom 會照放行的修飾鍵點擊跳過去；清掉再看被攔截的那一下有沒有動網址。
    window.location.hash = "";
    const plain = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    await act(async () => void a.dispatchEvent(plain));
    expect(plain.defaultPrevented).toBe(true);
    expect(host.querySelector('[data-testid="probe"]')?.getAttribute("data-current")).toBe(String(running.number));
    expect(window.location.hash).toBe("");
  });

  it("抽屜外沒有 Provider 時，連結不被攔截", async () => {
    const host = await mount(seedTasks, running.number);
    const outside = document.createElement("a");
    outside.href = `#/task/${asking.number}`;
    host.append(outside);
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    await act(async () => void outside.dispatchEvent(ev));
    expect(ev.defaultPrevented).toBe(false);
  });
});

describe("動作按鈕", () => {
  it("等廠主決定的任務：抽屜裡有動作按鈕，可以按", async () => {
    const host = await mount(seedTasks, asking.number);
    const dock = host.querySelector('[data-part="decide"], [data-block="answer"], textarea');
    expect(dock).not.toBeNull();
    const buttons = [...host.querySelectorAll<HTMLButtonElement>("button")].filter((b) => /送出|回答|核准|選|決定/.test(b.textContent ?? ""));
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.some((b) => !b.disabled || b.getAttribute("aria-disabled") !== "true")).toBe(true);
  });
});
