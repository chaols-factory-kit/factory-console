// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature } from "../../shared/model.ts";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { UpdateLog } from "./UpdateLog.tsx";
import { UpdateLogDetail } from "./UpdateLogDetail.tsx";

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
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const at = (d: number, h: number): string => new Date(2026, 11, d, h).toISOString();

function item(issue: number, over: Partial<UpdateLogItem> = {}): UpdateLogItem {
  return { issue, title: `標題${issue}`, summary: `說明${issue}`, kind: "feature", shipped_at: at(15, 12), spec: null, minor: false, missing: false, evidence: [], ...over };
}

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

function stubApi(items: UpdateLogItem[] | Response, extra: (url: string) => Response | undefined = () => undefined) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const e = extra(url);
    if (e) return e;
    if (url === "/api/update-log") return items instanceof Response ? items : json({ items });
    return new Response("找不到", { status: 404 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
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

const filterBtn = (host: HTMLElement, label: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll<HTMLButtonElement>(".ul-filter")].find((b) => b.textContent === label);
const days = (host: HTMLElement): string[] => [...host.querySelectorAll("section.ul-day h2")].map((h) => h.textContent ?? "");
const entries = (host: HTMLElement): string[] => [...host.querySelectorAll(".ul-entry")].map((e) => e.getAttribute("data-issue") ?? "");

describe("更新日誌清單", () => {
  it("本機時區分日，跨午夜的兩則在不同天，新的在上", async () => {
    stubApi([item(2, { shipped_at: new Date(2026, 11, 16, 0, 30).toISOString() }), item(1, { shipped_at: new Date(2026, 11, 15, 23, 30).toISOString() })]);
    const host = await mount(<UpdateLog />);
    expect(days(host)).toEqual(["12 月 16 日（三）", "12 月 15 日（二）"]);
    expect(host.querySelector('[data-issue="2"] a')!.getAttribute("href")).toBe("#/update-log/2");
  });

  it("四個篩選預設是全部；一則顯示標題、說明、類型、編號", async () => {
    stubApi([item(7, { kind: "bug" })]);
    const host = await mount(<UpdateLog />);
    expect([...host.querySelectorAll(".ul-filter")].map((b) => b.textContent)).toEqual(["全部", "功能", "修錯", "文案"]);
    expect(filterBtn(host, "全部")!.getAttribute("aria-pressed")).toBe("true");
    const e = host.querySelector(".ul-entry")!;
    expect(e.textContent).toContain("標題7");
    expect(e.textContent).toContain("說明7");
    expect(e.textContent).toContain("修錯");
    expect(e.textContent).toContain("#7");
  });

  it("類型篩選：只剩那一類；沒有符合寫「沒有符合的更新」", async () => {
    stubApi([item(1, { kind: "feature" }), item(2, { kind: "bug" })]);
    const host = await mount(<UpdateLog />);
    await click(filterBtn(host, "修錯"));
    expect(entries(host)).toEqual(["2"]);
    await click(filterBtn(host, "文案"));
    expect(host.textContent).toContain("沒有符合的更新");
    expect(window.location.hash).toBe("#/update-log?kind=copy");
  });

  it("搜尋比對標題、說明與編號", async () => {
    stubApi([item(10, { title: "橫幅" }), item(11, { summary: "含橫幅二字" }), item(12, { title: "別的" })]);
    const host = await mount(<UpdateLog />);
    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    await typeInto(input, "橫幅");
    expect(entries(host)).toEqual(["10", "11"]);
    await typeInto(input, "#12");
    expect(entries(host)).toEqual(["12"]);
    await typeInto(input, "12");
    expect(entries(host)).toEqual(["12"]);
  });

  it("一天超過 8 則：先 8 則，「再看 N 則」展開", async () => {
    stubApi(Array.from({ length: 11 }, (_, i) => item(100 + i)));
    const host = await mount(<UpdateLog />);
    expect(entries(host)).toHaveLength(8);
    const more = host.querySelector<HTMLButtonElement>(".ul-more")!;
    expect(more.textContent).toBe("再看 3 則");
    await click(more);
    expect(entries(host)).toHaveLength(11);
    expect(host.querySelector(".ul-more")).toBeNull();
  });

  it("小事收合；點開才看到；一般的則的那天標題是「另外修了 N 件小事」", async () => {
    stubApi([item(1), item(2, { minor: true, summary: "" }), item(3, { minor: true, summary: "" })]);
    const host = await mount(<UpdateLog />);
    const toggle = host.querySelector<HTMLButtonElement>(".ul-minor-toggle")!;
    expect(toggle.textContent).toBe("另外修了 2 件小事");
    expect(host.querySelector<HTMLElement>(".ul-minor-list")!.hidden).toBe(true);
    await click(toggle);
    expect(host.querySelector<HTMLElement>(".ul-minor-list")!.hidden).toBe(false);
    expect(host.querySelectorAll(".ul-minor-row")).toHaveLength(2);
  });

  it("只有小事的一天：標題是「修了 N 件小事」", async () => {
    stubApi([item(2, { minor: true }), item(3, { minor: true })]);
    const host = await mount(<UpdateLog />);
    expect(host.querySelector(".ul-minor-toggle")!.textContent).toBe("修了 2 件小事");
    expect(host.querySelector(".ul-list")).toBeNull();
  });

  it("有字時：有符合的那天小事自動展開、N 是符合件數；沒符合的那天不顯示", async () => {
    stubApi([
      item(1, { shipped_at: at(16, 9), minor: true, title: "改字甲" }),
      item(2, { shipped_at: at(16, 8), minor: true, title: "改字乙" }),
      item(3, { shipped_at: at(16, 7), minor: true, title: "別的" }),
      item(4, { shipped_at: at(15, 9), title: "無關" }),
    ]);
    const host = await mount(<UpdateLog />);
    await typeInto(host.querySelector<HTMLInputElement>('input[type="search"]')!, "改字");
    expect(days(host)).toEqual(["12 月 16 日（三）"]);
    expect(host.querySelector(".ul-minor-toggle")!.textContent).toBe("修了 2 件小事");
    expect(host.querySelector<HTMLElement>(".ul-minor-list")!.hidden).toBe(false);
  });

  it("漏寫的則仍列出，標題是原本的標題", async () => {
    stubApi([item(9, { title: "原本的標題", summary: "", missing: true })]);
    const host = await mount(<UpdateLog />);
    expect(host.querySelector('[data-missing="true"]')!.textContent).toContain("原本的標題");
  });

  it("空的寫「還沒有更新」", async () => {
    stubApi([]);
    expect((await mount(<UpdateLog />)).textContent).toContain("還沒有更新");
  });

  it("讀取失敗用 role=alert 帶原因，不畫部分資料", async () => {
    stubApi(new Response("讀取失敗：GitHub 回 500", { status: 502 }));
    const host = await mount(<UpdateLog />);
    const a = host.querySelector('[role="alert"]')!;
    expect(a.textContent).toContain("502");
    expect(a.textContent).toContain("GitHub 回 500");
    expect(host.querySelector(".ul-entry")).toBeNull();
  });

  it("只叫一次 /api/update-log，之後不再讀", async () => {
    const f = stubApi([item(1)]);
    await mount(<UpdateLog />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(f.mock.calls.filter((c) => String(c[0]) === "/api/update-log")).toHaveLength(1);
  });
});

const feature = (files: SpecFeature["files"]): SpecFeature => ({ name: "alpha", issue: 5, spec_json: { content: "{}", sha: "x" }, files });
const doc = (content: string): { content: string; sha: string } => ({ content, sha: "s" });

describe("更新日誌內頁", () => {
  const withSpec = item(5, { spec: "alpha", title: "有規格", summary: "一句話" });

  it("有規格：標題、說明、類型、上線日、編號；三個分頁預設需求；沒有核准與編輯", async () => {
    stubApi([withSpec], (u) =>
      u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc("需求內文"), "design.md": doc("設計內文"), "tasks.md": doc("拆單內文") })) : undefined,
    );
    const host = await mount(<UpdateLogDetail number={5} raw="5" />);
    expect(host.querySelector("h1")!.textContent).toBe("有規格");
    expect(host.textContent).toContain("一句話");
    expect(host.textContent).toContain("12 月 15 日（二）上線");
    expect(host.textContent).toContain("任務 #5");
    const tabs = [...host.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(["需求", "設計", "拆單"]);
    expect(host.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe("需求");
    expect(host.querySelector('[data-doc="requirements.md"]')!.textContent).toContain("需求內文");
    await click(tabs[2]);
    expect(host.querySelector('[data-doc="tasks.md"]')!.textContent).toContain("拆單內文");
    expect(host.textContent).not.toContain("核准");
    expect(host.querySelector("textarea")).toBeNull();
    expect(host.textContent).not.toContain("編輯");
  });

  it("某一份文件讀不到：該分頁寫讀不到，不是空的", async () => {
    stubApi([withSpec], (u) => (u === "/api/specs/alpha" ? json(feature({ "requirements.md": doc("需求內文") })) : undefined));
    const host = await mount(<UpdateLogDetail number={5} raw="5" />);
    await click([...host.querySelectorAll('[role="tab"]')][1]);
    expect(host.querySelector('[role="tabpanel"] [role="alert"]')!.textContent).toContain("讀不到");
  });

  it("規格整份讀不到：寫原因", async () => {
    stubApi([withSpec], (u) => (u === "/api/specs/alpha" ? new Response("x", { status: 500 }) : undefined));
    const host = await mount(<UpdateLogDetail number={5} raw="5" />);
    expect(host.querySelector('[role="tabpanel"] [role="alert"]')!.textContent).toContain("HTTP 500");
  });

  it("沒規格：沒有「當時的規格」，有任務連結", async () => {
    stubApi([item(6, { spec: null })]);
    const host = await mount(<UpdateLogDetail number={6} raw="6" />);
    expect(host.textContent).not.toContain("當時的規格");
    expect(host.querySelector('a[href="#/task/6"]')).not.toBeNull();
  });

  it("返回鈕寫「更新日誌」，網址的篩選與搜尋還在", async () => {
    stubApi([item(6)]);
    window.history.replaceState(null, "", "#/update-log/6?kind=bug&q=%E5%AD%97");
    const host = await mount(<UpdateLogDetail number={6} raw="6" />);
    const back = host.querySelector<HTMLAnchorElement>(".ul-back")!;
    expect(back.textContent).toContain("更新日誌");
    expect(back.getAttribute("href")).toBe("#/update-log?kind=bug&q=%E5%AD%97");
  });

  it("從帶篩選的清單點進內頁：連結帶著同一組查詢參數", async () => {
    stubApi([item(1, { kind: "bug" })]);
    const host = await mount(<UpdateLog />);
    await click(filterBtn(host, "修錯"));
    await typeInto(host.querySelector<HTMLInputElement>('input[type="search"]')!, "標");
    expect(host.querySelector('[data-issue="1"] a')!.getAttribute("href")).toBe("#/update-log/1?kind=bug&q=%E6%A8%99");
  });

  it("找不到那一則寫找不到；任務編號壞的也是", async () => {
    stubApi([item(1)]);
    const host = await mount(<UpdateLogDetail number={null} raw="abc" />);
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("找不到 #abc");
  });
});
