// @vitest-environment jsdom
// 更新日誌那一頁不讀已關任務的關聯。抽屜裡開一筆已關的，要讀一次，而且只讀一次。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Relations, Task } from "../../shared/model.ts";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { resetViewState } from "../updatelog/viewState.ts";

const NOW = "2026-03-18T12:34:00Z";
const REPO = "o/r";

let phone = false;

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: phone && query.includes("max-width"),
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
  vi.useRealTimers();
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  resetViewState();
  phone = false;
  window.location.hash = "";
  window.history.replaceState(null, "", "/");
});

const task = (number: number, o: Record<string, unknown> = {}): Task =>
  ({
    number,
    title: `範例：任務 ${number}`,
    body: "",
    state: "closed",
    closed_at: "2026-03-18T12:00:00Z",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], unknown_labels: [], stations: [], edges: [] },
    label_events: [],
    place: null,
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
    ...o,
  }) as unknown as Task;

const TASKS: Task[] = [task(10), task(11), task(30, { state: "open", closed_at: undefined })];

const rel = (parent: number | null): Relations => ({ status: "ok", parent, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] });

const logItem = (issue: number): UpdateLogItem =>
  ({ issue, title: `更新 ${issue}`, summary: "", kind: "feature", tier: null, severity: null, shipped_at: NOW, spec: null, minor: false, missing: false, evidence: [] }) as unknown as UpdateLogItem;

const info: Console = { repo: REPO, has_credential: true, source: "seed", now: NOW, started_at: "2026-03-01T00:00:00Z" };

async function mountApp(hash: string) {
  const urls: string[] = [];
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: TASKS },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "done", key: "relations", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  vi.stubGlobal("fetch", async (input: unknown) => {
    const url = new URL(String(input), "http://x");
    urls.push(`${url.pathname}${url.search}`);
    const json = (body: unknown): Response => new Response(JSON.stringify(body));
    if (url.pathname === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    if (url.pathname === "/api/relations") {
      const numbers = url.searchParams.get("numbers")?.split(",").map(Number) ?? [];
      return json({ status: "ok", relations: Object.fromEntries(numbers.map((n) => [n, rel(n === 11 ? 10 : null)])) });
    }
    if (url.pathname === "/api/update-log") return json({ items: [logItem(11), logItem(30)], built_at: NOW, refreshing: false, refresh_error: null });
    return new Response("{}", { status: 404 });
  });
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  const advance = async (ms: number): Promise<void> => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await advance(20);
  await advance(20);
  const click = async (el: Element | null | undefined): Promise<void> => {
    expect(el, "要點的東西不在畫面上").toBeTruthy();
    await act(async () => {
      (el as HTMLElement).click();
    });
    await advance(20);
  };
  const page = (): Element => host.querySelector(".m-pane[data-pane='current']") ?? host.querySelector("main")!;
  const reads = (n: number): string[] => urls.filter((u) => u.startsWith("/api/relations") && new URL(u, "http://x").searchParams.get("numbers")?.split(",").includes(String(n)));
  return { page, advance, click, reads };
}

const drawer = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;

describe("抽屜裡已關的任務", () => {
  it("在更新日誌頁打開：關聯讀得到，/api/relations 只打一次，重畫不再打", async () => {
    const app = await mountApp("#/update-log");
    expect(app.reads(11)).toEqual([]);
    await app.click(app.page().querySelector('[data-issue="11"] a.ul-go'));
    expect(drawer().getAttribute("aria-label")).toBe("任務 #11");
    expect(app.reads(11)).toEqual(["/api/relations?numbers=11&fresh=1"]);
    expect(drawer().querySelector('a[href="#/task/10"]')).not.toBeNull();
    // 讓畫面重畫幾次：展開底下的清單、走時間。
    await app.click(app.page().querySelector('[data-issue="30"] .ul-t'));
    await app.advance(30_000);
    expect(app.reads(11)).toHaveLength(1);
  });

  it("開著的任務不另外讀", async () => {
    const app = await mountApp("#/update-log");
    await app.click(app.page().querySelector('[data-issue="30"] a.ul-go'));
    expect(drawer().getAttribute("aria-label")).toBe("任務 #30");
    await app.advance(10_000);
    expect(app.reads(30)).toEqual([]);
  });

  it("手機版一樣讀得到，最多打一次", async () => {
    phone = true;
    const app = await mountApp("#/m/specs");
    await app.click(app.page().querySelector('[data-issue="11"] a.ul-go'));
    await app.advance(30_000);
    expect(drawer().getAttribute("aria-label")).toBe("任務 #11");
    expect(app.reads(11)).toHaveLength(1);
  });
});
