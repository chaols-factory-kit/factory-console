// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, Place, Relations, Task } from "../../shared/model.ts";
import { Home } from "../Home.tsx";
import { Providers } from "../Providers.tsx";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { classifyQueued } from "./classify.ts";
import { orderInBox, tasksInBox } from "./PipelineMap.tsx";
import { StationCard } from "./StationDrawer.tsx";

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
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  window.history.replaceState(null, "");
  vi.unstubAllGlobals();
});

const NOW = "2026-01-01T12:00:00Z";
const task = (n: number, box: Box, state: "running" | "waiting" | "queued", title = `任務${n}`, level: Task["severity"]["level"] = "normal"): Task =>
  ({
    number: n,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box, state, since: state === "waiting" ? "2026-01-01T00:00:00Z" : null },
    pulls: [],
    severity: { level, labels: [], conflict: false },
  }) as unknown as Task;

const LONG = "很長的標題".repeat(40);
const TASKS = [
  task(1, "實作", "waiting"),
  task(2, "實作", "running"),
  task(3, "實作", "queued"),
  task(4, "實作", "queued", LONG, null),
  task(5, "審查關卡", "running"),
];

async function mount(tasks: Task[] = TASKS): Promise<HTMLElement> {
  const fetchSpy = vi.fn(async () => new Response("{}", { status: 404 }));
  vi.stubGlobal("fetch", fetchSpy);
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <Home tasks={tasks} now={NOW} />
      </Providers>,
    );
  });
  return host;
}

const head = (host: HTMLElement, box: string): HTMLButtonElement => host.querySelector<HTMLButtonElement>(`[data-box="${box}"] .box-head`)!;
// 抽屜掛在 body 底下，不在 host 裡。
// 一條測試掛兩份時，最後掛的那一份在最後面。
const drawer = (_host: HTMLElement): HTMLElement | null => [...document.querySelectorAll<HTMLElement>(".station-drawer")].at(-1) ?? null;
const click = (el: Element): Promise<void> => act(async () => void (el as HTMLElement).click());

describe("懸浮視窗", () => {
  it("點站開、再點同站收起、點別站換內容；首頁沒有 .station-list", async () => {
    const host = await mount();
    expect(drawer(host)).toBeNull();
    await click(head(host, "實作"));
    expect(drawer(host)!.getAttribute("aria-label")).toBe("實作");
    expect(drawer(host)!.textContent).toContain("4 筆");
    expect(host.querySelector(".station-list")).toBeNull();
    await click(head(host, "審查關卡"));
    expect(drawer(host)!.getAttribute("aria-label")).toBe("審查關卡");
    expect(drawer(host)!.textContent).toContain("1 筆");
    await click(head(host, "審查關卡"));
    expect(drawer(host)).toBeNull();
  });

  it("關閉鈕、Esc、點外面收起；Esc 後焦點回到那一站", async () => {
    const host = await mount();
    await click(head(host, "實作"));
    await click(drawer(host)!.querySelector('[aria-label="關閉"]')!);
    expect(drawer(host)).toBeNull();

    await click(head(host, "實作"));
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(drawer(host)).toBeNull();
    expect(document.activeElement).toBe(head(host, "實作"));

    await click(head(host, "實作"));
    await click(document.body);
    expect(drawer(host)).toBeNull();

    // 點視窗裡面不收起
    await click(head(host, "實作"));
    await click(drawer(host)!.querySelector(".sd-head")!);
    expect(drawer(host)).not.toBeNull();
  });

  it("空站寫沒有任務；視窗裡只有關閉鈕一個 button，沒有「點一筆打開整頁」", async () => {
    const host = await mount();
    await click(head(host, "驗證關卡"));
    expect(drawer(host)!.textContent).toContain("現在沒有任務");
    await click(head(host, "實作"));
    expect(drawer(host)!.textContent).not.toContain("點一筆打開整頁");
    const buttons = [...drawer(host)!.querySelectorAll("button")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["關閉"]);
  });

  it("「不處理」抽屜：每一筆只有卡片，沒有「關掉」「送回分辨」、輸入欄、理由；別的站也沒有；0 筆顯示沒有任務", async () => {
    const wont = (n: number): Task => {
      const t = task(n, "不處理", "queued");
      t.status_labels = ["fac-wont-do"];
      t.line = { stations: [{ station: "分辨", comments: [{ at: NOW, body: `理由${n}` }] }] } as never;
      return t;
    };
    const host = await mount([wont(11), wont(12), ...TASKS]);
    await click(head(host, "不處理"));
    const d = drawer(host)!;
    expect(d.querySelectorAll(".station-card")).toHaveLength(2);
    expect(d.querySelector(".station-card-wrap")).toBeNull();
    const labels = [...d.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).not.toContain("關掉");
    expect(labels).not.toContain("送回分辨");
    expect(d.querySelector("input, textarea")).toBeNull();
    expect(d.textContent).not.toContain("理由11");
    expect(d.textContent).not.toContain("理由12");
    await click(head(host, "實作"));
    expect([...drawer(host)!.querySelectorAll("button")].map((b) => b.textContent)).not.toContain("關掉");
    const empty = await mount(TASKS);
    await click(head(empty, "不處理"));
    expect(drawer(empty)!.textContent).toContain("現在沒有任務");
  });

  it("history.state 記著一站：直接開在那一站；收起後那一格是空的", async () => {
    window.history.replaceState({ other: 1, stationDrawer: { name: "審查關卡", scroll: 0 } }, "");
    const host = await mount();
    expect(drawer(host)!.getAttribute("aria-label")).toBe("審查關卡");
    await click(drawer(host)!.querySelector('[aria-label="關閉"]')!);
    expect(window.history.state?.stationDrawer).toBeUndefined();
    expect(window.history.state?.other).toBe(1);
  });

  it("history.state 的站名不是現有的框就不開", async () => {
    window.history.replaceState({ stationDrawer: { name: "亂寫", scroll: 0 } }, "");
    const host = await mount();
    expect(drawer(host)).toBeNull();
  });
});

describe("StationCard", () => {
  const card = async (t: Task, view?: Parameters<typeof StationCard>[0]["view"]): Promise<HTMLElement> => {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <StationCard task={t} now={NOW} view={view} />
        </Providers>,
      );
    });
    return host;
  };

  it("待決定：編號、等級、等多久；其他寫狀態而且沒有等多久", async () => {
    const w = await card(task(1, "實作", "waiting", "標題", "important"));
    expect(w.textContent).toContain("#1");
    expect(w.textContent).toContain("重要");
    expect(w.querySelector(".age-badge")!.textContent).toContain("已等 12 小時");
    expect(w.querySelector("a")!.getAttribute("href")).toBe("#/task/1");
    expect(w.querySelector("button")).toBeNull();
    expect(w.querySelectorAll("a")).toHaveLength(1);

    const r = await card(task(2, "實作", "running"));
    expect(r.textContent).toContain("進行中");
    expect(r.querySelector(".age-badge")).toBeNull();
    expect(r.querySelector("a")!.getAttribute("href")).toBe("#/task/2");
    const q = await card(task(3, "實作", "queued"));
    expect(q.textContent).toContain("待派工");
    expect(q.querySelector("a")!.getAttribute("href")).toBe("#/task/3");
    const h = await card(task(3, "實作", "queued"), { kind: "waiting", blockers: [] } as never);
    expect(h.textContent).toContain("等待中");
    expect(h.querySelector("a")!.getAttribute("href")).toBe("#/task/3");
    expect(h.textContent).not.toContain("待派工");
  });

  it("沒分級寫還沒分級；很長的標題完整在 DOM 裡", async () => {
    const c = await card(task(4, "實作", "queued", LONG, null));
    expect(c.textContent).toContain("還沒分級");
    expect(c.querySelector(".sc-title")!.textContent).toBe(LONG);
  });

  it("時間算不出寫不知道等多久", async () => {
    const t = task(5, "實作", "waiting");
    t.place!.since = null;
    expect((await card(t)).textContent).toContain("不知道等多久");
  });

  it("PR 開著而且排在合併佇列裡才寫「合併中」，其餘照舊", async () => {
    const withPull = (pull: object): Task => {
      const t = task(6, "驗證關卡", "queued");
      t.pulls = [pull] as never;
      return t;
    };
    const queue = { position: 2, state: "QUEUED" };

    const q = await card(withPull({ number: 7, state: "open", queue }));
    expect(q.querySelector("[data-merging]")!.textContent).toBe("合併中");
    expect(q.textContent).toContain("待派工");

    for (const pull of [{ number: 7, state: "open" }, { number: 7, state: "merged", queue }]) {
      const c = await card(withPull(pull));
      expect(c.querySelector("[data-merging]")).toBeNull();
      expect(c.textContent).not.toContain("合併中");
    }
  });

  // 產線圖的框只畫前幾張，排在佇列裡的排在等廠主的後面，常常只有視窗裡看得到它。
  it("框裡畫不下的那一筆，點開視窗看得到「合併中」", async () => {
    const waiting = [11, 12, 13, 14, 15, 16].map((n) => task(n, "驗證關卡", "waiting"));
    const merging = task(17, "驗證關卡", "queued");
    merging.pulls = [{ number: 18, state: "open", queue: { position: 1, state: "QUEUED" } }] as never;
    const host = await mount([...waiting, merging]);
    expect(host.querySelector('[data-box="驗證關卡"]')!.textContent).not.toContain("#17");
    await click(head(host, "驗證關卡"));
    const found = [...drawer(host)!.querySelectorAll(".station-card")].find((c) => c.textContent!.includes("#17"))!;
    expect(found.textContent).toContain("合併中");
  });
});

const rel = (o: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...o,
});
const loaded = (relations: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations });

type Over = Partial<Task> & { at?: Partial<Place> };
const make = (n: number, over: Over = {}): Task => {
  const { at, ...rest } = over;
  const t = task(n, "實作", "queued");
  t.place = { ...t.place!, blocker_station: true, ...at } as Place;
  return Object.assign(t, rest);
};

// 一張卡：view 照產線圖的分類算，和抽屜裡的一樣。
async function one(t: Task, o: { relations?: RelationsState; all?: Task[]; auto?: boolean } = {}): Promise<HTMLElement> {
  const all = o.all ?? [t];
  const relations = o.relations ?? loaded(Object.fromEntries(all.map((x) => [x.number, rel()])));
  const view = classifyQueued(all, relations).get(t.number);
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <SubtaskProvider tasks={all} relations={relations}>
          <StationCard task={t} now={NOW} view={view} relations={relations} {...(o.auto === undefined ? {} : { auto: o.auto })} />
        </SubtaskProvider>
      </Providers>,
    );
  });
  return host.querySelector<HTMLElement>(".station-card")!;
}

const right = (c: HTMLElement): HTMLElement => c.querySelector<HTMLElement>(".sc-state")!;
// 每一行說明：欄位名與內容。
const notes = (c: HTMLElement): [string, string][] =>
  [...c.querySelectorAll(".sc-note")].map((n) => [n.querySelector(".sc-label")!.textContent!, n.querySelector(".sc-value")!.textContent!]);
const refs = (c: HTMLElement): [string | null, string | null, string | null][] =>
  [...c.querySelectorAll("a.sc-ref")].map((a) => [a.getAttribute("href"), a.getAttribute("title"), a.querySelector(".state-icon")!.getAttribute("aria-label")]);

describe("抽屜的卡：第一行與外框", () => {
  it("左邊依序是編號、等級、自動；不寫 of #N", async () => {
    const t = make(8, { at: { box: "審查關卡", state: "waiting", since: "2026-01-01T09:00:00Z" } });
    const c = await one(t, { auto: true });
    const head = c.querySelector(".sc-head")!;
    expect([...head.querySelectorAll(".task-no, .sev, .auto-mark")].map((e) => e.textContent)).toEqual(["#8", "一般", "自動"]);
    expect((await one(t)).querySelector(".auto-mark")).toBeNull();
    expect(c.querySelector(".of-parent")).toBeNull();
  });

  it("待決定：人像圖示加等多久；異常框寫待決定，不寫等多久", async () => {
    const w = right(await one(make(1, { at: { box: "審查關卡", state: "waiting", since: "2026-01-01T09:00:00Z" } })));
    expect(w.querySelector(".state-icon.waiting")!.getAttribute("aria-label")).toBe("待決定");
    expect(w.querySelector(".age-badge")!.textContent).toBe("已等 3 小時");
    const odd = right(await one(make(2, { at: { box: "異常", state: "waiting", since: "2026-01-01T09:00:00Z" } })));
    expect(odd.textContent).toBe("待決定");
    expect(odd.querySelector(".state-icon.waiting")).not.toBeNull();
    expect(odd.querySelector(".age-badge")).toBeNull();
    const unknown = right(await one(make(3, { at: { box: "審查關卡", state: "waiting", since: null } })));
    expect(unknown.textContent).toBe("不知道等多久");
  });

  it("其他：狀態圖示加文字；等上線、上線中寫在這裡，下面不重寫", async () => {
    expect(right(await one(make(1, { at: { state: "running" } }))).textContent).toBe("進行中");
    expect(right(await one(make(1))).textContent).toBe("待派工");
    for (const [ship, text] of [["waiting", "等上線"], ["running", "上線中"]] as const) {
      const c = await one(make(1, { at: { box: "上線", ship } }));
      expect(right(c).textContent).toBe(text);
      expect(c.textContent!.split(text)).toHaveLength(2);
      expect(notes(c)).toEqual([]);
    }
  });

  it("外框：色條照等級，待決定帶 waiting，等待中帶 holding（補開子任務也算）", async () => {
    const cls = async (t: Task, o?: Parameters<typeof one>[1]): Promise<string[]> => [...(await one(t, o)).classList];
    expect(await cls(make(1, { severity: { level: null, labels: [], conflict: false } }))).toEqual(["station-card", "bar-unrated", "queued"]);
    expect(await cls(make(1, { severity: { level: "major", labels: [], conflict: false }, at: { state: "waiting" } }))).toEqual(["station-card", "bar-major", "waiting"]);
    const parent = make(1, { at: { box: "規格", awaiting_children: true, blocker_station: false, spec_blocks: 3 } });
    expect(await cls(parent, { relations: loaded({ 1: rel({ children: [] }) }) })).toEqual(["station-card", "bar-normal", "queued", "holding"]);
  });

  it("標題完整；合併中與確認是否在合併中在標題下面", async () => {
    const merging = await one(make(1, { title: LONG, pulls: [{ number: 2, state: "open", queue: { position: 1, state: "QUEUED" } }] as never }));
    expect(merging.querySelector(".sc-main > .sc-title")!.textContent).toBe(LONG);
    expect(merging.querySelector(".sc-main > .sc-title + [data-merging]")!.textContent).toBe("合併中");
    const checking = await one(make(1, { queue_check: { status: "pending" } as never, at: { box: "驗證關卡", state: "waiting" } }));
    expect(checking.querySelector(".sc-main > .sc-title + [data-queue-chip]")).not.toBeNull();
  });
});

describe("抽屜的卡：說明", () => {
  it("沒有說明就沒有 div.sc-notes；整張只有一個連結，沒有按鈕", async () => {
    const c = await one(make(1, { at: { state: "running" } }));
    expect(c.querySelector(".sc-notes")).toBeNull();
    expect(c.querySelectorAll("a")).toHaveLength(1);
    expect(c.querySelector("a.sc-main")!.getAttribute("href")).toBe("#/task/1");
    expect(c.querySelector("button")).toBeNull();
  });

  it("原因：有完整理由時整行是指到這一筆的連結，帶 title、Tab 不停", async () => {
    const t = make(9, {
      status_labels: ["fac-review-flagged"],
      waiting_note: { code: "slots-full", reason: "並行的位子滿了，下一輪再派。", human: false } as never,
      at: { box: "審查關卡", state: "waiting" },
    });
    const c = await one(t, { auto: true });
    expect(notes(c)).toEqual([["原因", "工人忙線"]]);
    const line = c.querySelector<HTMLAnchorElement>(".sc-note")!;
    expect(line.tagName).toBe("A");
    expect(line.getAttribute("href")).toBe("#/task/9");
    expect(line.getAttribute("title")).toBe("並行的位子滿了，下一輪再派。");
    expect(line.tabIndex).toBe(-1);
  });

  it("原因沒有完整理由就不是連結；上線沒成功寫在原因", async () => {
    const c = await one(make(1, { at: { box: "上線", state: "waiting", ship: "failed" } }));
    expect(notes(c)).toEqual([["原因", "上線沒成功，看留言"]]);
    expect(c.querySelector(".sc-note")!.tagName).toBe("DIV");
  });

  it("規格與來源", async () => {
    expect(notes(await one(make(1, { at: { box: "規格", spec_stage: "設計" } })))).toEqual([["規格", "設計"]]);
    for (const [from, want] of [["分辨", "分辨站"], ["來源不明", "不明"]] as const) {
      const t = make(1, { status_labels: ["fac-needs-decision"], at: { box: "待裁決", state: "waiting", stopped_from: from } });
      expect(notes(await one(t))).toEqual([["來源", want]]);
    }
    const parked = make(1, { status_labels: ["fac-needs-decision"], body: "先放著，等廠主說開始。", at: { box: "待裁決", state: "waiting" } });
    expect(notes(await one(parked))).toEqual([["來源", "待開工"]]);
  });

  it("等待：擋住者全部列出，各是一個圖示加編號的連結；主任務掛的另外說", async () => {
    const t = make(7);
    const all = [t, make(1), make(2), make(3), make(4), make(5, { at: { state: "running" } })];
    const relations = loaded({
      ...Object.fromEntries(all.map((x) => [x.number, rel()])),
      7: rel({ parent: 1, blocked_by: [2, 3, 4] }),
      1: rel({ blocked_by: [5] }),
    });
    const c = await one(t, { all, relations });
    expect(notes(c)[0]).toEqual(["等待", "#2#3#4#5"]);
    expect(refs(c)).toEqual([
      ["#/task/2", "#2", "待派工"],
      ["#/task/3", "#3", "待派工"],
      ["#/task/4", "#4", "待派工"],
      ["#/task/5", "#5（主任務掛的）", "進行中"],
    ]);
    expect(c.textContent).not.toContain("＋");
  });

  it("等待子任務：全部列出，不寫另 N 筆；子任務筆數另一行", async () => {
    const t = make(1, { at: { box: "規格", awaiting_children: true, blocker_station: false } });
    const all = [t, ...[2, 3, 4, 5].map((n) => make(n, { at: { state: "running", blocker_station: false } }))];
    const relations = loaded({ 1: rel({ children: [2, 3, 4, 5] }), 2: rel(), 3: rel(), 4: rel(), 5: rel() });
    const c = await one(t, { all, relations });
    expect(notes(c)).toEqual([
      ["等待子任務", "#2#3#4#5"],
      ["子任務", "4 筆"],
    ]);
    expect(refs(c)[3]).toEqual(["#/task/5", "#5 進行中", "進行中"]);
    expect(c.textContent).not.toContain("另");
  });

  it("等待：補開子任務與等合併是字，沒有連結", async () => {
    const parent = (blocks: number): Task => make(1, { at: { box: "規格", awaiting_children: true, blocker_station: false, spec_blocks: blocks } });
    const spawning = await one(parent(5), { relations: loaded({ 1: rel() }) });
    expect(notes(spawning)).toEqual([["等待", "規格站補開子任務 0/5"]]);
    const done = make(2, { state: "closed", place: null, pulls: [{ number: 9, state: "open", branch: "task/2" }] as never });
    const p = parent(1);
    done.place = null;
    const merging = await one(p, { all: [p, done], relations: loaded({ 1: rel({ children: [2] }) }) });
    expect(notes(merging)).toEqual([
      ["等待", "子任務都關了，等合併"],
      ["子任務", "1 筆"],
    ]);
    expect(merging.querySelectorAll("a")).toHaveLength(1);
  });

  it("關聯：讀取失敗與占位塊", async () => {
    const failed = await one(make(1), { relations: { phase: "failed", reason: "502" } });
    expect(notes(failed)).toEqual([["關聯", "讀取失敗"]]);
    const pending = await one(make(1, { at: { state: "running" } }), { relations: { phase: "loading" } });
    expect(notes(pending).map((n) => n[0])).toEqual(["關聯"]);
    expect(pending.querySelector('.sc-value [role="status"]')!.getAttribute("aria-label")).toBe("讀取中");
  });

  it("主任務：只有編號是連結；不在清單只寫編號；標題拿掉子任務開頭", async () => {
    const parent = make(100, { title: "主任務的全名", at: { state: "running" } });
    const child = make(101, { title: "demo-x 子任務 2：清單", at: { state: "running" } });
    const relations = loaded({ 100: rel({ children: [101] }), 101: rel({ parent: 100 }) });
    const c = await one(child, { all: [parent, child], relations });
    expect(notes(c)).toEqual([["主任務", "#100 主任務的全名"]]);
    expect([...c.querySelectorAll(".sc-note a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["#100", "#/task/100"]]);
    expect(c.querySelector(".sc-title")!.textContent).toBe("清單");
    expect(c.querySelector("a.sc-main")!.getAttribute("title")).toContain("demo-x 子任務 2：清單");
    const alone = await one(child, { all: [child], relations });
    expect(notes(alone)).toEqual([["主任務", "#100"]]);
  });

  it("順序：原因、規格、來源、等待、關聯、主任務、子任務", async () => {
    const t = make(1, {
      status_labels: ["fac-needs-decision"],
      at: { box: "待裁決", state: "waiting", stopped_from: "實作", ship: "failed", spec_stage: null },
    });
    const c = await one(t, { relations: loaded({ 1: rel({ parent: 100, children: [2] }) }) });
    expect(notes(c).map((n) => n[0])).toEqual(["原因", "來源", "主任務", "子任務"]);
  });
});

describe("抽屜的清單", () => {
  const list = [
    task(1, "實作", "queued", "待派工一般"),
    task(2, "實作", "queued", "等待中重大", "major"),
    task(3, "實作", "waiting", "待決定"),
    task(4, "實作", "running", "進行中"),
    task(5, "實作", "queued", "待派工重要", "important"),
    task(6, "實作", "queued", "擋住者", "normal"),
    task(7, "審查關卡", "running"),
  ];
  list[1]!.place!.blocker_station = true;

  it("只列這一站，順序等於產線圖同一框的 orderInBox", async () => {
    const relations = loaded({ ...Object.fromEntries(list.map((t) => [t.number, rel()])), 2: rel({ blocked_by: [6] }) });
    window.history.replaceState({ stationDrawer: { name: "實作", scroll: 0 } }, "");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <Home tasks={list} now={NOW} relations={relations} />
        </Providers>,
      );
    });
    const want = orderInBox(tasksInBox(list, "實作"), classifyQueued(list, relations)).map((t) => `#${t.number}`);
    expect(want).toEqual(["#4", "#3", "#5", "#1", "#6", "#2"]);
    expect([...drawer(host)!.querySelectorAll(".sc-head .task-no")].map((e) => e.textContent)).toEqual(want);
    expect(drawer(host)!.querySelector(".sd-count")!.textContent).toBe("6 筆");
  });

  it("三種主任務：在等子任務的、等合併的排在最後，還沒開齊的留在待派工", async () => {
    const parents = [
      task(1, "規格", "queued", "在等子任務", "important"),
      task(2, "規格", "queued", "等合併", "normal"),
      task(3, "規格", "queued", "還沒開齊", "normal"),
      task(4, "規格", "queued", "待派工", "normal"),
    ];
    for (const t of parents.slice(0, 3)) t.place = { ...t.place!, awaiting_children: true, spec_blocks: null };
    parents[2]!.place!.spec_blocks = 3;
    const closed = { ...task(21, "實作", "queued"), state: "closed", place: null, pulls: [{ branch: "task/21", state: "open" }] } as unknown as Task;
    const all = [...parents, task(11, "實作", "queued"), closed, task(31, "實作", "queued")];
    const relations = loaded({ 1: rel({ children: [11] }), 2: rel({ children: [21] }), 3: rel({ children: [31] }) });
    window.history.replaceState({ stationDrawer: { name: "規格", scroll: 0 } }, "");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <Home tasks={all} now={NOW} relations={relations} />
        </Providers>,
      );
    });
    const want = orderInBox(tasksInBox(all, "規格"), classifyQueued(all, relations)).map((t) => `#${t.number}`);
    expect(want).toEqual(["#3", "#4", "#1", "#2"]);
    expect([...drawer(host)!.querySelectorAll(".sc-head .task-no")].map((e) => e.textContent)).toEqual(want);
  });
});

describe("請求預算", () => {
  it("開關視窗與換站十次，新增的 fetch 次數是 0", async () => {
    // 帶說明的卡：原因、規格、關聯占位塊。
    const noted = TASKS.map((t) => ({ ...t, status_labels: ["fac-review-flagged"], place: { ...t.place!, spec_stage: "設計" as const } }) as Task);
    noted[0]!.waiting_note = { code: "slots-full", reason: "並行的位子滿了", human: false } as never;
    const host = await mount(noted);
    await click(head(host, "實作"));
    expect(drawer(host)!.querySelector(".sc-notes")).not.toBeNull();
    await click(head(host, "實作"));
    const fetchSpy = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const before = fetchSpy.mock.calls.length;
    for (let i = 0; i < 10; i++) {
      await click(head(host, i % 2 === 0 ? "實作" : "審查關卡"));
      await click(head(host, i % 2 === 0 ? "審查關卡" : "實作"));
      await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    }
    expect(fetchSpy.mock.calls.length - before).toBe(0);
  });
});

describe("樣式", () => {
  const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("position: fixed、有 prefers-reduced-motion 規則、沒有遮罩、標題自動換行", () => {
    expect(css).toMatch(/\.station-drawer\s*\{[^}]*position:\s*fixed;/);
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.station-drawer\s*\{[^}]*transition:\s*none;/);
    expect(css).not.toMatch(/\.station-drawer[-\w]*(backdrop|overlay|mask)/i);
    expect(css).toMatch(/\.sc-title\s*\{[^}]*overflow-wrap:\s*anywhere;/);
  });

  // 一條規則的內容；選擇器要整個對上。
  const block = (selector: string): string => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  };

  it("外框四條：灰框左邊 4px、待決定紫框、等待中虛線、沒分級虛線色條排在最後", () => {
    expect(block(".station-card")).toMatch(/border:\s*1px solid var\(--map-idle-border\);/);
    expect(block(".station-card")).toMatch(/border-left:\s*4px solid var\(--sev-sub\);/);
    for (const [bar, color] of [["major", "--sev-s3"], ["important", "--sev-s2"], ["notice", "--sev-s1"], ["normal", "--sev-sub"]] as const) {
      expect(block(`.station-card.bar-${bar}`)).toContain(`border-left-color: var(${color});`);
    }
    for (const side of ["top", "right", "bottom"]) expect(block(".station-card.waiting")).toContain(`border-${side}-color: var(--map-waiting-border);`);
    expect(block(".station-card.holding")).toMatch(/border-style:\s*dashed dashed dashed solid;/);
    expect(block(".station-card.bar-unrated")).toMatch(/border-left-style:\s*dashed;/);
    const at = (s: string): number => css.indexOf(`\n${s} {`);
    const order = [".station-card", ".station-card.waiting", ".station-card.holding", ".station-card.bar-unrated"].map(at);
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("說明區：分隔線 1px、欄位名欄寬 68px、字 12px、右欄可縮；第一行與擋住者可換行", () => {
    expect(block(".sc-notes")).toMatch(/border-top:\s*1px solid var\(--map-idle-border\);/);
    expect(block(".sc-notes")).toMatch(/font-size:\s*12px;/);
    expect(block(".sc-note")).toMatch(/grid-template-columns:\s*68px minmax\(0, 1fr\);/);
    expect(block(".sc-head")).toMatch(/flex-wrap:\s*wrap;/);
    expect(block(".sc-value")).toMatch(/overflow-wrap:\s*anywhere;/);
    // 擋住者一組不從中間斷，組與組之間是行內元素的換行點。
    expect(block(".sc-ref")).toMatch(/display:\s*inline-flex;/);
  });

  it("整張可以點：鋪滿的那一層、別的連結疊在上面、聚焦框畫在整張卡", () => {
    expect(block(".station-card")).toMatch(/position:\s*relative;/);
    expect(block(".sc-main::after")).toMatch(/position:\s*absolute;/);
    for (const link of [".sc-ref", ".sc-num", "a.sc-note"]) expect(block(link)).toMatch(/position:\s*relative;\s*z-index:\s*1;/);
    expect(block(".sc-main:focus-visible::after")).toMatch(/outline:\s*2px solid var\(--mantine-color-blue-6\);/);
  });

  it("抽屜卡片的顏色全部用變數", () => {
    const rules = css.match(/(?:^|\})\s*[^{}]*\.(?:station-card|sc-)[^{}]*\{[^}]*\}/g) ?? [];
    expect(rules.length).toBeGreaterThan(5);
    expect(rules.join("")).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});
