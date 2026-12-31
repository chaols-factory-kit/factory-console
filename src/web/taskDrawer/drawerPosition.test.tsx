// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { positionHref, type RoundAtResult, type RunAt } from "../../shared/run-position.ts";
import { Providers } from "../Providers.tsx";
import { Text } from "../Text.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TaskDrawerProvider, useTaskDrawer, type TaskDrawerValue } from "./TaskDrawerContext.tsx";
import { TaskLinkDrawer } from "./TaskLinkDrawer.tsx";

// 任務抽屜停在指定的位置（specs/drawer-run-position 4.1、4.2）。

const REPO = "acme/factory";
const NOW = "2026-01-01T12:00:00Z";
const KEY = "20261204-090000-fac-verify";
const A1: RunAt = { key: KEY, pos: { kind: "action", index: 1 } };
const A2: RunAt = { key: KEY, pos: { kind: "action", index: 2 } };

const task = (n: number): Task =>
  ({
    number: n,
    title: `任務${n}`,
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
const TASKS = [task(1), task(2), task(3)];

const call = (command: string) => ({ name: "Bash", input: JSON.stringify({ command }), status: "ok" as const, error: null, started_at_ms: 0, duration_ms: 10 });
const round: RoundAtResult = {
  station: "驗證",
  started_at: "2026-12-04T09:00:00.000Z",
  status: "ok",
  cut: false,
  duration_ms: 1000,
  typical: { duration_ms: null, tokens: null },
  record: {
    station: "驗證",
    started_at: "2026-12-04T09:00:00.000Z",
    model: null,
    outcome: "success",
    summary: "做完了",
    total: null,
    alive: "gone",
    source: "files",
    steps: [{ calls: [call("git status"), call("npm test")], tokens: null, cost_usd: null, cost_approx: true }],
    docker_lines: null,
    said: [],
  },
};

let calls: string[] = [];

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

beforeEach(() => {
  calls = [];
  window.location.hash = "#/done";
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      calls.push(String(url));
      if (String(url).includes("/rounds/")) return new Response(JSON.stringify(round));
      return new Response("{}", { status: 404 });
    }),
  );
});

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  window.location.hash = "";
  vi.unstubAllGlobals();
});

const href = (n: number, at: RunAt): string => positionHref(n, at);
const MARKDOWN = `[內文一](${href(2, A1)}) [內文二](${href(2, A2)}) [手機寫法](${positionHref(3, A2, true)}) #1 #2 #3`;

const out: { drawer: TaskDrawerValue | null } = { drawer: null };
function Probe(): ReactNode {
  out.drawer = useTaskDrawer();
  return null;
}

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <TaskDrawerProvider repo={REPO}>
          <Probe />
          <main>
            <Text taskLinks>{MARKDOWN}</Text>
            <a data-plain="position" href={href(3, A1)}>
              <span>一般的連結</span>
            </a>
            <a data-plain="blank" href={href(3, A1)} target="_blank" rel="noreferrer">
              新分頁
            </a>
            <a data-plain="task" href="#/task/3">
              不帶位置
            </a>
            <a data-plain="unknown" href={`#/task/3/at/${KEY}/zzz`}>
              認不得
            </a>
          </main>
          <TaskLinkDrawer tasks={TASKS} relations={{ phase: "loading" }} now={NOW} repo={REPO} pollAt={null} seedQuery="" settled />
        </TaskDrawerProvider>
      </Providers>,
    );
  });
  return host;
}

const wait = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const dialog = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"]');
const view = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"] [data-block="position"]');
const framed = (): string | null => view()?.querySelector('[data-framed="true"]')?.getAttribute("data-call") ?? null;
const stepper = (): Element | null => document.querySelector('[role="dialog"] nav[aria-label="步驟"]');
const byText = (text: string): HTMLAnchorElement => [...document.querySelectorAll<HTMLAnchorElement>("main a")].find((a) => (a.textContent ?? "").trim() === text)!;
const plain = (kind: string): HTMLAnchorElement => document.querySelector<HTMLAnchorElement>(`a[data-plain="${kind}"]`)!;
const btn = (label: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => (b.textContent ?? "").trim() === label || b.getAttribute("aria-label") === label)!;
const newTab = (): HTMLAnchorElement => document.querySelector<HTMLAnchorElement>('[role="dialog"] a[aria-label="在新分頁開啟"]')!;

async function click(el: Element, init: MouseEventInit = {}): Promise<MouseEvent> {
  const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
  await act(async () => void el.dispatchEvent(ev));
  await wait();
  return ev;
}

describe("堆疊那張表", () => {
  it("關著，點任何任務連結：開，帶著它的位置", async () => {
    await mount();
    await click(byText("內文一"));
    expect(out.drawer?.stack).toEqual([2]);
    expect(out.drawer?.currentAt).toEqual(A1);
    expect(framed()).toBe("1");
  });

  it("關著，點不帶位置的任務連結：開，沒有位置", async () => {
    await mount();
    await click(byText("#2"));
    expect(out.drawer?.stack).toEqual([2]);
    expect(out.drawer?.currentAt).toBeNull();
    expect(view()).toBeNull();
    expect(stepper()).not.toBeNull();
  });

  it("同一筆，點另一個位置：換掉最上面那一格的位置", async () => {
    await mount();
    await click(byText("內文一"));
    await click(byText("內文二"));
    expect(out.drawer?.stack).toEqual([2]);
    expect(out.drawer?.currentAt).toEqual(A2);
    expect(framed()).toBe("2");
    expect(calls.filter((c) => c.includes("/rounds/"))).toHaveLength(1);
  });

  it("同一筆，點不帶位置的連結：不變", async () => {
    await mount();
    await click(byText("內文一"));
    await click(byText("#2"));
    expect(out.drawer?.stack).toEqual([2]);
    expect(out.drawer?.currentAt).toEqual(A1);
    expect(framed()).toBe("1");
  });

  it("別筆：疊一格，「上一筆」回到原本的那一格與位置", async () => {
    await mount();
    await click(byText("內文二"));
    await click(byText("#1"));
    expect(out.drawer?.stack).toEqual([2, 1]);
    expect(out.drawer?.currentAt).toBeNull();
    expect(view()).toBeNull();
    await click(btn("上一筆"));
    expect(out.drawer?.stack).toEqual([2]);
    expect(out.drawer?.currentAt).toEqual(A2);
    expect(framed()).toBe("2");
  });
});

describe("有位置的抽屜", () => {
  it("內容是定位畫面，沒有步驟列與資訊欄；寬度與標頭不變", async () => {
    await mount();
    await click(byText("#2"));
    const width = dialog()!.className;
    await click(btn("關閉"));
    await click(byText("內文一"));
    expect(view()).not.toBeNull();
    expect(stepper()).toBeNull();
    expect(dialog()!.querySelector('[data-block="info-rail"]')).toBeNull();
    expect(dialog()!.querySelector("article")).toBeNull();
    expect(dialog()!.className).toBe(width);
    expect(dialog()!.getAttribute("aria-label")).toBe("任務 #2");
    expect(btn("上一筆").disabled).toBe(true);
    expect(dialog()!.textContent).toContain("任務2");
    expect(newTab()).not.toBeNull();
    expect(btn("關閉")).toBeDefined();
  });

  it("新分頁圖示的網址帶位置；按了原本那一頁與抽屜不動", async () => {
    await mount();
    await click(byText("內文二"));
    expect(newTab().getAttribute("href")).toBe(href(2, A2));
    await click(newTab());
    expect(window.location.hash).toBe("#/done");
    expect(out.drawer?.stack).toEqual([2]);
    expect(out.drawer?.currentAt).toEqual(A2);
  });

  it("換位置、回到沒有位置的那一筆，都從最上面開始", async () => {
    await mount();
    await click(byText("內文一"));
    const body = view()!.parentElement!;
    body.scrollTop = 500;
    await click(byText("內文二"));
    expect(body.scrollTop).toBe(0);
    body.scrollTop = 500;
    await click(byText("#1"));
    expect(body.scrollTop).toBe(0);
  });
});

describe("三處都攔得到帶位置的連結，底下那一頁的網址不變", () => {
  it("任務內文的連結", async () => {
    await mount();
    const ev = await click(byText("手機寫法"));
    expect(ev.defaultPrevented).toBe(true);
    expect(out.drawer?.stack).toEqual([3]);
    expect(out.drawer?.currentAt).toEqual(A2);
    expect(window.location.hash).toBe("#/done");
  });

  it.each([
    ["電腦版寫法", href(3, A2)],
    ["手機版寫法", positionHref(3, A2, true)],
  ])("抽屜裡的導覽（%s）", async (_name, to) => {
    await mount();
    await click(byText("#1"));
    const a = document.createElement("a");
    a.href = to;
    dialog()!.querySelector(".three-col-mid")!.append(a);
    const ev = await click(a);
    expect(ev.defaultPrevented).toBe(true);
    expect(out.drawer?.stack).toEqual([1, 3]);
    expect(out.drawer?.currentAt).toEqual(A2);
    expect(window.location.hash).toBe("#/done");
  });

  it("抽屜裡指到同一筆的位置：換成定位畫面", async () => {
    await mount();
    await click(byText("#1"));
    const a = document.createElement("a");
    a.href = href(1, A2);
    dialog()!.querySelector(".three-col-mid")!.append(a);
    await click(a);
    expect(out.drawer?.stack).toEqual([1]);
    expect(framed()).toBe("2");
  });

  it("一般的連結（點在裡面的元素上），關掉後焦點回到它", async () => {
    await mount();
    const ev = await click(plain("position").querySelector("span")!);
    expect(ev.defaultPrevented).toBe(true);
    expect(out.drawer?.stack).toEqual([3]);
    expect(out.drawer?.currentAt).toEqual(A1);
    expect(window.location.hash).toBe("#/done");
    await click(btn("關閉"));
    expect(document.activeElement).toBe(plain("position"));
  });
});

describe("放行", () => {
  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])("修飾鍵與非左鍵 %o", async (init) => {
    await mount();
    const ev = await click(plain("position"), init);
    expect(ev.defaultPrevented).toBe(false);
    expect(dialog()).toBeNull();
  });

  it('target="_blank"', async () => {
    await mount();
    const ev = await click(plain("blank"));
    expect(ev.defaultPrevented).toBe(false);
    expect(dialog()).toBeNull();
  });

  it("已經處理過的點擊", async () => {
    await mount();
    plain("position").addEventListener("click", (e) => e.preventDefault());
    await click(plain("position"));
    expect(dialog()).toBeNull();
  });

  it.each(["task", "unknown"])("不帶位置的一般連結照舊（%s）", async (kind) => {
    await mount();
    const ev = await click(plain(kind));
    expect(ev.defaultPrevented).toBe(false);
    expect(dialog()).toBeNull();
  });
});

describe("手機版", () => {
  let real = window.matchMedia;
  beforeEach(() => {
    real = window.matchMedia;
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
    await wait();
    window.matchMedia = real;
    window.history.replaceState(null, "");
  });

  it("蓋滿，按返回只關抽屜，網址不變", async () => {
    await mount();
    await click(plain("position"));
    expect(dialog()!.className).toMatch(/mobile/);
    expect(framed()).toBe("1");
    window.history.back();
    await wait();
    expect(dialog()).toBeNull();
    expect(window.location.hash).toBe("#/done");
  });

  it("新分頁圖示用手機版的帶位置網址", async () => {
    await mount();
    await click(byText("內文二"));
    expect(newTab().getAttribute("href")).toBe(positionHref(2, A2, true));
  });
});
