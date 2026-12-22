// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { ReadyRegistry } from "../ready/ReadyRegistry.tsx";
import { TaskRoute } from "../task/TaskRoute.tsx";
import { Text } from "../Text.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TaskDrawerProvider } from "./TaskDrawerContext.tsx";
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

beforeEach(() => {
  fetchCalls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      fetchCalls.push(String(url));
      return new Response("{}", { status: 404 });
    }),
  );
});

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  window.location.hash = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const REPO = "acme/factory";
const NOW = "2026-01-01T12:00:00Z";
const LONG = "很長的標題".repeat(40);
const task = (n: number, title = `任務${n}`): Task =>
  ({
    number: n,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], stations: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: null },
    pulls: [],
    severity: { level: "normal", labels: [], conflict: false },
  }) as unknown as Task;
const TASKS = [task(1), task(2), task(3, LONG)];

function Harness({ links }: { links: string }): ReactNode {
  return (
    <Providers>
      <TaskDrawerProvider repo={REPO}>
        <main>
          <input aria-label="草稿" />
          <Text taskLinks>{links}</Text>
        </main>
        <TaskLinkDrawer tasks={TASKS} relations={{ phase: "loading" }} now={NOW} repo={REPO} pollAt={null} seedQuery="" settled />
      </TaskDrawerProvider>
    </Providers>
  );
}

async function mount(links = "看 #2 和 #3 和 [別處](https://github.com/other/repo/issues/9)"): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Harness links={links} />);
  });
  return host;
}

const dialog = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"]');
const link = (host: HTMLElement, n: number): HTMLAnchorElement => host.querySelector<HTMLAnchorElement>(`a[href="#/task/${n}"]`)!;
const click = (el: Element, init: MouseEventInit = {}): Promise<void> =>
  act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }));
  });
const btn = (label: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => (b.textContent ?? "").trim() === label || b.getAttribute("aria-label") === label)!;

describe("連結接線", () => {
  it("#2 點了開抽屜，沒有換網址", async () => {
    const host = await mount();
    expect(dialog()).toBeNull();
    const before = window.location.hash;
    await click(link(host, 2));
    expect(dialog()?.getAttribute("aria-label")).toBe("任務 #2");
    expect(window.location.hash).toBe(before);
  });

  it("同 repo 的完整網址點了開抽屜", async () => {
    const host = await mount("[完整](https://github.com/acme/factory/issues/2)");
    await click(host.querySelector("a")!);
    expect(dialog()?.getAttribute("aria-label")).toBe("任務 #2");
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])("按修飾鍵 %o 不攔截", async (init) => {
    const host = await mount();
    await click(link(host, 2), init);
    expect(dialog()).toBeNull();
  });

  it("別的 repo 的連結仍是 target=_blank，不開抽屜", async () => {
    const host = await mount();
    const a = host.querySelector<HTMLAnchorElement>('a[href="https://github.com/other/repo/issues/9"]')!;
    expect(a.getAttribute("target")).toBe("_blank");
    await click(a);
    expect(dialog()).toBeNull();
  });

  it("同 repo 的完整網址是新分頁開（按修飾鍵時才有意義）", async () => {
    const host = await mount("[完整](https://github.com/acme/factory/issues/2)");
    expect(host.querySelector("a")!.getAttribute("target")).toBe("_blank");
  });

  it("沒開 taskLinks 的 Text 完全不攔截", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <TaskDrawerProvider repo={REPO}>
            <Text>{"[看](#/task/2) [完整](https://github.com/acme/factory/issues/2)"}</Text>
            <TaskLinkDrawer tasks={TASKS} relations={{ phase: "loading" }} now={NOW} repo={REPO} pollAt={null} seedQuery="" settled />
          </TaskDrawerProvider>
        </Providers>,
      );
    });
    for (const a of host.querySelectorAll("a")) await click(a);
    expect(dialog()).toBeNull();
  });

  it("沒有 Provider 時與現在一樣：連結沒有攔截", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <Text taskLinks>{"看 #2"}</Text>
        </Providers>,
      );
    });
    const a = link(host, 2);
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    await act(async () => void a.dispatchEvent(ev));
    expect(ev.defaultPrevented).toBe(false);
  });
});

describe("抽屜外殼", () => {
  it("stack 空時整個不在 DOM 裡", async () => {
    await mount();
    expect(document.querySelector("aside")).toBeNull();
  });

  it("標頭五樣都在：上一筆、編號、標題、開整頁、關閉", async () => {
    const host = await mount();
    await click(link(host, 2));
    expect(btn("上一筆")).toBeDefined();
    expect(dialog()?.textContent).toContain("#2");
    expect(dialog()?.textContent).toContain("任務2");
    expect(btn("開整頁")).toBeDefined();
    expect(btn("關閉")).toBeDefined();
    expect(btn("上一筆").disabled).toBe(true);
  });

  it("任務內容在自己的定位層裡：裡面 fixed 的資訊鈕與右欄不會蓋住標頭的關閉鈕", async () => {
    const host = await mount();
    await click(link(host, 2));
    const anchor = document.querySelector<HTMLElement>('[role="dialog"] [data-part="drawer-anchor"]');
    expect(anchor).not.toBeNull();
    expect(anchor?.querySelector("article")).not.toBeNull();
    expect(anchor?.contains(btn("關閉"))).toBe(false);
    const css = readFileSync(resolve(__dirname, "TaskLinkDrawer.module.css"), "utf8");
    const rule = /\.anchor\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/contain:\s*layout|transform:\s*translateZ\(0\)/);
  });

  it("極長標題：title 是全文、關閉鈕仍在", async () => {
    const host = await mount();
    await click(link(host, 3));
    const t = [...document.querySelectorAll<HTMLElement>('[role="dialog"] span')].find((s) => s.getAttribute("title") === LONG);
    expect(t).toBeDefined();
    expect(btn("關閉")).toBeDefined();
  });

  it("在抽屜裡開第二筆後上一筆可按，按了回第一筆", async () => {
    const host = await mount();
    await click(link(host, 2));
    await click(link(host, 3));
    expect(dialog()?.getAttribute("aria-label")).toBe("任務 #3");
    expect(btn("上一筆").disabled).toBe(false);
    await click(btn("上一筆"));
    expect(dialog()?.getAttribute("aria-label")).toBe("任務 #2");
    expect(btn("上一筆").disabled).toBe(true);
  });

  it("關閉鈕與 Esc 關掉抽屜，焦點回到剛才點的連結", async () => {
    const host = await mount();
    await click(link(host, 2));
    await click(btn("關閉"));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(link(host, 2));
    await click(link(host, 2));
    expect(dialog()).not.toBeNull();
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(dialog()).toBeNull();
  });

  it("開整頁：網址換成 #/task/N，抽屜關掉", async () => {
    const host = await mount();
    await click(link(host, 2));
    await click(btn("開整頁"));
    expect(window.location.hash).toBe("#/task/2");
    expect(dialog()).toBeNull();
  });

  it("底下那一頁輸入框的字，開關抽屜之後還在", async () => {
    const host = await mount();
    const input = host.querySelector<HTMLInputElement>("input")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, "寫到一半");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(link(host, 2));
    await click(btn("關閉"));
    expect(host.querySelector<HTMLInputElement>("input")).toBe(input);
    expect(input.value).toBe("寫到一半");
  });
});

describe("手機版", () => {
  let realMatchMedia = window.matchMedia;
  const settle = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
  beforeEach(() => {
    realMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
  });
  afterEach(async () => {
    cleanupTestRoots();
    await settle();
    window.matchMedia = realMatchMedia;
    window.history.replaceState(null, "");
    vi.restoreAllMocks();
  });
  // 往回能退幾步 = push 次數 − 已經退掉的次數。
  function track(): { steps: () => number } {
    let pushes = 0;
    const push = window.history.pushState.bind(window.history);
    vi.spyOn(window.history, "pushState").mockImplementation((s, t, u) => {
      pushes += 1;
      push(s, t, u);
    });
    let backs = 0;
    window.addEventListener("popstate", () => (backs += 1));
    return { steps: () => pushes - backs };
  }

  it("手機寬度：抽屜寬度是整個畫面", async () => {
    const host = await mount();
    await click(link(host, 2));
    expect(dialog()?.className).toMatch(/mobile/);
    const css = readFileSync(resolve(__dirname, "TaskLinkDrawer.module.css"), "utf8");
    const rule = /\.mobile\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/width:\s*100vw/);
  });

  it("按返回只關抽屜，網址不變", async () => {
    const host = await mount();
    const before = window.location.hash;
    await click(link(host, 2));
    expect(window.history.state).toMatchObject({ overlay: 1 });
    window.history.back();
    await settle();
    expect(dialog()).toBeNull();
    expect(window.location.hash).toBe(before);
  });

  it("連點三筆再按一次返回，整個關掉", async () => {
    const host = await mount("#1 #2 #3");
    await click(link(host, 1));
    await click(link(host, 2));
    await click(link(host, 3));
    expect(dialog()?.getAttribute("aria-label")).toBe("任務 #3");
    window.history.back();
    await settle();
    expect(dialog()).toBeNull();
  });

  it("用關閉鈕關掉後，歷史筆數與開之前相同", async () => {
    const host = await mount("#1 #2 #3");
    const t = track();
    await click(link(host, 1));
    await click(link(host, 2));
    await click(btn("關閉"));
    await settle();
    expect(dialog()).toBeNull();
    expect(t.steps()).toBe(0);
  });

  it("開整頁之後不多退一步", async () => {
    const host = await mount();
    const back = vi.spyOn(window.history, "back");
    await click(link(host, 2));
    await click(btn("開整頁"));
    await settle();
    expect(window.location.hash).toBe("#/m/task/2");
    expect(dialog()).toBeNull();
    expect(back).not.toHaveBeenCalled();
  });
});

describe("電腦寬度不接返回鍵", () => {
  it("開抽屜不多記歷史", async () => {
    const host = await mount();
    await click(link(host, 2));
    expect(window.history.state ?? {}).not.toHaveProperty("overlay");
  });
});

// 請求預算：上限寫死。抽屜開著什麼都不點，不新增請求；開一筆不比直接開那一筆整頁多。
// 這個數字是量過的：開一筆是 4 次請求（任務頁自己現在就會讀的，含右欄的歷史一次）。
const MAX_OPEN = 4;

describe("請求預算", () => {
  it("開一筆之後走 10 秒，新增請求是 0；關掉後再走 10 秒也是 0", async () => {
    vi.useFakeTimers();
    const host = await mount();
    await click(link(host, 2));
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    const opened = fetchCalls.length;
    expect(opened).toBeLessThanOrEqual(MAX_OPEN);
    await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
    expect(fetchCalls.length).toBe(opened);
    await click(btn("關閉"));
    const closed = fetchCalls.length;
    await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
    expect(fetchCalls.length).toBe(closed);
  });

  it("開一筆的請求數不超過直接開那一筆整頁的請求數", async () => {
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <ReadyRegistry routeKey="task:2">
            <TaskRoute number={2} raw="2" station={null} tasks={TASKS} now={NOW} relations={{ phase: "loading" }} repo={REPO} loading={false} pollAt={null} seedQuery="" settled />
          </ReadyRegistry>
        </Providers>,
      );
    });
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    const page = fetchCalls.length;
    document.body.innerHTML = "";
    cleanupTestRoots();
    fetchCalls = [];
    const host2 = await mount();
    await click(link(host2, 2));
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(fetchCalls.length).toBeLessThanOrEqual(page);
  });
});
