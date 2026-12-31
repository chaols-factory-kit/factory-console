// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { Providers } from "../Providers.tsx";
import { useDrawerLinks } from "./drawerLink.ts";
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
const newTab = (): HTMLAnchorElement => document.querySelector<HTMLAnchorElement>('[role="dialog"] a[aria-label="在新分頁開啟"]')!;
// 標頭由左到右的每一格：按鈕與連結認名稱，其他認字。
const headCells = (): string[] => [...dialog()!.firstElementChild!.children].map((e) => e.getAttribute("aria-label") ?? (e.textContent ?? "").trim());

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

  it("標頭由左到右：上一筆、編號、標題、新分頁圖示、關閉；沒有「開整頁」", async () => {
    const host = await mount();
    await click(link(host, 2));
    expect(headCells()).toEqual(["上一筆", "#2", "任務2", "在新分頁開啟", "關閉"]);
    expect(btn("上一筆").disabled).toBe(true);
    expect(dialog()?.textContent).not.toContain("開整頁");
  });

  it("新分頁圖示是開新分頁的連結，只有圖示", async () => {
    const host = await mount();
    await click(link(host, 2));
    const a = newTab();
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener");
    expect(a.getAttribute("title")).toBe("在新分頁開啟");
    expect(a.textContent).toBe("");
    expect(a.querySelector("svg")).not.toBeNull();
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

  it("抽屜標題是一般粗細", () => {
    const css = readFileSync(resolve(__dirname, "TaskLinkDrawer.module.css"), "utf8");
    const rule = /\.title\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/font-weight:\s*400/);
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

  it("新分頁圖示連到 #/task/N；按了原本那一頁的網址不變，抽屜還開著", async () => {
    const host = await mount();
    await click(link(host, 2));
    const before = window.location.hash;
    expect(newTab().getAttribute("href")).toBe("#/task/2");
    await click(newTab());
    expect(window.location.hash).toBe(before);
    expect(dialog()?.getAttribute("aria-label")).toBe("任務 #2");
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

  it("新分頁圖示連到手機版整頁；按了不動歷史，抽屜還開著", async () => {
    const host = await mount();
    const back = vi.spyOn(window.history, "back");
    const before = window.location.hash;
    await click(link(host, 2));
    expect(newTab().getAttribute("href")).toBe("#/m/task/2");
    await click(newTab());
    await settle();
    expect(window.location.hash).toBe(before);
    expect(dialog()?.getAttribute("aria-label")).toBe("任務 #2");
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

describe("更新日誌那一種", () => {
  const SHIPPED = "2026-12-15T12:00:00";
  const entry = (issue: number, over: Partial<UpdateLogItem> = {}): UpdateLogItem => ({
    issue,
    title: `更新${issue}`,
    summary: `說明${issue}`,
    kind: "feature",
    tier: null,
    severity: null,
    shipped_at: SHIPPED,
    spec: null,
    minor: false,
    missing: false,
    evidence: [],
    ...over,
  });

  function stubLog(items: UpdateLogItem[] | Response): void {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        fetchCalls.push(String(url));
        if (String(url) !== "/api/update-log") return new Response("{}", { status: 404 });
        return items instanceof Response ? items : new Response(JSON.stringify({ items }), { status: 200 });
      }),
    );
  }

  function Opener({ issue }: { issue: number }): ReactNode {
    const links = useDrawerLinks();
    return (
      <>
        <a href={`#/update-log/${issue}?q=a`} data-open={issue} onClick={links.log(issue, { href: `#/update-log/${issue}?q=a`, title: `頂端${issue}` })}>
          開內頁
        </a>
        <a href={`#/task/${issue}`} data-task={issue} onClick={links.task(issue)}>
          開任務
        </a>
      </>
    );
  }

  async function mountLog(issue = 2): Promise<HTMLElement> {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <TaskDrawerProvider repo={REPO}>
            <Opener issue={issue} />
            <TaskLinkDrawer tasks={TASKS} relations={{ phase: "loading" }} now={NOW} repo={REPO} pollAt={null} seedQuery="" settled />
          </TaskDrawerProvider>
        </Providers>,
      );
    });
    return host;
  }

  const open = async (host: HTMLElement, issue = 2): Promise<void> => {
    await click(host.querySelector(`[data-open="${issue}"]`)!);
    await act(async () => {});
  };
  const esc = (): Promise<void> => act(async () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

  it("一般左鍵點連結開抽屜、網址不變；按修飾鍵不攔", async () => {
    stubLog([entry(2)]);
    window.location.hash = "#/update-log";
    const host = await mountLog();
    const a = host.querySelector<HTMLAnchorElement>('[data-open="2"]')!;
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { button: 1 }]) {
      const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
      await act(async () => void a.dispatchEvent(ev));
      expect(ev.defaultPrevented).toBe(false);
      expect(dialog()).toBeNull();
    }
    window.location.hash = "#/update-log";
    await open(host);
    expect(dialog()).not.toBeNull();
    expect(window.location.hash).toBe("#/update-log");
  });

  it("頂端寫「更新日誌」、編號與傳進來的標題；內容沒有「← 更新日誌」", async () => {
    stubLog([entry(2)]);
    const host = await mountLog();
    await open(host);
    expect(dialog()?.getAttribute("aria-label")).toBe("更新日誌 #2");
    const head = dialog()!.firstElementChild!;
    expect(head.textContent).toContain("更新日誌");
    expect(head.textContent).toContain("#2");
    expect(head.textContent).toContain("頂端2");
    expect(btn("上一筆").disabled).toBe(true);
    expect(headCells()).toEqual(["上一筆", "更新日誌", "#2", "頂端2", "在新分頁開啟", "關閉"]);
    const page = dialog()!.querySelector(".update-log-detail")!;
    expect(page.querySelector("h1")!.textContent).toBe("更新2");
    expect(page.textContent).toContain("說明2");
    expect(page.textContent).toContain("任務 #2");
    expect(page.textContent).toContain("功能");
    expect(page.textContent).toContain("12 月 15 日");
    expect(page.querySelector(".ul-back, .m-back")).toBeNull();
    expect(page.textContent).not.toContain("← 更新日誌");
    expect(page.classList.contains("ul-m")).toBe(true);
  });

  it("新分頁圖示連到傳進去的那一個網址；按了原本那一頁不動、抽屜還開著", async () => {
    stubLog([entry(2)]);
    window.location.hash = "#/update-log";
    const host = await mountLog();
    await open(host);
    expect(newTab().getAttribute("href")).toBe("#/update-log/2?q=a");
    await click(newTab());
    expect(window.location.hash).toBe("#/update-log");
    expect(dialog()?.getAttribute("aria-label")).toBe("更新日誌 #2");
  });

  it("清單裡沒有這一則寫「找不到 #N」", async () => {
    stubLog([entry(3)]);
    const host = await mountLog();
    await open(host);
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe("找不到 #2");
  });

  it("整份讀失敗寫「讀不到：<原因>」", async () => {
    stubLog(new Response("壞了", { status: 502 }));
    const host = await mountLog();
    await open(host);
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain("讀不到：HTTP 502：壞了");
  });

  it("沒規格的那一則按「看任務」換成任務，「上一筆」回得到內頁", async () => {
    stubLog([entry(2)]);
    const host = await mountLog();
    await open(host);
    const go = [...dialog()!.querySelectorAll("a")].find((a) => a.textContent === "看任務 #2")!;
    expect(go.getAttribute("href")).toBe("#/task/2");
    const before = window.location.hash;
    await click(go);
    expect(dialog()?.getAttribute("aria-label")).toBe("任務 #2");
    expect(window.location.hash).toBe(before);
    expect(dialog()?.querySelector(".update-log-detail")).toBeNull();
    await click(btn("上一筆"));
    expect(dialog()?.getAttribute("aria-label")).toBe("更新日誌 #2");
  });

  it("內容換一格時捲回最上面：同一個編號換種類也算", async () => {
    stubLog([entry(2)]);
    const host = await mountLog();
    await open(host);
    const body = dialog()!.querySelector<HTMLElement>("[data-drawer-scroll]")!;
    body.scrollTop = 120;
    await click(host.querySelector('[data-task="2"]')!);
    expect(body.scrollTop).toBe(0);
    body.scrollTop = 80;
    await click(btn("上一筆"));
    expect(body.scrollTop).toBe(0);
  });

  it("畫面上有看圖的視窗時按 Esc 抽屜還在，拿掉再按就關", async () => {
    stubLog([entry(2)]);
    const host = await mountLog();
    await open(host);
    const box = document.createElement("div");
    box.className = "ul-lb";
    document.body.append(box);
    // 看圖的視窗在 document 的 capture 階段就把自己拿掉。
    const closeBox = (): void => box.remove();
    document.addEventListener("keydown", closeBox, true);
    await esc();
    expect(box.isConnected).toBe(false);
    expect(dialog()).not.toBeNull();
    document.removeEventListener("keydown", closeBox, true);
    await esc();
    expect(dialog()).toBeNull();
  });

  it("沒有抽屜時連結什麼都不做", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <Opener issue={2} />
        </Providers>,
      );
    });
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    await act(async () => void host.querySelector('[data-open="2"]')!.dispatchEvent(ev));
    expect(ev.defaultPrevented).toBe(false);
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
