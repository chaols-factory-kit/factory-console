// @vitest-environment jsdom
// 外迴圈任務在各畫面上的樣子。specs/outer-loop-page 子任務 3。
import { join, resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { addSeedOuter, type SeedOuterKind } from "../../server/source/seed-outer.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { type HandlingCtx, taskHandling } from "../../shared/handling.ts";
import type { Console, GateSettings, LoadEvent, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { toDoneTasks } from "../done/model.ts";
import { PipelineMap } from "../map/PipelineMap.tsx";
import { taskHref } from "../map/taskHref.ts";
import { GithubLinks } from "../mobile/GithubLinks.tsx";
import { MobileDone } from "../mobile/MobileDone.tsx";
import { MobileHome } from "../mobile/MobileHome.tsx";
import { Providers } from "../Providers.tsx";
import { openBlockers } from "../relations/graph.ts";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { computeCards } from "../standing/cells.ts";
import { WaitingList } from "../standing/WaitingList.tsx";
import { DrawerTask } from "../taskDrawer/DrawerTask.tsx";
import { TaskDrawerProvider, useTaskDrawer } from "../taskDrawer/TaskDrawerContext.tsx";
import { TaskLinkDrawer } from "../taskDrawer/TaskLinkDrawer.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");
const NOW = "2026-12-04T12:00:00Z";
const TASK = 9960;

async function outerTask(kind: SeedOuterKind): Promise<Task> {
  const dir = join(SEED, "outer", kind);
  const app = createApp({
    port: 4872,
    repo: "seed/example",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader: addSeedOuter(createSeedSource(SEED), dir),
    outerDir: dir,
    line: {
      table: loadDispatchTable(ROOT),
      account: "seed-owner",
      dispatchRecords: () => ({}),
      traces: () => ({ get: () => [] }),
    },
  });
  const res = await app.request(`/api/tasks/${TASK}`, { headers: { Host: "127.0.0.1:4872" } });
  return (await res.json()) as Task;
}

const decide = await outerTask("decide");
const different = await outerTask("different");
const blocked = await outerTask("blocked");
const rewriting = await outerTask("rewriting");
const unreadable = await outerTask("unreadable-asked");
const done = await outerTask("done");
const closed = await outerTask("closed");
// 開著、不在等廠主，而且貼了高等級：只靠「等不等」排除，看得出來有沒有排。
const busy: Task = { ...(await outerTask("applying")), severity: { level: "major" } as Task["severity"] };

const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "auto", design: "auto", tasks: "auto", review: "auto", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings, parent: () => null };

// 卡片上的三行字。blocked 那一種沒有原稿的字，用外迴圈頁那一句的前後兩半。
const WORDS = [
  [decide, "2 個建議，讓工人少走冤枉路", "看建議，一條一條決定"],
  [different, "工人改的跟建議不一樣", "看改了什麼，決定留哪些"],
  [blocked, "工人停下來了", "等你看"],
  // 自己的狀態檔讀不懂：字照 #3282 的退回留言。
  [unreadable, "讀不到外迴圈的狀態", "打開看原因"],
] as const;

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

beforeEach(() => {
  width = 1280;
  Object.defineProperty(window, "innerWidth", { configurable: true, get: () => width });
  window.history.replaceState(null, "", "/");
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.stubGlobal("fetch", async () => new Response("找不到", { status: 404 }));
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <GateSettingsContext.Provider value={settings}>{node}</GateSettingsContext.Provider>
      </Providers>,
    );
  });
  return host;
}

describe("待決定的卡片", () => {
  it.each(WORDS)("電腦版：%#", async (task, main, action) => {
    const host = await mount(<WaitingList tasks={[task]} now={NOW} />);
    const card = host.querySelector<HTMLAnchorElement>("[data-card]")!;
    expect(card.querySelector(".waiting-box")?.textContent).toBe("工廠外迴圈");
    expect(card.querySelector(".task-no")?.textContent).toBe(`#${TASK}`);
    expect(card.querySelector(".waiting-title")?.textContent).toBe(main);
    expect(card.querySelector(".waiting-what")?.textContent).toBe(action);
    expect(card.getAttribute("href")).toBe("#/outer-loop");
    expect(card.querySelector(".waiting-foot")).toBeNull();
    expect(card.getAttribute("title")).toBeNull();
    expect(card.textContent).not.toContain(task.title);
  });

  it.each(WORDS)("手機版：%#", async (task, main, action) => {
    const host = await mount(<MobileHome tasks={[task]} now={NOW} failure={null} specs={[]} />);
    const card = host.querySelector<HTMLAnchorElement>("a.m-card")!;
    expect(card.querySelector(".m-card-kind")?.textContent).toBe("工廠外迴圈");
    expect(card.querySelector(".m-card-title")?.textContent).toBe(`#${TASK}　${main}`);
    expect(card.querySelector(".m-card-what")?.textContent).toBe(action);
    expect(card.getAttribute("href")).toBe("#/m/outer-loop");
    expect(card.textContent).not.toContain(task.title);
  });

  it("一律親自決定：重寫中任務上沒有待裁決、設定全部自動也一樣", () => {
    expect(rewriting.status_labels).toEqual([]);
    expect(taskHandling(rewriting, ctx)).toBe("owner");
  });
});

describe("進入點", () => {
  it("卡片與圖上的任務連結直接到外迴圈頁", () => {
    expect(taskHref(decide)).toBe("#/outer-loop");
  });

  it("現況卡列出來的那一筆也是", () => {
    const waiting = computeCards([decide], NOW, null).find((c) => c.key === "waiting")!;
    expect(waiting.items.map((i) => i.href)).toEqual(["#/outer-loop"]);
  });

  it("手機的清單沿用電腦版元件，點外迴圈連結換成手機版網址", async () => {
    const host = await mount(
      <GithubLinks repo="o/r">
        <a href="#/outer-loop">那一筆</a>
      </GithubLinks>,
    );
    await act(async () => host.querySelector("a")!.click());
    expect(window.location.hash).toBe("#/m/outer-loop");
  });

  const info: Console = { repo: "o/r", has_credential: false, source: "seed", now: NOW, started_at: NOW };
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: [decide] },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];

  it.each([
    [1280, `#/task/${TASK}`, "#/outer-loop"],
    [390, `#/m/task/${TASK}`, "#/m/outer-loop"],
    [390, `#/m/answer/${TASK}`, "#/m/outer-loop"],
    [390, `#/m/review/${TASK}`, "#/m/outer-loop"],
    [390, `#/m/verify/${TASK}`, "#/m/outer-loop"],
    [390, `#/m/wont-do/${TASK}`, "#/m/outer-loop"],
  ])("寬 %i 打 %s 轉到 %s，不留在任務網址", async (w, from, to) => {
    width = w;
    vi.stubGlobal("fetch", async (input: unknown) =>
      String(input).startsWith("/api/load")
        ? new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""))
        : new Response("找不到", { status: 404 }),
    );
    window.history.replaceState(null, "", `/${from}`);
    const length = window.history.length;
    await mount(<App />);
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(window.location.hash).toBe(to);
    });
    expect(window.history.length).toBe(length);
  });

  it("抽屜只有「打開工廠外迴圈」，沒有回答、退回按鈕", async () => {
    const host = await mount(
      <DrawerTask number={TASK} tasks={[decide]} relations={{ phase: "loading" }} now={NOW} repo="o/r" pollAt={null} seedQuery="" settled />,
    );
    const links = [...host.querySelectorAll("a")];
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["打開工廠外迴圈", "#/outer-loop"]]);
    expect(host.querySelectorAll("button, textarea, input")).toHaveLength(0);
  });

  it("點了「打開工廠外迴圈」，換到那一頁並關掉抽屜", async () => {
    function Open(): ReactNode {
      const drawer = useTaskDrawer();
      return (
        <button type="button" data-open="" onClick={() => drawer!.open(TASK)}>
          開
        </button>
      );
    }
    const host = await mount(
      <TaskDrawerProvider repo="o/r">
        <Open />
        <TaskLinkDrawer tasks={[decide]} relations={{ phase: "loading" }} now={NOW} repo="o/r" pollAt={null} seedQuery="" settled />
      </TaskDrawerProvider>,
    );
    await act(async () => host.querySelector<HTMLButtonElement>("[data-open]")!.click());
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent === "打開工廠外迴圈")!;
    await act(async () => link.click());
    expect(window.location.hash).toBe("#/outer-loop");
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });

  it("手機的抽屜連到手機版那一頁", async () => {
    width = 390;
    const host = await mount(
      <DrawerTask number={TASK} tasks={[decide]} relations={{ phase: "loading" }} now={NOW} repo="o/r" pollAt={null} seedQuery="" settled />,
    );
    expect(host.querySelector("a")?.getAttribute("href")).toBe("#/m/outer-loop");
  });
});

describe("不在等廠主的那一筆不出現在別的地方", () => {
  it("現況卡", () => {
    expect(busy.place).toBeNull();
    for (const card of computeCards([busy], NOW, null)) expect(card.items.map((i) => i.number), card.key).toEqual([]);
  });

  it("產線圖照現在的框畫：等廠主的那一筆也不上圖", async () => {
    const cards = async (task: Task): Promise<number> =>
      (await mount(<PipelineMap tasks={[task]} now={NOW} onPick={() => {}} />)).querySelectorAll(".map-card").length;
    // 對照組：同一筆放在現有的框會畫出卡片。
    expect(await cards({ ...decide, place: { ...decide.place!, box: "待裁決" } })).toBe(1);
    expect(await cards(decide)).toBe(0);
  });

  it("產線圖底下的已完成筆數", async () => {
    expect(closed.state).toBe("closed");
    const host = await mount(<PipelineMap tasks={[closed, done]} now={NOW} onPick={() => {}} />);
    expect(host.querySelector(".map-done")?.textContent).toBe("已完成 0 筆");
  });

  it("完成清單", async () => {
    const loaded = { phase: "loaded", status: "ok", relations: {} } as const;
    expect(toDoneTasks([closed], loaded, true)).toEqual({ status: "ok", tasks: [] });
    const host = await mount(<MobileDone tasks={[closed]} repo="o/r" failure={null} relations={loaded} settled now={NOW} />);
    expect(host.textContent).toContain("這段時間沒有符合的任務");
    expect(host.textContent).not.toContain("看全部");
  });

  it("關係圖的擋住者", () => {
    expect(openBlockers([TASK], [busy])).toEqual([]);
    expect(openBlockers([TASK], [decide])).toEqual([TASK]);
  });
});
