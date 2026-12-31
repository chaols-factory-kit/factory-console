// @vitest-environment jsdom
// 「外迴圈」頁。specs/outer-loop-page 子任務 2。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEntry } from "../../shared/factory-log.ts";
import type { Console, LoadEvent } from "../../shared/model.ts";
import { buildOuterView, type OuterStation, type OuterView } from "../../shared/outer-loop.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { OuterLoopPage } from "./OuterLoopPage.tsx";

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
});

beforeEach(() => {
  width = 1280;
  visibility = "visible";
  Object.defineProperty(window, "innerWidth", { configurable: true, get: () => width });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  window.history.replaceState(null, "", "/");
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const NOW = "2026-12-04T12:00:00Z";
const STATIONS: OuterStation[] = ["找問題", "查原因", "分層級", "開任務", "決定", "進行"];

// 畫面資料直接讀預覽的初始資料，跟伺服器同一個函式組。
function seedView(kind: string): OuterView {
  const dir = join(import.meta.dirname, "..", "..", "..", "seed", "outer", kind);
  const read = (name: string): unknown => JSON.parse(readFileSync(join(dir, name), "utf8"));
  const names = readdirSync(dir);
  const states = names.filter((n) => /^\d+\.json$/.test(n)).map((n) => ({ issue: Number(n.slice(0, -5)), raw: read(n) }));
  // 任務關了的那幾種（done、nothing、failed、closed）在預覽裡是關著的任務。
  const task = read("task.json") as { number: number; labels: string[]; created_at: string; state?: string };
  const built = buildOuterView({ open: ["done", "nothing", "failed", "closed"].includes(kind) ? [] : [task], states });
  if (!built.ok) throw new Error(built.reason);
  const { view } = built;
  const pull = kind === "merging" || kind === "done" ? 9961 : null;
  return { ...view, apply: view.apply && { ...view.apply, pull } };
}

const change = (n: number, stations: string | null = "驗證站"): LedgerEntry => ({
  kind: "change",
  id: `change-${n}`,
  date: `2026-12-2${n}`,
  title: `以前的改動${n}`,
  stations,
  why: null,
  what: null,
  quote: null,
  files: null,
  links: [],
});
const upgrade: LedgerEntry = { kind: "upgrade", id: "upgrade-1", date: "2026-12-27", stations: "規格站、派工", items: ["一", "二"], count: 2 };

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

interface Stub {
  calls: string[];
  outer: () => Response;
  log: () => Response;
}

function stub(view: OuterView | null, entries: LedgerEntry[] = [change(1)]): Stub {
  const s: Stub = {
    calls: [],
    outer: () => json(view === null ? { ok: false, reason: "壞掉了" } : { ok: true, view }),
    log: () => json({ ok: true, entries }),
  };
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("?")[0]!;
    s.calls.push(path);
    if (path === "/api/outer-loop") return s.outer();
    if (path === "/api/factory-log") return s.log();
    return new Response("找不到", { status: 404 });
  });
  return s;
}

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell forceColorScheme="light">{node}</TestShell>);
  });
  await act(async () => {});
  return host;
}

async function open(view: OuterView | null, entries?: LedgerEntry[], mobile = false): Promise<HTMLElement> {
  stub(view, entries);
  return mount(<OuterLoopPage repo="o/r" now={NOW} mobile={mobile} />);
}

const title = (host: HTMLElement): string => host.querySelector("h1")?.textContent ?? "";
const station = (host: HTMLElement, name: OuterStation): HTMLElement =>
  [...host.querySelectorAll<HTMLElement>("[data-station]")].find((b) => b.dataset.station === name)!;
// 能點的只有沒停用的按鈕：還在跑時前三站不是按鈕，沒有 disabled 可看。
const clickable = (host: HTMLElement): OuterStation[] =>
  STATIONS.filter((n) => {
    const el = station(host, n);
    return el instanceof HTMLButtonElement && !el.disabled;
  });
const sixList = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>('[role="list"][aria-label="六站"]')!;
const states = (host: HTMLElement): (string | undefined)[] => STATIONS.map((n) => station(host, n).dataset.state);
const click = (el: HTMLElement) => act(async () => el.click());
const panel = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>("[data-panel]");
const panelName = (host: HTMLElement): string | undefined => panel(host)?.dataset.panel;
const history = (host: HTMLElement): HTMLElement | null => {
  const el = host.querySelector<HTMLElement>("[data-outer-history]");
  return el === null || el.hidden ? null : el;
};
// 表的每一列，一格一個字串。第一列是欄名。
const rows = (host: HTMLElement): string[][] =>
  [...panel(host)!.querySelectorAll('[role="row"]')].map((r) => [...r.querySelectorAll('[role="columnheader"], [role="cell"]')].map((c) => c.textContent ?? ""));

describe("標題與六站", () => {
  const TABLE: [string, string, OuterStation[], string[]][] = [
    ["waiting", "已經送出，等派工", [], ["todo", "todo", "todo", "todo", "todo", "todo"]],
    ["running", "正在找問題、查原因、分層級", [], ["now", "now", "now", "todo", "todo", "todo"]],
    ["decide", "還有 2 個建議等你決定", STATIONS.slice(0, 5), ["done", "done", "done", "done", "now", "todo"]],
    ["applying", "都決定完了，工人正在改", STATIONS, ["done", "done", "done", "done", "done", "now"]],
    ["merging", "都決定完了，工人正在改", STATIONS, ["done", "done", "done", "done", "done", "now"]],
    ["different", "工人改的跟建議不一樣，等你看", STATIONS, ["done", "done", "done", "done", "done", "now"]],
    ["done", "這次改好了", STATIONS, ["done", "done", "done", "done", "done", "done"]],
    ["nothing", "這次沒有要改的", STATIONS.slice(0, 4), ["done", "done", "done", "now", "todo", "todo"]],
    ["failed", "停在「進行」", STATIONS, ["done", "done", "done", "done", "done", "now"]],
    ["closed", "這一次收掉了", STATIONS.slice(0, 5), ["done", "done", "done", "done", "now", "todo"]],
    ["checking", "都決定完了，工人正在改", STATIONS, ["done", "done", "done", "done", "done", "now"]],
    ["blocked", "工人停下來了，等你看", STATIONS, ["done", "done", "done", "done", "done", "now"]],
  ];

  it.each(TABLE)("%s：標題「%s」", async (kind, heading, reached, marks) => {
    const host = await open(seedView(kind));
    expect(title(host)).toBe(heading);
    expect(clickable(host)).toEqual(reached);
    expect(states(host)).toEqual(marks);
  });

  it("還沒跑過：六站都不能點", async () => {
    const built = buildOuterView({ open: [], states: [] });
    if (!built.ok) throw new Error();
    const host = await open(built.view);
    expect(title(host)).toBe("還沒跑過");
    expect(clickable(host)).toEqual([]);
    expect(panel(host)).toBeNull();
  });

  it("建議都決定完、派工還沒往下走：寫「都決定完了，工人正在改」", async () => {
    const view = seedView("decide");
    const host = await open({ ...view, count: 0 });
    expect(title(host)).toBe("都決定完了，工人正在改");
  });

  it("六站依序，每一站圖示加站名，不寫是誰做的", async () => {
    const host = await open(seedView("decide"));
    const all = [...host.querySelectorAll<HTMLElement>("[data-station]")];
    expect(all.map((b) => b.dataset.station)).toEqual(STATIONS);
    for (const b of all) expect(b.querySelector("svg")).not.toBeNull();
    expect(host.textContent).not.toContain("外迴圈工人");
  });

  it("打開停在現在這一站，走過的站點得回去", async () => {
    const host = await open(seedView("decide"));
    expect(station(host, "決定").getAttribute("aria-pressed")).toBe("true");
    await click(station(host, "找問題"));
    expect(panelName(host)).toBe("找問題");
    expect(station(host, "找問題").getAttribute("aria-pressed")).toBe("true");
    expect(station(host, "決定").getAttribute("aria-pressed")).toBe("false");
    // 看前四站時，底下不放「以前改過的」。
    expect(history(host)).toBeNull();
    await click(station(host, "決定"));
    expect(history(host)).not.toBeNull();
  });

  it("手機版頁面自己畫路徑「產線 / 外迴圈紀錄 / 最近一次」，中段連到紀錄頁", async () => {
    const host = await open(seedView("decide"), undefined, true);
    const crumbs = host.querySelector('nav[aria-label="麵包屑"]')!;
    expect([...crumbs.querySelectorAll("li")].map((li) => [li.textContent, li.querySelector("a")?.getAttribute("href") ?? null])).toEqual([
      ["產線", "#/m/line"],
      ["外迴圈紀錄", "#/m/outer-loop-log"],
      ["最近一次", null],
    ]);
  });
});

describe("還沒接手、還在跑", () => {
  it("waiting：已經等多久、要等手上的工人做完、任務的 GitHub 連結", async () => {
    const host = await open(seedView("waiting"));
    expect(panel(host)!.textContent).toContain("已經等 20 分鐘");
    expect(panel(host)!.textContent).toContain("派工手上有別的工人時，要等它做完");
    expect(panel(host)!.querySelector("a")!.getAttribute("href")).toBe("https://github.com/o/r/issues/9960");
  });

  it("running：幾點開始、已經多久、可以離開這一頁；點三站裡的哪一站都不換卡", async () => {
    const host = await open(seedView("running"));
    const d = new Date("2026-12-04T11:42:00Z");
    const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    expect(host.textContent).toContain(`${hhmm} 開始，已經 18 分鐘`);
    expect(panel(host)!.textContent).toContain("你可以離開這一頁");
    await click(station(host, "分層級"));
    expect(panelName(host)).toBe("running");
    expect(history(host)).not.toBeNull();
  });
});

// specs/outer-loop-running-group：還在跑時前三站分不出是哪一站，框成一組。
describe("還在跑：前三站一組", () => {
  const group = (host: HTMLElement): HTMLElement => sixList(host).querySelector<HTMLElement>('[role="group"]')!;
  const items = (list: Element): Element[] => [...list.children].filter((c) => c.getAttribute("role") === "listitem");

  it("只有一組，名稱念得出三站正在進行，「進行中」只寫一次而且報讀器不重念", async () => {
    const host = await open(seedView("running"));
    expect(sixList(host).querySelectorAll('[role="group"]')).toHaveLength(1);
    expect(group(host).getAttribute("aria-label")).toBe("找問題、查原因、分層級，進行中");
    expect(sixList(host).textContent!.match(/進行中/g)).toHaveLength(1);
    const badge = [...group(host).querySelectorAll("*")].find((e) => e.textContent === "進行中")!;
    expect(badge.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it("框住的是前三站，後三站在外面；清單的層次完整", async () => {
    const host = await open(seedView("running"));
    const inside = [...group(host).querySelectorAll<HTMLElement>("[data-station]")].map((e) => e.dataset.station);
    expect(inside).toEqual(["找問題", "查原因", "分層級"]);
    expect(items(group(host).querySelector('[role="list"]')!)).toHaveLength(3);
    // 外面那一排：一組加後三站。
    expect(items(sixList(host))).toHaveLength(4);
    expect(items(sixList(host))[0]!.contains(group(host))).toBe(true);
  });

  it("三站不是按鈕，組裡沒有可聚焦的東西", async () => {
    const host = await open(seedView("running"));
    for (const name of STATIONS.slice(0, 3)) expect(station(host, name).closest("button"), name).toBeNull();
    expect(group(host).querySelectorAll("button, a[href], input, select, textarea, [tabindex]")).toHaveLength(0);
    expect(group(host).hasAttribute("tabindex")).toBe(false);
  });

  it("只有那一組是目前步驟，沒有任何一站是按下的", async () => {
    const host = await open(seedView("running"));
    expect([...sixList(host).querySelectorAll('[aria-current]')]).toEqual([group(host)]);
    expect(group(host).getAttribute("aria-current")).toBe("step");
    expect(sixList(host).querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
    expect(group(host).querySelectorAll("[aria-pressed]")).toHaveLength(0);
  });

  it.each(["waiting", "decide", "applying", "merging", "different", "done", "nothing", "failed", "closed", "checking", "blocked"])(
    "%s：沒有那一組，六站都是按鈕",
    async (kind) => {
      const host = await open(seedView(kind));
      expect(sixList(host).querySelector('[role="group"]')).toBeNull();
      expect(items(sixList(host))).toHaveLength(6);
      for (const name of STATIONS) expect(station(host, name).tagName, name).toBe("BUTTON");
      expect(sixList(host).textContent).not.toContain("進行中");
    },
  );
});

describe("分組的樣式", () => {
  const css = readFileSync(join(import.meta.dirname, "OuterLoopPage.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  // 手機那一段寫在檔案最後。
  const [wide = "", narrow = ""] = css.split("@media (max-width: 700px)");
  // 選擇器裡有 part 的那幾條的內容。
  const bodies = (text: string, part: string): string[] =>
    [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.split(",").some((s) => s.trim().endsWith(part))).map((m) => m[2]!);

  it("組裡的站沒有底色、藍圈與粗體", () => {
    const own = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.includes(".groupStation")).map((m) => m[2]!);
    expect(own.length).toBeGreaterThan(0);
    for (const body of own) expect(body).not.toMatch(/background|blue|font-weight:\s*(bold|[5-9]00)/);
    expect(bodies(wide, ".groupStation").join("")).toContain("var(--mantine-color-text)");
  });

  it("手機寬度有自己的字大小", () => {
    expect(bodies(narrow, ".groupStation").join("")).toContain("font-size: 12px");
  });

  it("框淺色是 blue-3，深色有自己的框色", () => {
    expect(css).toMatch(/\n\.group::after\s*\{[^}]*var\(--mantine-color-blue-3\)/);
    expect(css).toMatch(/:global\(\[data-mantine-color-scheme="dark"\]\) \.group::after\s*\{[^}]*var\(--mantine-color-blue-8\)/);
  });

  it("兩站之間的線認得「組接著站」", () => {
    expect(bodies(wide, ".group + .station::before").join("")).toContain("height: 2px");
  });
});

describe("各站內容", () => {
  it("找問題：幾個、挑幾個、讀了哪些，五欄", async () => {
    const host = await open(seedView("decide"));
    await click(station(host, "找問題"));
    const p = panel(host)!;
    expect(p.querySelector("h2")!.textContent).toBe("找到 3 個問題，挑 2 個往下查");
    expect(p.textContent).toContain("11-27 之後的執行紀錄");
    expect(rows(host)).toEqual([
      ["問題", "哪一站", "種類", "遇到幾次", "要不要查"],
      ["驗證站等預覽起來逾時", "驗證站", "失敗", "5 次", "查"],
      ["實作站跑整套測試太久", "實作站", "太久", "3 輪", "查"],
      ["審查站讀了整份大檔", "審查站", "太花 token", "2 輪", "不查"],
    ]);
    // 種類是帶底色的小標籤，三種各自認得出來。
    expect([...p.querySelectorAll<HTMLElement>("[data-kind]")].map((e) => e.dataset.kind)).toEqual(["error", "slow", "tokens"]);
    // 「哪一站」用 StationName：圖示加站名。
    expect(p.querySelector(".station-name svg")).not.toBeNull();
    // 原稿那一句的最後一段：列點得開了（子任務 6）。
    expect(p.textContent).toContain("錯誤與異常都算，點開一列看來源。");
  });

  it("查原因：幾個問題查出幾個原因，三欄，查不出寫「還在查」", async () => {
    const view = seedView("applying");
    const host = await open(view);
    await click(station(host, "查原因"));
    expect(panel(host)!.querySelector("h2")!.textContent).toBe("5 個問題，查出 2 個原因");
    const table = rows(host);
    expect(table[0]).toEqual(["問題", "為什麼會", "結果"]);
    expect(table).toHaveLength(6);
    expect(table[1]).toEqual(["驗證站等預覽起來逾時", "合約的 ready_wait_seconds 比首頁實際要的短", "查到了"]);
    expect(table[3]).toEqual(["分辨站重讀同一份規格", "—", "還在查"]);
  });

  it("分層級：原因、怎麼看、層級，三種層級顏色分得開", async () => {
    const host = await open(seedView("decide"));
    await click(station(host, "分層級"));
    expect(panel(host)!.querySelector("h2")!.textContent).toBe("換一座工廠，也會遇到嗎？");
    expect(rows(host)).toEqual([
      ["原因", "怎麼看", "層級"],
      ["合約的 ready_wait_seconds 比首頁實際要的短", "改這座工廠自己的檔案就好", "工廠層級"],
      ["工廠的慣例沒有寫只跑相關的測試", "還看不出別的工廠會不會遇到", "不確定"],
    ]);
    expect([...panel(host)!.querySelectorAll<HTMLElement>("[data-tone]")].map((e) => e.dataset.tone)).toEqual(["factory", "unsure"]);
  });

  it("分層級：腳手架層級的那一種", async () => {
    const view = seedView("decide");
    const problems = view.find!.problems.map((p, i) => (i === 2 ? { ...p, cause: "共用的寫法" } : p));
    const host = await open({ ...view, find: { ...view.find!, problems } });
    await click(station(host, "分層級"));
    expect(rows(host)[3]).toEqual(["共用的寫法", "每座工廠都一樣，這裡不提建議", "腳手架層級"]);
    expect(panel(host)!.textContent).not.toContain("回報");
  });

  it("開任務：任務、內容、接下來；沒開任務的問題另一列寫原因", async () => {
    const host = await open(seedView("applying"));
    await click(station(host, "開任務"));
    expect(panel(host)!.querySelector("h2")!.textContent).toBe("開了 1 筆任務");
    const table = rows(host);
    expect(table[0]).toEqual(["任務", "內容", "接下來"]);
    expect(table[1]).toEqual(["#9960 這座工廠", "2 個建議：把等畫面的秒數調到 90、寫明開 PR 之前只跑相關的測試（不確定）", "進行中"]);
    // 只列挑出來要查、卻沒變成建議的。
    expect(table.slice(2)).toEqual([["沒開任務", "分辨站重讀同一份規格；規格站寫錯檔名；審查站讀了整份大檔", "原因還在查"]]);
    const link = panel(host)!.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("https://github.com/o/r/issues/9960");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("開任務：腳手架層級與沒有提建議的各自一列", async () => {
    const view = seedView("decide");
    const problems = view.find!.problems.map((p) => ({ ...p, investigate: true, cause: "某個原因" }));
    const host = await open({ ...view, find: { ...view.find!, problems: [...problems, { ...problems[0]!, title: "另一件" }] } });
    await click(station(host, "開任務"));
    expect(rows(host).slice(2)).toEqual([
      ["沒開任務", "審查站讀了整份大檔", "腳手架層級"],
      ["沒開任務", "另一件", "這次沒有提建議"],
    ]);
  });

  it("決定：建議卡，下面是以前改過的", async () => {
    const host = await open(seedView("decide"));
    expect(panelName(host)).toBe("決定");
    expect(panel(host)!.querySelectorAll("[data-suggestion]")).toHaveLength(2);
    expect(history(host)).not.toBeNull();
  });

  it("進行：建議、改了什麼、到哪了，不改的寫「不動」，表上面寫內容不一樣也會停", async () => {
    // 合併中的初始資料只有一個建議；不改的那一個從進行中的那一份借。
    const merging = seedView("merging");
    const host = await open({ ...merging, suggestions: [...merging.suggestions, seedView("applying").suggestions[1]!] });
    expect(panelName(host)).toBe("進行");
    const p = panel(host)!;
    expect(p.textContent).toContain("跟你核准的一樣就自動合併。改了別的檔案，或內容不一樣，會停下來等你。");
    expect(p.textContent).not.toContain("不會比對內容");
    const table = rows(host);
    expect(table[0]).toEqual(["建議", "改了什麼", "到哪了"]);
    expect(table[1]![0]).toBe("建議 1　把等畫面的秒數調到 90");
    expect(table[1]![1]).toContain(".factory/contract.json 改成：「等首頁最多 90 秒」");
    expect(table[1]![2]).toBe("跟建議一樣，等合併");
    expect(table[2]).toEqual(["建議 2　寫明開 PR 之前只跑相關的測試", "你選不改", "不動"]);
  });

  const done = (host: HTMLElement): boolean[] => [...panel(host)!.querySelectorAll<HTMLElement>("[data-step]")].map((e) => e.dataset.step === "done");

  it.each([
    ["applying", 0],
    ["checking", 1],
    ["merging", 2],
  ])("進行：%s 時五步做完前 %i 步", async (kind, count) => {
    const host = await open(seedView(kind));
    expect(done(host)).toEqual([0, 1, 2, 3, 4].map((i) => i < count));
    expect(panel(host)!.querySelectorAll("[data-step]")[1]!.textContent).toBe("比對：只動了核准的檔案，內容也一樣");
    expect(panel(host)!.textContent).toContain("記進外迴圈紀錄");
  });

  it("進行：different 時只有選擇的卡，不畫表與五步", async () => {
    const host = await open(seedView("different"));
    expect(panelName(host)).toBe("different");
    expect(panel(host)!.querySelector('[data-step], [role="row"]')).toBeNull();
  });

  it("工人停下來了：寫原因，只給都不改", async () => {
    const view = seedView("blocked");
    const host = await open(view);
    expect(panelName(host)).toBe("blocked");
    expect(station(host, "進行").getAttribute("aria-pressed")).toBe("true");
    expect(panel(host)!.textContent).toContain("要廠主決定");
    expect([...panel(host)!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["都不改"]);
    expect(history(host)).not.toBeNull();
    // 看別站再點回來，還是原因。
    await click(station(host, "開任務"));
    expect(rows(host)[1]![2]).toBe("等你看");
    await click(station(host, "進行"));
    expect(panelName(host)).toBe("blocked");
  });

  it("工人停下來了但沒有原因：寫「沒有寫原因」", async () => {
    const view = seedView("blocked");
    const host = await open({ ...view, apply: { ...view.apply!, asked: null } });
    expect(panel(host)!.textContent).toBe("沒有寫原因都不改");
  });

  it("進行：改好了五步全做完", async () => {
    const host = await open(seedView("done"));
    await click(station(host, "進行"));
    expect(done(host)).toEqual([true, true, true, true, true]);
  });

  it("合併中與改好了都有「看改動」，打開那個 PR", async () => {
    for (const kind of ["merging", "done"]) {
      const host = await open(seedView(kind));
      const link = [...panel(host)!.querySelectorAll("a")].find((a) => a.textContent === "看改動 ›")!;
      expect(link.getAttribute("href"), kind).toBe("https://github.com/o/r/pull/9961");
      expect(link.getAttribute("target")).toBe("_blank");
      cleanupTestRoots();
      document.body.innerHTML = "";
    }
  });
});

// specs/lighter-titles 第 3 項：大標題寫的是失敗或異常就維持粗體。
describe("異常的大標題是粗的", () => {
  const bold = (el: Element | null): boolean => el!.className.includes("alertTitle");

  it.each([
    ["different", true],
    ["failed", true],
    ["blocked", true],
    ["decide", false],
    ["applying", false],
    ["done", false],
    ["nothing", false],
    ["closed", false],
  ])("%s：頁面標題是粗的 = %s", async (kind, expected) => {
    const host = await open(seedView(kind));
    expect(bold(host.querySelector("h1"))).toBe(expected);
  });

  it.each([
    ["工人多改了一個檔案", ["a.ts"], false],
    ["工人多改了 2 個檔案", ["a.ts", "b.ts"], false],
    ["工人沒有記帳", [], true],
    ["工人改的跟建議不一樣", [], false],
  ] as const)("整次一張卡：「%s」是粗的", async (heading, extra, noLedger) => {
    const view = seedView("different");
    const host = await open({ ...view, apply: { ...view.apply!, extra: [...extra], no_ledger: noLedger } });
    const h2 = panel(host)!.querySelector("h2");
    expect(h2!.textContent).toBe(heading);
    expect(bold(h2)).toBe(true);
  });

  it("一個建議一張卡：標題是建議的名字，不粗", async () => {
    const view = seedView("different");
    const host = await open({ ...view, different: [1] });
    const h2 = panel(host)!.querySelector("[data-choice='1'] h2");
    expect(h2).not.toBeNull();
    expect(bold(h2)).toBe(false);
  });
});

// specs/outer-loop-filters 子任務 3。`filters` 那一種：18 個問題，要查的 12 個、有原因的 10 個。
describe("三張表的篩選", () => {
  const groups = (host: HTMLElement): (string | null)[] => [...panel(host)!.querySelectorAll('[role="group"]')].map((g) => g.getAttribute("aria-label"));
  const chips = (host: HTMLElement, group: string): HTMLButtonElement[] => [...panel(host)!.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${group}"] button`)];
  const chip = (host: HTMLElement, group: string, label: string): HTMLButtonElement => chips(host, group).find((b) => b.textContent!.startsWith(`${label} `))!;
  const pressed = (host: HTMLElement): (string | null)[] => [...panel(host)!.querySelectorAll('[aria-pressed="true"]')].map((b) => b.textContent);
  const titles = (host: HTMLElement): string[] => rows(host).slice(1).map((r) => r[0]!);
  const openRow = (host: HTMLElement, text: string) => click([...panel(host)!.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")].find((b) => b.textContent === text)!);

  async function openAt(name: OuterStation, kind = "filters"): Promise<HTMLElement> {
    const host = await open(seedView(kind));
    await click(station(host, name));
    return host;
  }

  it("找問題：三排，站照固定順序，每一顆帶數量", async () => {
    const host = await openAt("找問題");
    expect(groups(host)).toEqual(["哪一站", "種類", "要不要查"]);
    expect(chips(host, "哪一站").map((b) => b.textContent)).toEqual(["全部 18", "分辨 1", "規格 1", "實作 3", "審查 1", "驗證 8", "上線 1", "監控 1", "派工 1", "其他 1"]);
    expect(chips(host, "種類").map((b) => b.textContent)).toEqual(["全部 18", "失敗 10", "太久 4", "太花 token 3"]);
    expect(chips(host, "要不要查").map((b) => b.textContent)).toEqual(["全部 18", "查 12", "不查 6"]);
    expect(panel(host)!.textContent).not.toContain("符合");
    // 篩選在說明下面、表的上面。
    const bar = panel(host)!.querySelector('[role="group"]')!;
    expect(panel(host)!.querySelector("p")!.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar.compareDocumentPosition(panel(host)!.querySelector('[role="table"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("選「驗證」加「失敗」剩 7 列，標題照舊，寫「符合 7 個，共 18 個」", async () => {
    const host = await openAt("找問題");
    await click(chip(host, "哪一站", "驗證"));
    await click(chip(host, "種類", "失敗"));
    expect(titles(host)).toHaveLength(7);
    expect(panel(host)!.querySelector("h2")!.textContent).toBe("找到 18 個問題，挑 12 個往下查");
    expect(panel(host)!.querySelector('[role="status"]')!.textContent).toContain("符合 7 個，共 18 個");
    await click([...panel(host)!.querySelectorAll("button")].find((b) => b.textContent === "清除篩選")!);
    expect(titles(host)).toHaveLength(18);
  });

  it("篩過之後點開一列，拿的是那一列自己的來源", async () => {
    const asked: string[] = [];
    const view = seedView("filters");
    vi.stubGlobal("fetch", async (input: unknown) => {
      const [path, query = ""] = String(input).split("?");
      if (path === "/api/outer-loop") return json({ ok: true, view });
      if (path === "/api/factory-log") return json({ ok: true, entries: [] });
      asked.push(query);
      return json({ ok: true, sources: [] });
    });
    const host = await mount(<OuterLoopPage repo="o/r" now={NOW} />);
    await click(station(host, "找問題"));
    await click(chip(host, "哪一站", "實作"));
    expect(titles(host)).toEqual(["連接埠被上一輪的預覽占住", "實作站的指令被允許清單擋住", "實作站跑整套測試太久"]);
    await openRow(host, "實作站的指令被允許清單擋住");
    // 它是原本的第 8 個（從 0 算），不是畫面上的第 1 個。
    expect(asked).toEqual(["issue=9960&problem=8&from=0&take=3"]);
  });

  it("改篩選之後，原本打開的列收起", async () => {
    const host = await openAt("找問題");
    const expanded = () => panel(host)!.querySelectorAll('[role="table"] button[aria-expanded="true"]');
    await openRow(host, "驗證站等預覽起來逾時");
    expect(expanded()).toHaveLength(1);
    await click(chip(host, "哪一站", "驗證"));
    expect(expanded()).toHaveLength(0);
    expect(panel(host)!.querySelector('[aria-label="來源"]')).toBeNull();
  });

  it("切到別站再回來是「全部」", async () => {
    const host = await openAt("找問題");
    await click(chip(host, "哪一站", "驗證"));
    await click(station(host, "查原因"));
    await click(station(host, "找問題"));
    expect(pressed(host)).toEqual(["全部 18", "全部 18", "全部 18"]);
    expect(titles(host)).toHaveLength(18);
  });

  it("查原因有「結果」一排，選「還在查」只剩還在查的", async () => {
    const host = await openAt("查原因");
    expect(groups(host)).toEqual(["結果"]);
    expect(chips(host, "結果").map((b) => b.textContent)).toEqual(["全部 12", "查到了 10", "還在查 2"]);
    await click(chip(host, "結果", "還在查"));
    expect(titles(host)).toEqual(["驗證站錄影存不下來", "上線站等檢查等很久"]);
    expect(panel(host)!.querySelector("h2")!.textContent).toBe("12 個問題，查出 10 個原因");
    expect(panel(host)!.querySelector('[role="status"]')!.textContent).toContain("符合 2 個，共 12 個");
  });

  it("分層級有「層級」一排；沒寫層級的只在「全部」裡", async () => {
    const host = await openAt("分層級");
    expect(groups(host)).toEqual(["層級"]);
    expect(chips(host, "層級").map((b) => b.textContent)).toEqual(["全部 10", "工廠 5", "腳手架 3", "不確定 1"]);
    await click(chip(host, "層級", "腳手架"));
    expect(titles(host)).toEqual(["容許清單沒有列出會動的圖示", "收尾的步驟沒有把預覽停掉", "三道規格各起一次，每一次都從頭讀"]);
  });

  it.each(["找問題", "查原因", "分層級"] as const)("8 列以下不畫篩選：%s", async (name) => {
    const host = await openAt(name, "decide");
    expect(groups(host)).toEqual([]);
    expect(panel(host)!.textContent).not.toContain("篩選");
  });

  it.each(["開任務", "進行"] as const)("%s 沒有篩選", async (name) => {
    const view = seedView("applying");
    const problems = seedView("filters").find!.problems;
    const host = await open({ ...view, find: { ...view.find!, problems } });
    await click(station(host, name));
    expect(rows(host).length).toBeGreaterThan(0);
    expect(groups(host)).toEqual([]);
    expect(panel(host)!.textContent).not.toContain("篩選");
  });

  it("前三站還在跑時沒有篩選", async () => {
    const host = await open(seedView("running"));
    expect(panel(host)!.querySelector('[role="group"]')).toBeNull();
    expect(panel(host)!.textContent).not.toContain("篩選");
  });
});

describe("結束的畫面", () => {
  it("沒有建議：讀了幾天、下次大約什麼時候，停在開任務", async () => {
    const host = await open(seedView("nothing"));
    expect(panelName(host)).toBe("nothing");
    expect(panel(host)!.textContent).toContain("讀了 7 天的紀錄，沒有值得改的");
    expect(panel(host)!.textContent).toContain("下次大約 12-11");
    expect(host.textContent).toContain("找完了，沒有建議，所以不開任務");
    expect(history(host)).not.toBeNull();
  });

  it("改好了：幾點關任務、逐條寫已生效或你選不改，不畫五步", async () => {
    const view = seedView("done");
    const host = await open(view);
    expect(host.textContent).toContain("關任務");
    expect(panelName(host)).toBe("done");
    expect(rows(host)).toEqual([
      ["建議 1", "驗證站", "把等畫面的秒數調到 90", "已生效"],
      ["建議 2", "實作站", "寫明開 PR 之前只跑相關的測試", "你選不改"],
    ]);
    expect(panel(host)!.querySelector("[data-step]")).toBeNull();
    // 再點一次同一站回到總結。
    await click(station(host, "進行"));
    expect(panelName(host)).toBe("進行");
    await click(station(host, "進行"));
    expect(panelName(host)).toBe("done");
  });

  it("全部不改：每一條寫「你選不改」，進行那一站也不畫五步", async () => {
    const view = seedView("done");
    const host = await open({ ...view, stage: "dropped", apply: null, suggestions: view.suggestions.map((s) => ({ ...s, decision: "declined" })) });
    expect(rows(host).map((r) => r[3])).toEqual(["你選不改", "你選不改"]);
    await click(station(host, "進行"));
    expect(panel(host)!.querySelector("[data-step]")).toBeNull();
  });

  it("改的不一樣之後選都不改：核准過的也寫「你選不改」，不畫五步", async () => {
    const view = seedView("done");
    const host = await open({ ...view, stage: "dropped" });
    expect(rows(host).map((r) => r[3])).toEqual(["你選不改", "你選不改"]);
    await click(station(host, "進行"));
    expect(panel(host)!.querySelector("[data-step]")).toBeNull();
    expect(rows(host)[1]!.slice(1)).toEqual(["你選不改", "不動"]);
  });

  it("停在失敗：只寫站與原因，沒有按鈕", async () => {
    const host = await open(seedView("failed"));
    expect(panelName(host)).toBe("failed");
    expect(panel(host)!.textContent).toContain("PR 合併不了：CI 紅了");
    expect(panel(host)!.querySelector("button")).toBeNull();
  });

  it("手動關掉：寫被關掉，不寫改好了", async () => {
    const host = await open(seedView("closed"));
    expect(panelName(host)).toBe("closed");
    expect(panel(host)!.textContent).toContain("#9960 被關掉了");
    expect(host.textContent).not.toContain("改好了");
  });
});

describe("讀不到", () => {
  it("寫原因，不畫成沒有建議或還沒跑過", async () => {
    const host = await open(null);
    expect(host.querySelector("h1")!.textContent).toBe("外迴圈");
    expect(host.querySelector('[role="alert"]')!.textContent).toBe("讀不到外迴圈：壞掉了");
    expect(host.textContent).not.toContain("沒有要改的");
    expect(host.textContent).not.toContain("還沒跑過");
    expect(host.querySelector("[data-station]")).toBeNull();
  });

  it("HTTP 錯誤也寫原因", async () => {
    const s = stub(null);
    s.outer = () => new Response("x", { status: 500 });
    const host = await mount(<OuterLoopPage repo="o/r" now={NOW} />);
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("HTTP 500");
  });
});

describe("讀取的次數", () => {
  async function run(ms: number): Promise<void> {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  it("進頁讀一次，之後每 10 秒一次；開 60 秒最多 7 次", async () => {
    vi.useFakeTimers();
    const s = stub(seedView("decide"));
    await mount(<OuterLoopPage repo="o/r" now={NOW} />);
    const outer = () => s.calls.filter((c) => c === "/api/outer-loop").length;
    expect(outer()).toBe(1);
    await run(10_000);
    expect(outer()).toBe(2);
    await run(50_000);
    expect(outer()).toBe(7);
    // 帳本只讀一次。
    expect(s.calls.filter((c) => c === "/api/factory-log")).toHaveLength(1);
  });

  it("分頁藏起來就停，回來立刻讀", async () => {
    vi.useFakeTimers();
    visibility = "hidden";
    const s = stub(seedView("decide"));
    await mount(<OuterLoopPage repo="o/r" now={NOW} />);
    const outer = () => s.calls.filter((c) => c === "/api/outer-loop").length;
    await run(60_000);
    expect(outer()).toBe(0);
    visibility = "visible";
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(outer()).toBe(1);
    visibility = "hidden";
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await run(60_000);
    expect(outer()).toBe(1);
  });

  it("後面一次讀失敗：寫原因，畫面留著上一次的", async () => {
    vi.useFakeTimers();
    const s = stub(seedView("decide"));
    const host = await mount(<OuterLoopPage repo="o/r" now={NOW} />);
    s.outer = () => new Response("x", { status: 500 });
    await run(10_000);
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("HTTP 500");
    expect(title(host)).toBe("還有 2 個建議等你決定");
  });
});

describe("以前改過的", () => {
  const entries = [change(8, "驗證站"), upgrade, change(6, "實作站"), change(5, null), change(4)];

  it.each(["decide", "applying", "running", "nothing", "different", "done", "checking", "blocked"])("%s 的最下面都有", async (kind) => {
    const host = await open(seedView(kind), entries);
    expect(history(host)!.querySelector("h2")!.textContent).toBe("以前改過的");
    // 在那一站的內容後面。
    const p = panel(host);
    if (p !== null) expect(p.compareDocumentPosition(history(host)!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("還沒跑過也有", async () => {
    const built = buildOuterView({ open: [], states: [] });
    if (!built.ok) throw new Error();
    expect(history(await open(built.view, entries))).not.toBeNull();
  });

  it("最多 4 條：日期、哪一站、改了什麼、已生效；升級寫「腳手架更新 N 項」", async () => {
    const host = await open(seedView("decide"), entries);
    const items = [...history(host)!.querySelectorAll('[role="listitem"]')];
    expect(items.map((i) => [...i.children].map((c) => c.textContent))).toEqual([
      ["12-28", "驗證站", "以前的改動8", "已生效"],
      ["12-27", "規格站、派工", "腳手架更新 2 項", "已生效"],
      ["12-26", "實作站", "以前的改動6", "已生效"],
      ["12-25", "", "以前的改動5", "已生效"],
    ]);
    expect(items[0]!.querySelector(".station-name svg")).not.toBeNull();
  });

  it("升級的項數照帳本寫的，不照列得出幾項", async () => {
    const host = await open(seedView("decide"), [{ ...upgrade, count: 7 }]);
    expect(history(host)!.textContent).toContain("腳手架更新 7 項");
  });

  it("「看全部外迴圈紀錄」到那一頁", async () => {
    const link = (host: HTMLElement) => [...history(host)!.querySelectorAll("a")].find((a) => a.textContent === "看全部外迴圈紀錄 ›")!;
    expect(link(await open(seedView("decide"), entries)).getAttribute("href")).toBe("#/outer-loop-log");
    cleanupTestRoots();
    document.body.innerHTML = "";
    expect(link(await open(seedView("decide"), entries, true)).getAttribute("href")).toBe("#/m/outer-loop-log");
  });

  it("一條都沒有：不壞，寫「還沒有紀錄」", async () => {
    const host = await open(seedView("decide"), []);
    expect(history(host)!.textContent).toContain("還沒有紀錄");
  });

  it("帳本讀不到：寫原因", async () => {
    const s = stub(seedView("decide"));
    s.log = () => json({ ok: false, reason: "沒有檔案" });
    const host = await mount(<OuterLoopPage repo="o/r" now={NOW} />);
    expect(history(host)!.textContent).toContain("讀不到以前改過的：沒有檔案");
  });
});

describe("掛在 App 上", () => {
  const info: Console = { repo: "o/r", has_credential: false, source: "seed", now: NOW, started_at: NOW };
  const loadEvents: LoadEvent[] = [
    { type: "ready", info, tasks: [] },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];

  it.each([
    ["電腦", 1280, "#/outer-loop"],
    ["手機", 390, "#/m/outer-loop"],
  ])("%s：直接貼網址開得到，路徑是「產線 / 外迴圈紀錄 / 最近一次」，只亮一格", async (_name, w, hash) => {
    width = w;
    window.history.replaceState(null, "", `/${hash}`);
    const s = stub(seedView("decide"));
    const outer = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
      if (String(input).startsWith("/api/load")) return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
      return outer(input as string, init);
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <App />
        </Providers>,
      );
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      // 電腦版外殼另有自己的 h1。
      expect([...host.querySelectorAll("h1")].map((h) => h.textContent)).toContain("還有 2 個建議等你決定");
    });
    const crumbs = host.querySelector('nav[aria-label="麵包屑"]')!;
    expect(crumbs.textContent).toBe("產線外迴圈紀錄最近一次");
    expect([...crumbs.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(
      w === 390 ? ["#/m/line", "#/m/outer-loop-log"] : ["#/", "#/outer-loop-log"],
    );
    const lit = host.querySelectorAll(`nav[aria-label="${w === 390 ? "主要" : "主導覽"}"] [aria-current="page"]`);
    expect([...lit].map((a) => a.textContent)).toEqual([w === 390 ? "更多" : "外迴圈"]);
    expect(s.calls).toContain("/api/outer-loop");
  });
});
