// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DispatchHalt } from "../../shared/dispatch-halt.ts";
import type { Console, LoadEvent, PollResponse, RelationsResponse, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { App } from "../App.tsx";
import { MobileTask } from "../mobile/MobileTask.tsx";
import { Providers } from "../Providers.tsx";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import { TaskPage } from "../task/TaskPage.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { DispatchHaltContext } from "./DispatchHaltContext.ts";

// 任務頁與手機任務頁的暫停字（specs/dispatch-paused design 6 的 B3）。

// 記下每一項就緒登記最後一次報的完成與否。
const reported = vi.hoisted(() => new Map<string, boolean>());
vi.mock("../ready/ReadyRegistry.tsx", async (orig) => {
  const real = await orig<typeof import("../ready/ReadyRegistry.tsx")>();
  const useReadyWhen = (key: string, done: boolean): void => {
    reported.set(key, done);
    real.useReadyWhen(key, done);
  };
  return { ...real, useReadyWhen };
});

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

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const app = createApp({
  port: 4870,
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
const HOST = { headers: { Host: "127.0.0.1:4870" } };
const tasks = ((await (await app.request("/api/tasks", HOST)).json()) as { tasks: Task[] }).tasks;
const relationsBody = (await (await app.request("/api/relations", HOST)).json()) as RelationsResponse;
const loaded: RelationsState = { phase: "loaded", status: relationsBody.status, relations: relationsBody.relations };

const seeded = (n: number): Task => tasks.find((t) => t.number === n)!;
// 9718：待派工，沒有擋住者。9713：在等別的任務。
const FREE = 9718;
const BLOCKED = 9713;
const SHIP = tasks.find((t) => t.state === "open" && t.place?.ship === "waiting")!;
const PARENT = tasks.find((t) => t.state === "open" && t.place?.state === "queued" && t.place.awaiting_children === true)!;

const NOW = "2026-12-04T12:00:00Z";
const USAGE: DispatchHalt = { kind: "halted", code: "usage-limit", reason: "派工寫的那一句", since: null, running: [] };
const CODE: DispatchHalt = { kind: "halted", code: "code-changed", reason: "派工寫的那一句", since: null, running: [9702] };
const SILENT: DispatchHalt = { kind: "silent", last_at: "2026-12-04T11:40:00Z" };
const USAGE_TEXT = "撞到用量上限，正在冷卻。恢復後會接著排這一筆。";
const SILENT_TEXT = "派工超過 5 分鐘沒有回報，不知道什麼時候會排這一筆。";

beforeEach(() => {
  width = 1280;
  reported.clear();
  window.history.replaceState(null, "", "/");
  window.location.hash = "";
  vi.stubGlobal("fetch", async () => new Response("沒有預備回應", { status: 404 }));
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

interface Page {
  host: HTMLElement;
  show: (halt: DispatchHalt | null, settled?: boolean) => Promise<void>;
}

async function mount(kind: "desktop" | "mobile", task: Task, halt: DispatchHalt | null, relations: RelationsState = loaded, settled = true): Promise<Page> {
  width = kind === "mobile" ? 390 : 1280;
  const list = tasks.map((t) => (t.number === task.number ? task : t));
  const relation = relationOf(relations, task.number);
  const host = document.createElement("div");
  document.body.append(host);
  const root: Root = createTestRoot(host);
  const show = async (next: DispatchHalt | null, ready = true): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <DispatchHaltContext.Provider value={{ data: { now: NOW, halt: next }, settled: ready }}>
            <SubtaskProvider tasks={list} relations={relations}>
              {kind === "desktop" ? (
                <TaskPage number={task.number} raw={String(task.number)} tasks={list} now={NOW} repo="seed/example" relation={relation} relations={relations} />
              ) : (
                <MobileTask tasks={list} number={task.number} raw={String(task.number)} failure={null} relations={relations} relation={relation} repo="seed/example" specs={[]} now={NOW} onRetry={() => {}} />
              )}
            </SubtaskProvider>
          </DispatchHaltContext.Provider>
        </Providers>,
      );
    });
    await act(async () => {});
  };
  await show(halt, settled);
  return { host, show };
}

const text = (host: HTMLElement, selector: string): string | null => host.querySelector(selector)?.textContent ?? null;
const hrefs = (host: HTMLElement): (string | null)[] => [...host.querySelectorAll("[data-wait-body] a")].map((a) => a.getAttribute("href"));

// 兩種版面各自的三個位置。
const railNote = (host: HTMLElement, step = "implement"): string | null => text(host, `.three-col-left [data-step="${step}"] .line-tab-why`);
const mobileNote = (host: HTMLElement, step = "implement"): string | null => text(host, `.m-stepper [data-step="${step}"] .line-tab-why`);
const stepTitles = (host: HTMLElement): string => text(host, ".three-col-mid") ?? "";
const body = (host: HTMLElement): string | null => text(host, "[data-wait-body]");
// 整頁的字。暫停不適用的那幾種，兩次要一樣。
const page = (host: HTMLElement): string => host.querySelector(".three-col, .m-task")!.textContent!;

describe("任務頁：待派工的任務", () => {
  it("左欄寫派工暫停中，中間寫表上那一段，那一步的標題不改", async () => {
    const { host } = await mount("desktop", seeded(FREE), USAGE);
    expect(railNote(host)).toBe("派工暫停中");
    expect(body(host)).toBe(USAGE_TEXT);
    expect(stepTitles(host)).toContain("待派工");
  });

  it("換成新版：中間的編號連到任務頁", async () => {
    const { host } = await mount("desktop", seeded(FREE), CODE);
    expect(body(host)).toBe("派工換成新版，要先等 #9702 做完。恢復後會接著排這一筆。");
    expect(hrefs(host)).toEqual(["#/task/9702"]);
  });

  it("沒有回報：左欄照舊寫待派工，中間寫表上的字", async () => {
    const { host } = await mount("desktop", seeded(FREE), SILENT);
    expect(railNote(host)).toBe("待派工");
    expect(body(host)).toBe(SILENT_TEXT);
  });

  it("等上線的任務算待派工", async () => {
    const { host } = await mount("desktop", SHIP, USAGE);
    expect(railNote(host, "ship")).toBe("派工暫停中");
    expect(body(host)).toBe(USAGE_TEXT);
  });

  it("回應變 null：字改回原本的", async () => {
    const before = await mount("desktop", seeded(FREE), null);
    const original = page(before.host);
    cleanupTestRoots();
    document.body.innerHTML = "";

    const { host, show } = await mount("desktop", seeded(FREE), USAGE);
    expect(page(host)).not.toBe(original);
    await show(null);
    expect(page(host)).toBe(original);
    expect(railNote(host)).toBe("待派工");
  });

  it("就緒 key halt：第一次讀取結束才算完成", async () => {
    await mount("desktop", seeded(FREE), null, loaded, false);
    expect(reported.get("halt")).toBe(false);
    cleanupTestRoots();
    document.body.innerHTML = "";
    await mount("desktop", seeded(FREE), null);
    expect(reported.get("halt")).toBe(true);
  });
});

describe("手機任務頁：待派工的任務", () => {
  const head = (host: HTMLElement): string | null => text(host, ".m-task-status");

  it("頂端那一行、步驟列與中間都改", async () => {
    const { host } = await mount("mobile", seeded(FREE), CODE);
    expect(head(host)).toContain("派工暫停中");
    expect(head(host)).not.toContain("待派工");
    expect(mobileNote(host)).toBe("派工暫停中");
    expect(body(host)).toBe("派工換成新版，要先等 #9702 做完。恢復後會接著排這一筆。");
    expect(hrefs(host)).toEqual(["#/m/task/9702"]);
  });

  it("沒有回報：頂端與步驟列照舊，中間寫表上的字", async () => {
    const { host } = await mount("mobile", seeded(FREE), SILENT);
    expect(head(host)).toContain("待派工");
    expect(mobileNote(host)).toBe("待派工");
    expect(body(host)).toBe(SILENT_TEXT);
  });

  it("等上線的任務算待派工", async () => {
    const { host } = await mount("mobile", SHIP, USAGE);
    expect(head(host)).toContain("派工暫停中");
    expect(mobileNote(host, "ship")).toBe("派工暫停中");
    expect(body(host)).toBe(USAGE_TEXT);
  });

  it("回應變 null：字改回原本的", async () => {
    const { host, show } = await mount("mobile", seeded(FREE), USAGE);
    expect(head(host)).toContain("派工暫停中");
    await show(null);
    expect(head(host)).toContain("待派工");
    expect(mobileNote(host)).toBe("待派工");
    expect(body(host)).not.toBe(USAGE_TEXT);
  });

  it("就緒 key halt：第一次讀取結束才算完成", async () => {
    await mount("mobile", seeded(FREE), null, loaded, false);
    expect(reported.get("halt")).toBe(false);
  });
});

describe("排隊等寫規格、規格還沒有的任務", () => {
  // 1302：待派工在規格站，還沒有任何規格檔。改動前中欄沒有「待派工」那一步。
  const task = seeded(1302);
  const log = (host: HTMLElement): Element | null => host.querySelector('[data-block="spec-log"]');

  it("電腦版：暫停時中間是「待派工」與表上那一段，不是空的執行紀錄", async () => {
    const { host, show } = await mount("desktop", task, USAGE);
    expect(body(host)).toBe(USAGE_TEXT);
    expect(stepTitles(host)).toContain("待派工");
    expect(log(host)).toBeNull();
    await show(null);
    expect(body(host)).toBeNull();
    expect(log(host)).not.toBeNull();
  });

  it("手機版：規格站暫停時寫「待派工」與表上那一段，原本的規格那一段還在", async () => {
    const { host, show } = await mount("mobile", task, USAGE);
    const content = (): string => text(host, "#m-step-content") ?? "";
    expect(body(host)).toBe(USAGE_TEXT);
    expect(content()).toContain("待派工");
    expect(content()).toContain("讀不到規格");
    await show(null);
    expect(body(host)).toBeNull();
    expect(content()).not.toContain("待派工");
  });
});

describe("這幾種照改動前顯示", () => {
  const free = seeded(FREE);
  const cases: [string, Task, RelationsState][] = [
    ["在等別的任務", seeded(BLOCKED), loaded],
    ["在等子任務的主任務", PARENT, loaded],
    ["關係還沒讀到", free, { phase: "loading" }],
    ["關係讀不到", free, { phase: "failed", reason: "讀不到" }],
    ["工人失敗", { ...free, waiting_note: { code: "worker-failed", human: true, reason: "工人失敗" } }, loaded],
    ["進行中", { ...free, place: { ...free.place!, state: "running" } }, loaded],
  ];

  for (const kind of ["desktop", "mobile"] as const) {
    it.each(cases)(`${kind}：%s`, async (_name, task, relations) => {
      const without = await mount(kind, task, null, relations);
      const original = page(without.host);
      cleanupTestRoots();
      document.body.innerHTML = "";

      const { host } = await mount(kind, task, USAGE, relations);
      expect(page(host)).toBe(original);
    });
  }
});

describe("整個 App 接起來：派工恢復後不用重新整理", () => {
  const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: NOW, started_at: NOW };
  const wait = (ms: number): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  it.each(["#/task/9718", "#/m/task/9718"])("%s", async (hash) => {
    width = hash.startsWith("#/m/") ? 390 : 1280;
    let halt: DispatchHalt | null = USAGE;
    window.history.replaceState(null, "", "/?seed-poll-ms=10000");
    window.location.hash = hash;
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      const json = (value: unknown): Response => new Response(JSON.stringify(value));
      if (path === "/api/load") {
        const events: LoadEvent[] = [
          { type: "ready", info, tasks },
          { type: "done", key: "specs", total: null },
          { type: "done", key: "traces", total: null },
          { type: "relations", body: relationsBody },
        ];
        return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
      }
      if (path === "/api/poll") return json({ now: NOW, tasks, gaps: [] } satisfies PollResponse);
      if (path === "/api/relations") return json(relationsBody);
      if (path === "/api/dispatch-halt") return json({ now: NOW, halt });
      return new Response("沒有預備回應", { status: 404 });
    });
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
    expect(body(host)).toBe(USAGE_TEXT);
    const article = host.querySelector(".three-col, .m-task");
    halt = null;
    await wait(10_000);
    expect(body(host)).not.toBe(USAGE_TEXT);
    expect(page(host)).not.toContain("派工暫停中");
    expect(host.querySelector(".three-col, .m-task")).toBe(article);
  });
});
