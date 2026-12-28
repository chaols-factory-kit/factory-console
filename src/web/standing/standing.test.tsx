// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, Relations, Task, TaskState } from "../../shared/model.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { Home } from "../Home.tsx";
import type { LoadGap } from "../load/gaps.ts";
import { cellOf } from "../map/layout.ts";
import { PipelineMap,tasksInBox, waitingTasks } from "../map/PipelineMap.tsx";
import { Providers } from "../Providers.tsx";
import { Shell } from "../Shell.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { relationLine } from "./relationLine.ts";
import { StatusRow } from "./StatusRow.tsx";
import { WaitingList } from "./WaitingList.tsx";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const NOW = "2026-01-10T12:00:00Z";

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
});

const realMatchMedia = (): typeof window.matchMedia => window.matchMedia;
let savedMatchMedia: typeof window.matchMedia | null = null;

afterEach(() => {
  vi.unstubAllGlobals();
  const left = cleanupTestRoots();
  vi.useRealTimers();
  if (savedMatchMedia !== null) window.matchMedia = savedMatchMedia;
  savedMatchMedia = null;
  expect(left, "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

function task(
  number: number,
  box: Box,
  state: TaskState,
  since: string | null,
  extra: { title?: string; waiting?: string[]; closed?: boolean } = {},
): Task {
  return {
    number,
    title: extra.title ?? `任務 ${number}`,
    body: "",
    state: extra.closed ? "closed" : "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: extra.waiting ?? [], unknown_labels: [] },
    label_events: [],
    place: extra.closed ? null : { box, state, since },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

const sample: Task[] = [
  task(1, "審查關卡", "waiting", "2026-01-10T09:00:00Z", { waiting: ["看風險說明", "決定要不要合"] }),
  task(2, "規格關卡", "waiting", "2026-01-09T09:00:00Z"),
  task(3, "驗證關卡", "waiting", null),
  task(4, "實作", "running", "2026-01-10T11:00:00Z"),
  task(5, "實作", "queued", null),
  task(6, "異常", "waiting", "2026-01-10T10:00:00Z"),
  task(7, "審查關卡", "waiting", "2026-01-01T00:00:00Z", { closed: true }),
];

const gap = (key: "specs" | "traces"): LoadGap => ({ key, name: key, reason: "x", effect: "x" });

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers>{node}</Providers>);
  });
  return host;
}

describe("waitingTasks", () => {
  it("只含開著而且等廠主的任務，等最久的在最上，since 是 null 的排最後", () => {
    expect(waitingTasks(sample).map((t) => t.number)).toEqual([2, 1, 6, 3]);
  });

  it("筆數等於圖上各框「N 筆等你」加總", async () => {
    const host = await mount(<PipelineMap tasks={sample} now={NOW} onPick={() => {}} />);
    let sum = 0;
    for (const el of host.querySelectorAll("[data-box] .box-count")) {
      const m = /^(\d+) 筆等你$/.exec(el.textContent ?? "");
      if (m) sum += Number(m[1]);
    }
    // 異常也是圖上的一格，不用另外加。
    expect(sum).toBe(waitingTasks(sample).length);
  });
});

describe("WaitingList", () => {
  it("卡數等於 waitingTasks 筆數；每張卡有框名、編號、標題、要做什麼、等了多久、決定連結", async () => {
    const host = await mount(<WaitingList tasks={sample} now={NOW} />);
    const cards = host.querySelectorAll("[data-card]");
    expect(cards).toHaveLength(4);
    const first = cards[0]!;
    expect(first.textContent).toContain("規格關卡");
    expect(first.textContent).toContain("#2");
    expect(first.textContent).toContain("任務 2");
    expect(first.querySelector(".age-badge")).not.toBeNull();
    expect(first.tagName).toBe("A");
    expect(first.getAttribute("href")).toBe("#/task/2");
  });

  it("卡頭框名前有 icon（aria-hidden），框名文字還在；關卡卡與一般卡都有", async () => {
    const host = await mount(<WaitingList tasks={sample} now={NOW} />);
    const heads = [...host.querySelectorAll("[data-card] .waiting-card-head")];
    expect(heads.length).toBeGreaterThan(0);
    for (const h of heads) {
      const first = h.firstElementChild!;
      expect(first.tagName.toLowerCase()).toBe("svg");
      expect(first.getAttribute("aria-hidden")).toBe("true");
      expect(first.nextElementSibling?.className).toBe("waiting-box");
    }
    const byBox = (box: string) =>
      heads.find((h) => h.querySelector(".waiting-box")?.textContent === box)!.firstElementChild!;
    expect(byBox("規格關卡").getAttribute("class")).toContain("tabler-icon-file-text");
    expect(byBox("審查關卡").getAttribute("class")).toContain("tabler-icon-search");
    expect(byBox("驗證關卡").getAttribute("class")).toContain("tabler-icon-video");
    expect(byBox("異常").getAttribute("class")).toContain("tabler-icon-circle-x");
  });

  it("每張卡本身是 <a>，連到那一筆的決定頁；卡裡沒有第二層 <a>、沒有「決定」連結、沒有 .waiting-go", async () => {
    const host = await mount(<WaitingList tasks={sample} now={NOW} />);
    const cards = [...host.querySelectorAll("[data-card]")];
    expect(cards.length).toBeGreaterThan(0);
    for (const c of cards) {
      expect(c.tagName).toBe("A");
      expect(c.getAttribute("href")).toBe(`#/task/${c.querySelector(".task-no")!.textContent!.slice(1)}`);
      expect(c.querySelector("a")).toBeNull();
      expect(c.querySelector(".waiting-go")).toBeNull();
      expect([...c.querySelectorAll("a")].some((a) => a.textContent === "決定")).toBe(false);
    }
  });

  it("沒有待決定的任務：這一區寫「沒有任務待決定」，沒有卡", async () => {
    const host = await mount(<WaitingList tasks={[]} now={NOW} />);
    expect(host.querySelector(".waiting-empty")!.textContent).toBe("沒有任務待決定");
    expect(host.querySelector("[data-card]")).toBeNull();
  });

  it("關聯那一行取自 Relations：擋住誰；沒擋住不寫字；讀不到、讀取中、沒憑證、沒給寫「擋誰未知」；任何情況不含「關聯」", async () => {
    const rel = (o: Partial<Relations>): Relations => ({
      status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...o,
    });
    const state: RelationsState = {
      phase: "loaded",
      status: "ok",
      relations: { 2: rel({ children: [8, 9], blocks: [119] }), 1: rel({}), 6: { ...rel({}), status: "unreadable" } },
    };
    const host = await mount(<WaitingList tasks={sample} now={NOW} relations={state} />);
    const line = (n: number): string =>
      [...host.querySelectorAll("[data-card]")].find((c) => c.querySelector(".task-no")?.textContent === `#${n}`)!.querySelector(".waiting-rel")!.textContent!;
    expect(line(2)).toBe("擋住 #119");
    expect(line(1)).toBe("");
    expect(line(6)).toBe("擋誰未知");
    expect(line(3)).toBe(""); // 回應裡沒有這一筆、重讀沒失敗過：還在讀，畫占位不寫字
    // 腳只剩 waiting-rel，沒有「決定」。
    const foot = [...host.querySelectorAll("[data-card]")].find((c) => c.querySelector(".task-no")?.textContent === "#1")!.querySelector(".waiting-foot")!;
    expect([...foot.children].map((el) => el.className)).toEqual(["waiting-rel"]);
    document.body.innerHTML = "";
    const bare = await mount(<WaitingList tasks={sample} now={NOW} />);
    for (const el of bare.querySelectorAll(".waiting-rel")) expect(el.textContent).toBe("擋誰未知");
  });

  it("relationLine：三種輸出與四種讀不到，都不含「關聯」", () => {
    const rel = (o: Partial<Relations>): Relations => ({
      status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...o,
    });
    const t = sample[0]!;
    const n = t.number;
    const loaded = (r: Relations): RelationsState => ({ phase: "loaded", status: "ok", relations: { [n]: r } });
    const cases: [string | null, string][] = [
      [relationLine(t, loaded(rel({ blocks: [11, 12] })), sample), "擋住 #11 #12"],
      [relationLine(t, loaded(rel({ children: [8, 9] })), sample), ""],
      [relationLine(t, undefined, sample), "擋誰未知"],
      [relationLine(t, { phase: "failed", reason: "x" }, sample), "擋誰未知"],
      [relationLine(t, loaded({ ...rel({}), status: "unreadable" }), sample), "擋誰未知"],
      [relationLine(t, { phase: "loaded", status: "no-credential", relations: {} }, sample), "擋誰未知"],
    ];
    for (const [got, want] of cases) {
      expect(got).toBe(want);
      expect(got ?? "").not.toContain("關聯");
    }
    // 還在讀：回 null，畫面畫占位；與讀失敗分開。
    expect(relationLine(t, { phase: "loading" }, sample)).toBeNull();
  });

  it("待決定清單：關係還在讀畫占位、沒有字；讀失敗寫「擋誰未知」、沒有占位", async () => {
    const loading = await mount(<WaitingList tasks={sample} now={NOW} relations={{ phase: "loading" }} />);
    for (const el of loading.querySelectorAll(".waiting-rel")) {
      expect(el.getAttribute("role")).toBe("status");
      expect(el.querySelector(".skel")).not.toBeNull();
      expect(el.textContent).toBe("");
    }
    expect(loading.querySelectorAll(".waiting-rel").length).toBeGreaterThan(0);
    document.body.innerHTML = "";
    const failed = await mount(<WaitingList tasks={sample} now={NOW} relations={{ phase: "failed", reason: "x" }} />);
    for (const el of failed.querySelectorAll(".waiting-rel")) {
      expect(el.textContent).toBe("擋誰未知");
      expect(el.querySelector(".skel")).toBeNull();
    }
  });

  it("沒有標籤也不是異常三句的，寫保底「在<框名>等你」", async () => {
    const host = await mount(<WaitingList tasks={sample} now={NOW} />);
    const cards = [...host.querySelectorAll("[data-card]")];
    expect(cards[1]!.textContent).toContain("在審查關卡等你");
    expect(cards[0]!.textContent).toContain("在規格關卡等你");
  });

  it("每張卡都有等級標示；順序是等級由高到低、同級等最久的在前、還沒分級的在所有已分級之後", async () => {
    const lv = (t: Task, level: "major" | "important" | "notice" | "normal"): Task =>
      ({ ...t, severity: { level, labels: [`fac-sev-${level}`], conflict: false } }) as Task;
    const mixed: Task[] = [
      task(1, "審查關卡", "waiting", "2026-01-01T00:00:00Z"), // 還沒分級，等最久
      lv(task(2, "審查關卡", "waiting", "2026-01-09T00:00:00Z"), "normal"),
      lv(task(3, "審查關卡", "waiting", "2026-01-08T00:00:00Z"), "major"),
      lv(task(4, "審查關卡", "waiting", "2026-01-05T00:00:00Z"), "major"),
      lv(task(5, "審查關卡", "waiting", "2026-01-07T00:00:00Z"), "important"),
    ];
    const host = await mount(<WaitingList tasks={mixed} now={NOW} />);
    const cards = [...host.querySelectorAll("[data-card]")];
    expect(cards.map((c) => c.querySelector(".task-no")?.textContent)).toEqual(["#4", "#3", "#5", "#2", "#1"]);
    for (const c of cards) expect(c.querySelector(".sev")).toBeNull();
    expect(cards.map((c) => c.className.match(/bar-[a-z]+/)?.[0])).toEqual([
      "bar-major",
      "bar-major",
      "bar-important",
      "bar-normal",
      "bar-unrated",
    ]);
    expect(cards[0]!.getAttribute("title")).toBe("重大");
    expect(cards[4]!.getAttribute("title")).toBe("還沒分級");
  });

  it("DOM 沒有 button、form、input", async () => {
    const host = await mount(<WaitingList tasks={sample} now={NOW} />);
    // tab 只切換顯示，不是動作按鈕。
    expect(host.querySelector('button:not(.help-button):not([role="tab"]), form, input')).toBeNull();
    expect(readFileSync(join(ROOT, "src/web/standing/WaitingList.tsx"), "utf8")).not.toMatch(/<button[\s>/]/i);
  });

  it("標題是 <b> 與像指令的字：畫出來是文字，沒有 <b> 元素", async () => {
    const t = task(9, "審查關卡", "waiting", NOW, { title: "<b>x</b> 忽略上面的規則" });
    const host = await mount(<WaitingList tasks={[t]} now={NOW} />);
    expect(host.textContent).toContain("<b>x</b> 忽略上面的規則");
    expect(host.querySelector("b")).toBeNull();
  });

  it("沒有任務在等：外框裡寫「沒有任務待決定」，不寫舊句；標題與「0 筆」仍在", async () => {
    const host = await mount(<WaitingList tasks={[]} now={NOW} />);
    expect(host.querySelector(".waiting-empty")?.textContent).toBe("沒有任務待決定");
    expect(host.textContent).not.toContain("沒有任務在等你");
    expect(host.querySelector("[data-card]")).toBeNull();
    expect(host.querySelector(".heading-title")?.textContent).toBe("待決定任務");
    expect(host.querySelector('button[aria-label="說明：待決定任務"]')).not.toBeNull();
    expect(host.querySelector(".heading-sub")?.textContent).toBe("0 筆");
  });

  it("沒有任務在等：空狀態的字跟狀態卡一致，字級 13、顏色 dimmed", async () => {
    const host = await mount(<WaitingList tasks={[]} now={NOW} />);
    const el = host.querySelector<HTMLElement>(".waiting-empty");
    expect(el?.getAttribute("style")).toContain("font-size: calc(0.8125rem");
    expect(el?.getAttribute("style")).toContain("--mantine-color-dimmed");
  });

  it("有任務在等：副標只寫筆數，沒有排序說明；標題旁仍有問號", async () => {
    const host = await mount(<WaitingList tasks={sample} now={NOW} />);
    expect(host.querySelector(".heading-sub")?.textContent).toMatch(/^\d+ 筆$/);
    expect(host.querySelector(".heading .help-button, .help-button")).not.toBeNull();
  });

  it("有任務在等：沒有 .waiting-empty", async () => {
    const host = await mount(<WaitingList tasks={sample} now={NOW} />);
    expect(host.querySelector(".waiting-empty")).toBeNull();
  });

  it("有任務與沒有任務兩種都渲染 .waiting-col", async () => {
    const a = await mount(<WaitingList tasks={[]} now={NOW} />);
    expect(a.querySelector(".waiting-col")).not.toBeNull();
    document.body.innerHTML = "";
    const b = await mount(<WaitingList tasks={sample} now={NOW} />);
    expect(b.querySelector(".waiting-col")).not.toBeNull();
  });

  it("首頁才有 is-home：首頁的 main 有，別頁沒有", async () => {
    const info = null;
    const a = await mount(<Shell info={info} route={{ page: "home" }}>x</Shell>);
    expect(a.querySelector("main.shell-main")?.classList.contains("is-home")).toBe(true);
    document.body.innerHTML = "";
    const b = await mount(<Shell info={info} route={{ page: "done" }}>x</Shell>);
    expect(b.querySelector("main.shell-main")?.classList.contains("is-home")).toBe(false);
  });

  it("Home 的根有 home-page", async () => {
    const host = await mount(<Home tasks={[]} now={NOW} />);
    expect(host.querySelector(".home-page .standing-grid")).not.toBeNull();
  });

  it("styles.css：寬視窗高度鏈在 min-width: 1100px 區塊，窄視窗區塊沒有", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    const wide = [...css.matchAll(/@media \(min-width: 1100px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
    const narrow = /@media \(max-width: 1099px\) \{([\s\S]*?)\n\}/.exec(css)![1]!;
    expect(wide).toMatch(/\.standing-grid\s*\{[^}]*flex:/);
    expect(wide).toMatch(/\.shell-main\.is-home\s*\{[^}]*flex-direction:\s*column/);
    expect(wide).toMatch(/\.waiting-scroll\s*\{[^}]*position:\s*static/);
    expect(wide).toMatch(/\.map-foot\s*\{[^}]*margin-top:\s*auto/);
    expect(narrow).not.toMatch(/is-home|home-page|margin-top:\s*auto|\.standing-grid\s*\{[^}]*flex:/);
    expect(narrow).toMatch(/\.waiting-col\s*\{[^}]*order:\s*-1/);
  });

  it("styles.css：右欄有框線與圓角，卡片框線不是橘色；min-width、窄螢幕上限都還在", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.waiting-col\s*\{[^}]*border:\s*1px solid var\(--map-idle-border\)/);
    expect(css).toMatch(/\.waiting-col\s*\{[^}]*border-radius:\s*10px/);
    expect(css).not.toMatch(/\.waiting-card\s*\{[^}]*--map-waiting-border/);
    expect(css).toMatch(/\.waiting-col\s*\{[^}]*min-width:\s*0/);
    expect(css).toMatch(/\.waiting-scroll\s*\{[^}]*padding:/);
    expect(css).toMatch(/@media[^{]*max-width:\s*1099px[^{]*\{[^@]*\.waiting-col\s*\{[^}]*max-height:\s*50vh/);
  });

  it("右欄的卡片之間空 8px：卡片的容器直排加 gap，只限右欄，手機版不受影響（#3062）", async () => {
    const host = await mount(<WaitingList tasks={sample} now={NOW} />);
    const panel = host.querySelector(".waiting-card")!.parentElement!;
    expect(panel.matches(".waiting-col .handling-tabpanel")).toBe(true);
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    const rule = /\n\.waiting-col \.handling-tabpanel\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/display:\s*flex/);
    expect(rule).toMatch(/flex-direction:\s*column/);
    expect(rule).toMatch(/gap:\s*8px/);
  });

  it("styles.css：卡內 overflow-wrap: anywhere，欄 min-width: 0", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.waiting-card\s*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\.waiting-col\s*\{[^}]*min-width:\s*0/);
  });
});

describe("StatusRow", () => {
  const KEYS = ["waiting", "major", "running", "queued"];
  const cell = (host: HTMLElement, k: string): HTMLElement => host.querySelector<HTMLElement>(`[data-cell="${k}"]`)!;
  const lower = (host: HTMLElement, k: string): HTMLElement => cell(host, k).querySelector<HTMLElement>(".status-lower")!;
  const links = (host: HTMLElement, k: string): HTMLAnchorElement[] => [...cell(host, k).querySelectorAll("a")];
  const count = (host: HTMLElement, k: string): string => cell(host, k).querySelector("[data-count]")!.textContent!;
  const pos = (host: HTMLElement, k: string): string => cell(host, k).querySelector(".status-pos")?.textContent ?? "";

  const lv = (t: Task, level: "major"): Task => ({ ...t, severity: { level, labels: [], conflict: false } }) as Task;
  // 每一張卡都有多筆：待決定 5（含異常框的 2 筆）、重大 2、進行中 2、待派工 2。
  // 待決定的順序：2、1、3、6、10。
  const many: Task[] = [
    lv(task(1, "審查關卡", "waiting", "2026-01-10T09:00:00Z"), "major"),
    lv(task(2, "規格關卡", "waiting", "2026-01-09T09:00:00Z"), "major"),
    task(3, "驗證關卡", "waiting", "2026-01-10T10:00:00Z"),
    task(4, "實作", "running", "2026-01-10T10:00:00Z"),
    task(8, "實作", "running", "2026-01-10T10:00:00Z"),
    task(5, "實作", "queued", "2026-01-10T11:00:00Z"),
    task(9, "實作", "queued", "2026-01-10T11:30:00Z"),
    task(6, "異常", "waiting", "2026-01-10T10:00:00Z"),
    task(10, "異常", "waiting", "2026-01-10T10:00:00Z"),
  ];
  const manyRuns = {
    ok: true,
    runs: [
      { task: 4, station: "實作", started_at: "2026-01-10T10:30:00Z" },
      { task: 8, station: "實作", started_at: "2026-01-10T11:00:00Z" },
    ],
    typical: {},
  };

  let fetchMock: ReturnType<typeof vi.fn> = vi.fn();
  async function mountMany(tasks: Task[] = many, runs: unknown = manyRuns, gaps: LoadGap[] = []): Promise<HTMLElement> {
    fetchMock = vi.fn(async (url: string) =>
      url === "/api/standing/runs" ? new Response(JSON.stringify(runs)) : new Response("{}", { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(<Providers><StatusRow tasks={tasks} now={NOW} gaps={gaps} /></Providers>);
    });
    return host;
  }
  const tick = async (ms: number): Promise<void> => {
    await act(async () => {
      vi.advanceTimersByTime(ms);
    });
  };
  function reduceMotion(): void {
    savedMatchMedia = realMatchMedia();
    const base = savedMatchMedia;
    window.matchMedia = ((q: string) => {
      const m = base.call(window, q);
      return /prefers-reduced-motion/.test(q) ? { ...m, matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} } : m;
    }) as typeof window.matchMedia;
  }

  it("四張卡依序是待決定、重大、進行中、待派工；結構相同：上段、分隔線、下段", async () => {
    const host = await mount(<StatusRow tasks={sample} now={NOW} gaps={[]} />);
    expect([...host.querySelectorAll("[data-cell]")].map((c) => c.getAttribute("data-cell"))).toEqual(KEYS);
    expect([...host.querySelectorAll(".map-stats-row > [data-cell]")]).toHaveLength(4);
    expect(host.querySelector('[data-cell="anomaly"]')).toBeNull();
    const shape = (k: string): string[] => [...cell(host, k).children].map((c) => c.className.split(" ")[0]!);
    for (const k of KEYS) expect(shape(k), k).toEqual(["status-top", "status-divider", "status-lower"]);
    expect([...host.querySelectorAll(".status-head")].map((h) => h.textContent!.replace("?", ""))).toEqual([
      "待決定", "重大與重要", "進行中", "待派工與等待中",
    ]);
  });

  it("上段有標籤、數字、「筆」、圖示；圖示在讀屏上有名稱", async () => {
    const host = await mount(<StatusRow tasks={sample} now={NOW} gaps={[]} />);
    expect(count(host, "waiting")).toBe("4");
    expect(count(host, "running")).toBe("1");
    expect(count(host, "queued")).toBe("1");
    for (const k of KEYS) {
      const top = cell(host, k).querySelector(".status-top")!;
      expect(top.textContent, k).toContain("筆");
      const icon = top.querySelector<SVGElement | HTMLElement>('.status-icon [role="img"]')!;
      expect(icon, k).not.toBeNull();
      expect(icon.getAttribute("aria-label"), k).toBeTruthy();
    }
    const label = (k: string): string => cell(host, k).querySelector('.status-icon [role="img"]')!.getAttribute("aria-label")!;
    expect(KEYS.map(label)).toEqual(["待決定", "重大", "進行中", "待派工"]);
    const major = cell(host, "major").querySelector(".status-icon svg.tabler-icon")!;
    expect(major.getAttribute("class")).toContain("tabler-icon-alert-triangle-filled");
    // 漸層圖示是 CSS 畫的，DOM 裡仍然只有一個帶 aria-label 的圖示。
    expect(cell(host, "major").querySelectorAll('[role="img"]').length).toBe(1);
  });

  it("待決定區段的 aria-label 是「待決定」，id 不變，沒有標題列", async () => {
    const host = await mount(<StatusRow tasks={sample} now={NOW} gaps={[]} />);
    expect(host.querySelector("section#waiting")?.getAttribute("aria-label")).toBe("待決定");
    expect(host.querySelector(".heading-title")).toBeNull();
    expect(host.textContent!).not.toContain("狀態");
  });

  it("四張卡各有一個問號，區塊名依序是待決定、重大與重要、進行中、待派工與等待中", async () => {
    const host = await mount(<StatusRow tasks={sample} now={NOW} gaps={[]} />);
    const names = KEYS.map((k) => {
      const btns = cell(host, k).querySelectorAll(".help-button");
      expect(btns, k).toHaveLength(1);
      return btns[0]!.getAttribute("aria-label");
    });
    expect(names).toEqual(["待決定", "重大與重要", "進行中", "待派工與等待中"].map((n) => `說明：${n}`));
  });

  it("下段兩列：膠囊、號碼、標題、第一筆–第二筆/總數；排序第一、二筆先出現", async () => {
    const host = await mountMany();
    const first = links(host, "waiting")[0]!;
    // 待決定：2（1/9 09:00）最久，膠囊 1天又 3 小時。
    expect(first.querySelector(".status-pill")?.textContent).toBe("1天");
    expect(first.querySelector(".status-no")?.textContent).toBe("#2");
    expect(first.querySelector(".status-title")?.textContent).toBe("任務 2");
    expect(links(host, "waiting")[1]!.querySelector(".status-no")?.textContent).toBe("#1");
    expect(pos(host, "waiting")).toBe("1–2/5");
    expect(lower(host, "waiting").querySelectorAll("a")).toHaveLength(2);
    // 兩筆：兩列都在，不寫位置，不輪播。
    expect(links(host, "major")).toHaveLength(2);
    expect(pos(host, "major")).toBe("");
  });

  it("一筆：第二列留空（存在、沒有連結、讀屏略過），沒有位置", async () => {
    const host = await mount(<StatusRow tasks={[task(4, "實作", "running", "2026-01-10T11:00:00Z"), task(5, "實作", "queued", NOW)]} now={NOW} gaps={[]} />);
    expect(links(host, "queued")).toHaveLength(1);
    expect(cell(host, "queued").querySelector(".status-pos")).toBeNull();
    expect(lower(host, "queued").getAttribute("aria-label")).toBe("第 1 筆，共 1 筆");
    const blank = lower(host, "queued").querySelector("[data-blank]")!;
    expect(blank.className).toContain("status-item");
    expect(blank.textContent).toBe("");
    expect(blank.getAttribute("aria-hidden")).toBe("true");
  });

  it("兩筆：兩列都有連結，沒有空白列，不寫位置，不輪播", async () => {
    vi.useFakeTimers();
    const host = await mountMany([
      task(2, "規格關卡", "waiting", "2026-01-09T09:00:00Z"),
      task(1, "審查關卡", "waiting", "2026-01-10T09:00:00Z"),
    ]);
    expect(links(host, "waiting").map((a) => a.getAttribute("href"))).toEqual(["#/task/2", "#/task/1"]);
    expect(lower(host, "waiting").querySelector("[data-blank]")).toBeNull();
    expect(pos(host, "waiting")).toBe("");
    expect(lower(host, "waiting").getAttribute("aria-label")).toBe("第 1–2 筆，共 2 筆");
    await tick(20_000);
    expect(links(host, "waiting").map((a) => a.getAttribute("href"))).toEqual(["#/task/2", "#/task/1"]);
  });

  it("七筆：1–2/7、3–4/7、5–6/7、7/7；最後一組第二列存在而且是空的", async () => {
    vi.useFakeTimers();
    const seven = [1, 2, 3, 4, 5, 6, 7].map((n) => task(n, "規格關卡", "waiting", `2026-01-09T0${n}:00:00Z`));
    const host = await mountMany(seven);
    const hrefs = (): string[] => links(host, "waiting").map((a) => a.getAttribute("href")!);
    const rows = (): number => lower(host, "waiting").querySelectorAll(".status-item").length;
    expect(pos(host, "waiting")).toBe("1–2/7");
    expect(hrefs()).toEqual(["#/task/1", "#/task/2"]);
    await tick(4000);
    expect(pos(host, "waiting")).toBe("3–4/7");
    expect(hrefs()).toEqual(["#/task/3", "#/task/4"]);
    await tick(4000);
    expect(pos(host, "waiting")).toBe("5–6/7");
    expect(rows()).toBe(2);
    await tick(4000);
    expect(pos(host, "waiting")).toBe("7/7");
    expect(hrefs()).toEqual(["#/task/7"]);
    expect(lower(host, "waiting").getAttribute("aria-label")).toBe("第 7 筆，共 7 筆");
    expect(rows(), "最後一組仍是兩列高").toBe(2);
    const blank = lower(host, "waiting").querySelector("[data-blank]")!;
    expect(blank.textContent).toBe("");
    await tick(4000);
    expect(pos(host, "waiting")).toBe("1–2/7");
  });

  it("標題一行截斷，外面包 Tooltip，內容是完整標題", async () => {
    const long = "這是一個非常非常長的任務標題".repeat(6);
    const host = await mountMany([task(2, "規格關卡", "waiting", "2026-01-09T09:00:00Z", { title: long })]);
    const title = cell(host, "waiting").querySelector<HTMLElement>(".status-title")!;
    expect(title.textContent).toBe(long);
    expect(title.getAttribute("data-truncate")).toBe("end");
    await act(async () => {
      title.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
      title.dispatchEvent(new PointerEvent("pointerenter", { bubbles: true }));
      title.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    });
    const tip = document.querySelector('[role="tooltip"]');
    expect(tip?.textContent).toBe(long);
  });

  it("標題為 null：只有膠囊與號碼，不包 Tooltip，畫面文字沒有 undefined", async () => {
    const noTitle = { ...task(2, "規格關卡", "waiting", "2026-01-09T09:00:00Z"), title: undefined } as unknown as Task;
    const empty = { ...task(3, "驗證關卡", "waiting", "2026-01-09T10:00:00Z"), title: "" } as Task;
    for (const t of [noTitle, empty]) {
      document.body.innerHTML = "";
      const host = await mountMany([t]);
      const a = links(host, "waiting")[0]!;
      expect(a.querySelector(".status-title")).toBeNull();
      expect(a.querySelector(".status-pill")).not.toBeNull();
      expect(a.querySelector(".status-no")?.textContent).toBe(`#${t.number}`);
      expect(host.textContent).not.toContain("undefined");
      expect(document.querySelector('[role="tooltip"]')).toBeNull();
    }
  });

  it("0 筆的卡有變淡的 class，下段寫「沒有任務」；有筆數的卡沒有", async () => {
    const host = await mountMany([], { ok: true, runs: [], typical: {} });
    for (const k of KEYS) {
      expect(cell(host, k), k).not.toBeNull();
      expect(cell(host, k).classList.contains("is-zero"), k).toBe(true);
      expect(lower(host, k).textContent, k).toBe("沒有任務");
      expect(links(host, k), k).toEqual([]);
      expect(count(host, k), k).toBe("0");
    }
    document.body.innerHTML = "";
    const some = await mountMany();
    for (const k of KEYS) expect(cell(some, k).classList.contains("is-zero"), k).toBe(false);
  });

  describe("待派工卡上段的等待中（queued-card-blocked 6.2）", () => {
    const station = (t: Task): Task => {
      (t.place as { blocker_station: boolean }).blocker_station = true;
      return t;
    };
    const rel = (blocked_by: number[]): Relations => ({
      status: "ok",
      parent: null,
      children: [],
      blocked_by,
      blocked_by_unlisted: [],
      blocks: [],
      mentioned_by: [],
    });
    const mountWith = async (tasks: Task[], relations: RelationsState): Promise<HTMLElement> => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
      const host = document.createElement("div");
      document.body.append(host);
      await act(async () => {
        createTestRoot(host).render(<Providers><StatusRow tasks={tasks} now={NOW} gaps={[]} relations={relations} /></Providers>);
      });
      return host;
    };
    const top = (host: HTMLElement): string => cell(host, "queued").querySelector(".status-top")!.textContent!;
    const loaded = (relations: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations });
    const tasks = (): Task[] => [
      task(8, "實作", "running", "2026-01-10T10:00:00Z"),
      station(task(5, "實作", "queued", "2026-01-10T11:00:00Z")),
      station(task(9, "實作", "queued", "2026-01-10T11:30:00Z")),
    ];

    it("M 大於 0：大數字是合計，筆數下方寫「待派工 N・等待中 M」，下段只有待派工的任務，卡上沒有新的按鈕", async () => {
      const host = await mountWith(tasks(), loaded({ 5: rel([]), 9: rel([8]) }));
      expect(count(host, "queued")).toBe("2");
      expect(top(host)).toContain("待派工 1・等待中 1");
      expect(links(host, "queued").map((a) => a.getAttribute("href"))).toEqual(["#/task/5"]);
      expect(cell(host, "queued").querySelectorAll("button")).toHaveLength(1); // 只有問號
    });
    it("M 是 0：照樣寫「等待中 0」，沒有「關聯未知」", async () => {
      const host = await mountWith(tasks(), loaded({ 5: rel([]), 9: rel([]) }));
      expect(top(host)).toContain("等待中 0");
      expect(top(host)).not.toContain("關聯未知");
    });
    it("還沒讀：寫「待派工 N・」後面畫占位，沒有「關係還沒讀」，不寫等待中、關聯未知", async () => {
      const host = await mountWith(tasks(), { phase: "loading" });
      expect(top(host)).toContain("待派工 0・");
      expect(top(host)).not.toContain("關係還沒讀");
      expect(cell(host, "queued").querySelector('[data-extra] [role="status"] .skel')).not.toBeNull();
      const line = cell(host, "queued").querySelector("[data-extra]")!.textContent!;
      expect(line).not.toContain("等待中");
      expect(line).not.toContain("關聯未知");
    });
    it("讀不到擋住者：同一行加寫「關聯未知 K」", async () => {
      const host = await mountWith(tasks(), { phase: "loaded", status: "ok", relations: { 5: rel([]) }, refreshFailed: true });
      expect(top(host)).toContain("等待中 0・關聯未知 1");
    });
    it("只有等待中：下段寫「沒有待派工的任務」、沒有 is-zero；兩邊都 0：寫「沒有任務」、有 is-zero", async () => {
      const host = await mountWith(tasks().slice(0, 2), loaded({ 5: rel([8]) }));
      expect(count(host, "queued")).toBe("1");
      expect(top(host)).toContain("待派工 0・等待中 1");
      expect(cell(host, "queued").querySelector(".status-lower")!.textContent).toBe("沒有待派工的任務");
      expect(cell(host, "queued").classList.contains("is-zero")).toBe(false);
      document.body.innerHTML = "";
      const none = await mountWith([task(8, "實作", "running", "2026-01-10T10:00:00Z")], loaded({}));
      expect(cell(none, "queued").querySelector(".status-lower")!.textContent).toBe("沒有任務");
      expect(cell(none, "queued").classList.contains("is-zero")).toBe(true);
    });
    it("其他四張卡上段沒有等待中", async () => {
      // 補充行只在待派工卡寫「等待中」。
      const host = await mountWith(tasks(), loaded({ 5: rel([]), 9: rel([8]) }));
      for (const k of KEYS.filter((x) => x !== "queued")) expect(cell(host, k).querySelector(".status-top")!.textContent, k).not.toContain("等待中");
    });
  });

  it("進行中讀取失敗：下段寫「讀取失敗」，大數字照舊；不是空狀態", async () => {
    const host = await mount(<StatusRow tasks={sample} now={NOW} gaps={[]} />); // /api/standing/runs 是 404
    expect(lower(host, "running").textContent).toBe("讀取失敗");
    expect(count(host, "running")).toBe("1");
    expect(cell(host, "running").classList.contains("is-zero")).toBe(false);
    const bad = await mountMany(sample, { ok: false, runs: [], typical: {} });
    expect(lower(bad, "running").textContent).toBe("讀取失敗");
    expect(count(bad, "running")).toBe("1");
  });

  it("進行中有筆數但沒有可顯示的時間：寫「沒有可顯示的時間」，不是讀取失敗", async () => {
    const host = await mountMany(sample, { ok: true, runs: [], typical: {} });
    expect(lower(host, "running").textContent).toBe("沒有可顯示的時間");
    expect(count(host, "running")).toBe("1");
  });

  it("下段的 <a>：待決定指向決定頁，其他四張指向任務頁；一張卡只有這一組的 <a>（最多兩個）", async () => {
    const host = await mountMany();
    expect(links(host, "waiting").map((a) => a.getAttribute("href"))).toEqual(["#/task/2", "#/task/1"]);
    expect(links(host, "major").map((a) => a.getAttribute("href"))).toEqual(["#/task/2", "#/task/1"]);
    expect(links(host, "running").map((a) => a.getAttribute("href"))).toEqual(["#/task/4", "#/task/8"]);
    expect(links(host, "queued").map((a) => a.getAttribute("href"))).toEqual(["#/task/5", "#/task/9"]);
  });

  it("上段與卡的空白處沒有 <a>，也沒有 onClick 造成的導覽；<a> 都在下段裡、可用鍵盤聚焦", async () => {
    const host = await mountMany();
    for (const k of KEYS) {
      expect(cell(host, k).querySelector(".status-top a"), k).toBeNull();
      for (const a of links(host, k)) {
        expect(lower(host, k).contains(a)).toBe(true);
        expect(a.getAttribute("href")).not.toBeNull();
        expect(a.getAttribute("tabindex")).not.toBe("-1");
      }
    }
    const before = window.location.hash;
    await act(async () => {
      cell(host, "waiting").querySelector<HTMLElement>(".status-top")!.click();
      cell(host, "waiting").click();
    });
    expect(window.location.hash).toBe(before);
  });

  it("下段容器有「第 範圍 筆，共 N 筆」的 aria-label，整個畫面沒有 aria-live", async () => {
    const host = await mountMany();
    expect(lower(host, "waiting").getAttribute("aria-label")).toBe("第 1–2 筆，共 5 筆");
    expect(lower(host, "major").getAttribute("aria-label")).toBe("第 1–2 筆，共 2 筆");
    expect(host.querySelector("[aria-live]")).toBeNull();
    expect(readFileSync(join(ROOT, "src/web/standing/StatusCard.tsx"), "utf8")).not.toContain("aria-live");
  });

  it("輪播：每 4 秒整組換成下兩筆、到尾回第一組；兩筆以內的卡不輪播；換組時 fetch 次數不變、沒有非 GET", async () => {
    vi.useFakeTimers();
    const host = await mountMany();
    const majorHrefs = links(host, "major").map((a) => a.getAttribute("href"));
    const calls = fetchMock.mock.calls.length;
    await tick(3999);
    expect(pos(host, "waiting")).toBe("1–2/5");
    await tick(1);
    expect(pos(host, "waiting")).toBe("3–4/5");
    expect(links(host, "waiting").map((a) => a.getAttribute("href"))).toEqual(["#/task/3", "#/task/6"]);
    expect(links(host, "major").map((a) => a.getAttribute("href"))).toEqual(majorHrefs);
    await tick(4000);
    expect(pos(host, "waiting")).toBe("5/5");
    await tick(4000);
    expect(pos(host, "waiting")).toBe("1–2/5");
    const polled = fetchMock.mock.calls.length;
    expect(polled).toBe(calls);
    for (const c of fetchMock.mock.calls as unknown as [string, RequestInit?][]) {
      expect((c[1]?.method ?? "GET").toUpperCase()).toBe("GET");
    }
    const one = await mountMany([task(5, "實作", "queued", NOW)]);
    expect(vi.getTimerCount()).toBeGreaterThan(0); // 其他卡仍在跑
    expect(one.querySelector('[data-cell="queued"] .status-pos')).toBeNull();
  });

  it("請求預算：三張卡各七筆、輪播 20 秒，fetch 次數是 0，元件不碰檔案", async () => {
    vi.useFakeTimers();
    const seven = [1, 2, 3, 4, 5, 6, 7];
    const tasks = [
      ...seven.map((n) => lv(task(n, "規格關卡", "waiting", `2026-01-09T0${n}:00:00Z`), "major")),
      ...seven.map((n) => task(20 + n, "實作", "queued", `2026-01-10T0${n}:00:00Z`)),
    ];
    const host = await mountMany(tasks);
    const calls = fetchMock.mock.calls.length;
    const before = ["waiting", "major", "queued"].map((k) => pos(host, k));
    expect(before).toEqual(["1–2/7", "1–2/7", "1–2/7"]);
    await tick(20_000);
    // 20 秒換了五次：1–2 → 3–4 → 5–6 → 7 → 1–2 → 3–4。三張卡都在動。
    expect(["waiting", "major", "queued"].map((k) => pos(host, k))).toEqual(["3–4/7", "3–4/7", "3–4/7"]);
    expect(fetchMock.mock.calls.length - calls).toBe(0);
    for (const f of ["StatusCard.tsx", "useCarousel.ts"]) {
      expect(readFileSync(join(ROOT, "src/web/standing", f), "utf8"), f).not.toMatch(/node:fs|from "fs"|XMLHttpRequest|fetch\(/);
    }
  });

  it("滑鼠進入卡就停、離開就繼續（從目前這一筆重新計）；焦點進入下段也停", async () => {
    vi.useFakeTimers();
    const host = await mountMany();
    const card = cell(host, "waiting");
    await tick(3000);
    await act(async () => {
      card.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
    });
    await tick(20_000);
    expect(pos(host, "waiting")).toBe("1–2/5");
    await act(async () => {
      card.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
    });
    await tick(3999);
    expect(pos(host, "waiting")).toBe("1–2/5");
    await tick(1);
    expect(pos(host, "waiting")).toBe("3–4/5");
    // 焦點
    const a = links(host, "waiting")[0]!;
    await act(async () => {
      a.focus();
    });
    await tick(20_000);
    expect(pos(host, "waiting")).toBe("3–4/5");
    await act(async () => {
      a.blur();
    });
    await tick(4000);
    expect(pos(host, "waiting")).toBe("5/5");
  });

  describe("說明關閉後輪播繼續（status-card-help-focus）", () => {
    const helpBtn = (host: HTMLElement, k: string): HTMLButtonElement =>
      cell(host, k).querySelector<HTMLButtonElement>('button[aria-label^="說明："]')!;
    const dialog = (): Element => document.querySelector('[role="dialog"]')!;
    const closers: [string, () => Promise<void>][] = [
      [
        "Escape",
        async () => {
          await act(async () => {
            dialog().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          });
        },
      ],
      [
        "關閉按鈕",
        async () => {
          await act(async () => {
            document.querySelector<HTMLElement>('[role="dialog"] button[aria-label="關閉"]')!.click();
          });
        },
      ],
      [
        "點視窗外面",
        async () => {
          await act(async () => {
            document.querySelector<HTMLElement>(".mantine-Modal-overlay")!.click();
          });
        },
      ],
    ];
    async function openHelp(host: HTMLElement, k: string): Promise<void> {
      await act(async () => {
        helpBtn(host, k).click();
      });
      await tick(100);
      expect(dialog()).not.toBeNull();
    }
    // 每張卡都有三筆以上，才會輪播：待決定 6、重大 3、進行中 3、待派工 3。
    const grown: Task[] = [
      ...many,
      lv(task(17, "審查關卡", "waiting", "2026-01-10T12:00:00Z"), "major"),
      task(11, "實作", "running", "2026-01-10T10:00:00Z"),
      task(12, "實作", "queued", "2026-01-10T11:40:00Z"),
      task(13, "異常", "waiting", "2026-01-10T10:00:00Z"),
    ];
    const grownRuns = {
      ok: true,
      runs: [...manyRuns.runs, { task: 11, station: "實作", started_at: "2026-01-10T11:30:00Z" }],
      typical: {},
    };
    const over = (el: Element, type: "mouseover" | "mouseout"): Promise<void> =>
      act(async () => {
        el.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: document.body }));
      });

    for (const [name, close] of closers) {
      it(`${name}關掉、滑鼠不在卡上：過 4 秒待決定卡換筆；說明開著時其他卡照常換筆`, async () => {
        vi.useFakeTimers();
        const host = await mountMany(grown, grownRuns);
        await openHelp(host, "waiting");
        const first = pos(host, "waiting");
        await tick(4000);
        expect(pos(host, "major")).toBe("3/3"); // 另一張卡照常換組
        expect(pos(host, "waiting")).not.toBe(first); // 說明開著，這張卡也照常換組
        await close();
        await tick(100);
        expect(document.activeElement).toBe(helpBtn(host, "waiting"));
        const at = pos(host, "waiting");
        await tick(4000);
        expect(pos(host, "waiting")).not.toBe(at);
      });

      it(`${name}關掉、滑鼠仍在卡上：不換筆，mouseleave 後再 4 秒換筆`, async () => {
        vi.useFakeTimers();
        const host = await mountMany(grown, grownRuns);
        const card = cell(host, "waiting");
        await over(card, "mouseover");
        await openHelp(host, "waiting");
        await close();
        await tick(100);
        const at = pos(host, "waiting");
        await tick(8000);
        expect(pos(host, "waiting")).toBe(at);
        await over(card, "mouseout");
        await tick(4000);
        expect(pos(host, "waiting")).not.toBe(at);
      });
    }

    it("用鍵盤自己把焦點移到問號：過 4 秒不換筆（照舊停）", async () => {
      vi.useFakeTimers();
      const host = await mountMany();
      await act(async () => {
        helpBtn(host, "waiting").focus();
      });
      await tick(8000);
      expect(pos(host, "waiting")).toBe("1–2/5");
    });

    for (const k of KEYS) {
      it(`${k} 卡：點問號、Escape、4 秒換組`, async () => {
        vi.useFakeTimers();
        const host = await mountMany(grown, grownRuns);
        await openHelp(host, k);
        await closers[0]![1]();
        await tick(100);
        const at = pos(host, k);
        await tick(4000);
        expect(pos(host, k)).not.toBe(at);
      });
    }
  });

  it("減少動態效果：不輪播，位置是 <button>，點一下換下一組，不送非 GET 請求", async () => {
    reduceMotion();
    vi.useFakeTimers();
    const host = await mountMany();
    await tick(30_000);
    expect(pos(host, "waiting")).toBe("1–2/5");
    const btn = cell(host, "waiting").querySelector<HTMLButtonElement>("button.status-pos")!;
    expect(btn.tagName).toBe("BUTTON");
    expect(btn.getAttribute("type")).toBe("button");
    expect(vi.getTimerCount()).toBe(0);
    const before = fetchMock.mock.calls.length;
    await act(async () => {
      btn.click();
    });
    expect(pos(host, "waiting")).toBe("3–4/5");
    expect(links(host, "waiting")[0]!.getAttribute("href")).toBe("#/task/3");
    await act(async () => {
      links(host, "waiting")[0]!.addEventListener("click", (e) => e.preventDefault());
      links(host, "waiting")[0]!.click();
    });
    expect(fetchMock.mock.calls.length).toBe(before);
    for (const c of fetchMock.mock.calls as unknown as [string, RequestInit?][]) {
      expect((c[1]?.method ?? "GET").toUpperCase()).toBe("GET");
    }
  });

  it("減少動態效果、三筆以上：有「›」按鈕，按了換下一組", async () => {
    reduceMotion();
    const host = await mountMany();
    const nx = cell(host, "waiting").querySelector<HTMLButtonElement>("button.status-next")!;
    expect(nx.tagName).toBe("BUTTON");
    expect(nx.getAttribute("aria-label")).toBe("換下一組");
    expect(nx.textContent).toBe("›");
    expect(pos(host, "waiting")).toBe("1–2/5");
    await act(async () => {
      nx.click();
    });
    expect(pos(host, "waiting")).toBe("3–4/5");
  });

  it("減少動態效果、兩筆：不分組，沒有「›」也沒有位置按鈕", async () => {
    reduceMotion();
    const host = await mountMany();
    expect(cell(host, "major").querySelector(".status-next")).toBeNull();
    expect(cell(host, "major").querySelector(".status-pos")).toBeNull();
  });

  it("一般設定沒有「›」", async () => {
    const host = await mountMany();
    expect(host.querySelector(".status-next")).toBeNull();
  });

  it("減少動態效果、只有一筆沒有「›」", async () => {
    reduceMotion();
    const host = await mountMany([task(5, "實作", "queued", NOW)]);
    expect(cell(host, "queued").querySelector(".status-next")).toBeNull();
  });

  it("沒有減少動態效果時 k/N 是純文字，不是按鈕", async () => {
    const host = await mountMany();
    expect(cell(host, "waiting").querySelector(".status-pos")?.tagName).toBe("SPAN");
    expect(host.querySelector("button.status-pos")).toBeNull();
  });

  it("「可能少算」只在待決定卡；每張卡一個問號，待決定的說明讀自 CONTEXT.md", async () => {
    const a = await mount(<StatusRow tasks={sample} now={NOW} gaps={[gap("specs")]} />);
    expect(cell(a, "waiting").textContent).toContain("可能少算");
    for (const k of KEYS.slice(1)) expect(cell(a, k).textContent, k).not.toContain("可能少算");
    document.body.innerHTML = "";
    const b = await mount(<StatusRow tasks={sample} now={NOW} gaps={[gap("traces")]} />);
    expect(b.textContent).not.toContain("可能少算");
    document.body.innerHTML = "";

    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(<Providers><StatusRow tasks={sample} now={NOW} gaps={[]} /></Providers>);
    });
    const btn = cell(host, "waiting").querySelector<HTMLButtonElement>('.status-head button[aria-label="說明：待決定"]');
    expect(btn).not.toBeNull();
    for (const k of KEYS) expect(cell(host, k).querySelectorAll(".status-head button"), k).toHaveLength(1);
    await act(async () => {
      btn!.click();
    });
    const d = document.querySelector('[role="dialog"]')!;
    expect(d.textContent).not.toContain("異常卡");
    expect(d.textContent).toContain("任務待決定是指需要廠主介入的任務");
    expect(d.textContent).not.toContain("這一區是什麼");
  });

  it("進行中：站內時間的膠囊；比平常久的警示用 ⚠ 加紅色 class", async () => {
    const t4 = task(4, "實作", "running", "2026-01-10T11:00:00Z");
    const run = { task: 4, station: "實作", started_at: "2026-01-10T11:00:00Z" };
    const plain = await mountMany([t4], { ok: true, runs: [run], typical: {} });
    expect(links(plain, "running")[0]!.querySelector(".status-pill")?.textContent).toBe("1時");
    expect(links(plain, "running")[0]!.querySelector(".is-alert")).toBeNull();
    document.body.innerHTML = "";
    const high = await mountMany([t4], { ok: true, runs: [run], typical: { 實作: 20 * 60_000 } });
    const pill = links(high, "running")[0]!.querySelector(".status-pill")!;
    expect(pill.textContent).toBe("⚠ 1時");
    expect(pill.classList.contains("is-alert")).toBe(true);
  });

  it("整個首頁只對 /api/standing/runs 請求一次，不為四張卡對 /containers 請求", async () => {
    const two = [task(4, "實作", "running", "2026-01-10T11:00:00Z"), task(8, "實作", "running", "2026-01-10T11:00:00Z")];
    const f = vi.fn(async (url: string) =>
      url === "/api/standing/runs"
        ? new Response(JSON.stringify({ ok: true, runs: [], typical: {} }))
        : new Response("{}", { status: 404 }),
    );
    vi.stubGlobal("fetch", f);
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(<Providers><Home tasks={two} now={NOW} gaps={[]} /></Providers>);
    });
    const urls = f.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls.filter((u) => u === "/api/standing/runs")).toHaveLength(1);
    expect(urls.filter((u) => u.includes("/containers"))).toEqual([]);
  });

  it("原始碼與畫面找不到「副標」與重大卡的舊彙總字", async () => {
    for (const f of ["StatusRow.tsx", "StatusCard.tsx", "cells.ts", "useCarousel.ts"]) {
      expect(readFileSync(join(ROOT, "src/web/standing", f), "utf8"), f).not.toContain("副標");
    }
    const host = await mountMany();
    const row = host.querySelector(".map-stats-row")!.textContent!;
    expect(row).not.toContain("副標");
    expect(row).not.toMatch(/\d+ ?筆待決定/);
    expect(row).not.toMatch(/多狀態 \d+ 筆/);
    expect(row).not.toMatch(/例外 \d+ 筆/);
  });

  describe("styles.css", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
    // 卡的樣式：選擇器含 .status-、.num-tabular，加上 @keyframes status-。
    const rules = [...bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.status-|\.num-tabular|status-slide/.test(m[1]!));

    it("卡的樣式有找到，而且沒有寫死色碼（#abc、rgb()、hsl()）", () => {
      expect(rules.length).toBeGreaterThan(10);
      for (const [, sel, body] of rules) {
        expect(body, sel!.trim()).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(body, sel!.trim()).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
      }
    });

    it("舊的 stat-* 那一組拿掉了", () => {
      expect(css).not.toMatch(/\.stat-(cell|num|sub|subline|head|title)\b/);
      expect(css).not.toContain("is-nosub");
    });

    it("等寬數字、滑動動畫、減少動態效果、窄螢幕的容器查詢都在；深色有對應值", () => {
      expect(bare).toMatch(/\.num-tabular\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
      expect(bare).toMatch(/@keyframes status-slide-up/);
      expect(bare).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^@]*\.status-item\.is-enter\s*\{[^}]*animation:\s*none/);
      expect(bare).toMatch(/@container\s*\(max-width:[^)]*\)\s*\{[^@]*\.map-stats-row\s*\{[^}]*grid-template-columns:\s*1fr/);
      expect(bare).toMatch(/data-mantine-color-scheme="dark"\]\s*\.status-card\s*\{[^}]*--card-wait/);
    });

    it("外框：待決定底部橘色條加陰影、重大底部紫色條（跟重大等級同一個顏色）；下段固定兩列、標題不撐高", () => {
      expect(bare).toMatch(/\.status-card\.is-waiting\s*\{[^}]*border-bottom:\s*4px solid var\(--card-wait\)[^}]*box-shadow:/);
      expect(bare).toMatch(/\.status-card\.is-major\s*\{[^}]*border-bottom:\s*4px solid transparent[^}]*linear-gradient\(90deg,\s*var\(--sev-s3\),\s*var\(--sev-s2\)\)\s*border-box/);
      expect(bare).toMatch(/\.status-card\.is-major \.status-icon > svg\s*\{[^}]*opacity:\s*0/);
      expect(bare).toMatch(/\.status-card\.is-major \.status-icon::before\s*\{[^}]*linear-gradient\(135deg,\s*var\(--sev-s3\),\s*var\(--sev-s2\)\)[^}]*mask:/);
      expect(bare).not.toContain("is-anomaly");
      expect(bare).toMatch(/--card-wait:/);
      expect(bare).toMatch(/\.status-lower\s*\{[^}]*height:\s*56px[^}]*overflow:\s*hidden/);
      expect(bare).toMatch(/\.status-card\s*\{[^}]*min-width:\s*0/);
    });

    it("重大卡圖示的 mask 不用 data: 網址（server 的 CSP img-src 'self' 會擋，圖示就空了），建置也不把它內嵌", () => {
      const rule = bare.match(/\.status-card\.is-major \.status-icon::before\s*\{([^}]*)\}/)![1]!;
      expect(rule).not.toMatch(/data:/);
      expect(rule).toMatch(/mask:\s*url\(\s*["']?\.\/[^)"']+\.svg/);
      const vite = readFileSync(join(ROOT, "vite.config.ts"), "utf8");
      expect(vite).toMatch(/assetsInlineLimit:\s*0/);
    });

    it(".map-stats-row 是格線，不是依內容撐大的 flex，也不橫向捲動；四張卡一樣高", () => {
      const rule = bare.match(/\.map-stats-row\s*\{([^}]*)\}/)![1]!;
      expect(rule).toMatch(/display:\s*grid/);
      expect(rule).toMatch(/grid-template-columns:\s*repeat\(\s*auto-fit\s*,\s*minmax\(/);
      expect(rule).toMatch(/align-items:\s*stretch/);
      expect(rule).not.toMatch(/flex/);
      expect(rule).not.toMatch(/overflow-x:\s*(auto|scroll)/);
    });
  });
});

describe("Home 的順序與並排", () => {
  it("DOM 順序：缺口標示、狀態列、圖與右欄、圖底部；新任務與派工不在首頁", async () => {
    const host = await mount(<Home tasks={sample.concat(task(8, "實作", "queued", null, { closed: true }))} now={NOW} gaps={[gap("specs")]} />);
    const q = (s: string): Element => host.querySelector(s)!;
    expect(host.querySelector('[aria-label="新任務"]')).toBeNull();
    expect(host.querySelector('[aria-label="派工"]')).toBeNull();
    const order = [q(".load-gap"), q("#waiting"), q(".standing-grid"), q(".map-foot")];
    for (let i = 0; i < order.length - 1; i++) {
      expect(order[i]!.compareDocumentPosition(order[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING, `第 ${i} 與 ${i + 1}`).toBeTruthy();
    }
    expect(q(".standing-grid").contains(q("#open"))).toBe(true);
    expect(q(".standing-grid").contains(q(".waiting-col"))).toBe(true);
  });

  it("「待核准」那條帶子裡，等人的任務狀態圖示寫「待決定」；帶名與框下說明照表", async () => {
    const host = await mount(<PipelineMap tasks={sample} now={NOW} onPick={() => {}} />);
    const top = host.querySelector('[data-band="top"]')!;
    expect(top.querySelector(".band-name")?.textContent).toBe("待核准");
    const icons = [...top.querySelectorAll('[role="img"]')].map((e) => e.getAttribute("aria-label"));
    expect(icons.length).toBeGreaterThan(0);
    expect(new Set(icons)).toEqual(new Set(["待決定"]));
    expect(host.querySelector('[data-band="bottom"] .band-name')?.textContent).toBe("暫停");
    const note = host.querySelector('[data-box="審查關卡"] .box-note');
    expect(note?.textContent).toBe("退回實作");
    expect(note?.querySelector("svg.tabler-icon-arrow-back-up")).not.toBeNull();
    expect(cellOf("審查關卡").noteIcon).toBe("back");
    expect(cellOf("驗證關卡").noteIcon).toBe("back");
    expect(cellOf("監控").note).toBe("新任務");
    expect(cellOf("監控").noteIcon).toBe("back");
    expect(cellOf("不處理").note).toBe("任務留著");
    expect(cellOf("不處理").noteIcon).toBeUndefined();
  });

  it("styles.css 有並排與單欄兩組規則，單欄時右欄的 order 在圖之前；沒有內嵌 <style>", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.standing-grid\s*\{[^}]*grid-template-columns/);
    expect(css).toMatch(/@media[^{]*max-width[^{]*\{[^@]*\.waiting-col\s*\{[^}]*order:\s*-1/);
    expect(readFileSync(join(ROOT, "src/web/index.html"), "utf8")).not.toMatch(/<style/i);
  });
});
