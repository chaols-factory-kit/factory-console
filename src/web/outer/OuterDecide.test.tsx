// @vitest-environment jsdom
// 「工廠外迴圈」頁的決定與選擇。specs/outer-loop-page 子任務 5。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildOuterView, type OuterStation, type OuterView } from "../../shared/outer-loop.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { OuterLoopPage } from "./OuterLoopPage.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const NOW = "2026-12-04T12:00:00Z";
const HEAD = "a9960de000000000000000000000000000009960";

// 畫面資料直接讀預覽的初始資料，跟伺服器同一個函式組。任務關了的照 task.json。
function seedView(kind: string, labels?: string[]): OuterView {
  const dir = join(import.meta.dirname, "..", "..", "..", "seed", "outer", kind);
  const read = (name: string): unknown => JSON.parse(readFileSync(join(dir, name), "utf8"));
  const states = readdirSync(dir)
    .filter((n) => /^\d+\.json$/.test(n))
    .map((n) => ({ issue: Number(n.slice(0, -5)), raw: read(n) }));
  const task = read("task.json") as { number: number; labels: string[]; created_at: string; state?: string };
  const built = buildOuterView({ open: task.state === "closed" ? [] : [{ ...task, labels: labels ?? task.labels }], states });
  if (!built.ok) throw new Error(built.reason);
  return built.view;
}

interface Stub {
  view: OuterView;
  posts: { path: string; body: unknown }[];
  // 送出的回應。換掉它就能造失敗與還沒回來。
  answer: () => Response | Promise<Response>;
}

const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 });

function stub(view: OuterView): Stub {
  const s: Stub = { view, posts: [], answer: () => json({ ok: true }) };
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const path = String(input).split("?")[0]!;
    if (init?.method === "POST") {
      s.posts.push({ path, body: JSON.parse(String(init.body)) });
      return s.answer();
    }
    if (path === "/api/outer-loop") return json({ ok: true, view: s.view });
    if (path === "/api/factory-log") return json({ ok: true, entries: [] });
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

async function open(view: OuterView): Promise<{ host: HTMLElement; s: Stub }> {
  const s = stub(view);
  return { host: await mount(<OuterLoopPage repo="o/r" now={NOW} />), s };
}

const title = (host: HTMLElement): string => host.querySelector("h1")?.textContent ?? "";
const cards = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-suggestion]")];
const card = (host: HTMLElement, k: number): HTMLElement => host.querySelector<HTMLElement>(`[data-suggestion="${k}"]`)!;
const choiceCards = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-choice]")];
const choiceCard = (host: HTMLElement, key: number | "all" | "rest" | "blocked"): HTMLElement => host.querySelector<HTMLElement>(`[data-choice="${key}"]`)!;
const buttons = (el: HTMLElement): HTMLButtonElement[] => [...el.querySelectorAll<HTMLButtonElement>("button")];
const names = (el: HTMLElement): string[] => buttons(el).map((b) => b.textContent ?? "");
const button = (el: HTMLElement, name: string): HTMLButtonElement => buttons(el).find((b) => b.textContent === name)!;
const click = (el: HTMLElement) => act(async () => el.click());
const station = (host: HTMLElement, name: OuterStation): HTMLButtonElement =>
  [...host.querySelectorAll<HTMLButtonElement>("[data-station]")].find((b) => b.dataset.station === name)!;
// 打勾是圖示，不是字：有圖示的那一格讀成「✓ …」。
const done = (el: HTMLElement): string[] => [...el.querySelectorAll("[data-decided] > *")].map((e) => `${e.querySelector("svg") ? "✓ " : ""}${e.textContent}`);
const alertOf = (el: HTMLElement): string | null => el.querySelector('[role="alert"]')?.textContent ?? null;
const terms = (el: HTMLElement): string[][] => [...el.querySelectorAll("dt")].map((dt) => [dt.textContent ?? "", dt.nextElementSibling?.textContent ?? ""]);
const compare = (el: HTMLElement): string[][] => {
  const cells = [...el.querySelector("[data-compare]")!.children].map((c) => c.textContent ?? "");
  return cells.flatMap((c, i) => (i % 2 === 0 ? [[c, cells[i + 1]!]] : []));
};

async function type(el: HTMLElement, value: string): Promise<void> {
  const area = el.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, value);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("建議卡", () => {
  it("兩張卡：建議幾、哪一站、標題、發生什麼、改前改後、三列、三顆按鈕", async () => {
    const view = seedView("decide");
    const host = (await open({ ...view, suggestions: view.suggestions.map((s) => ({ ...s, if_not: "照舊逾時" })) })).host;
    expect(cards(host)).toHaveLength(2);
    const first = card(host, 1);
    expect(first.querySelector("b")!.textContent).toBe("建議 1");
    expect(first.querySelector(".station-name")!.textContent).toBe("驗證站");
    expect(first.querySelector(".station-name svg")).not.toBeNull();
    expect(first.querySelector("h2")!.textContent).toBe("驗證站等預覽起來逾時");
    expect(first.textContent).toContain("11-27 之後遇到 5 次。建議：把等畫面的秒數調到 90");
    expect(compare(first)).toEqual([
      ["改前", "等首頁最多 60 秒"],
      ["改後", "等首頁最多 90 秒"],
    ]);
    expect(terms(first)).toEqual([
      ["為什麼會", "合約的 ready_wait_seconds 比首頁實際要的短"],
      ["不改會怎樣", "照舊逾時"],
      ["改哪個檔案", ".factory/contract.json"],
    ]);
    expect(names(first)).toEqual(["核准", "不改", "退回"]);
    expect(first.textContent).not.toContain("可能是腳手架層級");
    expect(card(host, 2).textContent).toContain("可能是腳手架層級");
    expect(card(host, 2).textContent).toContain("遇到 3 輪");
  });

  it("工人沒寫「不改會怎樣」：那一列不畫", async () => {
    const { host } = await open(seedView("decide"));
    expect(terms(card(host, 1)).map((r) => r[0])).toEqual(["為什麼會", "改哪個檔案"]);
  });

  it("最多兩張，而且沒有一次決定兩個的按鈕", async () => {
    const view = seedView("decide");
    const { host } = await open({ ...view, suggestions: [...view.suggestions, view.suggestions[0]!] });
    expect(cards(host)).toHaveLength(2);
    const panel = card(host, 1).parentElement!;
    expect(buttons(panel).every((b) => b.closest("[data-suggestion]") !== null)).toBe(true);
    expect(panel.textContent).not.toContain("全部");
  });

  it.each([
    ["核准", "approve", ["✓ 核准", "工人會照這一句改，改好下一輪生效"]],
    ["不改", "decline", ["✓ 不改", "同一件事不會再提，除非變得更嚴重"]],
  ])("按「%s」：只送那一個建議一次，卡上寫結果，標題少一個", async (name, decision, lines) => {
    const { host, s } = await open(seedView("decide"));
    await click(button(card(host, 1), name));
    expect(s.posts).toEqual([{ path: "/api/outer-loop/9960/decision", body: { k: 1, version: "a1b2c3d4", decision } }]);
    expect(done(card(host, 1))).toEqual(lines);
    expect(names(card(host, 1))).toEqual([]);
    expect(names(card(host, 2))).toEqual(["核准", "不改", "退回"]);
    expect(title(host)).toBe("還有 1 個建議等你決定");
  });

  it("送出中三顆都不能按", async () => {
    const { host, s } = await open(seedView("decide"));
    s.answer = () => new Promise<Response>(() => {});
    await click(button(card(host, 1), "核准"));
    expect(buttons(card(host, 1)).map((b) => b.disabled)).toEqual([true, true, true]);
    expect(card(host, 1).querySelector("[data-decided]")).toBeNull();
    expect(buttons(card(host, 2)).map((b) => b.disabled)).toEqual([false, false, false]);
  });

  it("送出失敗：寫原因，按鈕照舊在，不寫已經決定", async () => {
    const { host, s } = await open(seedView("decide"));
    s.answer = () => json({ ok: false, error: "建議 1 已經決定了：不改。不送第二個" });
    await click(button(card(host, 1), "核准"));
    expect(alertOf(card(host, 1))).toBe("送出失敗：建議 1 已經決定了：不改。不送第二個");
    expect(names(card(host, 1))).toEqual(["核准", "不改", "退回"]);
    expect(buttons(card(host, 1)).every((b) => !b.disabled)).toBe(true);
    expect(card(host, 1).querySelector("[data-decided]")).toBeNull();
    expect(title(host)).toBe("還有 2 個建議等你決定");
  });

  it("退回：出現一格與送出、取消；空的不能送；送出帶那句話", async () => {
    const { host, s } = await open(seedView("decide"));
    await click(button(card(host, 1), "退回"));
    expect(card(host, 1).querySelector("textarea")!.placeholder).toBe("哪裡要改？");
    expect(names(card(host, 1))).toEqual(["送出", "取消"]);
    expect(button(card(host, 1), "送出").disabled).toBe(true);
    await type(card(host, 1), "  \n ");
    expect(button(card(host, 1), "送出").disabled).toBe(true);
    await click(button(card(host, 1), "取消"));
    expect(names(card(host, 1))).toEqual(["核准", "不改", "退回"]);
    expect(s.posts).toEqual([]);

    await click(button(card(host, 1), "退回"));
    await type(card(host, 1), "放寬到 30 秒");
    await click(button(card(host, 1), "送出"));
    expect(s.posts).toEqual([{ path: "/api/outer-loop/9960/decision", body: { k: 1, version: "a1b2c3d4", decision: "return", note: "放寬到 30 秒" } }]);
    expect(done(card(host, 1))).toEqual(["✓ 已送出", "工人照你的話重寫這一條，再回來等你決定"]);
  });

  it("退回送出失敗：打的字還在", async () => {
    const { host, s } = await open(seedView("decide"));
    s.answer = () => json({ ok: false, error: "壞掉了" });
    await click(button(card(host, 1), "退回"));
    await type(card(host, 1), "放寬到 30 秒");
    await click(button(card(host, 1), "送出"));
    expect(alertOf(card(host, 1))).toBe("送出失敗：壞掉了");
    expect(card(host, 1).querySelector("textarea")!.value).toBe("放寬到 30 秒");
  });

  it("另一個正在重寫：這一張的「退回」不能按，旁邊寫原因；核准與不改照常", async () => {
    const { host } = await open(seedView("rewriting"));
    expect(done(card(host, 2))).toEqual(["✓ 已送出", "工人照你的話重寫這一條，再回來等你決定"]);
    expect(button(card(host, 1), "退回").disabled).toBe(true);
    expect(button(card(host, 1), "核准").disabled).toBe(false);
    expect(button(card(host, 1), "不改").disabled).toBe(false);
    expect(card(host, 1).textContent).toContain("建議 2 正在重寫，回來再退回");
  });

  it("剛送出退回、伺服器還沒讀到：另一張的「退回」一樣不能按", async () => {
    const { host } = await open(seedView("decide"));
    await click(button(card(host, 1), "退回"));
    await type(card(host, 1), "放寬到 30 秒");
    await click(button(card(host, 1), "送出"));
    expect(button(card(host, 2), "退回").disabled).toBe(true);
    expect(card(host, 2).textContent).toContain("建議 1 正在重寫，回來再退回");
  });

  it("剛送出的先記著：切到別站再回來還在；伺服器的版本變了就丟掉", async () => {
    vi.useFakeTimers();
    const view = seedView("decide");
    const { host, s } = await open(view);
    await click(button(card(host, 1), "核准"));
    await click(station(host, "找問題"));
    await click(station(host, "決定"));
    expect(done(card(host, 1))[0]).toBe("✓ 核准");
    // 伺服器還沒讀到：照樣記著。
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(done(card(host, 1))[0]).toBe("✓ 核准");
    // 工人重寫過：新的版本，三顆按鈕回來。
    s.view = { ...view, suggestions: view.suggestions.map((x, i) => (i === 0 ? { ...x, version: "0badf00d", after: "等首頁最多 120 秒" } : x)) };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(names(card(host, 1))).toEqual(["核准", "不改", "退回"]);
    expect(card(host, 1).textContent).toContain("等首頁最多 120 秒");
  });

  it("伺服器讀到正在重寫、重寫完一字不差：按鈕照樣回來", async () => {
    vi.useFakeTimers();
    const view = seedView("decide");
    const { host, s } = await open(view);
    await click(button(card(host, 1), "退回"));
    await type(card(host, 1), "再想一次");
    await click(button(card(host, 1), "送出"));
    s.view = { ...view, rewrite: 1, count: 1 };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(done(card(host, 1))[0]).toBe("✓ 已送出");
    s.view = view;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(names(card(host, 1))).toEqual(["核准", "不改", "退回"]);
  });

  it("不是決定的時候看決定那一站：寫決定，沒有按鈕", async () => {
    const { host } = await open(seedView("applying"));
    await click(station(host, "決定"));
    expect(cards(host)).toHaveLength(2);
    expect(done(card(host, 1))[0]).toBe("✓ 核准");
    expect(done(card(host, 2))[0]).toBe("✓ 不改");
    expect(names(card(host, 1))).toEqual([]);
  });
});

const COMPARE = `https://github.com/o/r/compare/${HEAD}`;
const note = (el: HTMLElement): string | null => el.querySelector("[data-hint]")?.textContent ?? null;

describe("改的跟建議不一樣：只有多出檔案或沒有記帳", () => {
  it("整次一張卡、三顆按鈕、旁邊寫管這一次全部；不畫進行的表與那句舊的話", async () => {
    const { host } = await open(seedView("different"));
    expect(choiceCards(host)).toHaveLength(1);
    const all = choiceCard(host, "all");
    const extra = seedView("different").apply!.extra[0]!;
    expect(all.querySelector("h2")!.textContent).toBe("工人多改了一個檔案");
    expect(all.textContent).toContain(`你核准的只有 .factory/contract.json，工人連 ${extra} 也改了。也沒有記帳。`);
    expect(compare(all)).toEqual([
      ["你核准的", ".factory/contract.json"],
      ["多出來的", `${extra}沒有記帳`],
    ]);
    expect(all.querySelector("summary")!.textContent).toBe("看改了什麼");
    expect(all.querySelector("details a")!.getAttribute("href")).toBe(COMPARE);
    expect(names(all)).toEqual(["只留核准的", "都留下", "都不改"]);
    expect(note(all)).toBe("這三個選擇管這一次全部核准的建議");
    expect(host.querySelector('[data-panel="進行"]')).toBeNull();
    expect(host.textContent).not.toContain("只有這種情況才會再停下來");
  });

  it("多兩個檔案、有記帳：寫幾個，不寫沒有記帳", async () => {
    const view = seedView("different");
    const { host } = await open({ ...view, apply: { ...view.apply!, extra: ["a.ts", "b.ts"], no_ledger: false } });
    expect(choiceCard(host, "all").querySelector("h2")!.textContent).toBe("工人多改了 2 個檔案");
    expect(compare(choiceCard(host, "all"))[1]).toEqual(["多出來的", "a.tsb.ts"]);
    expect(host.textContent).not.toContain("沒有記帳");
  });

  it("只有沒有記帳：標題照實寫", async () => {
    const view = seedView("different");
    const { host } = await open({ ...view, apply: { ...view.apply!, extra: [] } });
    expect(choiceCard(host, "all").querySelector("h2")!.textContent).toBe("工人沒有記帳");
  });

  it.each([
    ["只留核准的", "keep-approved"],
    ["都留下", "keep-all"],
    ["都不改", "drop"],
  ])("按「%s」：送一次對的選擇與 head，卡上寫結果", async (name, choice) => {
    const { host, s } = await open(seedView("different"));
    await click(button(choiceCard(host, "all"), name));
    expect(s.posts).toEqual([{ path: "/api/outer-loop/9960/choice", body: { head: HEAD, choice } }]);
    expect(done(choiceCard(host, "all"))).toEqual([`✓ ${name}`, "已經送出，派工接手"]);
    expect(names(choiceCard(host, "all"))).toEqual([]);
  });

  it("送出中不能按；失敗寫原因，不寫已經決定", async () => {
    const { host, s } = await open(seedView("different"));
    s.answer = () => new Promise<Response>(() => {});
    await click(button(choiceCard(host, "all"), "都留下"));
    expect(buttons(choiceCard(host, "all")).every((b) => b.disabled)).toBe(true);
    cleanupTestRoots();
    document.body.innerHTML = "";

    const again = await open(seedView("different"));
    again.s.answer = () => json({ ok: false, error: "分支又動了，重新看一次" });
    await click(button(choiceCard(again.host, "all"), "都留下"));
    expect(alertOf(choiceCard(again.host, "all"))).toBe("送出失敗：分支又動了，重新看一次");
    expect(names(choiceCard(again.host, "all"))).toEqual(["只留核准的", "都留下", "都不改"]);
    expect(choiceCard(again.host, "all").querySelector("[data-decided]")).toBeNull();
  });

  it("已經貼上選擇：寫那一個", async () => {
    const { host } = await open(seedView("different", ["fac-outer", "fac-outer-keep-all"]));
    expect(done(choiceCard(host, "all"))[0]).toBe("✓ 都留下");
  });

  it("剛送出的選擇在分支又動了之後丟掉", async () => {
    vi.useFakeTimers();
    const view = seedView("different");
    const { host, s } = await open(view);
    await click(button(choiceCard(host, "all"), "都留下"));
    s.view = { ...view, apply: { ...view.apply!, head: "b".repeat(40) } };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(names(choiceCard(host, "all"))).toEqual(["只留核准的", "都留下", "都不改"]);
  });
});

describe("改的跟建議不一樣：內容不一樣", () => {
  const two = (): OuterView => ({ ...seedView("mismatch"), picks: {} });

  it("一個建議一張卡：核准的字與哪裡不一樣、兩顆按鈕；另有整次的都不改；沒有「只留核准的」", async () => {
    const { host } = await open(two());
    expect(choiceCards(host).map((c) => c.dataset.choice)).toEqual(["1", "2", "rest"]);
    const first = choiceCard(host, 1);
    expect(first.querySelector("b")!.textContent).toBe("建議 1");
    expect(first.querySelector(".station-name")!.textContent).toBe("驗證站");
    expect(first.querySelector("h2")!.textContent).toBe("把等畫面的秒數調到 90");
    expect(compare(first)).toEqual([
      ["你核准的", "等首頁最多 90 秒"],
      ["哪裡不一樣", "秒數改成 120，不是核准的 90"],
    ]);
    expect(first.querySelector("details a")!.getAttribute("href")).toBe(COMPARE);
    expect(names(first)).toEqual(["照改的留下", "這一個不改"]);
    expect(names(choiceCard(host, "rest"))).toEqual(["都不改"]);
    expect(host.textContent).not.toContain("只留核准的");
    expect(host.textContent).not.toContain("都留下");
    expect(host.textContent).not.toContain("會拿掉");
  });

  it("有多出來的檔案：寫會拿掉", async () => {
    const view = two();
    const { host } = await open({ ...view, apply: { ...view.apply!, extra: ["vitest.config.ts"] } });
    expect(choiceCard(host, "rest").textContent).toContain("多改了 vitest.config.ts，會拿掉");
  });

  it("沒有記帳：也寫出來", async () => {
    const view = two();
    const { host } = await open({ ...view, apply: { ...view.apply!, no_ledger: true } });
    expect(choiceCard(host, "rest").textContent).toContain("沒有記帳");
  });

  it.each([
    ["照改的留下", "keep-1"],
    ["這一個不改", "drop-1"],
  ])("按「%s」：只送那一個建議", async (name, choice) => {
    const { host, s } = await open(two());
    await click(button(choiceCard(host, 1), name));
    expect(s.posts).toEqual([{ path: "/api/outer-loop/9960/choice", body: { head: HEAD, choice } }]);
    expect(done(choiceCard(host, 1))).toEqual([`✓ ${name}`, "已經送出，派工接手"]);
    expect(names(choiceCard(host, 2))).toEqual(["照改的留下", "這一個不改"]);
    expect(names(choiceCard(host, "rest"))).toEqual(["都不改"]);
  });

  it("選過一個：那一張寫結果，另一張還能選", async () => {
    const { host } = await open(seedView("mismatch"));
    expect(done(choiceCard(host, 1))[0]).toBe("✓ 照改的留下");
    expect(names(choiceCard(host, 2))).toEqual(["照改的留下", "這一個不改"]);
  });

  it("兩個都選了：沒有按鈕", async () => {
    const view = seedView("mismatch");
    const { host } = await open({ ...view, picks: { "1": "keep", "2": "drop" } });
    expect(done(choiceCard(host, 2))[0]).toBe("✓ 這一個不改");
    expect(buttons(host).filter((b) => b.closest("[data-choice]") !== null)).toEqual([]);
  });

  const sharedWith = (n: number): string => `建議 ${n} 也改了這個檔案，拆不開。要不改，請選「都不改」`;

  it("兩個核准的建議改同一個檔案：兩張的「這一個不改」不能按、旁邊寫原因；照改的留下與都不改照舊", async () => {
    const { host, s } = await open(seedView("shared"));
    for (const [k, other] of [[1, 2], [2, 1]] as const) {
      const el = choiceCard(host, k);
      expect(button(el, "這一個不改").disabled).toBe(true);
      expect(button(el, "照改的留下").disabled).toBe(false);
      expect(note(el)).toBe(sharedWith(other));
    }
    expect(button(choiceCard(host, "rest"), "都不改").disabled).toBe(false);
    await click(button(choiceCard(host, 1), "這一個不改"));
    expect(s.posts).toEqual([]);
    await click(button(choiceCard(host, 1), "照改的留下"));
    expect(s.posts).toEqual([{ path: "/api/outer-loop/9960/choice", body: { head: HEAD, choice: "keep-1" } }]);
    // 一個選了留下，另一個照樣不能單獨不改。
    expect(button(choiceCard(host, 2), "這一個不改").disabled).toBe(true);
  });

  it("跟它改同一個檔案的那一個內容一樣、不用選：照樣拆不開", async () => {
    const view = seedView("shared");
    const { host } = await open({ ...view, different: [1] });
    expect(button(choiceCard(host, 1), "這一個不改").disabled).toBe(true);
    expect(note(choiceCard(host, 1))).toBe(sharedWith(2));
  });

  it.each([
    ["改的是不同檔案", (v: OuterView): OuterView => ({ ...v, suggestions: [v.suggestions[0]!, { ...v.suggestions[1]!, files: ["docs/tech-spec.md"] }] })],
    ["改同一個檔案的那一個沒有核准", (v: OuterView): OuterView => ({ ...v, different: [1], suggestions: [v.suggestions[0]!, { ...v.suggestions[1]!, decision: "declined" }] })],
  ])("%s：「這一個不改」照常能按，不寫原因", async (_name, change) => {
    const { host } = await open(change(seedView("shared")));
    expect(button(choiceCard(host, 1), "這一個不改").disabled).toBe(false);
    expect(note(choiceCard(host, 1))).toBeNull();
  });

  it("按整次的都不改：三張都寫都不改", async () => {
    const { host, s } = await open(two());
    await click(button(choiceCard(host, "rest"), "都不改"));
    expect(s.posts).toEqual([{ path: "/api/outer-loop/9960/choice", body: { head: HEAD, choice: "drop" } }]);
    expect(done(choiceCard(host, 1))[0]).toBe("✓ 都不改");
    expect(done(choiceCard(host, 2))[0]).toBe("✓ 都不改");
    expect(buttons(host).filter((b) => b.closest("[data-choice]") !== null)).toEqual([]);
  });
});

describe("改的工人停下來了", () => {
  it("原因照留言的方式排版，HTML 只當字顯示，只有都不改", async () => {
    const view = seedView("blocked");
    const { host } = await open({ ...view, apply: { ...view.apply!, asked: `${view.apply!.asked}\n\n<script>window.x = 1</script>` } });
    const box = choiceCard(host, "blocked");
    expect(box.querySelector(".text h2")!.textContent).toBe("要廠主決定");
    expect(box.querySelector(".text .text-scroll table")).not.toBeNull();
    expect(box.textContent).not.toContain("|---|");
    expect(box.querySelector("script")).toBeNull();
    expect(box.textContent).toContain("<script>window.x = 1</script>");
    expect(names(box)).toEqual(["都不改"]);
  });

  it("按都不改：送一次，寫結果", async () => {
    const { host, s } = await open(seedView("blocked"));
    await click(button(choiceCard(host, "blocked"), "都不改"));
    expect(s.posts).toEqual([{ path: "/api/outer-loop/9960/choice", body: { head: "", choice: "drop" } }]);
    expect(done(choiceCard(host, "blocked"))[0]).toBe("✓ 都不改");
  });

  it("失敗寫原因，按鈕照舊在", async () => {
    const { host, s } = await open(seedView("blocked"));
    s.answer = () => json({ ok: false, error: "壞掉了" });
    await click(button(choiceCard(host, "blocked"), "都不改"));
    expect(alertOf(choiceCard(host, "blocked"))).toBe("送出失敗：壞掉了");
    expect(names(choiceCard(host, "blocked"))).toEqual(["都不改"]);
  });
});

// 選過之後，「進行」那一站與改好了的畫面照選的寫。
describe("選過之後照選的寫", () => {
  const rows = (host: HTMLElement): string[][] =>
    [...host.querySelectorAll('[data-panel] [role="row"]')].map((r) => [...r.querySelectorAll('[role="columnheader"], [role="cell"]')].map((c) => c.textContent ?? ""));
  const compareStep = (host: HTMLElement): string => host.querySelectorAll("[data-step]")[1]!.textContent ?? "";

  it("合併中：不改的那一個寫沒改，留下的寫跟建議不一樣、你選擇留下", async () => {
    const { host } = await open(seedView("picked"));
    const [, first, second] = rows(host);
    expect(first![1]).toContain(".factory/contract.json：秒數改成 120，不是核准的 90");
    expect(first![1]).not.toContain("改成：「");
    expect(first![2]).toBe("跟建議不一樣，你選擇留下，等合併");
    expect(second!.slice(1)).toEqual(["你選不改", "不動"]);
    expect(compareStep(host)).toBe("比對：跟建議不一樣，你選擇留下");
    expect(host.textContent).not.toContain("內容也一樣");
  });

  // 「決定」那一站的卡跟「進行」照同一套：選不改的不寫會生效（#3285 留言）。
  it.each(["picked", "picked-done"])("%s 的「決定」：選不改的寫你選不改，留下的寫跟建議不一樣", async (kind) => {
    const { host } = await open(seedView(kind));
    await click(station(host, "決定"));
    expect(done(card(host, 1))).toEqual(["✓ 核准", "跟建議不一樣，你選擇留下"]);
    expect(done(card(host, 2))).toEqual(["✓ 不改", "你選不改"]);
    expect(host.querySelector('[data-panel="決定"]')!.textContent).not.toContain("下一輪生效");
  });

  it("都不改之後的「決定」：核准過的兩張都寫你選不改", async () => {
    const { host } = await open({ ...seedView("picked-done"), stage: "dropped" });
    await click(station(host, "決定"));
    expect([done(card(host, 1)), done(card(host, 2))]).toEqual([
      ["✓ 不改", "你選不改"],
      ["✓ 不改", "你選不改"],
    ]);
  });

  it("一開始就按不改的照舊", async () => {
    const { host } = await open(seedView("done"));
    await click(station(host, "決定"));
    expect(done(card(host, 2))).toEqual(["✓ 不改", "同一件事不會再提，除非變得更嚴重"]);
  });

  it("改好了：不改的那一個不寫已生效", async () => {
    const { host } = await open(seedView("picked-done"));
    expect(rows(host).map((r) => r[3])).toEqual(["跟建議不一樣，你選擇留下，已生效", "你選不改"]);
    await click(station(host, "進行"));
    expect(rows(host)[1]![2]).toBe("跟建議不一樣，你選擇留下，已生效");
    expect(rows(host)[2]![2]).toBe("不動");
    expect(compareStep(host)).toBe("比對：跟建議不一樣，你選擇留下");
  });

  it("不一樣的都選不改、其他一樣的照合併：比對不寫內容也一樣", async () => {
    const view = seedView("picked");
    const { host } = await open({ ...view, different: [2], picks: { "2": "drop" } });
    expect(compareStep(host)).toBe("比對：跟建議不一樣的那一個，你選不改");
    expect(rows(host)[1]![2]).toBe("跟建議一樣，等合併");
  });

  const keptAll = (kind: "merging" | "done"): OuterView => {
    const view = seedView(kind);
    return { ...view, keep_extra: true, apply: { ...view.apply!, extra: ["vitest.config.ts"] } };
  };

  it("整次都留下、合併中：比對寫多改了檔案、你選擇留下", async () => {
    const { host } = await open(keptAll("merging"));
    expect(compareStep(host)).toBe("比對：多改了檔案，你選擇留下");
    expect(host.textContent).not.toContain("只動了核准的檔案");
  });

  it("整次都留下、改好了：總結與進行那一站都寫", async () => {
    const { host } = await open(keptAll("done"));
    expect(host.querySelector('[data-panel="done"]')!.textContent).toContain("多改了 vitest.config.ts，你選擇留下");
    await click(station(host, "進行"));
    expect(compareStep(host)).toBe("比對：多改了檔案，你選擇留下");
  });

  const heading = (host: HTMLElement): string => host.querySelector('[data-panel="進行"] h2')!.textContent ?? "";
  const DIFFERS = "改好了，有些跟建議不一樣";

  it.each([
    ["一個選了留下不一樣的版本", () => seedView("picked-done")],
    ["整次都留下多改的檔案", () => keptAll("done")],
  ])("改好了、%s：小標題寫有些跟建議不一樣", async (_name, view) => {
    const { host } = await open(view());
    await click(station(host, "進行"));
    expect(heading(host)).toBe(DIFFERS);
  });

  it.each([
    ["全部一樣", () => seedView("done")],
    ["不一樣的那一個選不改、其他一樣", (): OuterView => ({ ...seedView("picked-done"), different: [2], picks: { "2": "drop" } })],
    ["留下之後又整次都不改", (): OuterView => ({ ...seedView("picked-done"), stage: "dropped" })],
  ])("改好了、%s：小標題照舊", async (_name, view) => {
    const { host } = await open(view());
    await click(station(host, "進行"));
    expect(heading(host)).toBe("照你核准的改好了");
  });

  it("合併中還沒改好：小標題照舊", async () => {
    const { host } = await open(seedView("picked"));
    expect(heading(host)).toBe("正在照你核准的改");
  });

  it("只留核准的：多出來的拿掉了，照原本寫", async () => {
    const view = seedView("merging");
    const { host } = await open({ ...view, keep_extra: false, apply: { ...view.apply!, extra: ["vitest.config.ts"] } });
    expect(compareStep(host)).toBe("比對：只動了核准的檔案，內容也一樣");
  });
});

// jsdom 不排版：這幾條只守住樣式還在，畫面在預覽裡看。
describe("樣式", () => {
  const css = (): string => readFileSync(join(import.meta.dirname, "OuterLoopPage.module.css"), "utf8");

  it("只在外迴圈頁把麵包屑對齊內容左緣", () => {
    expect(css()).toMatch(/:global\(\.shell-main\) > nav:has\(\+ \.page\)\s*\{[^}]*max-width:\s*1440px[^}]*margin:\s*0 auto/);
  });

  it("手機的結果欄有上限：長的狀態字換行，不把標題擠成一字一行", () => {
    expect(css().split("@media (max-width: 700px)")[1]).toMatch(/\.rows\s*\{\s*grid-template-columns:\s*3\.4em minmax\(0, 1fr\) fit-content\(7em\);/);
  });

  it("卡片裡只有按鈕時，上面不多一條分隔線", () => {
    expect(css()).toMatch(/\.card > \.buttons:first-child\s*\{[^}]*padding-top:\s*0;[^}]*border-top:\s*0;/);
  });

  it("手機的按鈕不縮到比字窄：放不下就換行", () => {
    const phone = css().split("@media (max-width: 700px)")[1];
    expect(css()).toMatch(/\.buttons button\s*\{[^}]*min-width:\s*9em;/);
    expect(phone).not.toMatch(/\.buttons button\s*\{[^}]*min-width/);
  });

  it("手機的原因自己一行，不跟按鈕搶寬度", () => {
    expect(css().split("@media (max-width: 700px)")[1]).toMatch(/\.hint\s*\{[^}]*flex-basis:\s*100%;/);
  });
});
