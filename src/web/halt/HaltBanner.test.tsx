// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DispatchHalt } from "../../shared/dispatch-halt.ts";
import type { Box, Console, LoadEvent, PollResponse, Quota, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

// 整個 App 接起來看暫停提示：放在哪、跟額度橫幅怎麼合、恢復後消不消失。

// 手機寬度：只認 max-width，寬度取自 width。
let width = 1280;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  window.matchMedia = ((query: string) => {
    const m = /^\(max-width:\s*([\d.]+)px\)$/.exec(query);
    return {
      get matches() {
        return m ? width <= Number(m[1]) : false;
      },
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  }) as typeof window.matchMedia;
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (n: number, box: Box): Task =>
  ({
    number: n,
    title: `任務${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], unknown_labels: [] },
    label_events: [],
    place: { box, state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

const paused = (code: string): DispatchHalt => ({ kind: "halted", code, reason: "派工寫的那一句", since: "2026-01-01T02:57:00Z", running: [9702] });
const low: Quota = { state: "low", remaining: 120, reset_at: "2026-01-01T04:00:00Z" };
const out: Quota = { state: "out", remaining: 0, reset_at: "2026-01-01T04:00:00Z" };

let halt: DispatchHalt | null = null;
let quota: Quota | null = null;
let tasks: Task[] = [];
// 不是 null 的話，/api/dispatch-halt 等它放行。
let haltGate: Promise<void> | null = null;

const json = (body: unknown): Response => new Response(JSON.stringify(body));

beforeEach(() => {
  width = 1280;
  halt = paused("code-changed");
  quota = null;
  tasks = [task(7, "審查關卡")];
  haltGate = null;
  window.sessionStorage.clear();
  window.location.hash = "";
  window.history.replaceState(null, "", "/?seed-poll-ms=10000");
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("?")[0]!;
    if (path === "/api/load") {
      const events: LoadEvent[] = [
        { type: "ready", info, tasks },
        { type: "done", key: "specs", total: null },
        { type: "done", key: "traces", total: null },
        { type: "relations", body: { status: "ok", relations: {} } },
      ];
      return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    }
    if (path === "/api/poll") return json({ now: info.now, tasks, gaps: [] } satisfies PollResponse);
    if (path === "/api/quota") return json({ quota });
    if (path === "/api/dispatch-halt") {
      if (haltGate !== null) await haltGate;
      return json({ now: info.now, halt });
    }
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

const wait = (ms: number): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

async function mount(hash = ""): Promise<HTMLElement> {
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await wait(30);
  return host;
}

const banners = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-halt]")];
const banner = (host: HTMLElement): HTMLElement | null => banners(host)[0] ?? null;
const ready = (host: HTMLElement): string | null => host.querySelector("main")?.getAttribute("data-ready") ?? null;

describe("首頁的暫停提示", () => {
  it("是首頁第一個區塊：標題、原因、停了多久，編號連到任務頁", async () => {
    const host = await mount();
    const el = banner(host)!;
    expect(host.querySelector(".home-page")!.firstElementChild).toBe(el);
    expect(el.getAttribute("role")).toBe("status");
    expect(el.dataset.tone).toBe("auto");
    expect([...el.children].map((c) => c.textContent)).toEqual(["派工暫停中", "派工程式換了新版，等 #9702 做完就換過去。會自己恢復。", "已 23 分鐘"]);
    expect(el.querySelector("a")!.getAttribute("href")).toBe("#/task/9702");
  });

  it("要廠主處理的那幾種是另一個顏色", async () => {
    halt = paused("docker-down");
    const host = await mount();
    expect(banner(host)!.dataset.tone).toBe("act");
  });

  it("沒有回報：不知道派工的狀態，右邊是最後一次紀錄", async () => {
    halt = { kind: "silent", last_at: "2026-01-01T03:00:00Z" };
    const host = await mount();
    const el = banner(host)!;
    expect(el.dataset.halt).toBe("silent");
    expect(el.textContent).toContain("不知道派工的狀態");
    expect(el.textContent).toContain("最後一次紀錄");
  });

  it("沒有暫停就沒有提示", async () => {
    halt = null;
    const host = await mount();
    expect(host.querySelector(".home-page")).not.toBeNull();
    expect(banner(host)).toBeNull();
  });

  it("原因是額度而且手上有 Quota：只有一條，沒有額度橫幅", async () => {
    halt = paused("github-quota");
    quota = low;
    const host = await mount();
    expect(banners(host)).toHaveLength(1);
    expect(host.querySelector("[data-quota]")).toBeNull();
    expect(banner(host)!.textContent).toContain("GitHub 額度低於派工的門檻。剩 120 次，");
    expect(banner(host)!.dataset.tone).toBe("auto");
  });

  it("額度用完也只有一條", async () => {
    halt = paused("github-quota");
    quota = out;
    const host = await mount();
    expect(banners(host)).toHaveLength(1);
    expect(host.querySelector("[data-quota]")).toBeNull();
    expect(banner(host)!.textContent).toContain("GitHub 額度用完，畫面停在 ");
  });

  it("原因不是額度：額度橫幅照舊", async () => {
    halt = paused("usage-limit");
    quota = low;
    const host = await mount();
    expect(banners(host)).toHaveLength(1);
    expect(host.querySelector('[data-quota="low"]')).not.toBeNull();
    expect(banner(host)!.textContent).toContain("撞到用量上限");
  });

  it("恢復：回應變 null，不重掛首頁提示就消失", async () => {
    const host = await mount();
    const home = host.querySelector(".home-page");
    expect(banner(host)).not.toBeNull();
    halt = null;
    await wait(10_000);
    expect(banner(host)).toBeNull();
    expect(host.querySelector(".home-page")).toBe(home);
  });

  it("第一次讀取還沒回來：首頁沒有 data-ready", async () => {
    let release = (): void => {};
    haltGate = new Promise<void>((r) => {
      release = r;
    });
    const host = await mount();
    await wait(1000);
    expect(ready(host)).toBeNull();
    release();
    await wait(30);
    expect(ready(host)).toBe("true");
  });
});

describe("手機產線頁的暫停提示", () => {
  beforeEach(() => {
    width = 390;
  });

  it("在最上面，編號連到手機任務頁", async () => {
    const host = await mount("#/m/line");
    expect(banners(host)).toHaveLength(1);
    const el = banner(host)!;
    expect(host.querySelector(".m-banners")!.firstElementChild).toBe(el);
    expect(el.querySelector("a")!.getAttribute("href")).toBe("#/m/task/9702");
  });

  it("沒有任何任務時也畫", async () => {
    tasks = [];
    const host = await mount("#/m/line");
    expect(host.textContent).toContain("沒有任務");
    expect(banners(host)).toHaveLength(1);
  });

  it("合併額度橫幅", async () => {
    halt = paused("github-quota");
    quota = low;
    const host = await mount("#/m/line");
    expect(banners(host)).toHaveLength(1);
    // 只看產線頁這一組橫幅：隔壁窗格（待決定頁）的額度橫幅照舊在。
    const group = banner(host)!.closest(".m-banners")!;
    expect(group.querySelector("[data-quota]")).toBeNull();
    expect(banner(host)!.textContent).toContain("剩 120 次");
  });

  it("恢復後消失", async () => {
    const host = await mount("#/m/line");
    expect(banner(host)).not.toBeNull();
    halt = null;
    await wait(10_000);
    expect(banner(host)).toBeNull();
  });

  it("其他手機頁不畫", async () => {
    const host = await mount("#/m/answer/7");
    expect(host.querySelector(".m-banners")).not.toBeNull();
    expect(banner(host)).toBeNull();
  });

  it("第一次讀取還沒回來：產線頁沒有 data-ready", async () => {
    let release = (): void => {};
    haltGate = new Promise<void>((r) => {
      release = r;
    });
    const host = await mount("#/m/line");
    await wait(1000);
    expect(ready(host)).toBeNull();
    release();
    await wait(30);
    expect(ready(host)).toBe("true");
  });
});
