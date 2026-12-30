// @vitest-environment jsdom
// 外迴圈紀錄頁。specs/outer-loop-log 子任務 2；路徑與入口照 specs/outer-loop-page 子任務 7.2。
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEntry } from "../../shared/factory-log.ts";
import type { Console, LoadEvent, Task } from "../../shared/model.ts";
import type { OuterStatus } from "../../shared/outer-loop.ts";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { App } from "../App.tsx";
import { OuterStatusContext } from "../outer/OuterStatusContext.tsx";
import { Providers } from "../Providers.tsx";
import { useIsReady, ReadyRegistry } from "../ready/ReadyRegistry.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { UpdateLog } from "../updatelog/UpdateLog.tsx";
import { resetViewState } from "../updatelog/viewState.ts";
import { FactoryLogPage } from "./FactoryLogPage.tsx";

let width = 1280;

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
  Object.defineProperty(window, "innerWidth", { configurable: true, get: () => width });
  window.history.replaceState(null, "", "/");
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  resetViewState();
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const change = (n: number, over: Partial<Extract<LedgerEntry, { kind: "change" }>> = {}): LedgerEntry => ({
  kind: "change",
  id: `change-${n}`,
  date: "2026-12-28",
  title: `改動${n}`,
  stations: `站${n}`,
  why: `原因${n}`,
  what: `內容${n}`,
  quote: `「原話${n}」`,
  files: `docs/file-${n}.md`,
  links: [{ text: `PR #${n}`, href: `https://github.com/o/r/issues/${n}` }],
  ...over,
});
const upgrade: LedgerEntry = { kind: "upgrade", id: "upgrade-#1", date: "2026-12-27", stations: "規格站、派工", items: ["第一項", null], count: 2 };

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

function stubLog(res: () => Response | Promise<Response>): string[] {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: unknown) => {
    const url = String(input);
    calls.push(url);
    return url.startsWith("/api/factory-log") ? res() : new Response("找不到", { status: 404 });
  });
  return calls;
}
const stubEntries = (entries: LedgerEntry[]): string[] => stubLog(() => json({ ok: true, entries }));

function ReadyMark(): ReactNode {
  return <span data-testid="ready">{useIsReady() ? "ready" : "waiting"}</span>;
}

async function mount(node: ReactNode): Promise<HTMLElement> {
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

const rows = (host: ParentNode): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")];
const rowOf = (host: ParentNode, title: string): HTMLButtonElement | undefined => rows(host).find((r) => r.querySelector("b")?.textContent === title);
const buttonOf = (host: ParentNode, text: string): HTMLButtonElement | undefined => [...host.querySelectorAll("button")].find((b) => b.textContent === text);
const texts = (host: ParentNode, sel: string): string[] => [...host.querySelectorAll(sel)].map((e) => e.textContent ?? "");

describe("外迴圈紀錄頁：清單", () => {
  it("有標題、說明、依日期分組；收起時只有白話標題與影響哪一站", async () => {
    stubEntries([change(3), change(2), upgrade]);
    const host = await mount(<FactoryLogPage />);
    expect(host.querySelector("h1")?.textContent).toBe("外迴圈紀錄");
    expect(host.textContent).toContain("工人的做法、規則、派工的改動。產品的改動在「更新日誌」。");
    expect(texts(host, "h2")).toEqual(["12-28", "12-27"]);
    expect(texts(host, "button[aria-expanded] b")).toEqual(["改動3", "改動2", "腳手架更新 2 項"]);
    expect(rowOf(host, "改動3")?.textContent).toBe("›改動3站3");
    expect(host.textContent).not.toContain("原因3");
    expect(host.querySelector("dl")).toBeNull();
    // 清單在同一個框裡。
    expect(host.querySelectorAll("section")).toHaveLength(1);
  });

  it("一次只開一列，再按一次收起", async () => {
    stubEntries([change(2), change(1)]);
    const host = await mount(<FactoryLogPage />);
    await click(rowOf(host, "改動2"));
    expect(rowOf(host, "改動2")?.getAttribute("aria-expanded")).toBe("true");
    expect(host.textContent).toContain("原因2");
    await click(rowOf(host, "改動1"));
    expect(rows(host).map((r) => r.getAttribute("aria-expanded"))).toEqual(["false", "true"]);
    expect(host.textContent).not.toContain("原因2");
    await click(rowOf(host, "改動1"));
    expect(host.querySelector("dl")).toBeNull();
    expect(rows(host).map((r) => r.getAttribute("aria-expanded"))).toEqual(["false", "false"]);
  });

  it("展開的欄位照順序；來源連結開新分頁", async () => {
    stubEntries([change(1, { links: [{ text: "PR #1", href: "https://github.com/o/r/issues/1" }, { text: "一則對話", href: null }] })]);
    const host = await mount(<FactoryLogPage />);
    await click(rowOf(host, "改動1"));
    expect(texts(host, "dt")).toEqual(["為什麼改", "改了什麼", "你怎麼說", "改哪個檔案", "來源"]);
    expect(texts(host, "dd").slice(0, 4)).toEqual(["原因1", "內容1", "「原話1」", "docs/file-1.md"]);
    const links = [...host.querySelectorAll("dd a")];
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("href")).toBe("https://github.com/o/r/issues/1");
    expect(links[0]!.getAttribute("target")).toBe("_blank");
    expect(links[0]!.getAttribute("rel")).toBe("noreferrer");
    expect(links[0]!.textContent).toBe("PR #1 ›");
    expect(texts(host, "dd")[4]).toContain("一則對話");
  });

  it("沒記的格子寫「當時沒有記」；沒有來源不畫那一行", async () => {
    stubEntries([change(1, { stations: null, why: null, what: null, quote: null, files: null, links: [] })]);
    const host = await mount(<FactoryLogPage />);
    expect(rowOf(host, "改動1")?.querySelector("small")?.textContent).toBe("當時沒有記");
    await click(rowOf(host, "改動1"));
    expect(texts(host, "dt")).toEqual(["為什麼改", "改了什麼", "你怎麼說", "改哪個檔案"]);
    expect(texts(host, "dd")).toEqual(["當時沒有記", "當時沒有記", "當時沒有記", "當時沒有記"]);
  });

  it("升級展開只有條列", async () => {
    stubEntries([upgrade]);
    const host = await mount(<FactoryLogPage />);
    await click(rowOf(host, "腳手架更新 2 項"));
    expect(texts(host, "li")).toEqual(["第一項", "當時沒有記"]);
    expect(host.querySelector("dl")).toBeNull();
    // 清單那一框裡沒有連結。框外那一行是升級的入口。
    expect(host.querySelector("section a")).toBeNull();
  });

  it("升級的標題用帳本寫的項數；超過 5 項時最後一列寫另有幾項", async () => {
    stubEntries([{ ...upgrade, items: ["甲", "乙", "丙", "丁", "戊"], count: 8 }]);
    const host = await mount(<FactoryLogPage />);
    await click(rowOf(host, "腳手架更新 8 項"));
    expect(texts(host, "li")).toEqual(["甲", "乙", "丙", "丁", "戊", "另有 3 項，帳本沒有記"]);
  });

  it.each([
    // 整格裡本來就可能每一項都在，不能說帳本沒有記。
    ["整格當一項、超過 5 項", ["7 項：甲、乙"], 7, ["7 項：甲、乙"]],
    ["整格當一項、不超過 5 項", ["3 項：甲、乙"], 3, ["3 項：甲、乙"]],
    ["十欄的升級列 7 項全部列出", ["1", "2", "3", "4", "5", "6", "7"], 7, ["1", "2", "3", "4", "5", "6", "7"]],
  ])("%s", async (_name, items, count, want) => {
    stubEntries([{ ...upgrade, items, count }]);
    const host = await mount(<FactoryLogPage />);
    await click(rowOf(host, `腳手架更新 ${count} 項`));
    expect(texts(host, "li")).toEqual(want);
  });

  it("超過 20 列先畫 20 列，「看更早的」每按一次多 20 列；升級與壞列各算一列", async () => {
    const many = [upgrade, { kind: "raw", id: "raw-1", date: "2026-12-27", text: "| 壞掉的一列 |" } as LedgerEntry, ...Array.from({ length: 43 }, (_, i) => change(i + 1))];
    const calls = stubEntries(many);
    const host = await mount(<FactoryLogPage />);
    const drawn = (): number => host.querySelectorAll("[data-entry]").length;
    expect(drawn()).toBe(20);
    await click(buttonOf(host, "看更早的"));
    expect(drawn()).toBe(40);
    await click(rowOf(host, "改動1"));
    await click(buttonOf(host, "看更早的"));
    expect(drawn()).toBe(45);
    expect(buttonOf(host, "看更早的")).toBeUndefined();
    // /api/scaffold-diff 是標題下升級入口打開時的那一次。
    expect(calls, "展開與「看更早的」不再打 server").toEqual(["/api/scaffold-diff", "/api/factory-log"]);
  });

  it("剛好 20 列沒有「看更早的」", async () => {
    stubEntries(Array.from({ length: 20 }, (_, i) => change(i + 1)));
    const host = await mount(<FactoryLogPage />);
    expect(host.querySelectorAll("[data-entry]")).toHaveLength(20);
    expect(buttonOf(host, "看更早的")).toBeUndefined();
  });

  it("壞列照原文畫在原位置；帶網頁標籤的字照字面畫", async () => {
    stubEntries([
      change(2, { title: "像 <em>網頁標籤</em> 的字" }),
      { kind: "raw", id: "raw-9", date: "2026-12-28", text: "| 2026-12-3 | <script>alert(1)</script> | **粗** |" },
      { kind: "raw", id: "raw-10", date: null, text: "沒有鄰居的壞列 |" },
      change(1),
    ]);
    const host = await mount(<FactoryLogPage />);
    expect(texts(host, "[data-entry]")).toEqual(["›像 <em>網頁標籤</em> 的字站2", "| 2026-12-3 | <script>alert(1)</script> | **粗** |", "沒有鄰居的壞列 |", "›改動1站1"]);
    expect(host.querySelector("script, em, img, strong")).toBeNull();
  });

  it("一列都沒有寫「還沒有紀錄」", async () => {
    stubEntries([]);
    const host = await mount(<FactoryLogPage />);
    expect(host.textContent).toContain("還沒有紀錄");
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector("section")).toBeNull();
  });

  it.each([
    ["帳本讀不到", () => json({ ok: false, reason: "找不到 docs/factory-log.md" }), "讀不到帳本：找不到 docs/factory-log.md"],
    ["路由回錯誤", () => new Response("壞了", { status: 500 }), "讀不到帳本：HTTP 500"],
    ["回應讀不懂", () => json({ hello: 1 }), "讀不到帳本：回應讀不懂"],
    ["連不上", () => Promise.reject(new Error("斷線")), "讀不到帳本：斷線"],
  ])("%s：寫出讀不到與原因，不寫「還沒有紀錄」", async (_name, res, want) => {
    stubLog(res);
    const host = await mount(<FactoryLogPage />);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(want);
    expect(host.textContent).not.toContain("還沒有紀錄");
  });

  it.each([
    ["?seed-factory-log=empty", "/api/factory-log?seed-factory-log=empty"],
    ["?seed-factory-log=missing", "/api/factory-log?seed-factory-log=missing"],
    ["?seed-factory-log=../x", "/api/factory-log"],
  ])("頁面網址 %s 帶給路由", async (search, want) => {
    window.history.replaceState(null, "", `/${search}#/outer-loop-log`);
    const calls = stubEntries([]);
    await mount(<FactoryLogPage />);
    expect(calls).toEqual(["/api/scaffold-diff", want]);
  });

  it("讀完才登記 ready", async () => {
    let done: (r: Response) => void = () => {};
    stubLog(() => new Promise<Response>((r) => (done = r)));
    const host = await mount(
      <ReadyRegistry routeKey="x">
        <FactoryLogPage />
        <ReadyMark />
      </ReadyRegistry>,
    );
    const mark = (): string | undefined => host.querySelector('[data-testid="ready"]')?.textContent ?? undefined;
    expect(mark()).toBe("waiting");
    await act(async () => done(json({ ok: true, entries: [] })));
    expect(mark()).toBe("ready");
  });
});

// specs/outer-loop-filters 子任務 4。畫面照 docs/design/outer-filters。
const searchBox = (host: ParentNode): HTMLInputElement | null => host.querySelector<HTMLInputElement>('input[type="search"]');
const type = async (host: ParentNode, value: string): Promise<void> => {
  const el = searchBox(host);
  expect(el, "沒有搜尋框").toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const groupOf = (host: ParentNode, name: string): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${name}"] button`)];
const chipOf = (host: ParentNode, group: string, label: string): HTMLButtonElement | undefined => groupOf(host, group).find((b) => b.textContent?.startsWith(`${label} `));
const titles = (host: ParentNode): string[] => texts(host, "button[aria-expanded] b");
const drawn = (host: ParentNode): number => host.querySelectorAll("[data-entry]").length;
const status = (host: ParentNode): string | undefined => host.querySelector('[role="status"]')?.textContent ?? undefined;
const many = (n: number, over: Partial<Extract<LedgerEntry, { kind: "change" }>> = {}): LedgerEntry[] =>
  Array.from({ length: n }, (_, i) => change(n - i, { stations: "實作", ...over }));

describe("外迴圈紀錄頁：搜尋與篩選", () => {
  it("8 列以下不畫篩選與搜尋", async () => {
    stubEntries(many(8));
    const host = await mount(<FactoryLogPage />);
    expect(searchBox(host)).toBeNull();
    expect(host.querySelector('[role="group"]')).toBeNull();
    expect(buttonOf(host, "篩選")).toBeUndefined();
    expect(drawn(host)).toBe(8);
  });

  it("超過 8 列：搜尋、影響哪一站、種類依序排在升級入口下面、清單的框上面", async () => {
    stubEntries([...many(8), upgrade]);
    const host = await mount(<FactoryLogPage />);
    expect(searchBox(host)?.placeholder).toBe("找標題或內容");
    expect(searchBox(host)?.getAttribute("aria-label")).toBe("搜尋外迴圈紀錄");
    expect([...host.querySelectorAll('[role="group"]')].map((g) => g.getAttribute("aria-label"))).toEqual(["影響哪一站", "種類"]);
    const section = host.querySelector("section")!;
    expect(section.querySelector("input")).toBeNull();
    expect(searchBox(host)!.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.querySelector("h1 + p")!.compareDocumentPosition(searchBox(host)!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 沒有篩選也沒有搜尋時不寫「符合」。
    expect(status(host)).toBeUndefined();
  });

  it("站照固定順序、只列紀錄裡有的；七站、全部、驗證站與認不得的照規則算", async () => {
    const special = [
      change(1, { stations: "對話、CI" }),
      change(2, { stations: "驗證站" }),
      change(3, { stations: "全部" }),
      change(4, { stations: "七站" }),
      change(5, { stations: null }),
    ];
    stubEntries([...special, ...many(4).map((e) => ({ ...e, id: `x-${e.id}` }))]);
    const host = await mount(<FactoryLogPage />);
    expect(groupOf(host, "影響哪一站").map((b) => b.textContent)).toEqual([
      "全部 9",
      "分辨 2",
      "規格 2",
      "實作 6",
      "審查 2",
      "驗證 3",
      "上線 2",
      "監控 2",
      "派工 1",
      "其他 1",
    ]);
    await click(chipOf(host, "影響哪一站", "驗證"));
    expect(titles(host)).toEqual(["改動2", "改動3", "改動4"]);
  });

  it("種類是「工廠自己改的」與「腳手架更新」；壞列只在「全部」裡", async () => {
    stubEntries([...many(8), upgrade, { kind: "raw", id: "raw-1", date: "2026-12-27", text: "| 壞掉的一列 |" }]);
    const host = await mount(<FactoryLogPage />);
    expect(groupOf(host, "種類").map((b) => b.textContent)).toEqual(["全部 10", "工廠自己改的 8", "腳手架更新 1"]);
    await click(chipOf(host, "種類", "腳手架更新"));
    expect(titles(host)).toEqual(["腳手架更新 2 項"]);
    expect(drawn(host)).toBe(1);
  });

  it("找整份紀錄，不只已經顯示的 20 條；不分英文大小寫；打字不多發請求", async () => {
    const calls = stubEntries([...many(30), change(99, { title: "很舊的 Cache 改動" })]);
    const host = await mount(<FactoryLogPage />);
    expect(drawn(host)).toBe(20);
    await type(host, "cACHE");
    expect(titles(host)).toEqual(["很舊的 Cache 改動"]);
    expect(texts(host, "mark")).toEqual(["Cache"]);
    // 標題裡有的，只標標題，不帶出內容。
    expect(host.querySelector("[data-hit]")).toBeNull();
    expect(status(host)).toBe("符合 1 個，共 31 個清除篩選");
    // 那一行在清單的框裡最上面。
    expect(host.querySelector("section")!.firstElementChild?.getAttribute("role")).toBe("status");
    expect(calls).toEqual(["/api/scaffold-diff", "/api/factory-log"]);
  });

  it("只有內容符合時，站名下面帶出那一句並標色；前後切掉的加「…」", async () => {
    const long = `${"前".repeat(20)}關鍵字${"後".repeat(60)}關鍵字`;
    stubEntries([change(99, { why: "沒有", what: long, quote: "另一個關鍵字" }), ...many(8)]);
    const host = await mount(<FactoryLogPage />);
    await type(host, " 關鍵字 ");
    const hit = host.querySelector("[data-hit]")!;
    expect(hit.textContent).toBe(`…${"前".repeat(16)}關鍵字${"後".repeat(47)}…`);
    expect(texts(host, "mark")).toEqual(["關鍵字"]);
    expect(hit.previousElementSibling?.tagName).toBe("SMALL");
    expect(host.querySelector("b mark")).toBeNull();
  });

  it.each([
    ["為什麼改", { why: "針在這裡" }],
    ["改了什麼", { what: "針在這裡" }],
    ["你怎麼說", { quote: "針在這裡" }],
    ["改哪個檔案", { files: "針在這裡" }],
    ["來源", { links: [{ text: "針在這裡", href: null }] }],
  ])("「%s」的字算內容", async (_name, over) => {
    stubEntries([change(99, over), ...many(8)]);
    const host = await mount(<FactoryLogPage />);
    await type(host, "針在");
    expect(titles(host)).toEqual(["改動99"]);
    expect(host.querySelector("[data-hit]")?.textContent).toBe("針在這裡");
  });

  it("升級的條列與壞列的原文找得到、有標色", async () => {
    stubEntries([...many(8), { ...upgrade, items: ["帶進針線", null] }, { kind: "raw", id: "raw-1", date: null, text: "| 針腳 |" }]);
    const host = await mount(<FactoryLogPage />);
    await type(host, "針");
    expect(drawn(host)).toBe(2);
    expect(host.querySelector("[data-hit]")?.textContent).toBe("帶進針線");
    expect(texts(host, "mark")).toEqual(["針", "針"]);
    expect(host.querySelector('[data-entry="raw"] mark')).not.toBeNull();
  });

  it("欄名、「當時沒有記」、「另有 N 項，帳本沒有記」與站名不算內容", async () => {
    stubEntries([
      ...many(8, { why: null }),
      { ...upgrade, items: ["甲", "乙", "丙", "丁", null], count: 8 },
    ]);
    const host = await mount(<FactoryLogPage />);
    for (const word of ["當時沒有記", "帳本沒有記", "為什麼改", "規格站"]) {
      await type(host, word);
      expect(status(host), word).toBe("沒有符合的清除篩選");
      expect(drawn(host), word).toBe(0);
    }
  });

  it("沒有符合的：按「清除篩選」清掉搜尋與篩選，回到全部", async () => {
    stubEntries([...many(8), upgrade]);
    const host = await mount(<FactoryLogPage />);
    await click(chipOf(host, "種類", "工廠自己改的"));
    await type(host, "找不到的字");
    expect(status(host)).toBe("沒有符合的清除篩選");
    await click(buttonOf(host, "清除篩選"));
    expect(searchBox(host)?.value).toBe("");
    expect(chipOf(host, "種類", "全部")?.getAttribute("aria-pressed")).toBe("true");
    expect(drawn(host)).toBe(9);
    expect(status(host)).toBeUndefined();
  });

  it("改篩選或搜尋：從最近 20 條重新顯示，打開的列收起；篩過點開的是那一列自己的內容", async () => {
    stubEntries([upgrade, ...many(45)]);
    const host = await mount(<FactoryLogPage />);
    await click(buttonOf(host, "看更早的"));
    await click(rowOf(host, "改動45"));
    expect(drawn(host)).toBe(40);
    await click(chipOf(host, "種類", "工廠自己改的"));
    expect(drawn(host)).toBe(20);
    expect(host.querySelector("dl")).toBeNull();
    expect(buttonOf(host, "看更早的")).toBeDefined();

    await click(buttonOf(host, "看更早的"));
    await click(rowOf(host, "改動45"));
    await type(host, "改動1");
    expect(host.querySelector("dl")).toBeNull();
    await click(rowOf(host, "改動12"));
    expect(texts(host, "dd")[0]).toBe("原因12");

    await type(host, "");
    expect(drawn(host)).toBe(20);
    expect(host.querySelector("dl")).toBeNull();
  });

  it("手機一樣有搜尋與「篩選」", async () => {
    stubEntries(many(9));
    const host = await mount(<FactoryLogPage mobile />);
    expect(searchBox(host)).not.toBeNull();
    await click(chipOf(host, "影響哪一站", "實作"));
    expect(buttonOf(host, "篩選 1")?.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("外迴圈紀錄頁：樣式", () => {
  const css = (): string => readFileSync("src/web/factorylog/FactoryLogPage.module.css", "utf8");

  it("標色用主題的黃色，深色也跟著主題；帶出的那一句自己一行", () => {
    expect(css()).toMatch(/^\.card mark\s*\{[^}]*background:\s*var\(--mantine-color-yellow-light\);[^}]*color:\s*var\(--mantine-color-yellow-light-color\)/m);
    expect(css()).toMatch(/^\.hit\s*\{[^}]*display:\s*block/m);
  });

  it("寬 700 以下欄位名與內容上下排；長字換行", () => {
    expect(css()).toMatch(/@media\s*\(max-width:\s*700px\)\s*\{[\s\S]*\.detail\s*\{[^}]*grid-template-columns:\s*(1fr|minmax\(0,\s*1fr\))/);
    expect(css()).toMatch(/overflow-wrap:\s*anywhere/);
  });

  // 手機外殼給按鈕 44px。這一顆在電腦照原稿是 28px，手機要蓋回 44px。
  it("「看更早的」電腦 28px，手機外殼裡至少 44px", () => {
    expect(css()).toMatch(/^\.card \.more\s*\{[^}]*min-height:\s*28px/m);
    expect(css()).toMatch(/^:global\(\.m-shell\) \.card \.more\s*\{\s*min-height:\s*44px;\s*\}/m);
  });

  it("顏色只用主題變數，沒有寫死的色碼", () => {
    expect(css()).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css()).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
    expect(css()).not.toMatch(/:\s*(white|black|gray|grey|red|blue|green|purple)\b/);
  });
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks: [] as Task[] },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

async function mountApp(hash: string, entries: LedgerEntry[] = [change(1)]): Promise<{ host: HTMLElement; calls: string[] }> {
  window.history.replaceState(null, "", `/${hash}`);
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("?")[0]!;
    calls.push(path);
    if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
    if (path === "/api/factory-log") return json({ ok: true, entries });
    return new Response("沒有預備回應", { status: 404 });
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
    expect(host.querySelector("main h1")).not.toBeNull();
  });
  await act(async () => {});
  return { host, calls };
}

const crumbs = (host: ParentNode): [string, string | null][] =>
  [...host.querySelectorAll('nav[aria-label="麵包屑"] li')].map((li) => [li.textContent ?? "", li.querySelector("a")?.getAttribute("href") ?? null]);

describe("整個控制台裡的外迴圈紀錄頁", () => {
  it("電腦：沒有麵包屑、亮「外迴圈」、打開一次只打一次 /api/factory-log", async () => {
    const { host, calls } = await mountApp("#/outer-loop-log");
    expect(host.querySelector("main h1")?.textContent).toBe("外迴圈紀錄");
    expect(crumbs(host)).toEqual([]);
    expect(host.querySelector('nav[aria-label="主導覽"] [aria-current="page"]')?.textContent).toBe("外迴圈");
    expect(host.querySelector('main[data-ready="true"]')).not.toBeNull();
    await click(rowOf(host, "改動1"));
    expect(calls.filter((c) => c === "/api/factory-log")).toHaveLength(1);
  });

  it("手機：頁面自己畫麵包屑，分頁列亮「更多」", async () => {
    width = 390;
    const { host, calls } = await mountApp("#/m/outer-loop-log");
    expect(host.querySelector(".m-shell")).not.toBeNull();
    expect(crumbs(host)).toEqual([["產線", "#/m/line"], ["外迴圈紀錄", null]]);
    expect(host.querySelector('nav[aria-label="主要"] [aria-current="page"]')?.textContent).toBe("更多");
    expect(host.querySelector('main[data-ready="true"]')).not.toBeNull();
    expect(calls.filter((c) => c === "/api/factory-log")).toHaveLength(1);
  });
});

// specs/outer-loop-entry 子任務 3.2。原稿 docs/design/outer-loop-entry 的 log.png、never.png、unreadable.png。
describe("看最近一次外迴圈", () => {
  const TEXT = "看最近一次外迴圈 ›";
  const latest = (host: ParentNode): HTMLAnchorElement | undefined => [...host.querySelectorAll("a")].find((a) => a.textContent === TEXT);

  async function mountWith(status: OuterStatus | null, mobile = false): Promise<HTMLElement> {
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0];
      if (path === "/api/factory-log") return json({ ok: true, entries: [] });
      if (path === "/api/scaffold-diff") return json({ ok: false, reason: "派工還沒查過", checkedAt: null, card: null });
      return new Response("找不到", { status: 404 });
    });
    return mount(
      <OuterStatusContext.Provider value={{ status, take: () => () => {}, refresh: () => {} }}>
        <FactoryLogPage mobile={mobile} />
      </OuterStatusContext.Provider>,
    );
  }

  it.each([
    ["還沒讀到", null, false],
    ["讀不到", { ok: false }, true],
    ["跑過", { ok: true, ran: true, badge: null }, true],
    ["從來沒跑過", { ok: true, ran: false, badge: null }, false],
  ] as [string, OuterStatus | null, boolean][])("%s", async (_name, status, shown) => {
    const host = await mountWith(status);
    expect(latest(host) !== undefined).toBe(shown);
  });

  it.each([
    ["電腦", false, "#/outer-loop"],
    ["手機", true, "#/m/outer-loop"],
  ])("%s版連到外迴圈頁，排在說明下面、腳手架入口前面", async (_name, mobile, href) => {
    const host = await mountWith({ ok: true, ran: true, badge: null }, mobile);
    const link = latest(host)!;
    expect(link.getAttribute("href")).toBe(href);
    const after = (a: Node, b: Node): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const sub = [...host.querySelectorAll("p")].find((p) => p.textContent?.startsWith("工人的做法"))!;
    expect(after(sub, link)).toBe(true);
    expect(after(link, host.querySelector("a[data-scaffold-door]")!)).toBe(true);
  });

  it("手機可按的高度至少 44px", () => {
    const styles = readFileSync("src/web/factorylog/FactoryLogPage.module.css", "utf8");
    expect(styles).toMatch(/^:global\(\.m-shell\) \.doors \.latest\s*\{[^}]*min-height:\s*44px;/m);
  });
});

const item = (issue: number): UpdateLogItem => ({
  issue,
  title: `標題${issue}`,
  summary: `說明${issue}`,
  kind: "feature",
  tier: null,
  severity: null,
  shipped_at: "2026-12-15T12:00:00Z",
  spec: null,
  minor: false,
  missing: false,
  evidence: [],
});

function stubUpdateLog(res: () => Response | Promise<Response>): void {
  window.history.replaceState(null, "", "/#/update-log");
  vi.stubGlobal("fetch", async (input: unknown) => (String(input) === "/api/update-log" ? res() : new Response("找不到", { status: 404 })));
}

const door = (host: ParentNode): HTMLAnchorElement | undefined =>
  [...host.querySelectorAll("a")].find((a) => a.getAttribute("href")?.endsWith("/outer-loop-log"));

describe("更新日誌頁上方沒有入口", () => {
  const built = { items: [item(1), item(2)], built_at: "2026-12-16T00:00:00Z", refreshing: false, refresh_error: null };

  it.each([false, true])("清單上方沒有「外迴圈紀錄」（手機 %s），清單一則不多不少", async (mobile) => {
    stubUpdateLog(() => json(built));
    const host = await mount(<UpdateLog mobile={mobile} />);
    expect(door(host)).toBeUndefined();
    expect(host.textContent).not.toContain("外迴圈紀錄");
    expect(host.querySelectorAll(".ul-row")).toHaveLength(2);
  });

  it("讀取中與讀失敗也沒有", async () => {
    stubUpdateLog(() => new Promise<Response>(() => {}));
    expect(door(await mount(<UpdateLog />))).toBeUndefined();
    stubUpdateLog(() => new Response("壞了", { status: 500 }));
    const host = await mount(<UpdateLog />);
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(door(host)).toBeUndefined();
  });
});
