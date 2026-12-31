// @vitest-environment jsdom
// 更新日誌的等級圖。specs/update-log-levels Requirement 1、2、4、8。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateLogItem } from "../../shared/update-log.ts";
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
  // 打開是「7 天」。這一支驗的是等級圖，資料跨兩週，先把時段擺在「全部」。
  viewState.time = { preset: "all", custom: null, zoom: null };
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

// 2026-12-16 是週三。清單讀到的時間是 12/16 9:00，「現在」就是它。
const at = (d: number, h: number): string => new Date(2026, 11, d, h).toISOString();

function item(issue: number, over: Partial<UpdateLogItem> = {}): UpdateLogItem {
  return { issue, title: `標題${issue}`, summary: "", kind: "feature", tier: null, severity: "normal", shipped_at: at(15, 12), spec: null, minor: false, missing: false, evidence: [], ...over };
}

// 本週：重大一則、一般小事一則、沒有等級一則。上一週：重要一則（修錯）。
const ITEMS = [
  item(4, { severity: "major", shipped_at: at(15, 14) }),
  item(3, { severity: null, shipped_at: at(15, 13) }),
  item(2, { severity: "normal", minor: true }),
  item(1, { severity: "important", kind: "bug", shipped_at: at(8, 12) }),
];

function stubApi(items: UpdateLogItem[] | Response): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) !== "/api/update-log") return new Response("找不到", { status: 404 });
      return items instanceof Response ? items : new Response(JSON.stringify({ items, built_at: at(16, 9), refreshing: false, refresh_error: null }));
    }),
  );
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
const byText = (host: ParentNode, sel: string, text: string): HTMLElement | undefined =>
  [...host.querySelectorAll<HTMLElement>(sel)].find((b) => (b.textContent ?? "").trim().startsWith(text));

async function search(host: HTMLElement, value: string): Promise<void> {
  const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const chart = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>('section[aria-label="每段時間上線的等級"]');
const head = (host: HTMLElement): string => (chart(host)!.querySelector("[data-head]")!.textContent ?? "").replace(/\s+/g, " ");
const rows = (host: HTMLElement): (string | null)[] => [...chart(host)!.querySelectorAll("[data-row]")].map((e) => e.textContent);
const cells = (host: HTMLElement, level: string): HTMLElement[] => [...chart(host)!.querySelectorAll<HTMLElement>(`[data-level="${level}"]`)];
const filled = (host: HTMLElement, level: string): [string | null, string | null][] =>
  cells(host, level)
    .filter((c) => c.textContent !== "")
    .map((c) => [c.getAttribute("aria-label"), c.textContent]);
const axis = (host: HTMLElement): (string | null)[] => [...chart(host)!.querySelectorAll("[data-axis]")].map((e) => e.textContent);

describe("等級圖", () => {
  it("畫在時段列下面、換頁與清單上面", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    const after = (a: Element, b: Element): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const section = chart(host)!;
    expect(after(host.querySelector('[aria-label="時段"]')!, section)).toBe(true);
    expect(after(section, host.querySelector('nav[aria-label="翻週"]')!)).toBe(true);
    expect(after(section, host.querySelector(".ul-card")!)).toBe(true);
  });

  it("四列由上到下，名字後面是總數，總數 0 也畫；每列格數一樣", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    expect(rows(host)).toEqual(["重大1", "重要1", "留意0", "一般1"]);
    const n = cells(host, "major").length;
    expect(n).toBeGreaterThan(1);
    expect(n).toBeLessThanOrEqual(32);
    for (const l of ["important", "notice", "normal"]) expect(cells(host, l)).toHaveLength(n);
  });

  it("有則數的格寫數字、帶日期與等級的 aria-label、掛現有的 sev 類別；空格沒有字、不能停也不能點；收起的小事也算", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog mobile />);
    expect(filled(host, "major")).toEqual([["12/15，重大 1 則", "1"]]);
    expect(filled(host, "important")).toEqual([["12/8，重要 1 則", "1"]]);
    expect(filled(host, "notice")).toEqual([]);
    expect(filled(host, "normal")).toEqual([["12/15，一般 1 則", "1"]]);
    const full = cells(host, "major").find((c) => c.textContent !== "")!;
    expect(full.classList.contains("sev")).toBe(true);
    expect(full.classList.contains("s3")).toBe(true);
    for (const empty of cells(host, "notice")) {
      expect(empty.hasAttribute("aria-label")).toBe(false);
      expect(empty.classList.contains("sev")).toBe(false);
      expect(empty.hasAttribute("tabindex")).toBe(false);
      expect(empty.tagName).toBe("SPAN");
    }
    // 能停的只有有則數的那幾格
    const stops = [...chart(host)!.querySelectorAll("button, a, [tabindex]")];
    expect(stops).toHaveLength(3);
    expect(stops.every((s) => s.textContent !== "" && s.hasAttribute("data-level"))).toBe(true);
  });

  it("時間軸隔幾格寫一個：一天以上寫日期，不到一天寫時刻", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog mobile />);
    // 12/8 到 12/16，手機一天一格，9 格，每 3 格寫一個
    expect(axis(host)).toEqual(["12/8", "", "", "12/11", "", "", "12/14", "", ""]);
    await click(byText(host, '[aria-label="時段"] button', "24 小時"));
    // 手機 3 小時一格，8 格，每 2 格寫一個
    expect(axis(host)).toEqual(["9:00", "", "15:00", "", "21:00", "", "3:00", ""]);
  });

  it("左上寫時段與總則數；有沒有等級的才接後半句", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    expect(head(host)).toBe("全部時間上線 4 則，其中 1 則沒有等級");
    await click(byText(host, '[aria-label="時段"] button', "24 小時"));
    expect(head(host)).toBe("最近 24 小時上線 3 則，其中 1 則沒有等級");
    await search(host, "標題4");
    expect(head(host)).toBe("最近 24 小時上線 1 則");
  });

  it("自訂的時段用起訖當名字", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    await click(host.querySelector('button[aria-label^="自訂時段"]'));
    await click(byText(host, '[aria-label="自訂時段"] button', "昨天"));
    await click(byText(host, '[aria-label="自訂時段"] button', "套用"));
    expect(head(host)).toMatch(/^12\/15 0:00 .*0:00上線 3 則，其中 1 則沒有等級$/);
  });

  it("時段、搜尋、篩選改了圖跟著改", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    await click(byText(host, '[aria-label="時段"] button', "48 小時"));
    expect(rows(host)).toEqual(["重大1", "重要0", "留意0", "一般1"]);
    await click(byText(host, '[aria-label="時段"] button', "全部"));
    await search(host, "標題1");
    expect(rows(host)).toEqual(["重大0", "重要1", "留意0", "一般0"]);
    await search(host, "");
    await click(byText(host, "button[aria-haspopup]", "類型"));
    const fixed = [...host.querySelectorAll('[role="group"][aria-label="類型"] label')].find((l) => (l.textContent ?? "").startsWith("修正"))!;
    await click(document.getElementById(fixed.getAttribute("for")!));
    expect(rows(host)).toEqual(["重大0", "重要1", "留意0", "一般0"]);
    expect(head(host)).toBe("全部時間上線 1 則");
  });

  it("算整個時段，不只清單上這一週；換週圖不變", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    expect(host.querySelector('[data-issue="1"]')).toBeNull();
    const before = chart(host)!.innerHTML;
    await click(byText(host.querySelector('nav[aria-label="翻週"]')!, "button", "較舊一週"));
    expect(host.querySelector('[data-issue="1"]')).not.toBeNull();
    expect(chart(host)!.innerHTML).toBe(before);
  });

  it("「現在」往前走，圖跟著走", async () => {
    stubApi(ITEMS);
    const { host, root } = await mount(<UpdateLog now={at(16, 9)} />);
    await click(byText(host, '[aria-label="時段"] button', "24 小時"));
    expect(head(host)).toBe("最近 24 小時上線 3 則，其中 1 則沒有等級");
    await act(async () => {
      root.render(
        <TestShell>
          <UpdateLog now={at(17, 9)} />
        </TestShell>,
      );
    });
    expect(head(host)).toBe("最近 24 小時上線 0 則");
  });

  it("沒有任何一則符合：照樣四列，左上寫 0 則", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    await search(host, "查不到的字");
    expect(head(host)).toBe("全部時間上線 0 則");
    expect(rows(host)).toEqual(["重大0", "重要0", "留意0", "一般0"]);
  });

  it("手機版最多 10 格、帶手機的記號", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog mobile />);
    expect(cells(host, "major").length).toBeLessThanOrEqual(10);
    expect(chart(host)!.getAttribute("data-mobile")).toBe("true");
  });

  it("讀取中、讀不到、一則都沒有時不畫", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    expect(chart(await mountHost(<UpdateLog />))).toBeNull();
    stubApi(new Response("壞了", { status: 500 }));
    const failed = await mountHost(<UpdateLog />);
    expect(failed.querySelector('[role="alert"]')).not.toBeNull();
    expect(chart(failed)).toBeNull();
    stubApi([]);
    const empty = await mountHost(<UpdateLog />);
    expect(empty.textContent).toContain("還沒有更新");
    expect(chart(empty)).toBeNull();
  });
});

const tooltip = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="tooltip"]');
const tooltipLines = (): (string | null)[] => [...tooltip()!.querySelectorAll("[data-tip]")].map((e) => e.textContent);
const stop = (host: HTMLElement, level: string, nth = 0): HTMLElement => cells(host, level).filter((c) => c.textContent !== "")[nth]!;
// floating-ui 收起焦點開的說明要等一個 0 毫秒的計時器
const tick = async (): Promise<void> => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 5));
  });
};
const fire = async (el: Element, type: "mouseenter" | "mouseleave"): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new MouseEvent(type));
    // React 的 onMouseLeave 聽的是 mouseout
    if (type === "mouseleave") el.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
  });
  await tick();
};
const focus = async (el: HTMLElement, on: boolean): Promise<void> => {
  await act(async () => {
    if (on) el.focus();
    else el.blur();
  });
  await tick();
};

// 12/15 下午一點多的六則重大（新到舊：16 … 11），怎麼分格都落在同一格。「全部」這時兩小時一格
const SIX = [16, 15, 14, 13, 12, 11].map((n) => item(n, { severity: "major", shipped_at: new Date(2026, 11, 15, 13, n).toISOString() }));

describe("格子的說明", () => {
  it("滑過去寫日期、等級、則數，列最新 4 則標題，其他寫「還有 N 則」；移開就消失", async () => {
    stubApi(SIX);
    const host = await mountHost(<UpdateLog />);
    expect(tooltip()).toBeNull();
    await fire(stop(host, "major"), "mouseenter");
    expect(tooltipLines()).toEqual(["12/15 12:00 – 14:00　重大 6 則", "標題16", "標題15", "標題14", "標題13", "還有 2 則"]);
    await fire(stop(host, "major"), "mouseleave");
    expect(tooltip()).toBeNull();
  });

  it("4 則以內不寫「還有 N 則」", async () => {
    stubApi(SIX.slice(0, 4));
    const host = await mountHost(<UpdateLog />);
    await fire(stop(host, "major"), "mouseenter");
    expect(tooltipLines()).toEqual(["12/15 12:00 – 14:00　重大 4 則", "標題16", "標題15", "標題14", "標題13"]);
  });

  it("鍵盤停在格子上顯示一樣的說明，焦點移開就消失", async () => {
    stubApi(SIX);
    const host = await mountHost(<UpdateLog />);
    await focus(stop(host, "major"), true);
    expect(tooltipLines()[0]).toBe("12/15 12:00 – 14:00　重大 6 則");
    expect(tooltipLines().at(-1)).toBe("還有 2 則");
    await focus(stop(host, "major"), false);
    expect(tooltip()).toBeNull();
  });

  it("有數字的格是原生按鈕，Enter 等於點它；空格停上去沒有說明", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    const full = stop(host, "major");
    expect(full.tagName).toBe("BUTTON");
    expect(full.getAttribute("type")).toBe("button");
    await fire(cells(host, "notice")[0]!, "mouseenter");
    expect(tooltip()).toBeNull();
  });

  it("手機版沒有說明", async () => {
    stubApi(SIX);
    const host = await mountHost(<UpdateLog mobile />);
    await fire(stop(host, "major"), "mouseenter");
    expect(tooltip()).toBeNull();
    await focus(stop(host, "major"), true);
    expect(tooltip()).toBeNull();
  });
});

const backButton = (host: HTMLElement): HTMLElement | undefined => byText(chart(host)!, "button", "回到");
const pressed = (host: HTMLElement): (string | null)[] => [...host.querySelectorAll('[aria-label="時段"] [aria-pressed="true"]')].map((e) => e.textContent);
const rangeButton = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>('button[aria-label^="自訂時段"]')!;
const range = (host: HTMLElement): string => rangeButton(host).getAttribute("aria-label")!.replace("自訂時段，現在是 ", "");
const menu = (host: HTMLElement, name: string): string => byText(host, "button[aria-haspopup]", name)!.textContent!;
const listed = (host: HTMLElement): (string | null)[] => [...host.querySelectorAll(".ul-row")].map((e) => e.getAttribute("data-issue"));
const preset = async (host: HTMLElement, name: string): Promise<void> => click(byText(host, '[aria-label="時段"] button', name));
async function pickOption(host: HTMLElement, menuName: string, option: string): Promise<void> {
  await click(byText(host, "button[aria-haspopup]", menuName));
  const label = byText(host, `[role="group"][aria-label="${menuName}"] label`, option)!;
  await click(document.getElementById(label.getAttribute("for")!));
  await click(byText(host, "button[aria-haspopup]", menuName));
}
async function custom(host: HTMLElement, which: "今天" | "昨天"): Promise<void> {
  await click(rangeButton(host));
  await click(byText(host, '[aria-label="自訂時段"] button', which));
  await click(byText(host, '[aria-label="自訂時段"] button', "套用"));
}

describe("點格子縮小範圍", () => {
  it("時段變成那一格、按鈕都不亮、「等級」只剩那一級，清單則數等於格子上的數字", async () => {
    stubApi([...SIX, item(2, { severity: "normal", shipped_at: at(15, 13) }), item(1, { severity: "major", shipped_at: at(8, 12) })]);
    const host = await mountHost(<UpdateLog />);
    expect(backButton(host)).toBeUndefined();
    const cell = stop(host, "major", 1);
    expect(cell.textContent).toBe("6");
    await click(cell);
    expect(pressed(host)).toEqual([]);
    expect(rangeButton(host).getAttribute("data-on")).toBe("true");
    // 有 12/8 那一則，「全部」這時半天一格
    expect(range(host)).toBe("12/15 12:00 到 12/16 0:00");
    expect(menu(host, "等級")).toBe("等級重大");
    expect(listed(host)).toEqual(["16", "15", "14", "13", "12", "11"]);
    expect(window.location.hash).toBe("#/update-log?sev=major");
  });

  it("搜尋字、「類型」、「證據」維持原樣", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    await search(host, "標題");
    await pickOption(host, "類型", "改進");
    await pickOption(host, "證據", "沒有證據");
    await click(stop(host, "major"));
    expect(host.querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe("標題");
    expect(menu(host, "類型")).toBe("類型改進");
    expect(menu(host, "證據")).toBe("證據沒有證據");
    expect(listed(host)).toEqual(["4"]);
  });

  it("時段到現在、點最後一格：訖還是現在", async () => {
    stubApi([item(9, { shipped_at: at(16, 8) }), ...ITEMS]);
    const host = await mountHost(<UpdateLog />);
    const all = cells(host, "normal").filter((c) => c.textContent !== "");
    await click(all.at(-1));
    expect(range(host)).toBe("12/16 0:00 到 現在");
    expect(listed(host)).toEqual(["9"]);
  });

  it("「回到…」寫原本選的：全部時間、最近 24 小時、自訂的時段", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    await click(stop(host, "major"));
    expect(backButton(host)!.textContent).toBe("回到全部時間");
    await preset(host, "24 小時");
    await click(stop(host, "major"));
    expect(backButton(host)!.textContent).toBe("回到最近 24 小時");
    await custom(host, "昨天");
    await click(stop(host, "major"));
    expect(backButton(host)!.textContent).toBe("回到自訂的時段");
    await click(backButton(host));
    expect(range(host)).toBe("12/15 0:00 到 12/16 0:00");
    expect(backButton(host)).toBeUndefined();
  });

  it("按「回到…」回到原本的時段與原本勾的等級", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    await preset(host, "48 小時");
    await pickOption(host, "等級", "重大");
    await pickOption(host, "等級", "一般");
    await click(stop(host, "major"));
    expect(menu(host, "等級")).toBe("等級重大");
    await click(backButton(host));
    expect(pressed(host)).toEqual(["48 小時"]);
    expect(menu(host, "等級")).toBe("等級重大、一般");
    expect(backButton(host)).toBeUndefined();
  });

  it("縮小之後再點一格，「回到…」仍回到點第一格之前", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    await click(stop(host, "major"));
    const first = range(host);
    await click(stop(host, "major"));
    expect(range(host)).not.toBe(first);
    await click(backButton(host));
    expect(pressed(host)).toEqual(["全部"]);
    expect(menu(host, "等級")).toBe("等級");
  });

  it("只有一格：只勾那一級，不換時段、沒有「回到…」、說明收起", async () => {
    stubApi(ITEMS);
    viewState.time = { preset: "all", custom: { from: new Date(2026, 11, 15, 14).getTime(), to: new Date(2026, 11, 15, 14, 5).getTime() }, zoom: null };
    const host = await mountHost(<UpdateLog />);
    expect(cells(host, "major")).toHaveLength(1);
    const before = range(host);
    await fire(stop(host, "major"), "mouseenter");
    expect(tooltip()).not.toBeNull();
    await click(stop(host, "major"));
    expect(tooltip()).toBeNull();
    expect(range(host)).toBe(before);
    expect(menu(host, "等級")).toBe("等級重大");
    expect(backButton(host)).toBeUndefined();
  });

  it("縮小之後按時段按鈕、套用自訂、按「看全部」，「回到…」消失，原本勾的也不再記著", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    await click(stop(host, "major"));
    await preset(host, "全部");
    expect(backButton(host)).toBeUndefined();
    expect(viewState.beforeZoom).toBeNull();
    // 這時勾著重大；再點一格，回到的是勾著重大
    await click(stop(host, "major"));
    await click(backButton(host));
    expect(menu(host, "等級")).toBe("等級重大");

    await click(stop(host, "major"));
    await custom(host, "今天");
    expect(backButton(host)).toBeUndefined();
    expect(viewState.beforeZoom).toBeNull();

    // 縮到 12/15 之後改勾重要（12/8 那一則），清單是空的，出現「看全部」
    await preset(host, "全部");
    await click(stop(host, "major"));
    await pickOption(host, "等級", "重要");
    await pickOption(host, "等級", "重大");
    await click(byText(host, "button", "全部時間有"));
    expect(backButton(host)).toBeUndefined();
    expect(viewState.beforeZoom).toBeNull();
  });

  it("看規格再返回仍有「回到…」，按了回得去", async () => {
    stubApi(ITEMS);
    const { host, root } = await mount(<UpdateLog />);
    await click(stop(host, "major"));
    await act(async () => {
      root.unmount();
    });
    host.remove();
    const again = await mountHost(<UpdateLog />);
    expect(backButton(again)!.textContent).toBe("回到全部時間");
    await click(backButton(again));
    expect(pressed(again)).toEqual(["全部"]);
    expect(menu(again, "等級")).toBe("等級");
  });

  it("離開更新日誌，記著的等級一起清掉", async () => {
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog />);
    await click(stop(host, "major"));
    expect(viewState.beforeZoom).toEqual([]);
    await act(async () => {
      window.history.replaceState(null, "", "#/home");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(viewState.beforeZoom).toBeNull();
  });

  it("手機版點了直接縮小範圍", async () => {
    window.history.replaceState(null, "", "#/m/specs");
    stubApi(ITEMS);
    const host = await mountHost(<UpdateLog mobile />);
    await click(stop(host, "major"));
    expect(listed(host)).toEqual(["4"]);
    await click(backButton(host));
    expect(listed(host)).toContain("2");
  });
});

describe("等級圖的樣式宣告", () => {
  const css = (): string => readFileSync(resolve("src/web/updatelog/LevelChart.module.css"), "utf8");

  it("模組樣式檔不寫色碼，格子的底色與字色交給 sev 類別", () => {
    expect(css()).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla)\(|\b(white|black)\b(?!-)/);
    expect(css()).not.toMatch(/--sev-|(^|[\s;{])background(-color)?\s*:/);
  });

  it("手機版格子高 44px、名字欄 52px、總數在名字下面", () => {
    expect(css()).toMatch(/\[data-mobile\][^{]*\.cell[^{]*\{[^}]*height:\s*44px/);
    expect(css()).toMatch(/\[data-mobile\]\s+\.grid\s*\{[^}]*grid-template-columns:\s*52px/);
    expect(css()).toMatch(/\[data-mobile\][^{]*small\s*\{[^}]*display:\s*block/);
  });

  it("手機版的「回到…」高 44px", () => {
    expect(css()).toMatch(/\[data-mobile\]\s+\.head\s+\.back\s*\{[^}]*height:\s*44px/);
  });
});
