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
import { resetViewState } from "./viewState.ts";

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

  it("有則數的格寫數字、帶日期與等級的 aria-label、掛現有的 sev 類別；空格沒有字、不能停；收起的小事也算", async () => {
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
    }
    expect(chart(host)!.querySelector("button, a, [tabindex]")).toBeNull();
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
});
