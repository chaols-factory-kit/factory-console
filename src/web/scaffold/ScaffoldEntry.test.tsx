// @vitest-environment jsdom
// 升級的入口：外迴圈紀錄頁的提示與小連結、待決定的升級卡。specs/scaffold-diff 子任務 4。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Task } from "../../shared/model.ts";
import type { ScaffoldView } from "../../shared/scaffold-diff.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { parseUpgradeFile } from "../../server/local/scaffold-upgrade.ts";
import { buildScaffoldView } from "../../server/scaffold/view.ts";
import type { SeedScaffold, SeedScaffoldName } from "../../server/source/seed-scaffold.ts";
import { App } from "../App.tsx";
import { FactoryLogPage } from "../factorylog/FactoryLogPage.tsx";
import { MobileHome } from "../mobile/MobileHome.tsx";
import { Providers } from "../Providers.tsx";
import { WaitingList } from "../standing/WaitingList.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

const NOW = "2026-01-10T12:00:00Z";

let width = 1280;
let visibility: DocumentVisibilityState = "visible";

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
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

beforeEach(() => {
  width = 1280;
  visibility = "visible";
  Object.defineProperty(window, "innerWidth", { configurable: true, get: () => width });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

// 畫面資料用預覽的初始資料，跟伺服器同一支推導。
function seedView(name: SeedScaffoldName): ScaffoldView {
  const path = join(import.meta.dirname, "..", "..", "..", "seed", "scaffold-diff", `${name}.json`);
  const seed = JSON.parse(readFileSync(path, "utf8")) as SeedScaffold;
  return buildScaffoldView({ file: parseUpgradeFile(seed.upgrade), installed: seed.installed, requests: { ok: true, list: seed.requests } });
}

interface Server {
  view: ScaffoldView;
  // 打了哪些查差異的網址。
  reads: string[];
}

function serve(view: ScaffoldView): Server {
  const server: Server = { view, reads: [] };
  vi.stubGlobal("fetch", async (input: unknown) => {
    const url = String(input);
    if (url.startsWith("/api/scaffold-diff")) {
      server.reads.push(url);
      return new Response(JSON.stringify(server.view));
    }
    if (url.startsWith("/api/factory-log")) return new Response(JSON.stringify({ ok: true, entries: [] }));
    return new Response("沒有預備回應", { status: 404 });
  });
  return server;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await act(async () => {});
}

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Providers forceColorScheme="light">{node}</Providers>);
  });
  await flush();
  return host;
}

const door = (host: ParentNode): HTMLAnchorElement | null => host.querySelector<HTMLAnchorElement>("a[data-scaffold-door]");
const card = (host: ParentNode): HTMLAnchorElement | null => host.querySelector<HTMLAnchorElement>("a[data-scaffold-card]");

describe("外迴圈紀錄頁的提示與小連結", () => {
  it("available：有外框的一整列，兩行字，接在標題說明下面", async () => {
    serve(seedView("available"));
    const host = await mount(<FactoryLogPage />);
    const offer = door(host)!;
    expect(offer.getAttribute("data-scaffold-door")).toBe("offer");
    expect(offer.querySelector("b")?.textContent).toBe("可以升級，有 2 項改動");
    expect(offer.querySelector("small")?.textContent).toBe("看有什麼不一樣，再決定要不要升級");
    expect(offer.getAttribute("href")).toBe("#/scaffold-diff");
    expect(offer.textContent).toContain("›");
    // 升級入口跟「看最近一次外迴圈」在同一個容器裡（outer-loop-entry 3.2）。這裡沒有狀況可讀，容器裡只有升級入口。
    expect(offer.previousElementSibling).toBeNull();
    expect(offer.parentElement?.previousElementSibling?.textContent).toBe("工人的做法、規則、派工的改動。產品的改動在「更新日誌」。");
  });

  it.each([
    ["latest", "腳手架：已經是最新的"],
    ["latest-docs", "腳手架：已經是最新的"],
    ["unknown", "查不到"],
    ["skipped", "這一版已略過"],
    ["upgrading", "正在升級"],
    ["waiting", "升級停下來了"],
    ["stopped", "升級停下來了"],
  ] as const)("%s：一行小連結「%s」", async (name, text) => {
    serve(seedView(name));
    const host = await mount(<FactoryLogPage />);
    expect(door(host)?.getAttribute("data-scaffold-door")).toBe("link");
    expect(door(host)?.textContent).toBe(text);
    expect(door(host)?.getAttribute("href")).toBe("#/scaffold-diff");
    expect(host.textContent).not.toContain("可以升級");
  });

  it("手機連到手機的差異頁", async () => {
    serve(seedView("available"));
    const host = await mount(<FactoryLogPage mobile />);
    expect(door(host)?.getAttribute("href")).toBe("#/m/scaffold-diff");
  });

  it("讀取中不畫；連不上寫查不到", async () => {
    vi.stubGlobal("fetch", async () => new Promise<Response>(() => {}));
    expect(door(await mount(<FactoryLogPage />))).toBeNull();
    vi.stubGlobal("fetch", async () => new Response("壞了", { status: 500 }));
    expect(door(await mount(<FactoryLogPage />))?.textContent).toBe("查不到");
  });

  it("頁面網址的 seed-scaffold 帶給讀取路由", async () => {
    window.history.replaceState(null, "", "/?seed-scaffold=latest#/outer-loop-log");
    const server = serve(seedView("latest"));
    await mount(<FactoryLogPage />);
    expect(server.reads).toEqual(["/api/scaffold-diff?seed-scaffold=latest"]);
  });
});

function task(n: number): Task {
  return {
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: [],
    gate_labels: [],
    kind_labels: [],
    line: { waiting: ["核准"], edges: [], waiting_items: [{ kind: "spec-gate", text: "核准", gate: "design", cell: "design" }] },
    label_events: [],
    place: { box: "規格關卡", state: "waiting", since: "2026-01-09T00:00:00Z" },
    pulls: [],
    severity: deriveSeverity(["fac-sev-normal"]),
  } as unknown as Task;
}

const shells: [string, (tasks: Task[]) => ReactNode, string][] = [
  ["電腦", (tasks) => <WaitingList tasks={tasks} now={NOW} />, "#/scaffold-diff"],
  ["手機", (tasks) => <MobileHome tasks={tasks} now={NOW} failure={null} specs={[]} />, "#/m/scaffold-diff"],
];

describe.each(shells)("待決定的升級卡（%s）", (_name, list, href) => {
  it.each(["waiting", "stopped"] as const)("%s：卡片寫停下來與原因，點了開差異頁；不寫「沒有任務待決定」", async (name) => {
    const view = seedView(name);
    serve(view);
    const host = await mount(list([]));
    expect(card(host)?.textContent).toContain("腳手架升級停下來了");
    // 停下來的那一份有原因；等確認的那一份派工沒寫，寫固定的一句。
    const why = view.card?.why ?? (name === "waiting" ? "這一版要你確認才會升級" : undefined);
    expect(why).toBeTruthy();
    expect(card(host)?.textContent).toContain(why);
    expect(card(host)?.getAttribute("href")).toBe(href);
    expect(host.textContent).not.toContain("沒有任務待決定");
    expect(host.querySelector('[role="tablist"]')).toBeNull();
  });

  it("有別的任務時在分段之上，不算進筆數", async () => {
    serve(seedView("available"));
    const without = await mount(list([task(1)]));
    const tabs = (host: HTMLElement): string[] => [...host.querySelectorAll('[role="tab"]')].map((e) => e.textContent ?? "");
    const before = tabs(without);
    const heading = without.querySelector("h2")?.parentElement?.textContent;

    serve(seedView("stopped"));
    const host = await mount(list([task(1)]));
    expect(tabs(host)).toEqual(before);
    expect(host.querySelector("h2")?.parentElement?.textContent).toBe(heading);
    const tablist = host.querySelector('[role="tablist"]')!;
    expect(card(host)!.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tablist.contains(card(host))).toBe(false);
  });

  it.each(["available", "latest", "skipped", "upgrading", "unknown"] as const)("%s：沒有卡片，照舊寫「沒有任務待決定」", async (name) => {
    serve(seedView(name));
    const host = await mount(list([]));
    expect(card(host)).toBeNull();
    expect(host.textContent).toContain("沒有任務待決定");
  });

  it("派工沒寫原因：等確認的寫一句，停掉的只有標題", async () => {
    const view = seedView("waiting");
    serve({ ...view, card: { issue: 1, state: "waiting-owner", why: null } });
    expect(card(await mount(list([])))?.textContent).toContain("這一版要你確認才會升級");
    serve({ ...view, card: { issue: 1, state: "stopped", why: null } });
    expect(card(await mount(list([])))?.textContent?.replace("›", "")).toBe("腳手架升級停下來了");
  });

  it("原因裡的網頁標籤照字面畫", async () => {
    serve({ ...seedView("stopped"), card: { issue: 1, state: "stopped", why: "<b>粗</b>" } });
    const host = await mount(list([]));
    expect(card(host)?.textContent).toContain("<b>粗</b>");
  });
});

// 打開讀一次，之後每 30 秒。上限寫死：超過就紅。
describe("請求預算", () => {
  const nodes: [string, ReactNode][] = [
    ["外迴圈紀錄頁", <FactoryLogPage key="log" />],
    ["電腦待決定", <WaitingList key="list" tasks={[]} now={NOW} />],
    ["手機待決定", <MobileHome key="home" tasks={[]} now={NOW} failure={null} specs={[]} />],
  ];
  const run = async (ms: number): Promise<void> => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };
  const show = async (value: DocumentVisibilityState): Promise<void> => {
    visibility = value;
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await flush();
  };

  it.each(nodes)("%s：開 60 秒最多讀 3 次", async (_name, node) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const server = serve(seedView("available"));
    await mount(node);
    expect(server.reads).toHaveLength(1);
    await run(60_000);
    expect(server.reads.length).toBe(3);
  });

  it.each(nodes)("%s：分頁藏起來 60 秒 0 次，回來立刻讀", async (_name, node) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const server = serve(seedView("available"));
    await mount(node);
    await show("hidden");
    server.reads.length = 0;
    await run(60_000);
    expect(server.reads).toHaveLength(0);
    await show("visible");
    expect(server.reads).toHaveLength(1);
  });

  it("重讀換了狀態，畫面跟著換；重讀連不上就留著上一次的", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const server = serve(seedView("available"));
    const host = await mount(<FactoryLogPage />);
    server.view = seedView("latest");
    await run(30_000);
    await flush();
    expect(door(host)?.textContent).toBe("腳手架：已經是最新的");
    vi.stubGlobal("fetch", async () => new Response("壞了", { status: 500 }));
    await run(30_000);
    await flush();
    expect(door(host)?.textContent).toBe("腳手架：已經是最新的");
  });
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks: [] },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

describe("接在 App 上", () => {
  it.each([
    ["電腦", 1280, "#/outer-loop-log", "#/scaffold-diff"],
    ["手機", 390, "#/m/outer-loop-log", "#/m/scaffold-diff"],
  ] as const)("%s：按提示到差異頁", async (_name, w, hash, target) => {
    width = w;
    window.history.replaceState(null, "", `/${hash}`);
    const view = seedView("available");
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
      if (path === "/api/factory-log") return new Response(JSON.stringify({ ok: true, entries: [] }));
      if (path === "/api/scaffold-diff") return new Response(JSON.stringify(view));
      return new Response("沒有預備回應", { status: 404 });
    });
    const host = await mount(<App />);
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(door(host)).not.toBeNull();
    });
    expect(door(host)!.getAttribute("href")).toBe(target);
    await act(async () => {
      door(host)!.click();
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(window.location.hash).toBe(target);
      expect(host.querySelector("main h1")?.textContent).toBe("可以升級，有 2 項改動");
    });
  });
});
