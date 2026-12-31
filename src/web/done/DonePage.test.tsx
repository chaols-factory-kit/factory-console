// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, type ComponentProps, type ReactNode } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Relations, Task } from "../../shared/model.ts";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { TaskDrawerProvider, useTaskDrawer, type TaskDrawerValue } from "../taskDrawer/TaskDrawerContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { DonePage } from "./DonePage.tsx";

// 清單畫了幾次、算了幾次：確認每分鐘才重算一次。兩個都原樣交給本尊。
const drawn = vi.hoisted(() => ({ views: 0, lists: 0 }));
vi.mock("./model.ts", async (original) => {
  const m = await original<typeof import("./model.ts")>();
  const buildView: typeof m.buildView = (...args) => {
    drawn.views += 1;
    return m.buildView(...args);
  };
  return { ...m, buildView };
});
vi.mock("./DoneList.tsx", async (original) => {
  const m = await original<typeof import("./DoneList.tsx")>();
  const DoneList: typeof m.DoneList = (props) => {
    drawn.lists += 1;
    return m.DoneList(props);
  };
  return { ...m, DoneList };
});

// 星期三。vitest 設定 TZ=UTC。
const NOW = "2026-03-18T12:34:00Z";
const REPO = "o/r";

// 寬 700 以下（新版面）與寬 640 以下（手機外殼）。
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

beforeEach(() => {
  phone = false;
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => 534);
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.useRealTimers();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.location.hash = "";
  window.history.replaceState(null, "", "/");
});

const task = (number: number, o: Record<string, unknown> = {}): Task =>
  ({
    number,
    title: `範例：任務 ${number}`,
    body: "",
    state: "closed",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], unknown_labels: [], stations: [], edges: [] },
    label_events: [],
    place: null,
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
    ...(o.state === "open" ? {} : { closed_at: "2026-03-18T12:00:00Z" }),
    ...o,
  }) as unknown as Task;

const merged = (...numbers: number[]) => numbers.map((number) => ({ number, state: "merged", head_sha: "0123456789abcdef" }));
const back = (n: number) => ({ waiting: [], waiting_items: [], unknown_labels: [], stations: [], edges: [], summary: { visited: 7, back: n } });

// 主任務 10 有子任務 11、12、13；主任務 20 沒有子任務；主任務 30 還開著，有已關子任務 31；40 是三月初的舊任務。
const SAMPLE: Task[] = [
  task(10, { title: "匯出報表", kind_labels: ["fac-kind-feature"], severity: { level: "major", labels: ["fac-sev-major"], conflict: false } }),
  task(11, { title: "export 子任務 1：資料層", closed_at: "2026-03-18T10:00:00Z", line: back(2), pulls: merged(111) }),
  task(12, { title: "export 子任務 2：畫面", closed_at: "2026-03-17T09:00:00Z" }),
  task(13, { title: "export 子任務 3：舊匯出", closed_at: "2026-03-18T11:00:00Z", wont_do: true }),
  task(20, { title: "修好登入", kind_labels: ["fac-kind-bug"], closed_at: "2026-03-18T12:30:00Z", pulls: [...merged(121, 122), { number: 123, state: "closed", head_sha: "0123456789abcdef" }] }),
  task(30, { title: "大工程", state: "open" }),
  task(31, { title: "big 子任務 1：打底", closed_at: "2026-03-18T05:00:00Z" }),
  task(40, { title: "很舊的任務", closed_at: "2026-03-01T12:00:00Z" }),
];
const PARENTS: Record<number, number> = { 11: 10, 12: 10, 13: 10, 31: 30 };

const rel = (parent: number | null): Relations => ({ status: "ok", parent, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] });
const relationsFor = (tasks: Task[]): Record<number, Relations> => Object.fromEntries(tasks.map((t) => [t.number, rel(PARENTS[t.number] ?? null)]));
const okFor = (tasks: Task[]): RelationsState => ({ phase: "loaded", status: "ok", relations: relationsFor(tasks) });

const logItem = (issue: number): UpdateLogItem =>
  ({ issue, title: `更新 ${issue}`, summary: "", kind: "improved", tier: null, severity: null, shipped_at: NOW, spec: null, minor: false, missing: false, evidence: [] }) as unknown as UpdateLogItem;
const LOG = [logItem(10), logItem(20), logItem(11), logItem(13)];

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(props: Partial<ComponentProps<typeof DonePage>> = {}, opts: { logFails?: boolean } = {}) {
  const fetched = vi.fn(async () =>
    opts.logFails === true ? new Response("壞了", { status: 502 }) : new Response(JSON.stringify({ items: LOG, built_at: NOW, refreshing: false, refresh_error: null })),
  );
  vi.stubGlobal("fetch", fetched);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const base: ComponentProps<typeof DonePage> = { tasks: SAMPLE, relations: okFor(SAMPLE), settled: true, now: NOW, repo: REPO };
  const render = async (next: Partial<ComponentProps<typeof DonePage>> = {}): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <DonePage {...base} {...props} {...next} />
        </Providers>,
      );
    });
    await settle();
  };
  await render();
  return { host, render, fetched };
}

async function click(el: Element): Promise<void> {
  await act(async () => {
    (el as HTMLElement).click();
  });
}

async function type(input: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const all = (host: Element, part: string): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(`[data-part="${part}"]`)];
const one = (host: Element, part: string): HTMLElement | null => host.querySelector<HTMLElement>(`[data-part="${part}"]`);
const button = (host: Element, text: string): HTMLButtonElement => {
  const found = [...host.querySelectorAll("button")].find((b) => b.textContent === text);
  if (found === undefined) throw new Error(`沒有按鈕「${text}」`);
  return found;
};
const numbers = (host: Element): number[] => all(host, "row").map((r) => Number(r.dataset.number));
const row = (host: Element, n: number): HTMLElement => host.querySelector<HTMLElement>(`[data-part="row"][data-number="${n}"]`)!;
const counts = (host: Element): (string | undefined)[] => [one(host, "count-main")?.textContent, one(host, "count-sub")?.textContent];
const times = (host: Element): Element => host.querySelector('[role="group"][aria-label="時段"]')!;
const pressedRange = (host: Element): string[] => [...times(host).querySelectorAll('[aria-pressed="true"]')].map((b) => b.textContent!);
const search = (host: Element): HTMLInputElement => host.querySelector('input[type="search"]')!;
const rangeButton = (host: Element): HTMLButtonElement => host.querySelector<HTMLButtonElement>('button[aria-label^="自訂時段"]')!;
// 起訖鈕寫的那一段
const said = (host: Element): string => rangeButton(host).getAttribute("aria-label")!.replace("自訂時段，現在是 ", "");
const panel = (host: Element): HTMLElement | null => host.querySelector<HTMLElement>('[role="group"][aria-label="自訂時段"]');
const fields = (host: Element): string[] => [...panel(host)!.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')].map((i) => i.value);
// 圖上方的字。箭頭是圖示，換成「到」好比對。
const lead = (host: Element): string => {
  const copy = one(host, "lead")!.cloneNode(true) as HTMLElement;
  for (const icon of copy.querySelectorAll('[role="img"]')) icon.replaceWith(icon.getAttribute("aria-label")!);
  return copy.textContent!;
};
const triggers = (host: Element): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="true"]')];
const trigger = (host: Element, name: string): HTMLButtonElement => triggers(host).find((b) => b.textContent!.startsWith(name))!;
// 打開那一個下拉，回傳它的每一個選項。
async function options(host: Element, name: string): Promise<HTMLLabelElement[]> {
  if (trigger(host, name).getAttribute("aria-expanded") !== "true") await click(trigger(host, name));
  return [...host.querySelectorAll<HTMLLabelElement>(`[role="group"][aria-label="${name}"] label`)];
}
async function pick(host: Element, name: string, ...labels: string[]): Promise<void> {
  for (const label of labels) {
    await click((await options(host, name)).find((o) => o.textContent!.startsWith(label))!);
  }
}
// 換一段自訂的：打開、按快速填入、套用。
async function useYesterday(host: Element): Promise<void> {
  await click(rangeButton(host));
  await click(button(panel(host)!, "昨天"));
  await click(button(panel(host)!, "套用"));
}
// 在圖上點第一根（或最後一根）有東西的長條。
async function pickBar(host: Element, which: "first" | "last" = "first"): Promise<void> {
  const bars = all(host, "hit").filter((h) => h.getAttribute("tabindex") === "0");
  await act(async () => {
    bars.at(which === "first" ? 0 : -1)!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}
const pagers = (host: Element): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('nav[aria-label="翻週"]')];
const weekText = (host: Element): string[] => pagers(host).map((n) => n.querySelector("span")!.textContent!);

describe("已完成頁：條件與數字", () => {
  it("打開是 24 小時、主任務，兩個數字都在，搜尋、篩選、時段照順序", async () => {
    const { host } = await mount();
    expect(pressedRange(host)).toEqual(["24 小時"]);
    expect(said(host)).toBe("3/17 12:34 到 現在");
    expect(lead(host)).toBe("最近 24 小時完成");
    expect(counts(host)).toEqual(["主任務 2 筆", "子任務 2 筆"]);
    expect(one(host, "count-main")!.getAttribute("aria-pressed")).toBe("true");
    expect(numbers(host)).toEqual([20, 10]);
    expect(search(host).placeholder).toBe("搜尋標題、編號（含子任務）");
    expect(triggers(host).map((b) => b.textContent)).toEqual(["類型", "等級", "結果"]);
    expect([...times(host).querySelectorAll("button")].map((b) => b.textContent)).toEqual([
      "1 小時",
      "3 小時",
      "8 小時",
      "24 小時",
      "48 小時",
      "7 天",
      "30 天",
      "全部",
    ]);
    const inOrder = [search(host), trigger(host, "類型"), times(host), one(host, "lead")!, row(host, 20)];
    for (let i = 1; i < inOrder.length; i++) {
      expect(inOrder[i - 1]!.compareDocumentPosition(inOrder[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(host.textContent).toContain("在圖上拖一段，或點一根長條，只看那一段。");
  });

  it("沒有看得到的「已完成」標題與問號，只留給報讀軟體的那一個", async () => {
    const { host } = await mount();
    const titles = [...host.querySelectorAll("h1")];
    expect(titles.map((h) => h.textContent)).toEqual(["已完成"]);
    expect(titles[0]!.closest('[class*="VisuallyHidden"]')).not.toBeNull();
    expect(host.querySelector(".heading-row")).toBeNull();
    expect(host.textContent).not.toContain("?");
    expect([...host.querySelectorAll("button")].filter((b) => (b.getAttribute("aria-label") ?? "").includes("說明"))).toEqual([]);
  });

  it("三個下拉的選項與數量照主任務或子任務，不看時段與條件", async () => {
    const { host } = await mount();
    const texts = async (name: string): Promise<string[]> => (await options(host, name)).map((o) => o.textContent!);
    expect(await texts("類型")).toEqual(["功能1", "修錯1", "文案0", "雜務0"]);
    expect(await texts("等級")).toEqual(["重大1", "重要0", "留意0", "一般0"]);
    expect(await texts("結果")).toEqual(["退回過1", "不做0"]);
    await click(button(host, "1 小時"));
    await type(search(host), "沒有這一筆");
    expect(await texts("類型")).toEqual(["功能1", "修錯1", "文案0", "雜務0"]);
    await click(one(host, "count-sub")!);
    expect(await texts("類型")).toEqual(["功能3", "修錯0", "文案0", "雜務0"]);
    expect(await texts("結果")).toEqual(["退回過1", "不做1"]);
  });

  it("舊的時間線、任務串與三顆沒有資料的篩選都沒有了", async () => {
    const { host } = await mount();
    for (const gone of ["時間線", "任務串", "還沒有資料"]) expect(host.textContent).not.toContain(gone);
    expect(host.querySelector("aside")).toBeNull();
  });

  it("換時段，數字、圖、清單一起換", async () => {
    const { host } = await mount();
    const chart = (): string[] => all(host, "hit").map((h) => h.getAttribute("aria-label")!);
    const day = chart();
    await click(button(host, "3 小時"));
    expect(pressedRange(host)).toEqual(["3 小時"]);
    expect(lead(host)).toBe("最近 3 小時完成");
    expect(said(host)).toBe("3/18 9:34 到 現在");
    expect(counts(host)).toEqual(["主任務 2 筆", "子任務 1 筆"]);
    expect(chart()).not.toEqual(day);
    await click(button(host, "全部"));
    expect(said(host)).toBe("3/1 0:00 到 現在");
    expect(lead(host)).toBe("全部時間完成");
    // 超過 7 天：數字算整個時段，清單只列最新一週
    expect(counts(host)).toEqual(["主任務 3 筆", "子任務 3 筆"]);
    expect(numbers(host)).toEqual([20, 10]);
    expect(weekText(host)).toEqual(["3/16 – 3/18　2 筆", "3/16 – 3/18　2 筆"]);
  });

  it("套用「昨天」後只剩昨天的，八顆不亮", async () => {
    const { host } = await mount();
    await useYesterday(host);
    expect(panel(host)).toBeNull();
    expect(pressedRange(host)).toEqual([]);
    expect(said(host)).toBe("3/17 0:00 到 3/18 0:00");
    expect(lead(host)).toBe("3/17 0:00 到 3/18 0:00 完成");
    expect(counts(host)).toEqual(["主任務 0 筆", "子任務 1 筆"]);
    expect(numbers(host)).toEqual([]);
    await click(one(host, "count-sub")!);
    expect(numbers(host)).toEqual([12]);
    await click(button(host, "24 小時"));
    expect(pressedRange(host)).toEqual(["24 小時"]);
    expect(numbers(host)).toEqual([13, 11, 31]);
  });

  it("勾功能與修錯兩種都列，按鈕寫兩個名稱；結果勾兩個符合一個就列", async () => {
    const { host } = await mount();
    await pick(host, "類型", "修錯");
    expect(numbers(host)).toEqual([20]);
    expect(counts(host)).toEqual(["主任務 1 筆", "子任務 0 筆"]);
    await pick(host, "類型", "功能");
    expect(trigger(host, "類型").textContent).toBe("類型功能、修錯");
    expect(numbers(host)).toEqual([20, 10]);
    await click(button(host, "清除"));
    expect(trigger(host, "類型").textContent).toBe("類型");
    await pick(host, "等級", "重大");
    expect(numbers(host)).toEqual([10]);
    await click(button(host, "清除"));
    await click(button(host, "全部"));
    await pick(host, "結果", "退回過", "不做");
    expect(numbers(host)).toEqual([10]);
    await click(one(host, "count-sub")!);
    expect(numbers(host)).toEqual([13, 11]);
    expect(row(host, 13).textContent).toContain("不做");
    // 組跟組之間都要符合
    await pick(host, "類型", "修錯");
    expect(numbers(host)).toEqual([]);
  });

  it("「清除全部」清掉勾選與搜尋字，時段留著", async () => {
    const { host } = await mount();
    expect(host.textContent).not.toContain("清除全部");
    await click(button(host, "3 小時"));
    await type(search(host), "登入");
    expect(numbers(host)).toEqual([20]);
    await pick(host, "類型", "功能");
    expect(numbers(host)).toEqual([]);
    await click(button(host, "清除全部"));
    expect(search(host).value).toBe("");
    expect(triggers(host).map((b) => b.textContent)).toEqual(["類型", "等級", "結果"]);
    expect(pressedRange(host)).toEqual(["3 小時"]);
    expect(numbers(host)).toEqual([20, 10]);
    expect(host.textContent).not.toContain("清除全部");
  });

  it("電腦版長條最多 32 根，寬 700 以下最多 16 根", async () => {
    const wide = await mount();
    const bars = all(wide.host, "hit").length;
    expect(bars).toBeGreaterThan(16);
    expect(bars).toBeLessThanOrEqual(32);
    document.body.innerHTML = "";
    phone = true;
    const narrow = await mount();
    expect(all(narrow.host, "hit").length).toBeLessThanOrEqual(16);
  });
});

describe("已完成頁：清單", () => {
  it("主任務那一行：類型、重大、子任務筆數不寫 PR、退回含子任務、更新日誌；沒有子任務的寫已合併 PR", async () => {
    const { host } = await mount();
    const ten = row(host, 10);
    expect(ten.textContent).toContain("12:00");
    expect(ten.textContent).toContain("功能");
    expect(ten.querySelector('[data-severity="major"]')).not.toBeNull();
    expect(ten.textContent).toContain("3 筆子任務");
    expect(ten.textContent).toContain("退回 2 次");
    expect(ten.textContent).not.toContain("PR #");
    expect(ten.querySelector('a[href="#/task/10"]')!.textContent).toBe("#10");
    expect(ten.querySelector('a[href="#/update-log/10"]')!.textContent).toBe("更新日誌");
    const twenty = row(host, 20);
    expect([...twenty.querySelectorAll('a[href^="https://github.com/o/r/pull/"]')].map((a) => a.textContent)).toEqual(["PR #121", "PR #122"]);
    expect(twenty.textContent).toContain("修錯");
    expect(one(host, "day")!.textContent).toBe("3 月 18 日（三）　2 筆");
  });

  it("點主任務那一行展開子任務，再點收起；點連結不展開", async () => {
    const { host } = await mount();
    await click(row(host, 10).querySelector('a[href="#/task/10"]')!);
    expect(numbers(host)).toEqual([20, 10]);
    await click(row(host, 10).querySelector('[data-part="title"]')!);
    expect(numbers(host)).toEqual([20, 10, 11, 12, 13]);
    const arrow = row(host, 10).querySelector('button[aria-label="子任務"]')!;
    expect(arrow.getAttribute("aria-expanded")).toBe("true");
    expect(row(host, 11).hasAttribute("data-kid")).toBe(true);
    expect(row(host, 11).textContent).toContain("資料層");
    expect(row(host, 11).textContent).not.toContain("子任務 1：");
    expect(row(host, 11).textContent).toContain("退回 2 次");
    expect(row(host, 11).textContent).toContain("PR #111");
    expect(row(host, 11).textContent).not.toContain("更新日誌");
    expect(row(host, 13).textContent).toContain("不做");
    await click(arrow);
    expect(numbers(host)).toEqual([20, 10]);
  });

  it("雜務與不做的主任務，更新日誌裡有也不放連結", async () => {
    const tasks = [task(10, { kind_labels: ["fac-kind-chore"] }), task(20, { wont_do: true })];
    const { host } = await mount({ tasks, relations: okFor(tasks) });
    expect(row(host, 10).textContent).not.toContain("更新日誌");
    expect(row(host, 20).textContent).not.toContain("更新日誌");
  });

  it("子任務清單每一行寫屬於哪一筆，主任務還開著的加「（還在做）」", async () => {
    const { host } = await mount();
    await click(one(host, "count-sub")!);
    expect(numbers(host)).toEqual([13, 11, 31]);
    expect(row(host, 11).textContent).toContain("屬於 #10 匯出報表");
    expect(row(host, 11).textContent).not.toContain("（還在做）");
    expect(row(host, 31).textContent).toContain("屬於 #30 大工程（還在做）");
    expect(row(host, 31).querySelector('a[href="#/task/30"]')).not.toBeNull();
    expect(one(host, "day")!.textContent).toBe("3 月 18 日（三）　3 筆子任務");
    expect(row(host, 11).textContent).not.toContain("更新日誌");
  });

  it("搜尋只命中子任務時，主任務下面直接列它", async () => {
    const { host } = await mount();
    await type(search(host), "資料層");
    expect(numbers(host)).toEqual([10, 11]);
    expect(counts(host)).toEqual(["主任務 1 筆", "子任務 1 筆"]);
  });

});

// ---- 開抽屜 ----

// 一般或帶修飾鍵的左鍵點。回傳這一下有沒有被攔。
// 沒攔的那幾下在最外層擋掉預設行為：jsdom 會真的換網址。
async function press(el: Element, init: MouseEventInit = {}): Promise<boolean> {
  let taken = false;
  const stop = (e: Event): void => {
    taken = e.defaultPrevented;
    e.preventDefault();
  };
  window.addEventListener("click", stop);
  try {
    await act(async () => {
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }));
    });
  } finally {
    window.removeEventListener("click", stop);
  }
  return taken;
}

const titleLink = (host: Element, n: number): HTMLAnchorElement => row(host, n).querySelector<HTMLAnchorElement>('[data-part="title"] > a')!;
const ofLink = (host: Element, n: number): HTMLAnchorElement => row(host, n).querySelector<HTMLAnchorElement>('[data-part="of"] > a')!;
const logLink = (host: Element, n: number): HTMLAnchorElement => row(host, n).querySelector<HTMLAnchorElement>('a[href^="#/update-log/"]')!;

async function mountWithDrawer() {
  const drawer: { value: TaskDrawerValue | null } = { value: null };
  function Probe(): ReactNode {
    drawer.value = useTaskDrawer();
    return null;
  }
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ items: LOG, built_at: NOW, refreshing: false, refresh_error: null })));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <TaskDrawerProvider repo={REPO}>
          <Probe />
          <DonePage tasks={SAMPLE} relations={okFor(SAMPLE)} settled now={NOW} repo={REPO} />
        </TaskDrawerProvider>
      </Providers>,
    );
  });
  await settle();
  const close = async (): Promise<void> => {
    await act(async () => drawer.value!.close());
  };
  return { host, drawer, close };
}

describe("已完成頁：開抽屜", () => {
  it("主任務清單、展開的子任務、子任務清單三種行點標題都開那一筆的抽屜", async () => {
    const { host, drawer, close } = await mountWithDrawer();
    expect(await press(titleLink(host, 20))).toBe(true);
    expect(drawer.value!.current).toBe(20);
    expect(drawer.value!.currentLog).toBeNull();
    await close();
    await click(row(host, 10).querySelector('button[aria-label="子任務"]')!);
    expect(await press(titleLink(host, 11))).toBe(true);
    expect(drawer.value!.current).toBe(11);
    await close();
    await click(one(host, "count-sub")!);
    expect(await press(titleLink(host, 31))).toBe(true);
    expect(drawer.value!.current).toBe(31);
  });

  it("有子任務的行：點標題不展開，點空白處與箭頭才展開", async () => {
    const { host, drawer } = await mountWithDrawer();
    await press(titleLink(host, 10));
    expect(drawer.value!.current).toBe(10);
    expect(numbers(host)).toEqual([20, 10]);
    await click(row(host, 10).querySelector('[data-part="title"]')!);
    expect(numbers(host)).toEqual([20, 10, 11, 12, 13]);
    await click(row(host, 10).querySelector('button[aria-label="子任務"]')!);
    expect(numbers(host)).toEqual([20, 10]);
  });

  it("標題連結包標題、等級標示與「不做」，電腦版的 href 是 #/task/N", async () => {
    const { host } = await mountWithDrawer();
    expect(titleLink(host, 10).getAttribute("href")).toBe("#/task/10");
    expect(titleLink(host, 10).textContent).toContain("匯出報表");
    expect(titleLink(host, 10).querySelector('[data-severity="major"]')).not.toBeNull();
    await click(row(host, 10).querySelector('button[aria-label="子任務"]')!);
    expect(titleLink(host, 13).textContent).toContain("舊匯出");
    expect(titleLink(host, 13).textContent).toContain("不做");
  });

  it("電腦版點編號開抽屜", async () => {
    const { host, drawer } = await mountWithDrawer();
    const num = [...row(host, 10).querySelectorAll("a")].find((a) => a.textContent === "#10")!;
    expect(await press(num)).toBe(true);
    expect(drawer.value!.current).toBe(10);
    expect(numbers(host)).toEqual([20, 10]);
  });

  it("「屬於 #N 標題」整句是一個連結，開主任務", async () => {
    const { host, drawer } = await mountWithDrawer();
    await click(one(host, "count-sub")!);
    const link = ofLink(host, 31);
    expect(link.textContent).toBe("屬於 #30 大工程（還在做）");
    expect(link.getAttribute("href")).toBe("#/task/30");
    expect(link.querySelectorAll("a")).toHaveLength(0);
    expect(await press(link.querySelector("b")!)).toBe(true);
    expect(drawer.value!.current).toBe(30);
  });

  it("「更新日誌」開抽屜裡那一則，標題用更新日誌的", async () => {
    const { host, drawer } = await mountWithDrawer();
    expect(await press(logLink(host, 10))).toBe(true);
    expect(drawer.value!.current).toBe(10);
    expect(drawer.value!.currentLog).toEqual({ href: "#/update-log/10", title: "更新 10" });
    expect(numbers(host)).toEqual([20, 10]);
  });

  it.each<[string, MouseEventInit]>([
    ["Ctrl", { ctrlKey: true }],
    ["Cmd", { metaKey: true }],
  ])("按住 %s 點沒有被攔", async (_name, init) => {
    const { host, drawer } = await mountWithDrawer();
    await click(row(host, 10).querySelector('button[aria-label="子任務"]')!);
    const num = [...row(host, 10).querySelectorAll("a")].find((a) => a.textContent === "#10")!;
    for (const link of [titleLink(host, 10), titleLink(host, 11), num, logLink(host, 10)]) expect(await press(link, init)).toBe(false);
    expect(drawer.value!.current).toBeNull();
    await click(one(host, "count-sub")!);
    expect(await press(ofLink(host, 31), init)).toBe(false);
    expect(drawer.value!.current).toBeNull();
  });

  it("PR 連結照舊開新分頁，不開抽屜", async () => {
    const { host, drawer } = await mountWithDrawer();
    const pr = row(host, 20).querySelector<HTMLAnchorElement>('a[href="https://github.com/o/r/pull/121"]')!;
    expect(pr.target).toBe("_blank");
    expect(await press(pr)).toBe(false);
    expect(drawer.value!.current).toBeNull();
  });

  it("手機版連結的 href 是 #/m/task/N，一般點開抽屜", async () => {
    phone = true;
    const { host, drawer, close } = await mountWithDrawer();
    expect(titleLink(host, 10).getAttribute("href")).toBe("#/m/task/10");
    expect(await press(titleLink(host, 10))).toBe(true);
    expect(drawer.value!.current).toBe(10);
    await close();
    await click(one(host, "count-sub")!);
    expect(ofLink(host, 31).getAttribute("href")).toBe("#/m/task/30");
    expect(await press(ofLink(host, 31))).toBe(true);
    expect(drawer.value!.current).toBe(30);
    expect(host.querySelector('a[href^="#/task/"]')).toBeNull();
  });

  it("窄畫面的編號只是字，「屬於」是那一筆的最後一個元素", async () => {
    phone = true;
    const { host } = await mountWithDrawer();
    expect(row(host, 10).textContent).toContain("#10");
    expect([...row(host, 10).querySelectorAll("a")].map((a) => a.textContent)).not.toContain("#10");
    await click(one(host, "count-sub")!);
    expect([...row(host, 31).querySelectorAll("a")].map((a) => a.textContent)).not.toContain("#31");
    expect(row(host, 31).hasAttribute("data-sub")).toBe(true);
    expect(row(host, 31).lastElementChild!.getAttribute("data-part")).toBe("of");
    expect(one(host, "title")!.querySelector('[data-part="of"]')).toBeNull();
  });

  it("寬畫面的「屬於」在標題底下", async () => {
    const { host } = await mountWithDrawer();
    await click(one(host, "count-sub")!);
    expect(row(host, 31).querySelector('[data-part="title"] > [data-part="of"]')).not.toBeNull();
  });
});

// jsdom 不排版也不看 @media：窄畫面那一段拆出來接在後面，問算出來的樣式。實際高度在預覽裡量。
describe("已完成頁：窄畫面的可點範圍", () => {
  const css = readFileSync(`${process.cwd()}/src/web/done/DonePage.module.css`, "utf8");
  const start = css.indexOf("@media (max-width: 700px) {");
  const sheet = document.createElement("style");
  // `.m-shell a` 在手機外殼蓋在每個連結上，一起放進來。
  sheet.textContent = `.m-shell a { display: flex; align-items: center; min-height: 44px; }\n${css.slice(0, start)}\n${css.slice(css.indexOf("{", start) + 1, css.lastIndexOf("}"))}`;
  beforeAll(() => document.head.append(sheet));
  afterAll(() => sheet.remove());

  const styleOf = (inner: string): CSSStyleDeclaration => {
    document.body.innerHTML = `<div class="m-shell"><div class="list"><div class="row">${inner}</div></div></div>`;
    return getComputedStyle(document.body.querySelector("[data-probe]")!);
  };

  it.each([
    ["標題", '<div class="title"><a class="titleLink" data-probe href="#">標題</a></div>'],
    ["「屬於」", '<div class="of"><a class="ofLink" data-probe href="#">屬於</a></div>'],
    ["PR", '<span class="cell"><a data-probe href="#">PR #1</a></span>'],
    ["更新日誌", '<span class="cell"><a data-probe href="#">更新日誌</a></span>'],
  ])("%s 至少 44px 高", (_name, markup) => {
    expect(styleOf(markup).minHeight).toBe("44px");
  });

  // 讀完之後標題是 44px 高的連結，占位的那一格要一樣高。
  it("讀取中那幾筆的標題也佔 44px 高", () => {
    expect(styleOf('<div class="skelRow"><div class="title" data-probe></div></div>').minHeight).toBe("44px");
  });

  // 左右 -4px 的外距讓外層少 8px，不寫不換行的話字會被擠成兩行。
  it("PR 與「更新日誌」的字不換行", () => {
    expect(styleOf('<span class="cell"><a data-probe href="#">更新日誌</a></span>').whiteSpace).toBe("nowrap");
  });

  // 只隔一個空格的話，左右各多出去的 4px 會讓兩個 PR 的可點範圍疊在一起。
  it("兩個 PR 之間隔得開", () => {
    const s = styleOf('<span class="cell pulls" data-probe><a href="#">PR #1</a> <a href="#">PR #2</a></span>');
    expect([s.display, s.columnGap]).toEqual(["flex", "20px"]);
  });

  it("箭頭 44×44", () => {
    const s = styleOf('<span class="arrowCell"><button class="arrow" data-probe></button></span>');
    expect([s.width, s.height]).toEqual(["44px", "44px"]);
  });

  it("「屬於」上面有虛線，太長截成一行加「…」", () => {
    // jsdom 解不開含 var() 的框線縮寫：讀樣式檔。
    expect(css.slice(start)).toMatch(/\.list \.row a\.ofLink \{[^}]*border-top: 1px dashed/);
    const s = styleOf('<div class="of"><a class="ofLink" href="#"><span class="ofText" data-probe>屬於</span></a></div>');
    expect([s.overflow, s.textOverflow, s.whiteSpace]).toEqual(["hidden", "ellipsis", "nowrap"]);
  });
});

describe("已完成頁：在圖上縮小", () => {
  it("拖出固定的一段：起訖寫那一段、自訂填那一段、「回到最近 24 小時」回得去", async () => {
    const { host } = await mount();
    await click(one(host, "count-sub")!);
    await pickBar(host);
    expect(pressedRange(host)).toEqual([]);
    expect(said(host)).toBe("3/18 5:00 到 6:00");
    expect(lead(host)).toBe("3/18 5:00 到 6:00 完成");
    expect(numbers(host)).toEqual([31]);
    await click(rangeButton(host));
    expect(fields(host)).toEqual(["2026-03-18T05:00", "2026-03-18T06:00"]);
    await click(button(panel(host)!, "取消"));
    await click(button(host, "回到最近 24 小時"));
    expect(pressedRange(host)).toEqual(["24 小時"]);
    expect(numbers(host)).toEqual([13, 11, 31]);
    expect(host.textContent).not.toContain("回到");
    await pickBar(host);
    await click(button(host, "3 小時"));
    expect(pressedRange(host)).toEqual(["3 小時"]);
    expect(host.textContent).not.toContain("回到");
  });

  it("拖之前是自訂的一段：「回到自訂的時段」", async () => {
    const { host } = await mount();
    await click(rangeButton(host));
    const inputs = [...panel(host)!.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')];
    await type(inputs[0]!, "2026-03-17T00:00");
    await click(button(panel(host)!, "套用"));
    await click(one(host, "count-sub")!);
    await pickBar(host);
    expect(host.textContent).not.toContain("回到最近");
    await click(button(host, "回到自訂的時段"));
    expect(said(host)).toBe("3/17 0:00 到 現在");
  });

  it("拖到現在的一段只有結束跟著走", async () => {
    const { host, render } = await mount();
    await pickBar(host, "last");
    expect(said(host)).toBe("3/18 12:00 到 現在");
    await render({ now: "2026-03-18T12:40:00Z" });
    expect(said(host)).toBe("3/18 12:00 到 現在");
    await click(rangeButton(host));
    expect(fields(host)).toEqual(["2026-03-18T12:00", "2026-03-18T12:40"]);
  });
});

describe("已完成頁：現在往後走", () => {
  it("按鈕那一段的起訖跟著走", async () => {
    const { host, render } = await mount();
    await render({ now: "2026-03-18T12:35:00Z" });
    expect(said(host)).toBe("3/17 12:35 到 現在");
    await click(rangeButton(host));
    expect(fields(host)).toEqual(["2026-03-17T12:35", "2026-03-18T12:35"]);
  });

  it("固定的一段不動", async () => {
    const { host, render } = await mount();
    await useYesterday(host);
    await render({ now: "2026-03-19T09:00:00Z" });
    expect(said(host)).toBe("3/17 0:00 到 3/18 0:00");
    expect(counts(host)).toEqual(["主任務 0 筆", "子任務 1 筆"]);
  });
});

// 三個星期：本週（3/16）、3/9、上上上週的 3/1。
const WEEKS: Task[] = [
  task(1, { closed_at: "2026-03-18T10:00:00Z", title: "本週甲" }),
  task(2, { closed_at: "2026-03-16T10:00:00Z", title: "本週乙" }),
  task(3, { closed_at: "2026-03-01T10:00:00Z", title: "舊的甲" }),
  task(4, { closed_at: "2026-03-18T09:00:00Z", title: "w 子任務 1：本週子" }),
  task(5, { closed_at: "2026-03-01T09:00:00Z", title: "w 子任務 2：舊的子" }),
];
const weekRel: RelationsState = {
  phase: "loaded",
  status: "ok",
  relations: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, rel(i + 1 === 4 || i + 1 === 5 ? 1 : null)])),
};

describe("已完成頁：按週換頁", () => {
  const mountWeeks = async (tasks: Task[] = WEEKS) => {
    const m = await mount({ tasks, relations: weekRel });
    await click(button(m.host, "全部"));
    return m;
  };

  it("7 天以內沒有換頁，全部列出", async () => {
    const { host } = await mount({ tasks: WEEKS, relations: weekRel });
    await click(button(host, "7 天"));
    expect(pagers(host)).toEqual([]);
    expect(numbers(host)).toEqual([1, 2]);
  });

  it("超過 7 天上下各一個，整週沒有的跳過，換頁時圖與兩個數字不變", async () => {
    const { host } = await mountWeeks();
    expect(weekText(host)).toEqual(["3/16 – 3/18　2 筆", "3/16 – 3/18　2 筆"]);
    expect(numbers(host)).toEqual([1, 2]);
    const chart = (): string[] => all(host, "hit").map((h) => h.getAttribute("aria-label")!);
    const before = [counts(host), chart(), lead(host)];
    await click(button(pagers(host)[0]!, "較舊一週 ›"));
    expect(weekText(host)).toEqual(["3/1 – 3/1　1 筆", "3/1 – 3/1　1 筆"]);
    expect(numbers(host)).toEqual([3]);
    expect([counts(host), chart(), lead(host)]).toEqual(before);
    expect(button(pagers(host)[0]!, "較舊一週 ›").disabled).toBe(true);
    await click(button(pagers(host)[0]!, "‹ 較新一週"));
    expect(numbers(host)).toEqual([1, 2]);
    expect(button(pagers(host)[0]!, "‹ 較新一週").disabled).toBe(true);
  });

  it("子任務清單的單位是「筆子任務」", async () => {
    const { host } = await mountWeeks();
    await click(one(host, "count-sub")!);
    expect(weekText(host)).toEqual(["3/16 – 3/18　1 筆子任務", "3/16 – 3/18　1 筆子任務"]);
  });

  it("一週 150 筆全部列出，沒有「再列 100 筆」", async () => {
    const many = Array.from({ length: 150 }, (_, i) => task(1000 + i, { closed_at: "2026-03-18T01:00:00Z" }));
    const tasks = [...many, task(3000, { closed_at: "2026-03-01T01:00:00Z" })];
    const { host } = await mount({ tasks, relations: okFor(tasks) });
    await click(button(host, "全部"));
    expect(all(host, "row")).toHaveLength(150);
    expect(weekText(host)[0]).toBe("3/16 – 3/18　150 筆");
    expect(host.textContent).not.toContain("再列");
  });

  it.each<[string, (host: HTMLElement) => Promise<void>]>([
    ["搜尋", async (host) => type(search(host), "的")],
    ["勾選", async (host) => pick(host, "等級", "重大", "重要", "留意", "一般")],
    ["時段", async (host) => click(button(host, "30 天"))],
    [
      "主任務子任務",
      async (host) => {
        await click(one(host, "count-sub")!);
        await click(one(host, "count-main")!);
      },
    ],
  ])("改%s回到最新一週", async (_name, change) => {
    const level = { level: "major", labels: ["fac-sev-major"], conflict: false };
    const tasks = WEEKS.map((t) => ({ ...t, severity: level, title: `${t.title}的` }) as Task);
    const { host } = await mountWeeks(tasks);
    await click(button(pagers(host)[0]!, "較舊一週 ›"));
    expect(numbers(host)).toEqual([3]);
    await change(host);
    expect(numbers(host)).toEqual([1, 2]);
  });

  it("按下面那一個捲回清單開頭，按上面那一個不捲", async () => {
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    try {
      const { host } = await mountWeeks();
      await click(button(pagers(host)[0]!, "較舊一週 ›"));
      expect(scrolled).toEqual([]);
      await click(button(pagers(host)[1]!, "‹ 較新一週"));
      expect(numbers(host)).toEqual([1, 2]);
      expect(scrolled).toHaveLength(1);
      // 捲到的那一塊從上面的換頁開始，清單在裡面。
      expect(scrolled[0]!.firstElementChild).toBe(pagers(host)[0]);
      expect(scrolled[0]!.contains(row(host, 1))).toBe(true);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("資料自己更新、多出一週時停在原本那一週", async () => {
    const { host, render } = await mountWeeks();
    const next = [...WEEKS, task(6, { closed_at: "2026-03-24T10:00:00Z" })];
    await render({ tasks: next, now: "2026-03-25T12:00:00Z" });
    expect(numbers(host)).toEqual([1, 2]);
    await click(button(pagers(host)[0]!, "‹ 較新一週"));
    expect(numbers(host)).toEqual([6]);
  });
});

describe("已完成頁：沒有、讀取中、讀不到", () => {
  it("沒有任何任務：兩個數字是 0、寫沒有符合的任務、沒有看全部", async () => {
    const { host } = await mount({ tasks: [], relations: okFor([]) });
    expect(counts(host)).toEqual(["主任務 0 筆", "子任務 0 筆"]);
    expect(host.textContent).toContain("這段時間沒有符合的任務");
    expect(host.textContent).not.toContain("看全部");
  });

  it("這段沒有、全部時間有：按看全部換成全部", async () => {
    const { host } = await mount();
    await type(search(host), "很舊");
    expect(host.textContent).toContain("這段時間沒有符合的任務");
    await click(button(host, "全部時間有 1 筆，看全部"));
    expect(pressedRange(host)).toEqual(["全部"]);
    expect(numbers(host)).toEqual([40]);
  });

  it("讀取中寫讀取中，沒有 0 筆", async () => {
    const { host } = await mount({ settled: false });
    expect(host.textContent).toContain("讀取中");
    expect(host.textContent).not.toContain("0 筆");
    expect(host.textContent).not.toContain("沒有符合的任務");
    expect(one(host, "count-main")).toBeNull();
  });

  it.each<[string, RelationsState, string]>([
    ["讀失敗", { phase: "failed", reason: "壞掉的原因" }, "壞掉的原因"],
    ["沒有憑證", { phase: "loaded", status: "no-credential", relations: {} }, "沒有憑證"],
  ])("關聯%s：寫出原因，只有一個總筆數，列出全部已關的", async (_name, relations, reason) => {
    const { host } = await mount({ relations });
    expect(host.textContent).toContain("讀不到任務的關聯，分不出主任務與子任務");
    expect(host.textContent).toContain(reason);
    expect(one(host, "count-sub")).toBeNull();
    expect(one(host, "count-main")!.textContent).toBe("任務 4 筆");
    expect(numbers(host)).toEqual([20, 10, 13, 11, 31]);
  });

  it("更新日誌讀不到：清單照列，寫讀不到，不放連結", async () => {
    const { host } = await mount({}, { logFails: true });
    expect(host.textContent).toContain("讀不到更新日誌");
    expect(numbers(host)).toEqual([20, 10]);
    expect(host.querySelector('a[href^="#/update-log/"]')).toBeNull();
  });
});

describe("已完成頁：狀態留著與重設", () => {
  it("換一份 tasks，時段與展開還在", async () => {
    const { host, render } = await mount();
    await click(button(host, "3 小時"));
    await click(row(host, 10).querySelector('[data-part="title"]')!);
    const next = [...SAMPLE, task(50, { closed_at: "2026-03-18T12:20:00Z" })];
    await render({ tasks: next, relations: okFor(next) });
    expect(pressedRange(host)).toEqual(["3 小時"]);
    expect(counts(host)[0]).toBe("主任務 3 筆");
    expect(numbers(host)).toEqual([20, 50, 10, 11, 12, 13]);
  });

  it("resetKey 換了回到預設，更新日誌不重讀", async () => {
    const { host, render, fetched } = await mount({ resetKey: 0 });
    await click(button(host, "3 小時"));
    await render({ resetKey: 1 });
    expect(pressedRange(host)).toEqual(["24 小時"]);
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});

// ---- 整個 App：離開再回來、手機的連結 ----

const info: Console = { repo: REPO, has_credential: true, source: "seed", now: NOW, started_at: "2026-03-01T00:00:00Z" };

async function mountApp(hash: string) {
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: SAMPLE },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "done", key: "relations", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("?")[0]!;
    if (path === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    if (path === "/api/relations") return new Response(JSON.stringify({ status: "ok", relations: relationsFor(SAMPLE) }));
    if (path === "/api/update-log") return new Response(JSON.stringify({ items: LOG, built_at: NOW, refreshing: false, refresh_error: null }));
    if (path === "/api/specs") return new Response(JSON.stringify({ specs: [] }));
    return new Response("{}", { status: 404 });
  });
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  const step = async (): Promise<void> => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20);
    });
  };
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await step();
  await step();
  const go = async (to: string): Promise<void> => {
    await act(async () => {
      window.location.hash = to;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await step();
  };
  // 手機分頁列左右還掛著隔壁窗格：只看目前這一格。
  const page = (): Element => host.querySelector(".m-pane[data-pane='current']") ?? host.querySelector("main")!;
  return { host, page, go };
}

// ---- 開著的時候自己更新 ----

// 重讀的假 server：開著的只有 30；gone 由測試換。關聯照 ?numbers= 回，沒帶就只回開著的。
async function mountLive(hash: string) {
  const urls: string[] = [];
  const open = SAMPLE.filter((t) => t.state === "open");
  // hang：補讀已關任務的關聯一直沒有回來
  const feed: { open: Task[]; gone: Task[]; gaps: { key: string; reason: string }[]; hang: boolean } = { open, gone: [], gaps: [], hang: false };
  const later = task(50, { title: "離開期間做完的", closed_at: "2026-03-18T12:33:00Z" });
  const laterKid = task(51, { title: "late 子任務 1：開了又關", closed_at: "2026-03-18T12:33:00Z" });
  const parents: Record<number, number> = { ...PARENTS, 51: 50 };
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: SAMPLE },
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
    if (url.pathname === "/api/poll") {
      return json({ now: NOW, tasks: feed.open, gone: feed.gone.map((t) => ({ number: t.number, result: "closed", task: t })), gaps: feed.gaps });
    }
    if (url.pathname === "/api/relations") {
      if (feed.hang && url.searchParams.has("numbers")) return new Promise<Response>(() => {});
      const numbers = url.searchParams.get("numbers")?.split(",").map(Number) ?? open.map((t) => t.number);
      return json({ status: "ok", relations: Object.fromEntries(numbers.map((n) => [n, rel(parents[n] ?? null)])) });
    }
    if (url.pathname === "/api/update-log") return json({ items: LOG, built_at: NOW, refreshing: false, refresh_error: null });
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
  const page = (): Element => host.querySelector(".m-pane[data-pane='current']") ?? host.querySelector("main")!;
  const asked = (prefix: string): string[] => urls.filter((u) => u.startsWith(prefix));
  const go = async (to: string): Promise<void> => {
    await act(async () => {
      window.location.hash = to;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await advance(20);
    await advance(20);
  };
  return { page, advance, asked, go, feed, later, laterKid };
}

describe("已完成頁：開著自己更新", () => {
  it("電腦版進來就先讀一次；固定清單重讀 6 次，已關任務的關聯與更新日誌不多讀", async () => {
    const app = await mountLive("#/done");
    expect(app.asked("/api/poll")).toHaveLength(1);
    app.feed.gone = [SAMPLE.find((t) => t.number === 20)!];
    for (let i = 0; i < 5; i++) await app.advance(10_000);
    const polls = app.asked("/api/poll");
    expect(polls).toHaveLength(6);
    for (const url of polls) expect(new URL(url, "http://x").searchParams.get("closed_since")).not.toBeNull();
    expect(app.asked("/api/relations?numbers=")).toHaveLength(1);
    expect(app.asked("/api/update-log")).toHaveLength(1);
  });

  it("新關掉的自己出現；時段、縮小的範圍與展開的行都還在；只補讀新的關聯", async () => {
    const app = await mountLive("#/done");
    await click(button(app.page(), "3 小時"));
    await click(row(app.page(), 10).querySelector('[data-part="title"]')!);
    expect(counts(app.page())).toEqual(["主任務 2 筆", "子任務 1 筆"]);
    app.feed.gone = [app.later, app.laterKid];
    await app.advance(10_000);
    await app.advance(20);
    expect(counts(app.page())).toEqual(["主任務 3 筆", "子任務 2 筆"]);
    expect(pressedRange(app.page())).toEqual(["3 小時"]);
    expect(numbers(app.page())).toContain(50);
    expect(row(app.page(), 10).querySelector('button[aria-label="子任務"]')!.getAttribute("aria-expanded")).toBe("true");
    expect(app.asked("/api/relations?numbers=")).toHaveLength(2);
    expect(app.asked("/api/relations?numbers=")[1]).toBe("/api/relations?numbers=50,51");
    expect(app.asked("/api/update-log")).toHaveLength(2);
  });

  it("已經有內容時，背景補讀超過 0.3 秒也不回到占位塊", async () => {
    const app = await mountLive("#/done");
    app.feed.hang = true;
    app.feed.gone = [app.later, app.laterKid];
    await app.advance(10_000);
    await app.advance(1_000);
    expect(app.asked("/api/relations?numbers=")[1]).toBe("/api/relations?numbers=50,51");
    expect(app.page().querySelector('[data-part="skeleton"]')).toBeNull();
    expect(counts(app.page())).toEqual(["主任務 2 筆", "子任務 2 筆"]);
    expect(numbers(app.page())).toEqual([20, 10]);
  });

  it("手機版一樣自己更新", async () => {
    phone = true;
    const app = await mountLive("#/m/done");
    expect(counts(app.page())).toEqual(["主任務 2 筆", "子任務 2 筆"]);
    app.feed.gone = [app.later, app.laterKid];
    await app.advance(10_000);
    await app.advance(20);
    expect(counts(app.page())).toEqual(["主任務 3 筆", "子任務 3 筆"]);
    expect(app.asked("/api/poll").every((u) => u.includes("closed_since="))).toBe(true);
  });

  it.each([
    ["電腦版", false, "#/done", "#/task/51", "#/task/50"],
    ["手機版", true, "#/m/done", "#/m/task/51", "#/m/task/50"],
  ])("%s打開時清單沒有、重讀後已關的那一筆：進任務頁讀得到關聯", async (_name, mobile, done, taskHash, parentHref) => {
    phone = mobile;
    const app = await mountLive(done);
    app.feed.gone = [app.later, app.laterKid];
    await app.advance(10_000);
    await app.advance(20);
    await app.go(taskHash);
    expect(app.asked("/api/relations?numbers=51")).toEqual(["/api/relations?numbers=51&fresh=1"]);
    expect(app.page().querySelector(`a[href="${parentHref}"]`)).not.toBeNull();
  });

  it("打開時清單裡開著的任務，在任務頁上關掉：關聯不因為重讀多讀", async () => {
    const app = await mountLive("#/done");
    await app.go("#/task/30");
    app.feed.open = [];
    app.feed.gone = [{ ...SAMPLE.find((t) => t.number === 30)!, state: "closed", closed_at: "2026-03-18T12:33:00Z" }];
    for (let i = 0; i < 3; i++) await app.advance(10_000);
    expect(app.asked("/api/relations?numbers=30")).toEqual([]);
  });
});

// ---- 用開站讀到的關聯 ----

// 開站的關聯由測試給；hold 為真時開站串流先不送關聯，呼叫 release 才送。
async function mountReuse(hash: string, opts: { held: Task[]; hold?: boolean; numbersFail?: boolean }) {
  const urls: string[] = [];
  const open = SAMPLE.filter((t) => t.state === "open");
  const head: LoadEvent[] = [
    { type: "ready", info, tasks: SAMPLE },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
  ];
  const tail: LoadEvent[] = [
    { type: "done", key: "relations", total: null },
    { type: "relations", body: { status: "ok", relations: relationsFor(opts.held) } },
  ];
  const lines = (events: LoadEvent[]): Uint8Array => new TextEncoder().encode(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
  let release: () => void = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(lines(head));
      release = () => {
        controller.enqueue(lines(tail));
        controller.close();
      };
    },
  });
  if (opts.hold !== true) release();
  vi.stubGlobal("fetch", async (input: unknown) => {
    const url = new URL(String(input), "http://x");
    urls.push(`${url.pathname}${url.search}`);
    const json = (body: unknown): Response => new Response(JSON.stringify(body));
    if (url.pathname === "/api/load") return new Response(stream);
    if (url.pathname === "/api/poll") return json({ now: NOW, tasks: open, gone: [], gaps: [] });
    if (url.pathname === "/api/relations") {
      const asked = url.searchParams.get("numbers");
      if (asked !== null && opts.numbersFail === true) return new Response("補讀壞了", { status: 502 });
      const numbers = asked?.split(",").map(Number) ?? open.map((t) => t.number);
      return json({ status: "ok", relations: Object.fromEntries(numbers.map((n) => [n, rel(PARENTS[n] ?? null)])) });
    }
    if (url.pathname === "/api/update-log") return json({ items: LOG, built_at: NOW, refreshing: false, refresh_error: null });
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
  const page = (): Element => host.querySelector(".m-pane[data-pane='current']") ?? host.querySelector("main")!;
  const asked = (): string[] => urls.filter((u) => u.startsWith("/api/relations?numbers="));
  const go = async (to: string): Promise<void> => {
    await act(async () => {
      window.location.hash = to;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await advance(20);
    await advance(20);
  };
  const send = async (): Promise<void> => {
    release();
    await advance(20);
    await advance(20);
  };
  return { host, page, advance, asked, go, send };
}

describe("已完成頁：不重讀開站讀過的關聯", () => {
  const layouts = [
    ["電腦版", false, "#/done"],
    ["手機版", true, "#/m/done"],
  ] as const;

  it.each(layouts)("%s：開站帶回全部，幾輪輪詢後也沒有補讀", async (_name, mobile, here) => {
    phone = mobile;
    const app = await mountReuse(here, { held: SAMPLE });
    expect(counts(app.page())).toEqual(["主任務 2 筆", "子任務 2 筆"]);
    for (let i = 0; i < 3; i++) await app.advance(10_000);
    expect(app.asked()).toEqual([]);
  });

  it.each(layouts)("%s：缺兩筆只讀那兩個一次", async (_name, mobile, here) => {
    phone = mobile;
    const app = await mountReuse(here, { held: SAMPLE.filter((t) => t.number !== 11 && t.number !== 20) });
    for (let i = 0; i < 3; i++) await app.advance(10_000);
    expect(app.asked()).toEqual(["/api/relations?numbers=11,20"]);
    expect(counts(app.page())).toEqual(["主任務 2 筆", "子任務 2 筆"]);
  });

  it.each(layouts)("%s：開站關聯還在讀時不發請求，到了直接畫內容", async (_name, mobile, here) => {
    phone = mobile;
    const app = await mountReuse(here, { held: SAMPLE, hold: true });
    await app.advance(10_000);
    expect(app.asked()).toEqual([]);
    // 電腦版這時是開站讀取畫面，手機版是已完成頁的讀取中；兩邊都沒有數字。
    expect(one(app.page(), "count-main")).toBeNull();
    expect(app.page().textContent).toContain(mobile ? "讀取中" : "正在讀取工廠");
    await app.send();
    await app.advance(10_000);
    expect(app.asked()).toEqual([]);
    expect(counts(app.page())).toEqual(["主任務 2 筆", "子任務 2 筆"]);
  });

  it("手機離開再回來，補讀過的不重讀", async () => {
    phone = true;
    const app = await mountReuse("#/m/done", { held: SAMPLE.filter((t) => t.number !== 20) });
    await app.go("#/m/more");
    await app.go("#/m/done");
    expect(app.asked()).toEqual(["/api/relations?numbers=20"]);
    expect(counts(app.page())).toEqual(["主任務 2 筆", "子任務 2 筆"]);
  });

  it("手機在產線頁，隔壁的已完成頁手上齊了就不是讀取中", async () => {
    phone = true;
    const app = await mountReuse("#/m/line", { held: SAMPLE });
    const next = app.host.querySelector(".m-pane[data-pane='next']")!;
    expect(counts(next)).toEqual(["主任務 2 筆", "子任務 2 筆"]);
    expect(app.asked()).toEqual([]);
  });

  it("任務頁照舊讀線上那一筆", async () => {
    const app = await mountReuse("#/done", { held: SAMPLE });
    await app.go("#/task/20");
    expect(app.asked()).toEqual(["/api/relations?numbers=20&fresh=1"]);
  });

  it("補讀失敗：寫出原因", async () => {
    const app = await mountReuse("#/done", { held: SAMPLE.filter((t) => t.number !== 20), numbersFail: true });
    expect(app.page().textContent).toContain("讀不到任務的關聯，分不出主任務與子任務");
    expect(app.page().textContent).toContain("補讀壞了");
  });
});

describe("已完成頁：在 App 裡", () => {
  it.each([
    ["電腦版", false, "#/done", "#/update-log"],
    ["手機版", true, "#/m/done", "#/m/more"],
  ])("%s離開再回來回到預設", async (_name, mobile, here, away) => {
    phone = mobile;
    const app = await mountApp(here);
    expect(pressedRange(app.page())).toEqual(["24 小時"]);
    await click(button(app.page(), "3 小時"));
    expect(pressedRange(app.page())).toEqual(["3 小時"]);
    await app.go(away);
    await app.go(here);
    expect(pressedRange(app.page())).toEqual(["24 小時"]);
  });

  it.each([
    ["電腦版", false, "#/done"],
    ["手機版", true, "#/m/done"],
  ])("%s：同一分鐘內放 30 秒不重算也不重畫，過了一分鐘起訖跟著走", async (_name, mobile, here) => {
    phone = mobile;
    const app = await mountLive(here);
    await app.advance(1_000);
    const start = { views: drawn.views, lists: drawn.lists, polls: app.asked("/api/poll").length };
    await app.advance(30_000);
    const polls = app.asked("/api/poll").length - start.polls;
    expect(polls).toBeGreaterThan(0);
    expect(drawn.views - start.views).toBeLessThanOrEqual(polls + 1);
    expect(drawn.lists - start.lists).toBeLessThanOrEqual(polls + 1);
    expect(said(app.page())).toBe("3/17 12:34 到 現在");
    await app.advance(30_000);
    expect(said(app.page())).toBe("3/17 12:35 到 現在");
  });

  it("手機版保留關聯提示列的位置，點標題開抽屜、不換頁", async () => {
    phone = true;
    const app = await mountApp("#/m/done");
    expect(app.page().querySelector(".m-banners")).not.toBeNull();
    await click(app.page().querySelector('a[href="#/m/task/20"]')!);
    expect(window.location.hash).toBe("#/m/done");
    expect(document.querySelector('[aria-label="任務 #20"]')).not.toBeNull();
  });

  it("手機按「更新日誌」開那一則，不落到待決定頁", async () => {
    phone = true;
    const app = await mountApp("#/m/done");
    await app.go("#/update-log/20");
    expect(app.host.querySelector(".update-log-detail h1")!.textContent).toBe("更新 20");
    expect(app.host.querySelector('a.m-back[href="#/m/specs"]')).not.toBeNull();
    expect(app.host.querySelector('nav[aria-label="主要"] [aria-current="page"]')!.textContent).toBe("更新日誌");
    await click(app.host.querySelector('.update-log-detail a[href="#/task/20"]')!);
    expect(window.location.hash).toBe("#/m/task/20");
  });
});
