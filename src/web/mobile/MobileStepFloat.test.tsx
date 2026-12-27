// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileTask, type MobileTaskProps } from "./MobileTask.tsx";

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
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

function mk(number: number): Task {
  return {
    number,
    title: `任務${number}`,
    body: "內文在這裡",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: {
      waiting: [],
      waiting_items: [],
      stations: [
        { station: "分辨", visited: true, comments: [] },
        { station: "規格", visited: true, comments: [] },
        { station: "實作", visited: true, comments: [] },
      ],
      edges: [],
      current: "實作",
      previous_state: null,
      anomaly: false,
      anomaly_reasons: [],
      unknown_labels: [],
    },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
  } as unknown as Task;
}

function rel(): Relations {
  return { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], mentioned_by_unlisted: [] } as unknown as Relations;
}

function props(): MobileTaskProps {
  const task = mk(5);
  const relations: RelationsState = { phase: "loaded", status: "ok", relations: { 5: rel() } };
  return {
    tasks: [task],
    number: 5,
    raw: "5",
    failure: null,
    relations,
    relation: relationOf(relations, 5),
    repo: "acme/widgets",
    specs: [],
    now: "2026-01-10T09:30:00Z",
    onRetry: () => {},
  };
}

// 偽造的 IntersectionObserver：記下建立幾次，並讓測試決定看得見還是看不見。
function fakeIO(): { made: () => number; emit: (visible: boolean) => void } {
  let made = 0;
  const cbs: IntersectionObserverCallback[] = [];
  class FakeIO {
    // 浮著的按鈕建的沒有帶選項；目錄（useReadingToc）建的帶 rootMargin，內容有標題時才有，不算在這裡。
    constructor(cb: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      if (options === undefined) {
        made += 1;
        cbs.push(cb);
      }
    }
    observe(): void {}
    disconnect(): void {}
    unobserve(): void {}
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", FakeIO);
  return {
    made: () => made,
    emit: (visible) => {
      for (const cb of cbs) cb([{ isIntersecting: visible } as IntersectionObserverEntry], {} as IntersectionObserver);
    },
  };
}

const fab = (host: HTMLElement): HTMLButtonElement | null => host.querySelector<HTMLButtonElement>(".m-float");
const dialog = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>("[role='dialog']");
const click = async (el: Element): Promise<void> => {
  await act(async () => (el as HTMLElement).click());
};
const current = (host: HTMLElement): string | undefined => host.querySelector<HTMLElement>(".m-stepper [aria-current='true']")?.id;

describe("手機任務頁：浮著的按鈕", () => {
  it("沒有 IntersectionObserver 的環境不畫", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const host = await render(<MobileTask {...props()} />);
    expect(fab(host)).toBeNull();
  });

  it("離開畫面才有，字含現在選著的站名；回到畫面就沒有", async () => {
    const io = fakeIO();
    const host = await render(<MobileTask {...props()} />);
    expect(fab(host)).toBeNull();
    await act(async () => io.emit(false));
    expect(fab(host)).not.toBeNull();
    expect(fab(host)!.textContent).toContain("正在看 · 點這裡切換站");
    // 主任務的實作由「子任務」代表。
    expect(fab(host)!.textContent).toContain("子任務");
    await act(async () => io.emit(true));
    expect(fab(host)).toBeNull();
  });

  it("IntersectionObserver 只建一次；不聽 scroll、不開計時器、沒有請求", async () => {
    const io = fakeIO();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const add = vi.spyOn(document, "addEventListener");
    const addWin = vi.spyOn(window, "addEventListener");
    vi.useFakeTimers();
    const host = await render(<MobileTask {...props()} />);
    await act(async () => io.emit(false));
    await click(fab(host)!);
    await click(dialog(host)!.querySelector("#sheet-step-body")!);
    await act(async () => io.emit(false));
    expect(io.made()).toBe(1);
    expect(add.mock.calls.some((c) => c[0] === "scroll")).toBe(false);
    expect(addWin.mock.calls.some((c) => c[0] === "scroll")).toBe(false);
    await act(async () => vi.advanceTimersByTime(60_000));
    // 實作站自己讀既有路由一次；按鈕與面板沒有加任何請求。
    expect(fetchSpy.mock.calls.length).toBeLessThanOrEqual(1);
  });
});

describe("手機任務頁：捲到底時最後一段在浮著的按鈕上面（#3003）", () => {
  const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
  const bodyOf = (selector: RegExp): string => new RegExp(`(?:^|\\n)${selector.source}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  const valueOf = (body: string, prop: string): string => new RegExp(`(?:^|\\n)\\s*${prop}:\\s*([^;]+);`).exec(body)?.[1] ?? "";
  const px = (value: string): number => [...value.matchAll(/(\d+)px/g)].reduce((sum, m) => sum + Number(m[1]), 0);

  it("按鈕出現時，內容區底部比按鈕的頂端再多 12px，含 safe area", () => {
    const float = bodyOf(/\.m-float/);
    const floatTop = px(valueOf(float, "bottom")) + px(valueOf(float, "min-height"));
    expect(floatTop).toBeGreaterThan(0);
    const padding = valueOf(bodyOf(/\.m-main:has\(\.m-float\)/), "padding-bottom");
    expect(padding).toContain("env(safe-area-inset-bottom)");
    expect(px(padding)).toBeGreaterThanOrEqual(floatTop + 12);
  });

  it("按鈕沒出現時，內容區底部照舊只讓分頁列", () => {
    expect(valueOf(bodyOf(/\.m-main/), "padding-bottom")).toBe("calc(56px + 12px + env(safe-area-inset-bottom))");
  });
});

describe("手機任務頁：面板", () => {
  async function open(): Promise<{ host: HTMLElement; io: ReturnType<typeof fakeIO>; scroll: ReturnType<typeof vi.fn> }> {
    const io = fakeIO();
    const scroll = vi.fn();
    (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView = scroll;
    const host = await render(<MobileTask {...props()} />);
    await act(async () => io.emit(false));
    await click(fab(host)!);
    return { host, io, scroll };
  }

  it("按按鈕開面板：dialog、同一組 9 列、id 不重複、焦點在關閉", async () => {
    const { host } = await open();
    const d = dialog(host)!;
    expect(d.getAttribute("aria-modal")).toBe("true");
    expect(d.textContent).toContain("切換站");
    expect(d.querySelectorAll("[data-step]")).toHaveLength(9);
    expect(host.querySelectorAll(".m-stepper [data-step]")).toHaveLength(18);
    const ids = [...host.querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(document.activeElement?.textContent).toBe("關閉");
  });

  it("面板裡按一站：面板關、內容換、scrollIntoView 叫一次", async () => {
    const { host, scroll } = await open();
    await click(dialog(host)!.querySelector("#sheet-step-body")!);
    expect(dialog(host)).toBeNull();
    expect(current(host)).toBe("m-step-body");
    expect(host.querySelector("#m-step-content")!.textContent).toContain("內文在這裡");
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: "start" });
  });

  it("按已選著的站也關面板並捲過去", async () => {
    const { host, scroll } = await open();
    const before = current(host);
    await click(dialog(host)!.querySelector("[aria-current='true']")!);
    expect(dialog(host)).toBeNull();
    expect(current(host)).toBe(before);
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("不能選的站按了不動", async () => {
    const { host, scroll } = await open();
    const off = dialog(host)!.querySelector("[aria-disabled='true']");
    expect(off).not.toBeNull();
    const before = current(host);
    await click(off!);
    expect(dialog(host)).not.toBeNull();
    expect(current(host)).toBe(before);
    expect(scroll).not.toHaveBeenCalled();
  });

  it("按暗處、關閉、Escape 都關，選著的站不變", async () => {
    for (const how of ["scrim", "close", "esc"] as const) {
      const { host, scroll } = await open();
      const before = current(host);
      if (how === "scrim") await click(host.querySelector("[data-part='scrim']")!);
      else if (how === "close") await click([...dialog(host)!.querySelectorAll("button")].find((b) => b.textContent === "關閉")!);
      else await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
      expect(dialog(host)).toBeNull();
      expect(current(host)).toBe(before);
      expect(scroll).not.toHaveBeenCalled();
      document.body.innerHTML = "";
    }
  });

  it("唯讀：沒有 form、textarea，沒有核准或退回的按鈕", async () => {
    const { host } = await open();
    expect(host.querySelector("form, textarea")).toBeNull();
    const labels = [...host.querySelectorAll("button")].map((b) => b.textContent ?? "").join("|");
    expect(labels).not.toMatch(/核准|退回/);
  });
});
