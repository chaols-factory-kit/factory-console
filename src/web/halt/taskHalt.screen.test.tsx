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
import { createLineContext } from "../../server/main.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { App } from "../App.tsx";
import type { SpecState } from "../detail/Now.tsx";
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

async function mount(
  kind: "desktop" | "mobile",
  task: Task,
  halt: DispatchHalt | null,
  relations: RelationsState = loaded,
  settled = true,
  { all = tasks, spec }: { all?: Task[]; spec?: SpecState } = {},
): Promise<Page> {
  width = kind === "mobile" ? 390 : 1280;
  const list = all.map((t) => (t.number === task.number ? task : t));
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
                <TaskPage number={task.number} raw={String(task.number)} tasks={list} now={NOW} repo="seed/example" relation={relation} relations={relations} {...(spec === undefined ? {} : { spec })} />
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

// #3335 讓等子任務的主任務預設開「子任務」。子任務都關了在等收尾的，派工暫停的字仍照現在的站寫。
describe("子任務都關了、在等收尾的主任務", () => {
  const task: Task = { ...PARENT, place: { ...PARENT.place!, spec_blocks: 0 } };
  const kids = relationOf(loaded, PARENT.number);
  const numbers = kids?.status === "ok" ? kids.children : [];
  const all = tasks.map((t): Task => (numbers.includes(t.number) ? { ...t, state: "closed", pulls: [] } : t));

  it("電腦版：開「子任務」，左欄的規格寫派工暫停中", async () => {
    const { host } = await mount("desktop", task, USAGE, loaded, true, { all });
    expect(host.querySelector("[data-task-station]")?.getAttribute("data-task-station")).toBe("subtasks");
    expect(railNote(host, "spec")).toBe("派工暫停中");
  });

  it("手機版：開「子任務」，頂端那一行與步驟列寫派工暫停中", async () => {
    const { host } = await mount("mobile", task, USAGE, loaded, true, { all });
    expect(host.querySelector('.m-stepper [data-step="subtasks"] button')?.getAttribute("aria-current")).toBe("true");
    expect(mobileNote(host, "spec")).toBe("派工暫停中");
    expect(text(host, ".m-task-status")).toContain("派工暫停中");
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

  // 「已經幾分」「已等幾分」讀現在的時間。固定住，兩次畫的才是同一個時間。afterEach 會還原。
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(NOW));
  });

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

// 跟預覽同一份接法：執行紀錄與派工等待檔都讀得到。上面那一份沒接這兩樣，所以看不到缺原因的那幾筆。
const preview = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(join(ROOT, "seed")),
  seedDir: join(ROOT, "seed"),
  line: createLineContext({ source: "seed", local_path: ROOT }, ROOT, "seed-owner"),
});
const previewTasks = ((await (await preview.request("/api/tasks", HOST)).json()) as { tasks: Task[] }).tasks;

describe("左欄寫派工暫停中的，中間一定寫原因", () => {
  let pending: Promise<unknown>[] = [];
  beforeEach(() => {
    pending = [];
    vi.stubGlobal("fetch", (input: unknown) => {
      const response = Promise.resolve(preview.request(String(input), HOST));
      pending.push(response);
      return response;
    });
  });

  // 等到畫面發出去的請求都回來、也沒有新的。
  const settle = async (): Promise<void> => {
    let seen = -1;
    while (seen !== pending.length) {
      seen = pending.length;
      await act(async () => {
        await Promise.all(pending);
        await new Promise((r) => setTimeout(r, 0));
      });
    }
  };
  const open = async (kind: "desktop" | "mobile", n: number, halt: DispatchHalt | null, spec?: SpecState): Promise<Page> => {
    cleanupTestRoots();
    document.body.innerHTML = "";
    const task = previewTasks.find((t) => t.number === n)!;
    const shown = await mount(kind, task, halt, loaded, true, { all: previewTasks, ...(spec === undefined ? {} : { spec }) });
    await settle();
    return shown;
  };
  const relabeled = (host: HTMLElement): boolean =>
    [...host.querySelectorAll(".three-col-left .line-tab-why, .m-stepper .line-tab-why")].some((e) => e.textContent!.includes("派工暫停中"));
  const notes = (host: HTMLElement): (string | null)[] => [...host.querySelectorAll("[data-wait-body]")].map((e) => e.textContent);
  const expanded = (host: HTMLElement): number => host.querySelectorAll("[data-stepper-body]").length;

  // 前九筆是驗證站找不到原因的；715、9151、9940 是其他沒排出「待派工」的；後三筆本來就有。
  const QUEUED = [9725, 118, 9703, 2381, 9781, 2473, 512, 401, 115, 715, 9151, 9940, 9718, 804, 1302];

  it.each(["desktop", "mobile"] as const)("%s：每一筆都剛好寫一段原因", async (kind) => {
    const found: [number, boolean, (string | null)[]][] = [];
    for (const n of QUEUED) {
      const { host } = await open(kind, n, USAGE);
      found.push([n, relabeled(host), notes(host)]);
    }
    expect(found).toEqual(QUEUED.map((n) => [n, true, [USAGE_TEXT]]));
  }, 60_000);

  it.each(["desktop", "mobile"] as const)("%s：原本展開的那一步照樣展開，恢復後跟沒有暫停時一樣", async (kind) => {
    for (const n of [9725, 2381, 9781]) {
      const before = await open(kind, n, null);
      const original = page(before.host);
      const opened = expanded(before.host);
      const { host, show } = await open(kind, n, USAGE);
      expect([n, expanded(host)]).toEqual([n, opened + 1]);
      await show(null);
      await settle();
      expect([n, page(host)]).toEqual([n, original]);
    }
  });

  it.each(["desktop", "mobile"] as const)("%s：還沒有任何紀錄的，不寫「還沒有東西可看」", async (kind) => {
    const { host, show } = await open(kind, 512, USAGE);
    expect(page(host)).not.toContain("還沒有東西可看");
    await show(null);
    expect(page(host)).toContain("還沒有東西可看");
  });

  // 9951 工人失敗、9952 工人停下來了。「標籤沒變」預覽沒有分辨站的例子，拿 9952 換代號。
  it.each(["desktop", "mobile"] as const)("%s：分辨站要廠主出手的，跟沒有暫停時一樣，不寫會接著排", async (kind) => {
    for (const n of [9951, 9952]) {
      const before = await open(kind, n, null);
      const original = page(before.host);
      const { host } = await open(kind, n, USAGE);
      expect([n, page(host)]).toEqual([n, original]);
      expect(page(host)).not.toContain("恢復後會接著排");
    }
  });

  it.each(["desktop", "mobile"] as const)("%s：分辨站的工人記成往前了、標籤沒變，跟沒有暫停時一樣", async (kind) => {
    const task = previewTasks.find((t) => t.number === 9952)!;
    const stuck = { ...task, waiting_note: { code: "advanced-stuck", human: false, reason: "標籤沒變" } } as Task;
    const before = await mount(kind, stuck, null, loaded, true, { all: previewTasks });
    await settle();
    const original = page(before.host);
    cleanupTestRoots();
    document.body.innerHTML = "";
    const { host } = await mount(kind, stuck, USAGE, loaded, true, { all: previewTasks });
    await settle();
    expect(notes(host)).toEqual(["工人記成往前了，標籤卻還是派它時那一個"]);
    expect(page(host)).toBe(original);
  });

  it.each(["desktop", "mobile"] as const)("%s：等上線而上線站已經有留言：「待派工」那一步照樣展開", async (kind) => {
    const task = previewTasks.find((t) => t.number === SHIP.number)!;
    const comment = { body: "派工：上一次部署的紀錄", at: NOW, impersonated: false, from_account: true };
    const stations = task.line.stations.map((s) => (s.station === "上線" ? { ...s, comments: [comment] } : s));
    const { host } = await mount(kind, { ...task, line: { ...task.line, stations } } as Task, USAGE, loaded, true, { all: previewTasks });
    await settle();
    expect(page(host)).toContain("部署結果");
    expect(notes(host)).toEqual([USAGE_TEXT]);
  });

  // 子任務的左欄不列分辨與規格（specs/left-column-by-kind 需求 2），停在分辨站的子任務照樣要看得到原因。
  const CHILDREN_IN_TRIAGE = [218, 517, 713, 714, 719, 721, 722];
  const head = (host: HTMLElement): string | null => text(host, ".m-task-status");
  const triageStep = (host: HTMLElement): Element | null => host.querySelector('.three-col-left [data-step="triage"], .m-stepper [data-step="triage"]');

  it.each(["desktop", "mobile"] as const)("%s：停在分辨站的子任務，中間寫「待派工」與原因，左欄照舊不列分辨", async (kind) => {
    const found: [number, boolean, boolean, (string | null)[]][] = [];
    for (const n of CHILDREN_IN_TRIAGE) {
      const { host } = await open(kind, n, USAGE);
      const content = text(host, kind === "desktop" ? ".three-col-mid" : "#m-step-content") ?? "";
      found.push([n, triageStep(host) !== null, content.includes("待派工"), notes(host)]);
    }
    expect(found).toEqual(CHILDREN_IN_TRIAGE.map((n) => [n, false, true, [USAGE_TEXT]]));
  }, 60_000);

  it("手機版：停在分辨站的子任務，頂端那一行寫派工暫停中，恢復後跟沒有暫停時一樣", async () => {
    const before = await open("mobile", 713, null);
    const original = page(before.host);
    expect(head(before.host)).toBe("分辨");
    const { host, show } = await open("mobile", 713, USAGE);
    expect(head(host)).toBe("分辨，派工暫停中");
    await show(null);
    await settle();
    expect(page(host)).toBe(original);
  });

  it("手機版：沒有回報時頂端那一行照舊，中間寫表上的字", async () => {
    const { host } = await open("mobile", 713, SILENT);
    expect(head(host)).toBe("分辨");
    expect(notes(host)).toEqual([SILENT_TEXT]);
  });

  it.each(["desktop", "mobile"] as const)("%s：停在分辨站的子任務而工人失敗，跟沒有暫停時一樣", async (kind) => {
    const task = previewTasks.find((t) => t.number === 713)!;
    const failed = { ...task, waiting_note: { code: "worker-failed", human: true, reason: "工人失敗" } } as Task;
    const before = await mount(kind, failed, null, loaded, true, { all: previewTasks });
    await settle();
    const original = page(before.host);
    cleanupTestRoots();
    document.body.innerHTML = "";
    const { host } = await mount(kind, failed, USAGE, loaded, true, { all: previewTasks });
    await settle();
    expect(page(host)).toBe(original);
  });

  it("分辨站最後一輪的紀錄是失敗而派工沒記失敗：電腦版中間也寫原因", async () => {
    const { waiting_note: _, ...task } = previewTasks.find((t) => t.number === 9951)!;
    const failed = { n: 1, station: "分辨", started_at: "2026-12-22T09:00:40Z", result: "failure", log: "none" };
    vi.stubGlobal("fetch", (input: unknown) => {
      const path = String(input);
      const response = path.startsWith("/api/tasks/9951/runs")
        ? Promise.resolve(new Response(JSON.stringify({ status: "ok", runs: [failed], more: false })))
        : Promise.resolve(preview.request(path, HOST));
      pending.push(response);
      return response;
    });
    const { host } = await mount("desktop", task as Task, USAGE, loaded, true, { all: previewTasks });
    await settle();
    expect(relabeled(host)).toBe(true);
    expect(notes(host)).toEqual([USAGE_TEXT]);
  });

  it("規格三道都核准、在等拆子任務：電腦版中間也寫原因", async () => {
    const approved = { generated: true, approved: true };
    const file = (content: string): { content: string; sha: string } => ({ content, sha: content });
    const spec: SpecState = {
      phase: "loaded",
      feature: {
        name: "halt-demo",
        issue: 1302,
        spec_json: file(JSON.stringify({ approvals: { requirements: approved, design: approved, tasks: approved } })),
        files: { "requirements.md": file("需求全文"), "design.md": file("設計全文"), "tasks.md": file("- [ ] 1. 一項") },
      },
    };
    const { host, show } = await open("desktop", 1302, USAGE, spec);
    expect(notes(host)).toEqual([USAGE_TEXT]);
    await show(null);
    expect(notes(host)).toEqual([]);
  });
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
