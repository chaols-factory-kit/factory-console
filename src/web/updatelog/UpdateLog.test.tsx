// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature } from "../../shared/model.ts";
import type { EvidenceRef, UpdateLogItem } from "../../shared/update-log.ts";
import { asSpecLoad } from "../load/specLoadStub.ts";
import { TaskDrawerProvider, useTaskDrawer, type TaskDrawerValue } from "../taskDrawer/TaskDrawerContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ReadyRegistry, useIsReady } from "../ready/ReadyRegistry.tsx";
import { TestShell } from "../testing.tsx";
import { UpdateLog } from "./UpdateLog.tsx";
import { UpdateLogDetail } from "./UpdateLogDetail.tsx";
import { clampZoom, pinchZoom } from "./Lightbox.tsx";
import { POLL_MAX } from "./useUpdateLogFeed.ts";
import { resetViewState, viewState } from "./viewState.ts";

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

let scrollTo: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.history.replaceState(null, "", "#/update-log");
  resetViewState();
  scrollTo = vi.fn();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// 打開是「7 天」。驗換頁與跨週的那幾組，先把時段擺在「全部」。直接寫記憶體，不經過按鈕：按鈕會順便把週清掉。
const chooseAll = (): void => {
  viewState.time = { preset: "all", custom: null, zoom: null };
};

// 2026-12-16 是週三，12-14 是那一週的週一。用本機時間造，跟畫面分日同一個時區。
const at = (m: number, d: number, h: number): string => new Date(2026, m - 1, d, h).toISOString();

function item(issue: number, over: Partial<UpdateLogItem> = {}): UpdateLogItem {
  return { issue, title: `標題${issue}`, summary: `說明${issue}`, kind: "feature", tier: null, severity: null, shipped_at: at(12, 15, 12), spec: null, minor: false, missing: false, evidence: [], ...over };
}
const ev = (n: string, kind: "image" | "video" = "image"): EvidenceRef => ({ pull: 7, path: `abc1234/shots/${n}`, kind, name: n });

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
type Extra = { refreshing?: boolean; built_at?: string; refresh_error?: { at: string; message: string } | null };

function stubApi(items: UpdateLogItem[] | Response, extra: (url: string) => Response | undefined = () => undefined, meta: Extra = {}) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    // 規格第一次讀走 /load：把原路由的假回應包成串流
    const loadOf = /^(\/api\/specs\/[^/?]+)\/load$/.exec(url);
    const e = loadOf ? extra(loadOf[1] as string) : extra(url);
    if (e) return loadOf ? asSpecLoad(e) : e;
    if (url === "/api/update-log")
      return items instanceof Response ? items : json({ items, built_at: meta.built_at ?? at(12, 16, 9), refreshing: meta.refreshing ?? false, refresh_error: meta.refresh_error ?? null });
    return new Response("找不到", { status: 404 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function mount(node: React.ReactNode): Promise<{ host: HTMLElement; root: Root }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
  return { host, root };
}
const mountHost = async (node: React.ReactNode): Promise<HTMLElement> => (await mount(node)).host;

const click = async (el: Element | null | undefined): Promise<void> => {
  expect(el, "要點的東西不在畫面上").toBeTruthy();
  await act(async () => {
    (el as HTMLElement).click();
  });
};

async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const byText = (host: ParentNode, sel: string, text: string): HTMLElement | undefined =>
  [...host.querySelectorAll<HTMLElement>(sel)].find((b) => (b.textContent ?? "").trim().startsWith(text));
const issues = (host: HTMLElement): string[] => [...host.querySelectorAll(".ul-row")].map((e) => e.getAttribute("data-issue") ?? "");
const search = (host: HTMLElement): HTMLInputElement => host.querySelector<HTMLInputElement>('input[type="search"]')!;

// 條件列、時段、換頁（lists-unified）。
const pagers = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('nav[aria-label="翻週"]')];
const weekText = (host: HTMLElement): string | undefined => pagers(host)[0]?.querySelector("span")?.textContent ?? undefined;
const turn = (host: HTMLElement, text: "‹ 較新一週" | "較舊一週 ›", which = 0): HTMLElement | undefined => byText(pagers(host)[which]!, "button", text);
const presets = (host: HTMLElement): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="時段"] button')];
const preset = (host: HTMLElement, label: string): HTMLButtonElement | undefined => presets(host).find((b) => b.textContent === label);
const pressed = (host: HTMLElement): (string | null)[] => presets(host).filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
const rangeButton = (host: HTMLElement): HTMLButtonElement => host.querySelector<HTMLButtonElement>('button[aria-label^="自訂時段"]')!;
const range = (host: HTMLElement): string => rangeButton(host).getAttribute("aria-label")!.replace("自訂時段，現在是 ", "");
const filterButton = (host: HTMLElement, name: string): HTMLElement | undefined => byText(host, "button[aria-haspopup]", name);
const popup = (host: HTMLElement, name: string): HTMLElement => host.querySelector<HTMLElement>(`[role="group"][aria-label="${name}"]`)!;
const options = (host: HTMLElement, name: string): (string | null)[] => [...popup(host, name).querySelectorAll("label")].map((l) => l.textContent);
const boxes = (host: HTMLElement, name: string): NodeListOf<HTMLInputElement> => popup(host, name).querySelectorAll<HTMLInputElement>('input[type="checkbox"]');

// 自訂一段：打開、填兩欄、取消「到現在」、套用。
async function applyCustom(host: HTMLElement, from: string, to: string): Promise<void> {
  await click(rangeButton(host));
  const panel = popup(host, "自訂時段");
  await click(panel.querySelector('input[type="checkbox"]'));
  const [start, end] = panel.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]');
  await typeInto(start!, from);
  await typeInto(end!, to);
  await click(byText(panel, "button", "套用"));
}

// 換網址：replaceState 之後自己發 hashchange，同一個 act 裡處理完。
async function go(hash: string): Promise<void> {
  await act(async () => {
    window.history.replaceState(null, "", hash);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

async function rerender(root: Root, node: React.ReactNode): Promise<void> {
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
}

describe("一列", () => {
  it("沒有看得到的頁面標題；一列由左到右是類型、標題、縮圖、動作鈕；不顯示編號、沒有副標、沒有「細節」與 >", async () => {
    stubApi([item(7, { kind: "bug", title: "修好了", evidence: [ev("a.png")] })]);
    const host = await mountHost(<UpdateLog />);
    const h1 = host.querySelector("h1")!;
    expect(h1.textContent).toBe("更新日誌");
    expect(h1.className).toContain("VisuallyHidden");
    const row = host.querySelector(".ul-row")!;
    const order = ["ul-kind", "ul-x", "ul-ms", "ul-go"];
    expect([...row.children].map((c) => order.find((k) => c.classList.contains(k)))).toEqual(order);
    // 沒有規格的修錯顯示對應過的「修正」
    expect(row.textContent).toContain("修正");
    expect(row.textContent).toContain("修好了");
    expect(row.textContent).not.toContain("#7");
    expect(row.textContent).not.toContain("說明7");
    expect(row.textContent).not.toContain("細節");
    expect(row.textContent).not.toContain(">");
  });

  it("點標題原地展開說明，再點收起", async () => {
    stubApi([item(1)]);
    const host = await mountHost(<UpdateLog />);
    expect(host.querySelector(".ul-body")).toBeNull();
    const t = host.querySelector<HTMLElement>("button.ul-t")!;
    expect(t.getAttribute("aria-expanded")).toBe("false");
    await click(t);
    expect(host.querySelector(".ul-body")!.textContent).toBe("說明1");
    expect(host.querySelector("button.ul-t")!.getAttribute("aria-expanded")).toBe("true");
    await click(host.querySelector("button.ul-t"));
    expect(host.querySelector(".ul-body")).toBeNull();
  });

  it("有規格寫「看規格」連到內頁；沒有寫「看任務」連到任務頁", async () => {
    stubApi([item(1, { spec: "alpha" }), item(2, { spec: null, shipped_at: at(12, 15, 11) })]);
    const host = await mountHost(<UpdateLog />);
    const a = host.querySelector<HTMLAnchorElement>('[data-issue="1"] .ul-go')!;
    expect(a.textContent).toBe("看規格");
    expect(a.getAttribute("href")).toBe("#/update-log/1");
    const b = host.querySelector<HTMLAnchorElement>('[data-issue="2"] .ul-go')!;
    expect(b.textContent).toBe("看任務");
    expect(b.getAttribute("href")).toBe("#/task/2");
  });

  it("沒有說明的則（漏寫）仍列出，標題是原本的標題，不能展開", async () => {
    stubApi([item(9, { title: "原本的標題", summary: "", missing: true })]);
    const host = await mountHost(<UpdateLog />);
    expect(host.querySelector('[data-missing="true"]')!.textContent).toContain("原本的標題");
    expect(host.querySelector("button.ul-t")).toBeNull();
  });
});

describe("打開時的時段是「7 天」", () => {
  // 「現在」是 12/16 9:00。12/8 那一則在 7 天以外。
  const list = [item(2, { shipped_at: at(12, 16, 8), severity: "normal" }), item(1, { shipped_at: at(12, 8, 8), severity: "major" })];

  it.each([
    ["電腦版", false, "#/update-log"],
    ["手機版", true, "#/m/specs"],
  ])("選著「7 天」，清單與等級圖只算最近 7 天；按「全部」看得到更早的（%s）", async (_name, mobile, hash) => {
    await go(hash);
    stubApi(list);
    const host = await mountHost(<UpdateLog mobile={mobile} />);
    const head = (): string => host.querySelector('section[aria-label="每段時間上線的等級"] [data-head]')!.textContent ?? "";
    expect(pressed(host)).toEqual(["7 天"]);
    expect(range(host)).toBe("12/9 9:00 到 現在");
    expect(issues(host)).toEqual(["2"]);
    expect(pagers(host)).toHaveLength(0);
    expect(head()).toContain("最近 7 天");
    expect(head()).toContain("上線 1 則");
    await click(preset(host, "全部"));
    expect(pressed(host)).toEqual(["全部"]);
    expect(head()).toContain("上線 2 則");
    await click(turn(host, "較舊一週 ›"));
    expect(issues(host)).toEqual(["1"]);
  });

  it("最近 7 天一則都沒有：寫「這段時間沒有符合的更新」，時段照樣可以改", async () => {
    stubApi([item(1, { shipped_at: at(11, 30, 10) })]);
    const host = await mountHost(<UpdateLog />);
    expect(pressed(host)).toEqual(["7 天"]);
    expect(host.textContent).toContain("這段時間沒有符合的更新");
    expect(byText(host, "button", "全部時間有 1 則，看全部")).toBeTruthy();
    await click(preset(host, "30 天"));
    expect(issues(host)).toEqual(["1"]);
  });
});

describe("分週", () => {
  beforeEach(chooseAll);
  const items = [
    item(3, { shipped_at: at(12, 16, 8) }),
    item(2, { shipped_at: at(12, 14, 10) }),
    // 12/7–12/13 沒有資料
    item(1, { shipped_at: at(11, 30, 10) }),
  ];

  it("選著「全部」：最新一週；上下各一組換頁，單位是「則」，跳過沒有資料的週", async () => {
    stubApi(items);
    const host = await mountHost(<UpdateLog />);
    expect(pressed(host)).toEqual(["全部"]);
    expect(range(host)).toBe("11/30 0:00 到 現在");
    expect(issues(host)).toEqual(["3", "2"]);
    expect(pagers(host)).toHaveLength(2);
    expect(pagers(host)[1]!.textContent).toBe(pagers(host)[0]!.textContent);
    expect(weekText(host)).toBe("12/14 – 12/16　2 則");
    expect(turn(host, "‹ 較新一週")!.hasAttribute("disabled")).toBe(true);
    await click(turn(host, "較舊一週 ›"));
    expect(issues(host)).toEqual(["1"]);
    expect(weekText(host)).toBe("11/30 – 12/6　1 則");
    expect(turn(host, "較舊一週 ›")!.hasAttribute("disabled")).toBe(true);
    // 沒有選週的下拉：中間是字
    expect(pagers(host)[0]!.querySelectorAll("button")).toHaveLength(2);
    expect(host.textContent).not.toContain("共 ");
  });

  it("換頁在清單上面與下面；按下面那一組捲回清單開頭，上面那一組不捲", async () => {
    const into = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { value: into, configurable: true });
    try {
      stubApi(items);
      const host = await mountHost(<UpdateLog />);
      const card = host.querySelector(".ul-card")!;
      expect(pagers(host)[0]!.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(card.compareDocumentPosition(pagers(host)[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      await click(turn(host, "較舊一週 ›", 0));
      expect(into).not.toHaveBeenCalled();
      await click(turn(host, "‹ 較新一週", 1));
      expect(into).toHaveBeenCalledTimes(1);
      expect((into.mock.contexts[0] as HTMLElement).contains(pagers(host)[0]!)).toBe(true);
    } finally {
      delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("一週的則全部列出", async () => {
    stubApi([...Array.from({ length: 150 }, (_, i) => item(1000 - i)), item(1, { shipped_at: at(11, 30, 10) })]);
    const host = await mountHost(<UpdateLog />);
    expect(issues(host)).toHaveLength(150);
    expect(weekText(host)).toContain("150 則");
  });

  it("時段在 7 天以內：全部列出、不放換頁；時段外的則不列", async () => {
    stubApi(items);
    const host = await mountHost(<UpdateLog />);
    await click(preset(host, "7 天"));
    expect(pressed(host)).toEqual(["7 天"]);
    expect(issues(host)).toEqual(["3", "2"]);
    expect(pagers(host)).toHaveLength(0);
    await click(preset(host, "24 小時"));
    expect(range(host)).toBe("12/15 9:00 到 現在");
    expect(issues(host)).toEqual(["3"]);
  });

  it("改時段、搜尋、篩選都回到最新一週；網址不帶時段", async () => {
    stubApi(items);
    const host = await mountHost(<UpdateLog />);
    const older = async (): Promise<void> => {
      await click(turn(host, "較舊一週 ›"));
      expect(turn(host, "‹ 較新一週")!.hasAttribute("disabled")).toBe(false);
    };
    await older();
    await click(preset(host, "30 天"));
    expect(issues(host)).toEqual(["3", "2"]);
    expect(window.location.hash).toBe("#/update-log");
    await older();
    await typeInto(search(host), "標題");
    expect(issues(host)).toEqual(["3", "2"]);
    await older();
    await click(filterButton(host, "類型"));
    await click(boxes(host, "類型")[1]);
    expect(issues(host)).toEqual(["3", "2"]);
    await older();
    await applyCustom(host, "2026-11-01T00:00", "2026-12-16T09:00");
    expect(issues(host)).toEqual(["3", "2"]);
    expect(pressed(host)).toEqual([]);
    expect(rangeButton(host).getAttribute("data-on")).not.toBeNull();
  });

  it("目前時段沒有而全部時間有：寫「這段時間沒有符合的更新」，按「看全部」換成全部", async () => {
    stubApi(items);
    const host = await mountHost(<UpdateLog />);
    await applyCustom(host, "2026-12-01T00:00", "2026-12-02T00:00");
    expect(host.textContent).toContain("這段時間沒有符合的更新");
    expect(host.querySelector(".ul-card")).toBeNull();
    expect(pagers(host)).toHaveLength(0);
    await click(byText(host, "button", "全部時間有 3 則，看全部"));
    expect(pressed(host)).toEqual(["全部"]);
    expect(issues(host)).toEqual(["3", "2"]);
  });

  it("「看全部」的則數是過了搜尋與篩選的；全部時間也沒有就不放那顆鈕", async () => {
    stubApi(items);
    const host = await mountHost(<UpdateLog />);
    await applyCustom(host, "2026-12-01T00:00", "2026-12-02T00:00");
    await typeInto(search(host), "標題1");
    expect(byText(host, "button", "全部時間有 1 則，看全部")).toBeTruthy();
    await typeInto(search(host), "不存在的字");
    expect(host.textContent).toContain("這段時間沒有符合的更新");
    expect(host.textContent).not.toContain("看全部");
  });

  it("背景更新多出一週：打開的仍是最新一週", async () => {
    vi.useFakeTimers();
    let done = false;
    const old = [item(2, { shipped_at: at(12, 8, 10) }), item(1, { shipped_at: at(11, 30, 10) })];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ items: done ? [item(3), ...old] : old, built_at: at(12, 16, 9), refreshing: !done, refresh_error: null })),
    );
    const host = await mountHost(<UpdateLog />);
    expect(issues(host)).toEqual(["2"]);
    done = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(issues(host)).toEqual(["3"]);
  });

  it("跨午夜的兩則在不同天", async () => {
    stubApi([item(2, { shipped_at: new Date(2026, 11, 16, 0, 30).toISOString() }), item(1, { shipped_at: new Date(2026, 11, 15, 23, 30).toISOString() })]);
    const host = await mountHost(<UpdateLog />);
    expect([...host.querySelectorAll("section.ul-day h2")].map((h) => h.textContent)).toEqual(["12 月 16 日（三）　1 則", "12 月 15 日（二）　1 則"]);
  });
});

describe("小事", () => {
  const list = [item(1, { title: "重點甲" }), item(2, { title: "小事乙", minor: true, summary: "" }), item(3, { title: "小事丙", minor: true, summary: "" })];

  it("收在當天最後一則重點下方；收合時看不到，展開才看到，不動捲動位置", async () => {
    stubApi(list);
    const host = await mountHost(<UpdateLog />);
    const rest = host.querySelector<HTMLElement>(".ul-rest")!;
    expect(rest.textContent).toBe("還有 2 則");
    expect(rest.nextElementSibling!.hasAttribute("hidden")).toBe(true);
    scrollTo.mockClear();
    await click(rest);
    expect(host.querySelector(".ul-rest")!.textContent).toBe("收起這 2 則");
    expect(host.querySelector(".ul-rest")!.nextElementSibling!.hasAttribute("hidden")).toBe(false);
    expect(host.querySelectorAll(".ul-row.minor")).toHaveLength(2);
    await click(host.querySelector(".ul-rest"));
    expect(host.querySelector(".ul-rest")!.textContent).toBe("還有 2 則");
    expect(scrollTo).not.toHaveBeenCalled();
    expect(host.textContent).not.toMatch(/修了 \d+ 件小事/);
  });

  it("只有小事的那天直接列，沒有收合鈕", async () => {
    stubApi([item(2, { minor: true }), item(3, { minor: true })]);
    const host = await mountHost(<UpdateLog />);
    expect(host.querySelector(".ul-rest")).toBeNull();
    expect(issues(host)).toEqual(["2", "3"]);
  });

  it("篩選或搜尋時小事直接列", async () => {
    stubApi(list);
    const host = await mountHost(<UpdateLog />);
    await typeInto(search(host), "小事");
    expect(host.querySelector(".ul-rest")).toBeNull();
    expect(issues(host)).toEqual(["2", "3"]);
  });
});

describe("標籤、順序、等級標示", () => {
  const day = at(12, 16, 12);
  const mixed = [
    item(1, { tier: "fixed", spec: "s1", shipped_at: day }),
    item(2, { tier: "improved", spec: "s2", shipped_at: day }),
    item(3, { tier: "added", spec: "s3", shipped_at: day }),
    item(4, { kind: "bug", spec: "s4", shipped_at: day }),
    item(5, { kind: "feature", spec: null, shipped_at: day }),
    item(6, { kind: "copy", spec: "s6", shipped_at: day }),
  ];
  const tagOfRow = (host: HTMLElement, n: number): string => host.querySelector(`.ul-row[data-issue="${n}"] .ul-kind`)!.textContent ?? "";

  it("三種標籤與顏色的 class；新舊混合時舊的仍是舊標籤，沒有規格的功能顯示「改進」", async () => {
    stubApi(mixed);
    const host = await mountHost(<UpdateLog />);
    expect([1, 2, 3, 4, 5, 6].map((n) => tagOfRow(host, n))).toEqual(["修正", "改進", "新增", "修錯", "改進", "文案"]);
    expect(host.querySelector('.ul-row[data-issue="3"] .ul-kind')!.classList.contains("ul-kind-added")).toBe(true);
    expect(host.querySelector('.ul-row[data-issue="2"] .ul-kind')!.classList.contains("ul-kind-improved")).toBe(true);
    expect(host.querySelector('.ul-row[data-issue="1"] .ul-kind')!.classList.contains("ul-kind-fixed")).toBe(true);
    expect(host.querySelector('.ul-row[data-issue="4"] .ul-kind')!.classList.contains("ul-kind-bug")).toBe(true);
  });

  it("一天裡依新增、改進、修正排；舊的依對應；同一層保持輸入順序", async () => {
    stubApi(mixed);
    const host = await mountHost(<UpdateLog />);
    // 新增 3；改進 2、5、6（輸入順序）；修正 1、4
    expect(issues(host)).toEqual(["3", "2", "5", "6", "1", "4"]);
  });

  it("整天都沒有 tier：順序照輸入", async () => {
    stubApi([item(1, { kind: "bug", spec: "a" }), item(2, { kind: "feature", spec: "b" })]);
    const host = await mountHost(<UpdateLog />);
    expect(issues(host)).toEqual(["1", "2"]);
  });

  for (const mobile of [false, true]) {
    it(`重大與重要有等級標示，留意、一般與 null 沒有（${mobile ? "手機" : "桌面"}）`, async () => {
      stubApi([
        item(1, { severity: "major" }),
        item(2, { severity: "important" }),
        item(3, { severity: "notice" }),
        item(4, { severity: "normal" }),
        item(5, { severity: null }),
      ]);
      const host = await mountHost(<UpdateLog mobile={mobile} />);
      const sev = (n: number): string | null => host.querySelector(`.ul-row[data-issue="${n}"] .ul-t .sev`)?.textContent ?? null;
      expect(sev(1)).toBe("重大");
      expect(sev(2)).toBe("重要");
      expect([3, 4, 5].map(sev)).toEqual([null, null, null]);
      // 等級不影響順序
      expect(issues(host)).toEqual(["1", "2", "3", "4", "5"]);
    });
  }
});

describe("篩選與搜尋", () => {
  beforeEach(chooseAll);
  const list = [
    item(1, { kind: "feature", shipped_at: at(12, 16, 10), evidence: [ev("a.png")] }),
    item(2, { kind: "bug", shipped_at: at(12, 16, 9), evidence: [ev("a.webm", "video")] }),
    item(3, { kind: "copy", shipped_at: at(12, 8, 9), evidence: [] }),
  ];

  it("類型多選，勾兩個任一符合就列；清除之後回到全部", async () => {
    stubApi(list);
    const host = await mountHost(<UpdateLog />);
    await click(filterButton(host, "類型"));
    // 選單只有三個選項：新增、改進、修正。沒有 tier 的功能與文案算改進、修錯算修正
    expect(options(host, "類型")).toEqual(["新增0", "改進2", "修正1"]);
    await click(boxes(host, "類型")[1]);
    // 篩選時也按週換頁：第 3 則在較舊的週
    expect(issues(host)).toEqual(["1"]);
    expect(weekText(host)).toContain("1 則");
    await click(boxes(host, "類型")[2]);
    expect(issues(host)).toEqual(["1", "2"]);
    expect(filterButton(host, "類型")!.textContent).toBe("類型改進、修正");
    expect(window.location.hash).toBe("#/update-log?kind=improved%2Cfixed");
    // 選項的數量是全部資料裡的，不隨條件與時段變
    await click(preset(host, "1 小時"));
    expect(options(host, "類型")).toEqual(["新增0", "改進2", "修正1"]);
    await click(byText(popup(host, "類型"), "button", "清除"));
    expect(window.location.hash).toBe("#/update-log");
    expect(filterButton(host, "類型")!.textContent).toBe("類型");
  });

  it("證據：有截圖、有錄影、沒有證據", async () => {
    stubApi(list);
    const host = await mountHost(<UpdateLog />);
    await click(filterButton(host, "證據"));
    expect(options(host, "證據")).toEqual(["有截圖1", "有錄影1", "沒有證據1"]);
    await click(boxes(host, "證據")[2]);
    expect(issues(host)).toEqual(["3"]);
  });

  it("兩個下拉都有勾：都符合才列；「清除全部」清掉勾選與搜尋字、留著時段", async () => {
    stubApi(list);
    const host = await mountHost(<UpdateLog />);
    expect(byText(host, "button", "清除全部")).toBeUndefined();
    await click(preset(host, "30 天"));
    await click(filterButton(host, "類型"));
    await click(boxes(host, "類型")[1]);
    await click(filterButton(host, "證據"));
    await click(boxes(host, "證據")[2]);
    expect(issues(host)).toEqual(["3"]);
    await typeInto(search(host), "標題3");
    await click(byText(host, "button", "清除全部"));
    expect(search(host).value).toBe("");
    expect(filterButton(host, "類型")!.textContent).toBe("類型");
    expect(filterButton(host, "證據")!.textContent).toBe("證據");
    expect(pressed(host)).toEqual(["30 天"]);
    expect(issues(host)).toEqual(["1", "2"]);
  });

  const rated = [
    item(1, { severity: "major", shipped_at: at(12, 16, 10) }),
    item(2, { severity: "notice", kind: "bug", shipped_at: at(12, 16, 9) }),
    item(3, { severity: "normal", shipped_at: at(12, 16, 8) }),
    item(4, { severity: null, shipped_at: at(12, 16, 7) }),
  ];
  const menuNames = (host: HTMLElement): (string | null)[] => [...host.querySelectorAll("button[aria-haspopup]")].map((b) => b.textContent);

  it.each([
    ["電腦版", false],
    ["手機版", true],
  ])("「等級」在類型與證據中間，四個選項帶數量（%s）", async (_, mobile) => {
    stubApi(rated);
    const host = await mountHost(<UpdateLog mobile={mobile} />);
    expect(menuNames(host)).toEqual(["類型", "等級", "證據"]);
    await click(filterButton(host, "等級"));
    expect(options(host, "等級")).toEqual(["重大1", "重要0", "留意1", "一般1"]);
  });

  it("勾兩級：列出符合任一級的、沒有等級的不列、按鈕寫出兩級、網址帶 sev", async () => {
    stubApi(rated);
    const host = await mountHost(<UpdateLog />);
    await click(filterButton(host, "等級"));
    await click(boxes(host, "等級")[2]);
    await click(boxes(host, "等級")[0]);
    expect(issues(host)).toEqual(["1", "2"]);
    expect(filterButton(host, "等級")!.textContent).toBe("等級重大、留意");
    expect(window.location.hash).toBe("#/update-log?sev=notice%2Cmajor");
    // 數量是全部資料裡的，不隨勾選變
    expect(options(host, "等級")).toEqual(["重大1", "重要0", "留意1", "一般1"]);
    await click(byText(popup(host, "等級"), "button", "清除"));
    expect(issues(host)).toEqual(["1", "2", "3", "4"]);
    expect(window.location.hash).toBe("#/update-log");
  });

  it("等級跟類型、搜尋一起要全部符合；「清除全部」一起清", async () => {
    stubApi(rated);
    const host = await mountHost(<UpdateLog />);
    await click(filterButton(host, "等級"));
    await click(boxes(host, "等級")[0]);
    await click(boxes(host, "等級")[2]);
    await click(filterButton(host, "類型"));
    await click(boxes(host, "類型")[2]);
    expect(issues(host)).toEqual(["2"]);
    await typeInto(search(host), "標題1");
    expect(issues(host)).toEqual([]);
    await click(byText(host, "button", "清除全部"));
    expect(filterButton(host, "等級")!.textContent).toBe("等級");
    expect(filterButton(host, "類型")!.textContent).toBe("類型");
    expect(search(host).value).toBe("");
    expect(issues(host)).toEqual(["1", "2", "3", "4"]);
  });

  it("網址帶 sev 打開就勾好；網址沒帶參數時記住上一次勾的", async () => {
    window.history.replaceState(null, "", "#/update-log?sev=major,notice");
    stubApi(rated);
    const first = await mount(<UpdateLog />);
    expect(issues(first.host)).toEqual(["1", "2"]);
    await click(filterButton(first.host, "等級"));
    expect([...boxes(first.host, "等級")].map((b) => b.checked)).toEqual([true, false, true, false]);
    await act(async () => first.root.unmount());
    window.history.replaceState(null, "", "#/update-log");
    const host = await mountHost(<UpdateLog />);
    expect(issues(host)).toEqual(["1", "2"]);
    expect(filterButton(host, "等級")!.textContent).toBe("等級重大、留意");
  });

  it("由上到下是搜尋、篩選、時段、換頁、清單；搜尋框寫「搜尋標題、說明、編號」", async () => {
    stubApi(list);
    const host = await mountHost(<UpdateLog />);
    expect(search(host).getAttribute("placeholder")).toBe("搜尋標題、說明、編號");
    const inOrder = [search(host), filterButton(host, "類型")!, rangeButton(host), pagers(host)[0]!, host.querySelector<HTMLElement>(".ul-card")!];
    for (let i = 1; i < inOrder.length; i++) {
      expect(inOrder[i - 1]!.compareDocumentPosition(inOrder[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("搜尋比對標題、說明、任務編號", async () => {
    stubApi([item(10, { title: "橫幅" }), item(11, { summary: "含橫幅二字", shipped_at: at(12, 15, 11) }), item(12, { shipped_at: at(12, 15, 10) })]);
    const host = await mountHost(<UpdateLog />);
    await typeInto(search(host), "橫幅");
    expect(issues(host)).toEqual(["10", "11"]);
    await typeInto(search(host), "#12");
    expect(issues(host)).toEqual(["12"]);
    await typeInto(search(host), "12");
    expect(issues(host)).toEqual(["12"]);
  });

  it("網址帶著篩選進來：還原", async () => {
    window.history.replaceState(null, "", "#/update-log?kind=fixed");
    stubApi(list);
    const host = await mountHost(<UpdateLog />);
    expect(issues(host)).toEqual(["2"]);
  });

  it("舊網址的 kind=copy 丟掉：頁面正常，沒有篩選", async () => {
    window.history.replaceState(null, "", "#/update-log?kind=copy");
    stubApi(list);
    const host = await mountHost(<UpdateLog />);
    expect(issues(host)).toEqual(["1", "2"]);
    expect(filterButton(host, "類型")!.textContent).toBe("類型");
  });

  it("空的寫「還沒有更新」，不寫「看全部」；「全部」從今天 0:00 起算", async () => {
    stubApi([]);
    const host = await mountHost(<UpdateLog />);
    expect(host.textContent).toContain("還沒有更新");
    expect(host.textContent).not.toContain("看全部");
    expect(range(host)).toBe("12/16 0:00 到 現在");
  });
});

describe("現在", () => {
  const list = [item(2, { shipped_at: at(12, 16, 8) }), item(1, { shipped_at: at(11, 30, 10) })];
  const minute = (ms: number): string => new Date(Date.parse(at(12, 16, 9)) + ms).toISOString();

  it("照傳進來的現在，到分鐘；往後一分鐘按鈕的起訖跟著走，固定的一段不動", async () => {
    stubApi(list);
    const { host, root } = await mount(<UpdateLog now={minute(42_000)} />);
    await click(preset(host, "24 小時"));
    expect(range(host)).toBe("12/15 9:00 到 現在");
    await rerender(root, <UpdateLog now={minute(62_000)} />);
    expect(range(host)).toBe("12/15 9:01 到 現在");
    await applyCustom(host, "2026-12-15T00:00", "2026-12-16T08:30");
    const fixed = range(host);
    await rerender(root, <UpdateLog now={minute(600_000)} />);
    expect(range(host)).toBe(fixed);
  });

  it("沒有傳現在就用 built_at；兩個都沒有畫讀取畫面", async () => {
    stubApi(list);
    const host = await mountHost(<UpdateLog now="" />);
    await click(preset(host, "1 小時"));
    expect(range(host)).toBe("12/16 8:00 到 現在");
    vi.stubGlobal("fetch", vi.fn(async () => json({ items: list, built_at: null, refreshing: false, refresh_error: null })));
    const none = await mountHost(<UpdateLog />);
    expect(none.querySelector(".loading-screen")).not.toBeNull();
    expect(none.querySelector(".ul-row")).toBeNull();
  });
});

describe("篩選與縮圖的樣式宣告", () => {
  const css = readFileSync(`${process.cwd()}/src/web/updatelog/updatelog.css`, "utf8");
  const rule = (sel: string): string => {
    const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [...css.matchAll(new RegExp(`(?:^|\\}|\\*/)\\s*${esc}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[1]).join("\n");
  };

  it("「+N」置中，小事列沒有覆蓋", () => {
    const more = rule(".ul-thumb.more");
    expect(more).toMatch(/display:\s*flex/);
    expect(more).toMatch(/align-items:\s*center/);
    expect(more).toMatch(/justify-content:\s*center/);
    expect(rule(".ul-row.minor .ul-thumb.more")).not.toMatch(/display|align-items|justify-content|padding|margin/);
  });

  it("舊的條件列與換頁樣式拿掉了", () => {
    expect(css).not.toMatch(/\.ul-(bar|seg|ctl|pop|opt|opt-row|search|pager|week|dd|clear)(?![\w-])/);
  });

  it("播放記號：圓底在 ::after、三角形用 clip-path 畫在 ::before，沒有內嵌圖片，小格不另寫一份", () => {
    const after = rule(".ul-thumb.play::after");
    const before = rule(".ul-thumb.play::before");
    expect(after).not.toMatch(/data:|url\(/);
    expect(before).toMatch(/clip-path:\s*polygon\(/);
    expect(before).toMatch(/background:\s*(#fff\b|#ffffff|white)/i);
    expect(css).not.toMatch(/\.ul-thumb\.play[^{]*\{[^}]*(data:image|url\()/);
    expect(css).not.toMatch(/\.ul-row\.minor[^{]*\.play/);
  });
});

describe("縮圖", () => {
  class FakeRO {
    static all = new Set<FakeRO>();
    constructor(private cb: (e: { contentRect: { width: number } }[]) => void) {
      FakeRO.all.add(this);
    }
    observe(): void {}
    disconnect(): void {
      FakeRO.all.delete(this);
    }
    static resize(w: number): void {
      for (const r of FakeRO.all) r.cb([{ contentRect: { width: w } }]);
    }
  }
  beforeEach(() => {
    FakeRO.all.clear();
    vi.stubGlobal("ResizeObserver", FakeRO);
  });

  const six = ["1", "2", "3", "4", "5", "6"].map((n) => ev(`${n}.png`));

  it("沒有證據的一列沒有縮圖容器", async () => {
    stubApi([item(1, { evidence: [] })]);
    const host = await mountHost(<UpdateLog />);
    expect(host.querySelector(".ul-thumbs")).toBeNull();
  });

  it("錄影帶 poster 畫截圖；沒有 poster 什麼媒體元素都不畫；整列沒有 video", async () => {
    stubApi([item(1, { evidence: [{ ...ev("v.webm", "video"), pull: 7, poster: "run1/情境/a.png" }, ev("w.webm", "video")] })]);
    const host = await mountHost(<UpdateLog />);
    const cells = host.querySelectorAll<HTMLElement>(".ul-thumbs .ul-thumb.play");
    expect(cells).toHaveLength(2);
    const img = cells[0]!.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("/api/pulls/7/evidence/run1/%E6%83%85%E5%A2%83/a.png");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("alt")).toBe("");
    expect(cells[1]!.querySelector("img, video")).toBeNull();
    expect(host.querySelector("video")).toBeNull();
  });

  it("縮圖 lazy；錄影留一格；+N 隨寬度變", async () => {
    stubApi([item(1, { evidence: [...six, ev("v.webm", "video")] })]);
    const host = await mountHost(<UpdateLog />);
    // 還量不到寬度：先放 4 格（3 張加 +N），錄影擠掉最後一張
    expect(host.querySelectorAll(".ul-thumbs .ul-thumb:not(.more)")).toHaveLength(3);
    expect(host.querySelector(".ul-thumbs video")).toBeNull();
    expect(host.querySelector(".ul-thumbs img")!.getAttribute("loading")).toBe("lazy");
    expect(host.querySelector(".ul-thumb.more")!.textContent).toBe("+4");
    await act(async () => FakeRO.resize(234));
    expect(host.querySelector(".ul-thumb.more")!.textContent).toBe("+5");
    expect(host.querySelector(".ul-thumbs .ul-thumb.play")).not.toBeNull();
    await act(async () => FakeRO.resize(468));
    expect(host.querySelector(".ul-thumb.more")!.textContent).toBe("+2");
  });
});

describe("燈箱", () => {
  const three = [ev("a.png"), ev("b.png"), ev("c.webm", "video")];
  const open = async (index = 1): Promise<{ host: HTMLElement; thumb: HTMLElement }> => {
    stubApi([item(1, { title: "有圖", evidence: three })]);
    const host = await mountHost(<UpdateLog />);
    const thumb = host.querySelector<HTMLElement>(`.ul-thumbs [data-index="${index}"]`)!;
    thumb.focus();
    await click(thumb);
    return { host, thumb };
  };
  const dlg = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"]');
  const counter = (): string => dlg()!.querySelector(".ul-lh span")!.textContent ?? "";

  it("縮放範圍 1 到 8", () => {
    expect(clampZoom(0.2)).toBe(1);
    expect(clampZoom(3)).toBe(3);
    expect(clampZoom(99)).toBe(8);
  });

  it("雙指縮放的倍率照兩指距離的比例，並守住 1 到 8", () => {
    expect(pinchZoom(1, 100, 200)).toBe(2);
    expect(pinchZoom(2, 100, 50)).toBe(1);
    expect(pinchZoom(1, 10, 1000)).toBe(8);
    expect(pinchZoom(3, 0, 50)).toBe(3);
  });

  const touch = async (view: Element, type: string, id: number, x: number, y: number): Promise<void> => {
    await act(async () => {
      const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
      Object.defineProperty(e, "pointerId", { value: id });
      view.dispatchEvent(e);
    });
  };
  const transformOf = (): string => dlg()!.querySelector<HTMLElement>(".ul-xf")!.style.transform;

  it("手機：兩指張開放大，單指拖曳（放大之後）移動，兩指放掉回到單指", async () => {
    await open(0);
    const view = dlg()!.querySelector(".ul-view")!;
    await touch(view, "pointerdown", 1, 100, 100);
    await touch(view, "pointerdown", 2, 200, 100);
    await touch(view, "pointermove", 2, 300, 100); // 距離 100 → 200
    expect(view.getAttribute("data-zoom")).toBe("2.00");
    await touch(view, "pointerup", 2, 300, 100);
    await touch(view, "pointermove", 1, 130, 120); // 剩一指：拖曳
    expect(transformOf()).toContain("translate(30px, 20px)");
    await touch(view, "pointerup", 1, 130, 120);
    await touch(view, "pointermove", 1, 500, 500); // 手放掉了：不動
    expect(transformOf()).toContain("translate(30px, 20px)");
  });

  it("手機：沒放大時單指不拖", async () => {
    await open(0);
    const view = dlg()!.querySelector(".ul-view")!;
    await touch(view, "pointerdown", 1, 100, 100);
    await touch(view, "pointermove", 1, 150, 150);
    expect(transformOf()).not.toContain("50px");
    expect(transformOf()).toMatch(/^translate\(0px/);
  });

  it("從點的那一張開始；按鈕與左右鍵切換；縮圖列點了跳過去", async () => {
    await open(1);
    expect(counter()).toBe("2 / 3");
    expect(dlg()!.querySelector(".ul-view img")!.getAttribute("src")).toBe("/api/pulls/7/evidence/abc1234/shots/b.png");
    await click(dlg()!.querySelector('[aria-label="上一張"]'));
    expect(counter()).toBe("1 / 3");
    expect(dlg()!.querySelector<HTMLButtonElement>('[aria-label="上一張"]')!.disabled).toBe(true);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    });
    expect(counter()).toBe("2 / 3");
    await click(dlg()!.querySelectorAll('[data-lb="strip"] button')[2]);
    expect(counter()).toBe("3 / 3");
    expect(dlg()!.querySelector<HTMLButtonElement>('[aria-label="下一張"]')!.disabled).toBe(true);
  });

  it("影片：播放列在會縮放的容器外面", async () => {
    await open(2);
    const d = dlg()!;
    expect(d.querySelector(".ul-xf video")).not.toBeNull();
    expect(d.querySelector('[aria-label="播放列"]')).not.toBeNull();
    expect(d.querySelector(".ul-xf")!.contains(d.querySelector('[aria-label="播放列"]'))).toBe(false);
  });

  it("縮放到上限與下限就停；切換時重置", async () => {
    await open(0);
    const zoom = (): string => dlg()!.querySelector(".ul-view")!.getAttribute("data-zoom")!;
    for (let i = 0; i < 12; i++) await click(dlg()!.querySelector('[aria-label="放大"]'));
    expect(zoom()).toBe("8.00");
    for (let i = 0; i < 12; i++) await click(dlg()!.querySelector('[aria-label="縮小"]'));
    expect(zoom()).toBe("1.00");
    await click(dlg()!.querySelector('[aria-label="放大"]'));
    await click(dlg()!.querySelector('[aria-label="下一張"]'));
    expect(zoom()).toBe("1.00");
  });

  it("Esc 關閉，焦點回到點的那個縮圖", async () => {
    const { thumb } = await open(1);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(dlg()).toBeNull();
    expect(document.activeElement).toBe(thumb);
  });

  it("點燈箱外面（圖旁邊的空地）關閉", async () => {
    await open(0);
    await click(dlg()!.querySelector(".ul-view"));
    expect(dlg()).toBeNull();
  });

  it("檔案讀不到：那一格寫讀不到，不是空白", async () => {
    await open(0);
    await act(async () => {
      dlg()!.querySelector(".ul-view img")!.dispatchEvent(new Event("error"));
    });
    expect(dlg()!.querySelector('.ul-view [role="alert"]')!.textContent).toContain("讀不到");
  });

  it("點 +N 從第一張沒露出來的開始", async () => {
    const many = Array.from({ length: 7 }, (_, i) => ev(`${i}.png`));
    stubApi([item(1, { evidence: many })]);
    const host = await mountHost(<UpdateLog />);
    await click(host.querySelector(".ul-thumb.more"));
    expect(counter()).toBe("4 / 7");
  });
});

describe("讀取畫面與失敗", () => {
  it("讀取中用首頁同一套進度條與關鍵詞說明", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const host = await mountHost(<UpdateLog />);
    expect(host.querySelector(".loading-screen .progress")).not.toBeNull();
    // 列的是 /api/update-log 背後讀的三項
    expect([...host.querySelectorAll(".loading-screen .now .nm, .loading-screen [data-key]")].length).toBeGreaterThan(0);
    expect(host.textContent).toContain("正在讀取工廠");
    expect(host.querySelector(".ul-row")).toBeNull();
  });

  it("讀取失敗用 role=alert 帶原因，不是空清單", async () => {
    stubApi(new Response("讀取失敗：GitHub 回 500", { status: 502 }));
    const host = await mountHost(<UpdateLog />);
    const a = host.querySelector('[role="alert"]')!;
    expect(a.textContent).toContain("502");
    expect(a.textContent).toContain("GitHub 回 500");
    expect(host.textContent).not.toContain("還沒有更新");
    expect(host.querySelector(".ul-row")).toBeNull();
  });
});

describe("背景更新的顯示", () => {
  it("refreshing：標「更新中」與 built_at；舊資料照舊顯示", async () => {
    stubApi([item(1)], undefined, { refreshing: true, built_at: at(12, 16, 9) });
    const host = await mountHost(<UpdateLog />);
    const s = host.querySelector('[role="status"]')!;
    expect(s.textContent).toContain("更新中");
    expect(s.textContent).toContain("上次讀到 12/16 09:00");
    expect(issues(host)).toEqual(["1"]);
    // 不標成「剛讀到」
    expect(s.textContent).not.toContain("剛");
  });

  it("沒在更新也沒失敗：不顯示狀態列", async () => {
    stubApi([item(1)]);
    const host = await mountHost(<UpdateLog />);
    expect(host.querySelector('[role="status"]')).toBeNull();
  });

  it("refresh_error：寫更新失敗、時間與原因，繼續顯示舊資料", async () => {
    stubApi([item(1)], undefined, { refresh_error: { at: at(12, 16, 10), message: "GitHub 回 500" } });
    const host = await mountHost(<UpdateLog />);
    const s = host.querySelector('[role="status"]')!;
    expect(s.textContent).toContain("更新失敗（12/16 10:00）");
    expect(s.textContent).toContain("GitHub 回 500");
    expect(s.textContent).toContain("上次讀到 12/16 09:00");
    expect(issues(host)).toEqual(["1"]);
  });

  it("一直在更新：每 2 秒再讀，開頁後 60 秒內最多 16 次 GET", async () => {
    vi.useFakeTimers();
    const f = stubApi([item(1)], undefined, { refreshing: true });
    await mountHost(<UpdateLog />);
    for (let i = 0; i < 40; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
    }
    const gets = f.mock.calls.filter((c) => String(c[0]) === "/api/update-log").length;
    expect(gets).toBe(POLL_MAX + 1);
    expect(gets).toBeLessThanOrEqual(16);
  });

  it("更新完（refreshing 變假）就停，新資料換進來", async () => {
    vi.useFakeTimers();
    let done = false;
    const fn = vi.fn(async () => json({ items: done ? [item(2)] : [item(1)], built_at: at(12, 16, 9), refreshing: !done, refresh_error: null }));
    vi.stubGlobal("fetch", fn);
    const host = await mountHost(<UpdateLog />);
    expect(issues(host)).toEqual(["1"]);
    expect(host.querySelector('[role="status"]')!.textContent).toContain("更新中");
    done = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    // 整份換掉：舊的那一則不見
    expect(issues(host)).toEqual(["2"]);
    const calls = fn.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(fn.mock.calls.length).toBe(calls);
    expect(host.querySelector('[role="status"]')).toBeNull();
  });
});

describe("讀完標記（#1717）", () => {
  function Probe(): React.ReactNode {
    return <i data-testid="ready">{useIsReady() ? "yes" : "no"}</i>;
  }
  const mountReady = (): Promise<HTMLElement> =>
    mountHost(
      <ReadyRegistry routeKey="update-log">
        <UpdateLog />
        <Probe />
      </ReadyRegistry>,
    );
  const ready = (host: HTMLElement): string => host.querySelector('[data-testid="ready"]')!.textContent ?? "";

  it("背景更新中不算讀完，更新完才算", async () => {
    vi.useFakeTimers();
    let done = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ items: [item(1)], built_at: at(12, 16, 9), refreshing: !done, refresh_error: null })),
    );
    const host = await mountReady();
    expect(host.querySelector('[role="status"]')!.textContent).toContain("更新中");
    expect(ready(host)).toBe("no");
    done = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(ready(host)).toBe("yes");
  });

  it("沒在更新：載入完就算讀完", async () => {
    stubApi([item(1)]);
    expect(ready(await mountReady())).toBe("yes");
  });

  it("重讀到上限還在更新：停止重讀時算讀完", async () => {
    vi.useFakeTimers();
    stubApi([item(1)], undefined, { refreshing: true });
    const host = await mountReady();
    expect(ready(host)).toBe("no");
    for (let i = 0; i < 40; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
    }
    expect(ready(host)).toBe("yes");
  });

  it("第一次就讀不到：算讀完", async () => {
    stubApi(new Response("壞", { status: 502 }));
    expect(ready(await mountReady())).toBe("yes");
  });
});

describe("返回位置", () => {
  beforeEach(chooseAll);
  const list = [item(2, { shipped_at: at(12, 16, 10) }), item(1, { shipped_at: at(11, 30, 10), title: "舊週的一則" })];

  it("離開再回來：頁、展開都還原（記憶體，不靠網址）", async () => {
    stubApi(list);
    const first = await mount(<UpdateLog />);
    await click(turn(first.host, "較舊一週 ›"));
    await click(first.host.querySelector("button.ul-t"));
    await act(async () => first.root.unmount());
    first.host.remove();
    const host = await mountHost(<UpdateLog />);
    expect(issues(host)).toEqual(["1"]);
    expect(host.querySelector(".ul-body")!.textContent).toBe("說明1");
  });

  // 去一趟別的網址再回來。回傳重新掛上的清單。
  async function leaveAndReturn(first: { host: HTMLElement; root: Root }, away: string): Promise<HTMLElement> {
    await go(away);
    await act(async () => first.root.unmount());
    first.host.remove();
    await go("#/update-log");
    return mountHost(<UpdateLog />);
  }

  it("到規格頁再回來：時段與那一週還原，新多出一週也停在原本那一週", async () => {
    stubApi(list);
    const first = await mount(<UpdateLog />);
    await click(preset(first.host, "30 天"));
    await click(turn(first.host, "較舊一週 ›"));
    stubApi([item(3, { shipped_at: at(12, 16, 8) }), item(4, { shipped_at: at(12, 8, 8) }), ...list.slice(1)]);
    const host = await leaveAndReturn(first, "#/update-log/1");
    expect(pressed(host)).toEqual(["30 天"]);
    expect(issues(host)).toEqual(["1"]);
  });

  it("沒翻過頁就去規格頁，回來仍是看著的那一週", async () => {
    stubApi(list);
    const first = await mount(<UpdateLog />);
    stubApi([item(3, { shipped_at: at(12, 23, 8) }), ...list], undefined, { built_at: at(12, 23, 9) });
    const host = await leaveAndReturn(first, "#/update-log/2");
    expect(issues(host)).toEqual(["2"]);
  });

  it("到別頁再回來：「7 天」", async () => {
    stubApi(list);
    const first = await mount(<UpdateLog />);
    await click(preset(first.host, "全部"));
    await click(turn(first.host, "較舊一週 ›"));
    const host = await leaveAndReturn(first, "#/done");
    expect(pressed(host)).toEqual(["7 天"]);
    expect(issues(host)).toEqual(["2"]);
  });

  // 12/23 在下一週：離開之後才上線的那一則。
  const stubNextWeek = (): void => void stubApi([item(3, { shipped_at: at(12, 23, 8) }), ...list], undefined, { built_at: at(12, 23, 9) });

  // 離開的那一刻清單還掛著，它不可以把當時最新的週記回去。
  it.each([
    ["電腦版", false, "#/update-log", "#/done"],
    ["手機版", true, "#/m/specs", "#/m/done"],
  ])("到別頁之後多出一週，再回來打開最新一週（%s）", async (_name, mobile, home, away) => {
    await go(home);
    stubApi(list);
    const first = await mount(<UpdateLog mobile={mobile} />);
    await go(away);
    await act(async () => first.root.unmount());
    first.host.remove();
    stubNextWeek();
    await go(home);
    chooseAll();
    const host = await mountHost(<UpdateLog mobile={mobile} />);
    expect(issues(host)).toEqual(["3"]);
  });

  it("手機在別的分頁時先掛起來的清單不記週：之後多出一週，打開最新一週", async () => {
    await go("#/m/done");
    chooseAll();
    stubApi(list);
    const first = await mount(<UpdateLog mobile />);
    await act(async () => first.root.unmount());
    first.host.remove();
    stubNextWeek();
    await go("#/m/specs");
    const host = await mountHost(<UpdateLog mobile />);
    expect(issues(host)).toEqual(["3"]);
  });

  it("手機掛著的清單切回來看著、沒翻頁就去規格頁：回來仍是看著的那一週", async () => {
    await go("#/m/done");
    chooseAll();
    stubApi(list);
    const first = await mount(<UpdateLog mobile />);
    await go("#/m/specs");
    await go("#/m/specs/alpha");
    await act(async () => first.root.unmount());
    first.host.remove();
    stubNextWeek();
    await go("#/m/specs");
    const host = await mountHost(<UpdateLog mobile />);
    expect(issues(host)).toEqual(["2"]);
  });

  it("手機掛著沒卸載的清單：到別頁也回到「7 天」，到規格頁不動", async () => {
    await go("#/m/specs");
    stubApi(list);
    const host = await mountHost(<UpdateLog mobile />);
    await click(preset(host, "30 天"));
    await click(turn(host, "較舊一週 ›"));
    await go("#/m/specs/alpha");
    expect(pressed(host)).toEqual(["30 天"]);
    expect(issues(host)).toEqual(["1"]);
    await go("#/m/done");
    expect(pressed(host)).toEqual(["7 天"]);
    expect(issues(host)).toEqual(["2"]);
  });

  it("離開再回來：篩選、搜尋與捲動位置還原", async () => {
    stubApi(list);
    const first = await mount(<UpdateLog />);
    await typeInto(search(first.host), "舊週");
    Object.defineProperty(window, "scrollY", { value: 320, configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event("scroll"));
    });
    await act(async () => first.root.unmount());
    first.host.remove();
    // 從規格頁回來，網址沒有查詢參數
    window.history.replaceState(null, "", "#/update-log");
    scrollTo.mockClear();
    const host = await mountHost(<UpdateLog />);
    expect(search(host).value).toBe("舊週");
    expect(issues(host)).toEqual(["1"]);
    expect(scrollTo).toHaveBeenCalledWith(0, 320);
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("手機：清單在分頁窗格裡，離開再回來還原的是窗格的捲動位置", async () => {
    stubApi(list);
    const first = await mount(
      <div className="m-pane">
        <UpdateLog mobile />
      </div>,
    );
    const p1 = first.host.querySelector<HTMLElement>(".m-pane")!;
    p1.scrollTop = 480;
    await act(async () => {
      p1.dispatchEvent(new Event("scroll"));
    });
    await act(async () => first.root.unmount());
    first.host.remove();
    scrollTo.mockClear();
    const host = await mountHost(
      <div className="m-pane">
        <UpdateLog mobile />
      </div>,
    );
    expect(host.querySelector<HTMLElement>(".m-pane")!.scrollTop).toBe(480);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  const scrollTo320 = async (): Promise<void> => {
    Object.defineProperty(window, "scrollY", { value: 320, configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event("scroll"));
    });
  };
  const paneList = (
    <div className="m-pane">
      <UpdateLog mobile />
    </div>
  );
  const paneOf = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>(".m-pane")!;
  const scrollPaneTo = async (pane: HTMLElement, top: number): Promise<void> => {
    pane.scrollTop = top;
    await act(async () => {
      pane.dispatchEvent(new Event("scroll"));
    });
  };

  it.each([
    ["到別頁", "#/done", [0, 0]],
    ["到規格頁", "#/update-log/1", [0, 320]],
  ])("捲下去之後%s，回來停的位置（電腦版）", async (_name, away, expected) => {
    stubApi(list);
    const first = await mount(<UpdateLog />);
    await scrollTo320();
    await go(away);
    await act(async () => first.root.unmount());
    first.host.remove();
    await go("#/update-log");
    scrollTo.mockClear();
    await mountHost(<UpdateLog />);
    expect(scrollTo.mock.calls).toEqual([expected]);
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  // 換頁時別頁比較短，瀏覽器把位置夾回去，清單還掛著就收到一次捲動。
  it("離開之後清單還掛著時收到的捲動不記", async () => {
    stubApi(list);
    const first = await mount(<UpdateLog />);
    await go("#/done");
    await scrollTo320();
    await act(async () => first.root.unmount());
    first.host.remove();
    await go("#/update-log");
    scrollTo.mockClear();
    await mountHost(<UpdateLog />);
    expect(scrollTo.mock.calls).toEqual([[0, 0]]);
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  // 清單讀到之前是很短的讀取畫面，瀏覽器把視窗夾到它的高度，也會發捲動。
  it("讀到清單之前收到的捲動不記：回來仍在最上面", async () => {
    let release = (): void => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        await held;
        return json({ items: list, built_at: at(12, 16, 9), refreshing: false, refresh_error: null });
      }),
    );
    const host = await mountHost(<UpdateLog />);
    await scrollTo320();
    await act(async () => release());
    expect(issues(host).length).toBeGreaterThan(0);
    expect(scrollTo.mock.calls).toEqual([[0, 0]]);
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("手機掛著沒卸載的清單：到別頁窗格回到最上面，到規格頁不動", async () => {
    await go("#/m/specs");
    stubApi(list);
    const host = await mountHost(paneList);
    await scrollPaneTo(paneOf(host), 480);
    await go("#/m/specs/alpha");
    expect(paneOf(host).scrollTop).toBe(480);
    await go("#/m/done");
    expect(paneOf(host).scrollTop).toBe(0);
  });

  it("手機：到別頁之後重新掛起來的清單在最上面", async () => {
    await go("#/m/specs");
    stubApi(list);
    const first = await mount(paneList);
    await scrollPaneTo(paneOf(first.host), 480);
    await go("#/m/more");
    await act(async () => first.root.unmount());
    first.host.remove();
    await go("#/m/specs");
    const host = await mountHost(paneList);
    expect(paneOf(host).scrollTop).toBe(0);
  });

  it("程式碼沒有寫入 localStorage 或 sessionStorage", () => {
    const dir = `${process.cwd()}/src/web/updatelog/`;
    for (const f of readdirSync(dir).filter((n) => /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n))) {
      const src = readFileSync(`${dir}${f}`, "utf8");
      expect(src, f).not.toMatch(/localStorage|sessionStorage/);
    }
  });
});

const feature = (files: SpecFeature["files"]): SpecFeature => ({ name: "alpha", issue: 5, spec_json: { content: "{}", sha: "x" }, files });
const doc = (content: string): { content: string; sha: string } => ({ content, sha: "s" });

describe("更新日誌內頁", () => {
  const withSpec = item(5, { spec: "alpha", title: "有規格", summary: "一句話" });

  it("有規格：標題、說明、類型、上線日、編號；分頁預設需求；沒有核准與編輯", async () => {
    stubApi([withSpec], (u) =>
      u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc("需求內文"), "design.md": doc("設計內文"), "tasks.md": doc("- [x] 1. 一塊\n- [x] 1.1 子項\n") })) : undefined,
    );
    const host = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    expect(host.querySelector("h1")!.textContent).toBe("有規格");
    expect(host.textContent).toContain("一句話");
    expect(host.textContent).toContain("12 月 15 日（二）上線");
    expect(host.textContent).toContain("任務 #5");
    expect(host.querySelector(".ul-kind")).not.toBeNull();
    const tabs = [...host.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(["需求", "設計", "拆單"]);
    expect(host.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe("需求");
    expect(host.querySelector('[data-doc="requirements"]')!.textContent).toContain("需求內文");
    await click(tabs[2]);
    expect(host.querySelector('[data-doc="tasks"] [data-task-row="1"]')).not.toBeNull();
    // 唯讀：沒有核准列、沒有編輯入口
    expect(host.textContent).not.toContain("核准");
    expect(host.textContent).not.toContain("退回");
    expect(host.querySelector("textarea")).toBeNull();
    expect(host.textContent).not.toContain("編輯");
  });

  it.each([false, true])("需求畫成左右對照（手機：%s）", async (mobile) => {
    const md = "### Requirement 1: 甲\n\n#### Acceptance Criteria\n\n1. When 甲, the 畫面 shall 乙。\n";
    stubApi([withSpec], (u) => (u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc(md) })) : undefined));
    const host = await mountHost(<UpdateLogDetail number={5} raw="5" mobile={mobile} />);
    expect(host.querySelector("[data-criteria-row='split']")).not.toBeNull();
  });

  it("上半有證據縮圖列，點縮圖開燈箱；沒有證據就沒有縮圖容器", async () => {
    stubApi([item(5, { spec: "alpha", evidence: [ev("a.png"), ev("b.png")] }), item(6, { spec: "alpha" })], (u) =>
      u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc("需求內文") })) : undefined,
    );
    const host = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    expect(host.querySelectorAll(".ul-thumbs .ul-thumb")).toHaveLength(2);
    await click(host.querySelector(".ul-thumb"));
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    const none = await mountHost(<UpdateLogDetail number={6} raw="6" />);
    expect(none.querySelector(".ul-thumbs")).toBeNull();
  });

  it("沒有 ui/*.html 沒有「畫面」分頁；有就有", async () => {
    stubApi([withSpec], (u) => (u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc("需求內文") })) : undefined));
    const a = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    expect([...a.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).not.toContain("畫面");
    stubApi([withSpec], (u) => (u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc("需求內文"), "ui/a.html": doc("<p>x</p>") })) : undefined));
    const b = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    expect([...b.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toContain("畫面");
  });

  it("拆單分頁：一個頂層項目一列、偏離的列有標記、點一列原地展開看到子項與完成狀態", async () => {
    const tasks = "- [x] 1. 第一塊\n- [x] 1.1 子一\n  - _偏離原計畫：改了。_\n- [ ] 2. 第二塊\n- [ ] 2.1 子二\n";
    stubApi([withSpec], (u) => (u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc("需"), "tasks.md": doc(tasks) })) : undefined));
    const host = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    await click([...host.querySelectorAll('[role="tab"]')].find((t) => t.textContent === "拆單"));
    const rows = [...host.querySelectorAll("[data-task-row]")];
    expect(rows).toHaveLength(2);
    expect(rows[0]!.querySelector('[data-deviation="true"]')).not.toBeNull();
    expect(rows[1]!.querySelector('[data-deviation="true"]')).toBeNull();
    expect(rows[0]!.textContent).not.toContain("子一");
    await click(rows[0]!.querySelector("button"));
    expect(rows[0]!.textContent).toContain("子一");
    expect(rows[0]!.textContent).toContain("改了。");
    expect(rows[0]!.querySelector('[data-done="true"]')).not.toBeNull();
  });

  it("tasks.md 沒有任何項目：寫明是空的", async () => {
    stubApi([withSpec], (u) => (u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc("需"), "tasks.md": doc("# 空\n") })) : undefined));
    const host = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    await click([...host.querySelectorAll('[role="tab"]')].find((t) => t.textContent === "拆單"));
    expect(host.querySelector('[data-doc="tasks"]')!.textContent).toContain("沒有任何項目");
    expect(host.querySelector("[data-task-row]")).toBeNull();
  });

  it("某一份文件讀不到：該分頁寫讀不到，不是空的", async () => {
    stubApi([withSpec], (u) => (u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc("需求內文") })) : undefined));
    const host = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    await click([...host.querySelectorAll('[role="tab"]')][1]);
    expect(host.querySelector('[role="tabpanel"] [role="alert"]')!.textContent).toContain("讀不到");
  });

  it("規格整份讀不到：寫原因", async () => {
    stubApi([withSpec], (u) => (u === "/api/specs/alpha" ? new Response("x", { status: 500 }) : undefined));
    const host = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("500");
  });

  it("規格第一次讀只打 /load；讀超過一秒畫讀取畫面，之前是占位；not-found 在原處寫原文", async () => {
    const fn = stubApi([withSpec], (u) => (u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc("需求內文") })) : undefined));
    const host = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    expect(fn.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith("/api/specs"))).toEqual(["/api/specs/alpha/load"]);
    expect(host.querySelector(".loading-screen")).toBeNull();
    expect(host.textContent).toContain("需求內文");

    // 串流一直不結束：一秒內是占位，之後是讀取畫面
    const open = new ReadableStream<Uint8Array>({
      start(ctl) {
        ctl.enqueue(new TextEncoder().encode(`${JSON.stringify({ type: "run", key: "specs" })}\n`));
      },
    });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => (String(input) === "/api/update-log" ? json({ items: [withSpec], built_at: at(12, 16, 9), refreshing: false, refresh_error: null }) : new Response(open))));
    document.body.innerHTML = "";
    const slow = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    expect(slow.querySelector(".loading-screen")).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1100));
    });
    expect(slow.querySelector(".loading-screen.compact")).not.toBeNull();

    document.body.innerHTML = "";
    stubApi([withSpec], () => undefined);
    const gone = await mountHost(<UpdateLogDetail number={5} raw="5" />);
    expect(gone.querySelector('[role="alert"]')!.textContent).toContain("讀不到：");
  });

  it("沒規格：沒有文件區，有任務連結", async () => {
    stubApi([item(6, { spec: null })]);
    const host = await mountHost(<UpdateLogDetail number={6} raw="6" />);
    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(host.querySelector('a[href="#/task/6"]')).not.toBeNull();
  });

  it("按返回：回到更新日誌，篩選與搜尋、捲動、展開都還原", async () => {
    stubApi([item(1, { kind: "bug", title: "找這個" }), item(2, { title: "別的" })]);
    window.history.replaceState(null, "", "#/update-log?q=%E6%89%BE");
    const list = await mount(<UpdateLog />);
    expect(issues(list.host)).toEqual(["1"]);
    await click(list.host.querySelector(".ul-t"));
    await act(async () => list.root.unmount());
    list.host.remove();
    // 規格頁的網址帶著同一組查詢參數；返回連結指回去
    window.history.replaceState(null, "", "#/update-log/1?q=%E6%89%BE");
    const detail = await mount(<UpdateLogDetail number={1} raw="1" />);
    const back = detail.host.querySelector<HTMLAnchorElement>(".ul-back")!;
    expect(back.getAttribute("href")).toBe("#/update-log?q=%E6%89%BE");
    await act(async () => detail.root.unmount());
    detail.host.remove();
    // 按了返回，網址沒有查詢參數也從記憶體還原
    window.history.replaceState(null, "", "#/update-log");
    const host = await mountHost(<UpdateLog />);
    expect(search(host).value).toBe("找");
    expect(issues(host)).toEqual(["1"]);
    expect(host.querySelector('[data-issue="1"] .ul-body')).not.toBeNull();
  });

  it("返回鈕寫「更新日誌」，網址的篩選與搜尋還在", async () => {
    stubApi([item(6)]);
    window.history.replaceState(null, "", "#/update-log/6?kind=fixed&q=%E5%AD%97");
    const host = await mountHost(<UpdateLogDetail number={6} raw="6" />);
    const back = host.querySelector<HTMLAnchorElement>(".ul-back")!;
    expect(back.textContent).toContain("更新日誌");
    expect(back.getAttribute("href")).toBe("#/update-log?kind=fixed&q=%E5%AD%97");
    // 返回連結不寫任何儲存
    expect(window.sessionStorage.length + window.localStorage.length).toBe(0);
  });

  it("從帶篩選的清單點「看規格」：連結帶著同一組查詢參數", async () => {
    stubApi([item(1, { kind: "bug", spec: "alpha" })]);
    const host = await mountHost(<UpdateLog />);
    await typeInto(search(host), "標");
    expect(host.querySelector('[data-issue="1"] .ul-go')!.getAttribute("href")).toBe("#/update-log/1?q=%E6%A8%99");
  });

  it("找不到那一則寫找不到；任務編號壞的也是", async () => {
    stubApi([item(1)]);
    const host = await mountHost(<UpdateLogDetail number={null} raw="abc" />);
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("找不到 #abc");
  });
});

describe("看規格與看任務開抽屜", () => {
  function DrawerSpy({ out }: { out: { value: TaskDrawerValue | null } }): React.ReactNode {
    out.value = useTaskDrawer();
    return null;
  }

  async function mountWithDrawer(mobile: boolean): Promise<{ host: HTMLElement; drawer: { value: TaskDrawerValue | null } }> {
    stubApi([item(1, { spec: "alpha" }), item(2)]);
    window.history.replaceState(null, "", mobile ? "#/m/specs" : "#/update-log");
    const drawer: { value: TaskDrawerValue | null } = { value: null };
    const host = await mountHost(
      <TaskDrawerProvider repo="o/r">
        <UpdateLog mobile={mobile} />
        <DrawerSpy out={drawer} />
      </TaskDrawerProvider>,
    );
    return { host, drawer };
  }

  const press = async (el: Element, init: MouseEventInit = {}): Promise<MouseEvent> => {
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
    await act(async () => {
      el.dispatchEvent(ev);
    });
    return ev;
  };
  const go = (host: HTMLElement, issue: number): HTMLAnchorElement => host.querySelector<HTMLAnchorElement>(`[data-issue="${issue}"] a.ul-go`)!;

  it.each([
    ["電腦版", false, "#/update-log/1", "#/task/2"],
    ["手機版", true, "#/m/specs/alpha", "#/m/task/2"],
  ])("%s：兩個連結的 href 照舊是整頁，一般左鍵點開抽屜、網址不變", async (_name, mobile, specHref, taskHref) => {
    const { host, drawer } = await mountWithDrawer(mobile);
    const before = window.location.hash;
    expect(go(host, 1).textContent).toBe("看規格");
    expect(go(host, 1).getAttribute("href")).toBe(specHref);
    expect(go(host, 2).textContent).toBe("看任務");
    expect(go(host, 2).getAttribute("href")).toBe(taskHref);
    expect((await press(go(host, 1))).defaultPrevented).toBe(true);
    expect(drawer.value?.current).toBe(1);
    expect(drawer.value?.currentLog).toEqual({ href: specHref, title: "標題1" });
    expect((await press(go(host, 2))).defaultPrevented).toBe(true);
    expect(drawer.value?.current).toBe(2);
    expect(drawer.value?.currentLog).toBeNull();
    expect(window.location.hash).toBe(before);
  });

  it.each([false, true])("mobile=%s：按住 Ctrl 或 Cmd 點沒有被攔", async (mobile) => {
    const { host, drawer } = await mountWithDrawer(mobile);
    for (const issue of [1, 2]) {
      for (const init of [{ ctrlKey: true }, { metaKey: true }]) {
        expect((await press(go(host, issue), init)).defaultPrevented).toBe(false);
      }
    }
    expect(drawer.value?.current).toBeNull();
  });

  it.each([false, true])("mobile=%s：點標題照舊展開，不開抽屜", async (mobile) => {
    const { host, drawer } = await mountWithDrawer(mobile);
    await click(host.querySelector('[data-issue="1"] button.ul-t'));
    expect(host.querySelector('[data-issue="1"] .ul-body')!.textContent).toBe("說明1");
    expect(drawer.value?.current).toBeNull();
  });
});

describe("手機的可點高度", () => {
  const sheet = document.createElement("style");
  sheet.textContent = readFileSync(`${process.cwd()}/src/web/updatelog/updatelog.css`, "utf8");
  beforeAll(() => document.head.append(sheet));
  afterAll(() => sheet.remove());

  const styleOf = (row: string, inner: string): CSSStyleDeclaration => {
    document.body.innerHTML = `<div class="update-log ul-m"><div class="${row}">${inner}</div></div>`;
    return getComputedStyle(document.body.querySelector("[data-probe]")!);
  };

  it("「看規格」「看任務」至少 44px、字置中", () => {
    // 外面包一層一般的 div：直接放在彈性容器裡，inline-flex 會被算成 flex。
    const s = styleOf("ul-row", '<div><a class="ul-go" data-probe href="#">看任務</a></div>');
    expect(s.display).toBe("inline-flex");
    expect(s.alignItems).toBe("center");
    expect(s.minHeight).toBe("44px");
  });

  it.each(["ul-row", "ul-row minor"])("%s 的標題至少 44px", (row) => {
    expect(styleOf(row, '<button type="button" class="ul-x ul-t" data-probe>標題</button>').minHeight).toBe("44px");
    expect(styleOf(row, '<div class="ul-x ul-t" data-probe>標題</div>').minHeight).toBe("44px");
  });

  it("「還有 N 則」至少 44px", () => {
    expect(styleOf("ul-day", '<button type="button" class="ul-rest" data-probe>還有 4 則</button>').minHeight).toBe("44px");
  });

  it("「看全部」至少 44px、置中", () => {
    const s = styleOf("ul-empty", '<button type="button" class="ul-all" data-probe>看全部</button>');
    expect(s.minHeight).toBe("44px");
    // 手機外殼會把按鈕變成一整塊，靠左右自動邊距置中，不靠外層的 text-align。
    expect([s.display, s.marginLeft, s.marginRight]).toEqual(["block", "auto", "auto"]);
  });
});
