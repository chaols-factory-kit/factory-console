// @vitest-environment jsdom
// 更新日誌進頁後的占位塊。specs/list-loading/design.md 6.5，原稿 docs/design/list-loading/。
import { readFileSync } from "node:fs";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import listClasses from "../lists/lists.module.css";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { UpdateLog } from "./UpdateLog.tsx";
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

beforeEach(() => {
  window.history.replaceState(null, "", "#/update-log");
  resetViewState();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const at = (m: number, d: number, h: number): string => new Date(2026, m - 1, d, h).toISOString();
const NOW = at(12, 16, 9);

function item(issue: number, over: Partial<UpdateLogItem> = {}): UpdateLogItem {
  return { issue, title: `標題${issue}`, summary: `說明${issue}`, kind: "feature", tier: null, severity: null, shipped_at: at(12, 16, 8), spec: null, minor: false, missing: false, evidence: [], ...over };
}

const body = (items: UpdateLogItem[], refreshing = false): Response =>
  new Response(JSON.stringify({ items, built_at: NOW, refreshing, refresh_error: null }));

// 讀取一直掛著，呼叫回傳的函式才讀完。
function stubPending(): (items: UpdateLogItem[]) => Promise<void> {
  let done: (res: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise<Response>((resolve) => (done = resolve))),
  );
  return async (items) => {
    await act(async () => done(body(items)));
  };
}

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
  return host;
}

const click = async (el: Element | null | undefined): Promise<void> => {
  expect(el, "要點的東西不在畫面上").toBeTruthy();
  await act(async () => {
    (el as HTMLElement).click();
  });
};
const pass = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const skeleton = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>('[data-loading="update-log"]');
const rows = (host: HTMLElement): HTMLElement[] => [...skeleton(host)!.querySelectorAll<HTMLElement>(".ul-row")];
const pagers = (host: HTMLElement): HTMLElement[] => [...skeleton(host)!.querySelectorAll<HTMLElement>(`.${listClasses.pager}`)];
const hidden = (el: Element): boolean => el.closest(`.${listClasses.blank}`) !== null;
const preset = (host: HTMLElement, label: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="時段"] button')].find((b) => b.textContent === label);
const rangeButton = (host: HTMLElement): HTMLButtonElement => host.querySelector<HTMLButtonElement>('button[aria-label^="自訂時段"]')!;
const menu = (host: HTMLElement, name: string): HTMLElement | undefined =>
  [...host.querySelectorAll<HTMLElement>("button[aria-haspopup]")].find((b) => (b.textContent ?? "").startsWith(name));
const popup = (host: HTMLElement, name: string): HTMLElement => host.querySelector<HTMLElement>(`[role="group"][aria-label="${name}"]`)!;
const search = (host: HTMLElement): HTMLInputElement => host.querySelector<HTMLInputElement>('input[type="search"]')!;

describe("讀取中的條件列", () => {
  it("搜尋、篩選、時段都在、能按，不畫有進度條的讀取畫面", async () => {
    stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    expect(host.querySelector(".loading-screen")).toBeNull();
    expect(search(host).disabled).toBe(false);
    expect([...host.querySelectorAll("button[aria-haspopup]")].map((b) => b.textContent)).toEqual(["類型", "等級", "證據"]);
    expect(preset(host, "7 天")!.getAttribute("aria-pressed")).toBe("true");
  });

  it("下拉列出選項而不寫數量", async () => {
    stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    for (const [name, labels] of [
      ["類型", ["新增", "改進", "修正"]],
      ["等級", ["重大", "重要", "留意", "一般"]],
      ["證據", ["有截圖", "有錄影", "沒有證據"]],
    ] as const) {
      await click(menu(host, name));
      expect([...popup(host, name).querySelectorAll("label")].map((l) => l.textContent)).toEqual(labels);
    }
  });

  it("讀取中改的搜尋、篩選、時段，讀完照改過的顯示；條件列不重掛", async () => {
    const finish = stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    const input = search(host);
    await typeInto(input, "找");
    await click(menu(host, "類型"));
    await click(popup(host, "類型").querySelectorAll('input[type="checkbox"]')[2]);
    await click(preset(host, "24 小時"));
    await click(menu(host, "等級"));
    await finish([
      item(1, { title: "找這個", kind: "bug" }),
      item(2, { title: "找別類", kind: "feature" }),
      item(3, { title: "別的", kind: "bug" }),
      item(4, { title: "找舊的", kind: "bug", shipped_at: at(12, 12, 8) }),
    ]);
    expect(skeleton(host)).toBeNull();
    expect(search(host)).toBe(input);
    expect(input.value).toBe("找");
    expect(popup(host, "等級")).not.toBeNull();
    expect(preset(host, "24 小時")!.getAttribute("aria-pressed")).toBe("true");
    expect([...host.querySelectorAll(".ul-row")].map((r) => r.getAttribute("data-issue"))).toEqual(["1"]);
  });

  it("時段是「全部」：起點是占位塊到「現在」，0.3 秒前看不到；讀完寫出日期", async () => {
    vi.useFakeTimers();
    viewState.time = { preset: "all", custom: null, zoom: null };
    const finish = stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    const start = (): HTMLElement => rangeButton(host).querySelector<HTMLElement>(".skel")!;
    expect(hidden(start())).toBe(true);
    expect(rangeButton(host).getAttribute("aria-label")).toBe("自訂時段，現在是 讀取中 到 現在");
    await pass(299);
    expect(hidden(start())).toBe(true);
    await pass(1);
    expect(hidden(start())).toBe(false);
    await finish([item(1)]);
    expect(rangeButton(host).querySelector(".skel")).toBeNull();
    expect(rangeButton(host).getAttribute("aria-label")).toBe("自訂時段，現在是 12/16 0:00 到 現在");
  });

  it("其他時段的起點已經知道，照寫", async () => {
    stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    expect(rangeButton(host).querySelector(".skel")).toBeNull();
    expect(rangeButton(host).getAttribute("aria-label")).toBe("自訂時段，現在是 12/9 9:00 到 現在");
  });
});

describe("占位塊什麼時候出現", () => {
  it("0.3 秒前圖卡與清單留白，之後看得到；「讀取中」一進讀取就在", async () => {
    vi.useFakeTimers();
    stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    const status = host.querySelector('[role="status"]')!;
    expect(status.textContent).toBe("讀取中");
    expect(status.className).toContain("VisuallyHidden");
    expect(hidden(status)).toBe(false);
    const parts = (): Element[] => [skeleton(host)!.querySelector("[data-chart]")!, skeleton(host)!.querySelector(".ul-card")!];
    expect(parts().map(hidden)).toEqual([true, true]);
    await pass(299);
    expect(parts().map(hidden)).toEqual([true, true]);
    await pass(1);
    expect(parts().map(hidden)).toEqual([false, false]);
  });

  it("背景更新留著內容，不回到占位塊", async () => {
    vi.useFakeTimers();
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => (++calls === 1 ? Promise.resolve(body([item(1)], true)) : new Promise<Response>(() => {}))),
    );
    const host = await mount(<UpdateLog now={NOW} />);
    await pass(2500);
    expect(calls).toBe(2);
    expect(skeleton(host)).toBeNull();
    expect(host.querySelectorAll(".ul-row")).toHaveLength(1);
  });

  it("讀不到：寫原因，不停在占位塊", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("GitHub 回 500", { status: 502 })));
    const host = await mount(<UpdateLog now={NOW} />);
    expect(skeleton(host)).toBeNull();
    expect(host.querySelector(".skel")).toBeNull();
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("GitHub 回 500");
  });
});

describe("占位塊畫什麼", () => {
  it("等級圖：時段的名字、「上線」「則」；四列是等級名與占位塊；沒有時間軸的字", async () => {
    stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    const chart = skeleton(host)!.querySelector<HTMLElement>("[data-chart]")!;
    expect(chart.querySelector("[data-head]")!.textContent).toMatch(/^最近 7 天上線\s+則$/);
    expect(chart.querySelectorAll("[data-head] .skel")).toHaveLength(1);
    const names = [...chart.querySelectorAll<HTMLElement>("[data-row]")];
    expect(names.map((n) => n.textContent)).toEqual(["重大", "重要", "留意", "一般"]);
    for (const name of names) {
      expect(name.querySelectorAll("small .skel")).toHaveLength(1);
      expect(name.nextElementSibling!.querySelectorAll(".skel")).toHaveLength(1);
    }
    expect(chart.querySelector("[data-axis]")!.textContent).toBe("");
    expect(chart.querySelector("button")).toBeNull();
  });

  it("清單是一條日期列加八筆，不能按；沒有「0 則」與沒有符合的那一句", async () => {
    stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    expect(skeleton(host)!.querySelectorAll(".ul-day h2")).toHaveLength(1);
    expect(skeleton(host)!.querySelectorAll(".ul-day h2 .skel")).toHaveLength(1);
    expect(rows(host)).toHaveLength(8);
    expect(skeleton(host)!.querySelector("button, a, input")).toBeNull();
    expect(host.textContent).not.toMatch(/0 則|這段時間沒有符合的更新|還沒有更新/);
  });

  it("電腦版一筆：類型膠囊、標題、三個縮圖、右邊按鈕", async () => {
    stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    const shapes = [...rows(host)[0]!.children].map((cell) =>
      [...cell.querySelectorAll<HTMLElement>(".skel")].map((s) => `${s.className} ${s.style.width}×${s.style.height}`),
    );
    expect(shapes).toEqual([
      ["skel pill 46px×22px"],
      ["skel 46%×1.1em"],
      ["skel 72px×45px", "skel 72px×45px", "skel 72px×45px"],
      ["skel 84px×36px"],
    ]);
    expect(rows(host).map((r) => r.querySelector<HTMLElement>("[data-title] .skel")!.style.width)).toEqual([
      "46%",
      "62%",
      "38%",
      "54%",
      "70%",
      "42%",
      "58%",
      "50%",
    ]);
  });

  it("電腦版右邊那一欄的寬跟讀完後的按鈕一樣，縮圖才不會左右跳", async () => {
    stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    // 同一顆鈕的樣式與字撐寬，看不到、讀屏器也不唸；84 寬的占位塊疊在上面，不佔欄寬
    const sizer = rows(host)[0]!.lastElementChild!.querySelector(".ul-go")!;
    expect(sizer.textContent).toBe("看規格");
    expect(sizer.getAttribute("aria-hidden")).toBe("true");
    const css = readFileSync("src/web/updatelog/UpdateLogSkeleton.module.css", "utf8");
    expect(css).toMatch(/\.sizer\s*\{[^}]*visibility:\s*hidden/);
    expect(css).toMatch(/\.over\s*\{[^}]*position:\s*absolute/);
  });

  it("占位塊跟同一行的字上下置中", () => {
    const css = readFileSync("src/web/updatelog/UpdateLogSkeleton.module.css", "utf8");
    expect(css).toMatch(/\.root :global\(\.skel\)\s*\{[^}]*vertical-align:\s*middle/);
  });

  it("手機版一筆：類型與右上按鈕、標題、三個縮圖", async () => {
    stubPending();
    const host = await mount(<UpdateLog mobile now={NOW} />);
    const [head, title, thumbs, ...rest] = [...rows(host)[0]!.children] as HTMLElement[];
    expect(rest).toHaveLength(0);
    expect(head!.classList.contains("ul-head")).toBe(true);
    expect([...head!.querySelectorAll<HTMLElement>(".skel")].map((s) => `${s.style.width}×${s.style.height}`)).toEqual(["46px×22px", "84px×44px"]);
    expect(title!.querySelector<HTMLElement>(".skel")!.style.width).toBe("85%");
    expect(thumbs!.querySelectorAll(".skel")).toHaveLength(3);
    expect(skeleton(host)!.querySelector("[data-chart]")!.getAttribute("data-mobile")).toBe("true");
  });

  it.each([
    ["24 小時", 0],
    ["7 天", 0],
    ["30 天", 1],
    ["全部", 1],
  ])("時段「%s」的換頁占位塊有 %i 個，在清單上方", async (label, count) => {
    stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    await click(preset(host, label));
    expect(pagers(host)).toHaveLength(count);
    for (const pager of pagers(host)) expect(pager.nextElementSibling!.classList.contains("ul-card")).toBe(true);
  });

  it.each([
    ["超過 7 天", at(12, 1, 0), 1],
    ["不超過 7 天", at(12, 14, 0), 0],
  ])("自訂的時段%s", async (_name, from, count) => {
    viewState.time = { preset: "7d", custom: { from: Date.parse(from), to: null }, zoom: null };
    stubPending();
    const host = await mount(<UpdateLog now={NOW} />);
    expect(pagers(host)).toHaveLength(count);
    expect(rangeButton(host).querySelector(".skel")).toBeNull();
  });

  it("占位的那幾筆滑過不變色", () => {
    const css = readFileSync("src/web/updatelog/UpdateLogSkeleton.module.css", "utf8");
    expect(css).toMatch(/\.row\s*\{[^}]*pointer-events:\s*none/);
  });
});
