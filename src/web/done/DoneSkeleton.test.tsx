// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import classes from "../lists/lists.module.css";
import { Providers } from "../Providers.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { DonePage } from "./DonePage.tsx";

// 已完成頁讀取中的占位塊。規則見 specs/list-loading/design.md 6.4，版面照 docs/design/list-loading/。

// vitest 設定 TZ=UTC。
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

beforeEach(() => {
  phone = false;
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => 534);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  const left = cleanupTestRoots();
  vi.useRealTimers();
  expect(left, "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
    closed_at: "2026-03-18T12:00:00Z",
    ...o,
  }) as unknown as Task;

const SAMPLE: Task[] = [
  task(10, { title: "匯出報表", kind_labels: ["fac-kind-feature"] }),
  task(11, { title: "export 子任務 1：資料層" }),
  task(20, { title: "修好登入", kind_labels: ["fac-kind-bug"], closed_at: "2026-03-18T11:30:00Z" }),
];
const rel = (parent: number | null): Relations => ({ status: "ok", parent, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] });
const RELATIONS: RelationsState = { phase: "loaded", status: "ok", relations: { 10: rel(null), 11: rel(10), 20: rel(null) } };

type Props = ComponentProps<typeof DonePage>;

async function pass(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

// 預設是讀取中（settled 是假）。
async function mount(props: Partial<Props> = {}) {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ items: [], built_at: NOW, refreshing: false, refresh_error: null })));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const base: Props = { tasks: SAMPLE, relations: RELATIONS, settled: false, now: NOW, repo: REPO };
  const render = async (next: Partial<Props> = {}): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <DonePage {...base} {...props} {...next} />
        </Providers>,
      );
    });
    await pass(0);
  };
  await render();
  return { host, render };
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

const button = (host: Element, text: string): HTMLButtonElement => {
  const found = [...host.querySelectorAll("button")].find((b) => b.textContent === text);
  if (found === undefined) throw new Error(`沒有按鈕「${text}」`);
  return found;
};
const skeleton = (host: Element): HTMLElement | null => host.querySelector<HTMLElement>('[data-part="skeleton"]');
const hidden = (el: Element): boolean => el.closest(`.${classes.blank}`) !== null;
const rows = (host: Element): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[data-part="skel-row"]')];
const counter = (host: Element, kind: "main" | "sub"): HTMLButtonElement => skeleton(host)!.querySelector<HTMLButtonElement>(`button[data-kind="${kind}"]`)!;
const rangeButton = (host: Element): HTMLButtonElement => host.querySelector<HTMLButtonElement>('button[aria-label^="自訂時段"]')!;
const pagerSkels = (host: Element): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(`.${classes.block}`)];
const size = (el: Element): [string, string] => [(el as HTMLElement).style.width, (el as HTMLElement).style.height];
// 那一行每一格裡占位塊的寬，空著的是 null
const widths = (row: Element): (string | null)[] => [...row.children].map((c) => c.querySelector<HTMLElement>(".skel")?.style.width ?? null);

describe("已完成頁讀取中：占位塊什麼時候出現", () => {
  it("0.3 秒前整塊留白、之後看得到；給讀屏器的「讀取中」一進來就在", async () => {
    const { host } = await mount();
    const status = (): HTMLElement => [...host.querySelectorAll<HTMLElement>('[role="status"]')].find((e) => e.textContent === "讀取中")!;
    expect(status()).toBeDefined();
    expect(hidden(status())).toBe(false);
    const block = skeleton(host)!;
    expect(hidden(block)).toBe(true);
    await pass(299);
    expect(hidden(block)).toBe(true);
    await pass(1);
    expect(hidden(skeleton(host)!)).toBe(false);
    // 同一塊，只是看得到了
    expect(skeleton(host)).toBe(block);
  });

  it("讀完就換成內容，沒有占位塊", async () => {
    const { host, render } = await mount();
    await pass(100);
    expect(skeleton(host)).not.toBeNull();
    await render({ settled: true });
    expect(skeleton(host)).toBeNull();
    expect(host.querySelectorAll(".skel")).toHaveLength(0);
    expect(host.querySelectorAll('[data-part="row"]')).toHaveLength(2);
  });

  it("讀不到：寫出原因，沒有占位塊", async () => {
    const { host, render } = await mount();
    await pass(300);
    expect(skeleton(host)).not.toBeNull();
    await render({ settled: true, relations: { phase: "failed", reason: "壞掉的原因" } });
    expect(host.textContent).toContain("壞掉的原因");
    expect(skeleton(host)).toBeNull();
    expect(host.querySelectorAll(".skel")).toHaveLength(0);
  });
});

describe("已完成頁讀取中：圖卡與清單", () => {
  it("時段那一句加「完成」，兩個按鈕的筆數是占位塊，圖是一整塊，提示看不到但在", async () => {
    const { host } = await mount();
    await pass(300);
    const block = skeleton(host)!;
    expect(block.querySelector('[data-part="lead"]')!.textContent).toBe("最近 24 小時完成");
    for (const [kind, name] of [["main", "主任務"], ["sub", "子任務"]] as const) {
      expect(counter(host, kind).textContent!.replace(/\s+/g, "")).toBe(`${name}筆`);
      expect(size(counter(host, kind).querySelector("b > .skel")!)).toEqual(["36px", "1em"]);
    }
    const chart = block.querySelector('[data-part="skel-plot"]')!;
    expect(chart.children).toHaveLength(1);
    expect(size(chart.firstElementChild!)).toEqual(["100%", "126px"]);
    expect(block.querySelector("svg")).toBeNull();
    const hint = [...block.querySelectorAll("p")].find((p) => p.textContent === "在圖上拖一段，或點一根長條，只看那一段。")!;
    expect(hidden(hint)).toBe(true);
  });

  it("清單是一條日期列加八筆，沒有 0 筆與沒有符合的那一句，也不能按", async () => {
    const { host } = await mount();
    await pass(300);
    const day = skeleton(host)!.querySelector("h2")!;
    expect(size(day.querySelector(".skel")!)).toEqual(["150px", "1em"]);
    expect(rows(host)).toHaveLength(8);
    expect(host.textContent).not.toContain("0 筆");
    expect(host.textContent).not.toContain("這段時間沒有符合的任務");
    expect(host.querySelectorAll('[data-part="row"]')).toHaveLength(0);
    for (const row of rows(host)) {
      expect(row.querySelector("a, button")).toBeNull();
      // 沒有這個屬性就不會滑過變色
      expect(row.hasAttribute("data-has")).toBe(false);
    }
  });

  it("電腦版每一筆：時間、編號、標題、類型、子任務筆數、更新日誌的位置，格數跟真的一行一樣", async () => {
    const { host, render } = await mount();
    await pass(300);
    const titles = ["46%", "62%", "38%", "54%", "70%", "42%", "58%", "50%"];
    expect(rows(host).map(widths)).toEqual(titles.map((w) => [null, "38px", "50px", w, "32px", "68px", null, null, "56px"]));
    const cells = rows(host)[0]!.children.length;
    await render({ settled: true });
    expect(host.querySelector('[data-part="row"]')!.children).toHaveLength(cells);
  });

  it("手機版每一筆：一條標題加下面三個小的，其他格空著", async () => {
    phone = true;
    const { host } = await mount();
    await pass(300);
    expect(rows(host)).toHaveLength(8);
    for (const row of rows(host)) expect(widths(row)).toEqual([null, "40px", "50px", "85%", "60px", null, null, null, null]);
  });

  // 手機的左邊留白認 `data-sub`：占位的那幾筆要跟讀完的同一個記號，讀完時才不會左右跳。
  it("讀取中切主任務與子任務：每一筆的 data-sub 跟讀完的那一種一樣", async () => {
    phone = true;
    const { host, render } = await mount();
    await pass(300);
    const marks = (): boolean[] => rows(host).map((r) => r.hasAttribute("data-sub"));
    expect(marks()).toEqual(Array(8).fill(false));
    await click(counter(host, "sub"));
    expect(marks()).toEqual(Array(8).fill(true));
    await click(counter(host, "main"));
    expect(marks()).toEqual(Array(8).fill(false));
    await click(counter(host, "sub"));
    await render({ settled: true });
    expect(host.querySelector('[data-part="row"]')!.hasAttribute("data-sub")).toBe(true);
  });
});

describe("已完成頁讀取中：換頁與時段", () => {
  it.each([
    ["24 小時", 0],
    ["7 天", 0],
    ["30 天", 1],
    ["全部", 1],
  ])("按 %s：清單上方的換頁占位塊 %i 個，下方沒有", async (preset, count) => {
    const { host } = await mount();
    await pass(300);
    await click(button(host, preset));
    expect(pagerSkels(host)).toHaveLength(count);
    for (const pager of pagerSkels(host)) {
      expect(pager.compareDocumentPosition(rows(host)[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("按「全部」時起點是占位塊，未滿 0.3 秒先看不到", async () => {
    const { host } = await mount();
    await click(button(host, "全部"));
    const from = (): Element | null => rangeButton(host).querySelector(".skel");
    expect(hidden(from()!)).toBe(true);
    await pass(300);
    expect(hidden(from()!)).toBe(false);
    expect(rangeButton(host).getAttribute("aria-label")).toBe("自訂時段，現在是 讀取中 到 現在");
    await click(button(host, "24 小時"));
    expect(from()).toBeNull();
  });

  it("自訂的起點是知道的：寫出來，圖卡那一句用同一段", async () => {
    const { host } = await mount();
    await pass(300);
    await click(button(host, "全部"));
    await click(rangeButton(host));
    await click(button(host, "昨天"));
    await click(button(host, "套用"));
    expect(rangeButton(host).querySelector(".skel")).toBeNull();
    const lead = skeleton(host)!.querySelector('[data-part="lead"]')!;
    expect(lead.textContent!.replace(/\s+/g, " ")).toBe("3/17 0:00 3/18 0:00 完成");
    expect(pagerSkels(host)).toHaveLength(0);
  });
});

describe("已完成頁讀取中：條件", () => {
  it("下拉列出選項而不寫數量", async () => {
    const { host } = await mount();
    await click(button(host, "類型"));
    expect([...host.querySelectorAll('[role="group"][aria-label="類型"] label')].map((l) => l.textContent)).toEqual(["功能", "修錯", "文案", "雜務"]);
  });

  it("兩個按鈕能按，讀完照按的那一種", async () => {
    const { host, render } = await mount();
    await pass(300);
    await click(counter(host, "sub"));
    expect(counter(host, "sub").getAttribute("aria-pressed")).toBe("true");
    expect(counter(host, "main").getAttribute("aria-pressed")).toBe("false");
    await render({ settled: true });
    expect([...host.querySelectorAll<HTMLElement>('[data-part="row"]')].map((r) => r.dataset.number)).toEqual(["11"]);
  });

  it("讀取中改的搜尋、篩選、時段讀完套用", async () => {
    const { host, render } = await mount();
    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    await type(search, "登入");
    await click(button(host, "類型"));
    await click([...host.querySelectorAll("label")].find((l) => l.textContent === "修錯")!);
    await click(button(host, "3 小時"));
    await render({ settled: true });
    expect(host.querySelector<HTMLInputElement>('input[type="search"]')).toBe(search);
    expect(search.value).toBe("登入");
    expect([...host.querySelectorAll<HTMLElement>('[data-part="row"]')].map((r) => r.dataset.number)).toEqual(["20"]);
    expect(button(host, "3 小時").getAttribute("aria-pressed")).toBe("true");
  });
});
