// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, Console, Task } from "../../shared/model.ts";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { COLOR_SCHEME_KEY } from "../colorScheme.ts";
import { Providers } from "../Providers.tsx";
import type { Route } from "../route.ts";
import { Shell } from "../Shell.tsx";
import { WaitingList } from "../standing/WaitingList.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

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

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

const info: Console = { repo: "o/r", has_credential: false, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };

function waiting(n: number): Task {
  return {
    number: n,
    title: `任務${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box: "審查關卡" as Box, state: "waiting", since: `2026-01-01T00:${String(n % 60).padStart(2, "0")}:00Z` },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

// fetch 的樣子：/api/dispatch 讀狀態回「沒在跑」，其餘一律記下來。
function stubFetch(): ReturnType<typeof vi.fn> {
  const f = vi.fn(async (url: string) => {
    if (url === "/api/dispatch") return new Response(JSON.stringify({ running: false, jobs: [], others: [], stderr: "" }));
    return new Response(JSON.stringify({ ok: true }));
  });
  vi.stubGlobal("fetch", f);
  return f;
}

async function render(
  opts: {
    info?: Console | null;
    route?: Route;
    tasks?: Task[];
    poll?: { lastOk: string | null; intervalMs: number; stale: null };
    // 不鎖色彩：切換才寫得進 localStorage。
    free?: boolean;
    children?: React.ReactNode;
  } = {},
): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers {...(opts.free === true ? {} : { forceColorScheme: "light" as const })}>
        <Shell
          info={opts.info === undefined ? info : opts.info}
          route={opts.route ?? { page: "home" }}
          tasks={opts.tasks ?? []}
          {...(opts.poll === undefined ? {} : { poll: opts.poll })}
        >
          {opts.children ?? <p>內容</p>}
        </Shell>
      </Providers>,
    );
  });
  return host;
}

const bar = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>("header.top-bar")!;
const part = (host: HTMLElement, k: string): HTMLElement => bar(host).querySelector<HTMLElement>(`[data-top="${k}"]`)!;
const navLinks = (host: HTMLElement): HTMLAnchorElement[] => [...bar(host).querySelectorAll<HTMLAnchorElement>('nav[aria-label="主導覽"] a')];
const btn = (host: HTMLElement, text: string): HTMLButtonElement[] =>
  [...host.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent === text);

describe("2.1 頂端一條", () => {
  const routes: Route[] = [
    { page: "home" },
    { page: "done" },
    { page: "update-log" },
    { page: "spec", name: "alpha" },
    { page: "task", number: 7, raw: "7", station: null },
    { page: "task", number: 7, raw: "7", station: "review" },
    { page: "task", number: null, raw: "abc", station: null },
  ];

  it("任何路由下 DOM 裡都沒有 aside.shell-side，也沒有任何 aside 屬於外殼", async () => {
    stubFetch();
    for (const route of routes) {
      document.body.innerHTML = "";
      const host = await render({ route });
      expect(host.querySelector("aside.shell-side"), JSON.stringify(route)).toBeNull();
      expect(host.querySelector(".shell-side"), JSON.stringify(route)).toBeNull();
    }
  });

  it("頂端右側的順序：鈴鐺、動作、設定、repo 元件（憑證與更新時間在浮層，平常不畫）；讀取中相同", async () => {
    stubFetch();
    const host = await render();
    const keys = [...bar(host).querySelectorAll<HTMLElement>("[data-top]")].map((e) => e.getAttribute("data-top"));
    expect(keys).toEqual(["title", "nav", "bell", "action", "settings", "repo-slot", "repo"]);
    const right = (h: HTMLElement): (string | null)[] =>
      [...bar(h).querySelectorAll<HTMLElement>(".top-right > [data-top]")].map((e) => e.getAttribute("data-top"));
    expect(right(host)).toEqual(["bell", "action", "settings", "repo-slot"]);
    document.body.innerHTML = "";
    expect(right(await render({ info: null }))).toEqual(["bell", "action", "settings", "repo-slot"]);
    expect(part(host, "repo-slot").contains(part(host, "repo"))).toBe(true);
    expect(part(host, "settings").querySelector('button[aria-label="設定"]')).not.toBeNull();
    expect(bar(host).querySelector(".theme-menu")).toBeNull();
    expect(part(host, "title").textContent).toBe("Fac Console");
    expect(bar(host).textContent).not.toContain("工廠控制台");
    expect(part(host, "repo").textContent).toBe("O/");
    expect(part(host, "repo").getAttribute("aria-label")).toBe("o/r");
    // 跑派工與新任務收進動作按鈕：平常頂端沒有這兩顆按鈕。
    expect(btn(host, "派工")).toHaveLength(0);
    expect(btn(host, "新任務")).toHaveLength(0);
    expect(part(host, "action").querySelector('button[aria-haspopup="menu"]')).not.toBeNull();
  });

  it("主導覽六格：產線、待決定、已完成、更新日誌、前情知識、用量，連到各自的頁", async () => {
    stubFetch();
    const host = await render({ tasks: [waiting(1)] });
    const links = navLinks(host);
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#/", "#/task/1", "#/done", "#/update-log", "#/learn", "#/usage"]);
    expect(links.map((a) => a.querySelector(".nav-label")?.textContent ?? a.textContent)).toEqual(["產線", "待決定", "已完成", "更新日誌", "前情知識", "用量"]);
  });

  it("沒有任務在等：「待決定」連到 #/，而且沒有筆數標", async () => {
    stubFetch();
    const host = await render({ tasks: [] });
    const decide = navLinks(host)[1]!;
    expect(decide.getAttribute("href")).toBe("#/");
    expect(decide.querySelector(".nav-count")).toBeNull();
  });

  it("有任務在等：筆數是 waitingTasks 的筆數；100 筆寫 99+", async () => {
    stubFetch();
    let host = await render({ tasks: [waiting(1), waiting(2), waiting(3)] });
    expect(navLinks(host)[1]!.querySelector(".nav-count")!.textContent).toBe("3");
    document.body.innerHTML = "";
    host = await render({ tasks: Array.from({ length: 100 }, (_, i) => waiting(i + 1)) });
    expect(navLinks(host)[1]!.querySelector(".nav-count")!.textContent).toBe("99+");
  });

  it("主導覽「待決定」的筆數等於右欄「待決定」列出的筆數", async () => {
    stubFetch();
    const tasks = [waiting(1), waiting(2), waiting(3)];
    const host = await render({ tasks, children: <WaitingList tasks={tasks} now={info.now} /> });
    const col = host.querySelector(".waiting-col")!;
    expect(col.querySelector(".heading-title")!.textContent).toBe("待決定任務");
    expect(navLinks(host)[1]!.querySelector(".nav-count")!.textContent).toBe(String(col.querySelectorAll("[data-card]").length));
  });

  it("連到等最久的那一筆", async () => {
    stubFetch();
    const early = { ...waiting(9), place: { box: "審查關卡", state: "waiting", since: "2025-12-01T00:00:00Z" } } as unknown as Task;
    const host = await render({ tasks: [waiting(1), early] });
    expect(navLinks(host)[1]!.getAttribute("href")).toBe("#/task/9");
  });

  it("aria-current：現在那一格有，任務詳細頁沒有任何一格有", async () => {
    stubFetch();
    const cur = (host: HTMLElement): string[] =>
      [...bar(host).querySelectorAll('nav[aria-label="主導覽"] [aria-current="page"]')].map((a) => a.getAttribute("href")!);
    const cases: [Route, string[]][] = [
      [{ page: "home" }, ["#/"]],
      [{ page: "done" }, ["#/done"]],
      [{ page: "update-log" }, ["#/update-log"]],
      [{ page: "spec", name: "a" }, ["#/update-log"]],
      // 正在看的任務在等你決定：「待決定」亮起，它連到等最久那一筆。
      [{ page: "task", number: 1, raw: "1", station: null }, ["#/task/1"]],
      [{ page: "task", number: 2, raw: "2", station: null }, []],
    ];
    for (const [route, want] of cases) {
      document.body.innerHTML = "";
      const host = await render({ route, tasks: [waiting(1)] });
      expect(cur(host), JSON.stringify(route)).toEqual(want);
    }
  });

  it("點主導覽的連結只換 hash，不重新載入也不打 API", async () => {
    const f = stubFetch();
    const host = await render({ tasks: [waiting(1)] });
    f.mockClear();
    const link = navLinks(host)[2]!;
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => {
      link.dispatchEvent(ev);
    });
    // 沒有任何處理器擋住預設動作：瀏覽器照連結換 hash，不重新載入。
    expect(ev.defaultPrevented).toBe(false);
    expect(link.getAttribute("href")).toBe("#/done");
    expect(link.getAttribute("target")).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("沒有憑證：平常頂端沒有憑證文字，只有紅點；點開 repo 元件才看到「GitHub 未登入」", async () => {
    stubFetch();
    let host = await render();
    expect(bar(host).textContent).not.toContain("GitHub 未登入");
    expect(part(host, "repo").querySelector(".repo-chip-dot")).not.toBeNull();
    await act(async () => part(host, "repo").click());
    expect(part(host, "credential").textContent).toBe("GitHub 未登入gh auth login");
    document.body.innerHTML = "";
    host = await render({ info: { ...info, has_credential: true } });
    await act(async () => part(host, "repo").click());
    expect(bar(host).querySelector('[data-top="credential"]')).toBeNull();
    expect(host.textContent).not.toContain("沒有憑證");
  });

  it("repo 選單不放更新時間，任何一頁都一樣", async () => {
    stubFetch();
    for (const route of [{ page: "home" }, { page: "update-log" }, { page: "done" }] as Route[]) {
      document.body.innerHTML = "";
      const host = await render({ route, poll: { lastOk: "2026-01-01T03:20:30Z", intervalMs: POLL_INTERVAL_MS, stale: null } });
      await act(async () => part(host, "repo").click());
      expect(host.querySelector(".repo-popover")!.textContent).not.toContain("更新");
    }
  });

  it("讀取中（沒有 Console）：頂端照樣有，repo 元件是停用的灰圓，點不開浮層", async () => {
    stubFetch();
    const host = await render({ info: null });
    expect(bar(host)).not.toBeNull();
    expect(part(host, "repo").textContent).toBe("");
    expect((part(host, "repo") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => part(host, "repo").click());
    expect(host.querySelector(".repo-popover")).toBeNull();
    expect(navLinks(host)).toHaveLength(6);
  });

  it("窄視窗換行：頂端與主導覽的樣式是 flex-wrap: wrap", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
    for (const sel of ["top-bar", "main-nav"]) {
      const block = new RegExp(`\\.${sel}\\s*\\{[^}]*\\}`).exec(css)?.[0] ?? "";
      expect(block, sel).toContain("flex-wrap: wrap");
    }
    expect(css).not.toContain("shell-side");
  });

  it("寬視窗：主導覽對整條頂端置中（三欄 1fr auto 1fr），窄的時候不套，照原本換行", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
    const media = /@media\s*\(min-width:\s*\d+px\)\s*\{\s*\.top-bar\s*\{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(media).toContain("display: grid");
    expect(media).toContain("grid-template-columns: 1fr auto 1fr");
    expect(css).toMatch(/@media\s*\(min-width:\s*\d+px\)\s*\{[\s\S]*?\.top-bar \.top-right\s*\{[^}]*justify-self:\s*end/);
  });

  it("樣式規則存在：固定一列高度、橘色圓角筆數標、現在這一頁字重加底線、靠右從跑派工開始", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
    const rule = (sel: string): string => new RegExp(`${sel.replace(/[.[\]"=]/g, "\\$&")}\\s*\\{[^}]*\\}`).exec(css)?.[0] ?? "";
    expect(rule(".top-bar")).toMatch(/min-height:\s*64px/);
    expect(rule(".top-bar")).toMatch(/padding:\s*0\.25rem 1\.25rem/);
    expect(rule(".nav-count")).toMatch(/border-radius/);
    expect(rule(".nav-count")).toMatch(/--nav-pill/);
    expect(rule(".main-nav-item.current")).toMatch(/font-weight:\s*700/);
    expect(rule(".main-nav-item.current")).toMatch(/--nav-cur-bg/);
    expect(rule(".top-bar .top-right")).toContain("margin-left: auto");
    expect(rule(".top-bar .top-right")).toContain("flex-wrap: wrap");
    expect(rule('.top-bar [data-top="settings"]')).not.toContain("margin-left");
    expect(css).toMatch(/:root\[data-mantine-color-scheme="dark"\]\s*\{[^}]*--nav-cur-bg/);
    expect(rule(".top-bar .wordmark")).toMatch(/"Space Grotesk",\s*ui-monospace,\s*monospace/);
    expect(rule(".top-bar .round-btn")).toMatch(/width:\s*36px/);
    expect(rule(".bell-button")).not.toMatch(/width:/);
    expect(css).toMatch(/--nav-pill:/);
    expect(css).toMatch(/--nav-cur-fg:/);
  });
});

describe("2.2 亮暗切換", () => {
  it("設定是一顆 icon 按鈕，在動作後面、repo 元件前面，展開後三個值", async () => {
    stubFetch();
    const host = await render();
    const controls = [...bar(host).querySelectorAll<HTMLElement>("a, button, input")];
    const last = controls.find((c) => c.getAttribute("aria-label") === "設定")!;
    const i = controls.indexOf(last);
    expect(controls[i - 1]!.closest("[data-top='action']")).not.toBeNull();
    expect(controls[i + 1]!.closest("[data-top='repo-slot']")).not.toBeNull();
    expect(last.closest("[data-top='settings']")).not.toBeNull();
    expect(part(host, "settings").querySelector("input, select")).toBeNull();
    await act(async () => last.click());
    const radios = [...part(host, "settings").querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(radios.map((r) => r.getAttribute("aria-label"))).toEqual(["亮", "暗", "跟著系統"]);
  });

  it("選「暗」：localStorage 的色彩鍵改了，fetch 一次都沒被呼叫", async () => {
    const f = stubFetch();
    const host = await render({ free: true });
    await act(async () => {});
    f.mockClear();
    expect(window.localStorage.getItem(COLOR_SCHEME_KEY)).toBeNull();
    await act(async () => part(host, "settings").querySelector<HTMLElement>('button[aria-label="設定"]')!.click());
    // 打開設定會讀一次「工廠」那一列的 /api/settings；選色彩本身不送任何東西。
    f.mockClear();
    await act(async () => part(host, "settings").querySelector<HTMLElement>('[aria-label="暗"]')!.click());
    expect(window.localStorage.getItem(COLOR_SCHEME_KEY)).toBe("dark");
    expect(f).not.toHaveBeenCalled();
  });
});

describe("鈴鐺（bell-notifications）", () => {
  it("沒給 feed 也畫鈴鐺，在設定之前；沒有紅點", async () => {
    stubFetch();
    const host = await render();
    expect(part(host, "bell").compareDocumentPosition(part(host, "settings")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(part(host, "bell").querySelector('button[aria-label="通知"]')).not.toBeNull();
    expect(part(host, "bell").querySelector(".bell-dot")).toBeNull();
  });

  it("讀取中的頁面（沒有 Console）也有鈴鐺", async () => {
    stubFetch();
    const host = await render({ info: null });
    expect(part(host, "bell").querySelector('button[aria-label="通知"]')).not.toBeNull();
  });
});

describe("overlay-float 1：頂端面板浮起來", () => {
  async function css(): Promise<string> {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    return readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
  }
  const ruleOf = (text: string, sel: string): string =>
    new RegExp(`(?:^|\\n)${sel.replace(/[.[\]"=]/g, "\\$&")}\\s*\\{[^}]*\\}`).exec(text)?.[0] ?? "";
  const z = (block: string): number => Number(/z-index:\s*(\d+)/.exec(block)?.[1] ?? Number.NaN);

  it(".top-wrap 只有 header 一個子元素，頂端下面不再展開面板", async () => {
    stubFetch();
    const host = await render();
    await act(async () => {
      part(host, "action").querySelector<HTMLElement>('button[aria-haspopup="menu"]')!.click();
    });
    await act(async () => {
      document.querySelector<HTMLElement>('[role="menuitem"]:last-child')!.click();
    });
    const wrap = host.querySelector<HTMLElement>(".top-wrap")!;
    expect(wrap).not.toBeNull();
    expect(wrap.children).toHaveLength(1);
    expect(wrap.children[0]!.tagName).toBe("HEADER");
    expect(wrap.children[0]!.classList.contains("top-bar")).toBe(true);
    expect(host.querySelector(".top-panel")).toBeNull();
  });

  it("styles.css：沒有 .top-panel；.top-wrap 是 relative 且沒有 z-index", async () => {
    const text = await css();
    expect(text).not.toContain(".top-panel");
    const wrap = ruleOf(text, ".top-wrap");
    expect(wrap).toMatch(/position:\s*relative/);
    expect(wrap).not.toContain("z-index");
  });

  it("src/web/nav/Panel.tsx 不存在", async () => {
    const { existsSync } = await import("node:fs");
    const { join } = await import("node:path");
    expect(existsSync(join(import.meta.dirname, "Panel.tsx"))).toBe(false);
  });

  it("已經浮著的下拉不動：.repo-popover 100、.theme-menu-list 300，都是 absolute", async () => {
    const text = await css();
    const pop = ruleOf(text, ".repo-popover");
    const menu = ruleOf(text, ".theme-menu-list");
    expect(pop).toMatch(/position:\s*absolute/);
    expect(menu).toMatch(/position:\s*absolute/);
    expect(z(pop)).toBe(100);
    expect(z(menu)).toBe(300);
    // .gate-tip 若已有 z-index（第 2 塊），也要比兩個下拉低。
    const tipZ = z(ruleOf(text, ".gate-tip"));
    if (!Number.isNaN(tipZ)) {
      expect(z(pop)).toBeGreaterThan(tipZ);
      expect(z(menu)).toBeGreaterThan(tipZ);
    }
  });
});

describe("2.3 動作選單：新任務與派工結果（置中視窗，細節在 ActionMenu.test.tsx）", () => {
  const actionBtn = (host: HTMLElement): HTMLButtonElement =>
    part(host, "action").querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
  const menuItem = (text: string): HTMLElement =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) => i.textContent === text)!;

  it("動作按鈕在整個畫面只出現一次，在頂端那一條；選單兩項依序跑派工、新任務", async () => {
    stubFetch();
    const host = await render({ route: { page: "home" } });
    expect(host.querySelectorAll(".action-button")).toHaveLength(1);
    expect(bar(host).contains(actionBtn(host))).toBe(true);
    await act(async () => actionBtn(host).click());
    expect([...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent)).toEqual(["跑派工", "新任務"]);
    expect(host.querySelector("main [aria-label='新任務']")).toBeNull();
    expect(host.querySelector("main [aria-label='派工']")).toBeNull();
  });

  it("按「新任務」：置中視窗出現，表單不在頂端裡面也不在頂端下面", async () => {
    stubFetch();
    const host = await render();
    expect(document.querySelector(".new-task")).toBeNull();
    await act(async () => actionBtn(host).click());
    await act(async () => menuItem("新任務").click());
    const form = document.querySelector<HTMLElement>(".new-task")!;
    expect(form).not.toBeNull();
    expect(form.closest('[role="dialog"]')).not.toBeNull();
    expect(bar(host).contains(form)).toBe(false);
    expect(host.querySelector(".top-wrap")!.contains(form)).toBe(false);
  });

  it("送出表單的請求內容與改版前相同：POST /api/tasks，{title, body}", async () => {
    const f = stubFetch();
    const host = await render();
    await act(async () => actionBtn(host).click());
    await act(async () => menuItem("新任務").click());
    const title = document.querySelector<HTMLInputElement>(".new-task input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(title, "新標題");
      title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    f.mockClear();
    await act(async () => {
      document.querySelector<HTMLFormElement>(".new-task form")!.requestSubmit();
    });
    const call = f.mock.calls.find((c) => c[0] === "/api/tasks")!;
    expect(call).toBeDefined();
    const init = call[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ title: "新標題", body: "" });
  });

  it("按「跑派工」：POST /api/dispatch/run，body 是 {}，結果出現在視窗", async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/dispatch/run") return new Response(JSON.stringify({ ok: true }));
      if (url === "/api/dispatch" && init === undefined)
        return new Response(JSON.stringify({ running: false, jobs: [{ issue: 5, label: "fac-ready", skill: "fac-implement" }], others: [], stderr: "" }));
      return new Response("nope", { status: 500 });
    });
    vi.stubGlobal("fetch", f);
    const host = await render();
    await act(async () => {});
    f.mockClear();
    await act(async () => actionBtn(host).click());
    await act(async () => menuItem("跑派工").click());
    const call = f.mock.calls.find((c) => c[0] === "/api/dispatch/run")!;
    expect(call).toBeDefined();
    expect((call[1] as RequestInit).method).toBe("POST");
    expect(JSON.parse((call[1] as RequestInit).body as string)).toEqual({});
    const win = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(win.textContent!.replace(/\s+/g, " ")).toContain("#5 fac-ready fac-implement");
    expect(win.querySelector("svg.tabler-icon-arrow-right")).not.toBeNull();
    expect(bar(host).contains(win)).toBe(false);
  });
});

describe("--top-bar-h（overlay-float 2.2）", () => {
  type Cb = (e: { target: Element }[]) => void;
  let cbs: Cb[] = [];
  let disconnect = vi.fn();
  function stubRO(): void {
    cbs = [];
    disconnect = vi.fn();
    const d = disconnect;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: Cb) {
          cbs.push(cb);
        }
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {
          d();
        }
      },
    );
  }
  const h = (): string => document.documentElement.style.getPropertyValue("--top-bar-h");

  it("高度 80 之後是 80px，變 120 之後是 120px；卸載時 disconnect", async () => {
    stubFetch();
    stubRO();
    const host = await render();
    const header = host.querySelector<HTMLElement>("header.top-bar")!;
    const set = (n: number): void => {
      Object.defineProperty(header, "offsetHeight", { configurable: true, value: n });
      for (const cb of cbs) cb([{ target: header }]);
    };
    await act(async () => set(80));
    expect(h()).toBe("80px");
    await act(async () => set(120));
    expect(h()).toBe("120px");
    expect(disconnect).not.toHaveBeenCalled();
    cleanupTestRoots();
    expect(disconnect).toHaveBeenCalled();
  });

  it("沒有 ResizeObserver 不丟錯", async () => {
    stubFetch();
    vi.stubGlobal("ResizeObserver", undefined);
    const host = await render();
    expect(host.querySelector("header.top-bar")).not.toBeNull();
  });
});
