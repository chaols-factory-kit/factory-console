// @vitest-environment jsdom
// 來源清單與「看紀錄」。specs/outer-loop-page 子任務 6.2。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildOuterView, type OuterStation, type OuterView, type ResolvedSource } from "../../shared/outer-loop.ts";
import { positionHref, type RunAt } from "../../shared/run-position.ts";
import { tokenText } from "../task/position/PositionTotal.tsx";
import { TaskDrawerProvider, useTaskDrawer, type TaskDrawerValue } from "../taskDrawer/TaskDrawerContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { formatTime } from "../time.ts";
import { OuterLoopPage } from "./OuterLoopPage.tsx";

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
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function seedView(kind: string): OuterView {
  const dir = join(import.meta.dirname, "..", "..", "..", "seed", "outer", kind);
  const read = (name: string): unknown => JSON.parse(readFileSync(join(dir, name), "utf8"));
  const states = readdirSync(dir)
    .filter((n) => /^\d+\.json$/.test(n))
    .map((n) => ({ issue: Number(n.slice(0, -5)), raw: read(n) }));
  const task = read("task.json") as { number: number; labels: string[]; created_at: string };
  const built = buildOuterView({ open: [task], states });
  if (!built.ok) throw new Error(built.reason);
  return built.view;
}

const KEY = "20261204-090000-fac-verify";
const AT = "2026-12-04T09:00:00.000Z";
const action = (index: number): RunAt => ({ key: KEY, pos: { kind: "action", index } });
const TOTAL: RunAt = { key: KEY, pos: { kind: "total" } };

const source = (task: number, over: Partial<ResolvedSource> = {}): ResolvedSource => ({
  task,
  station: "驗證站",
  at: AT,
  kind: "error",
  action: "Bash npm test",
  quote: null,
  link: action(1),
  numbers: null,
  ...over,
});

// 問題 0：錯誤 5 筆。問題 1：太久 3 輪。問題 2：token 1 輪。跟 seed/outer/decide 的筆數一樣。
const SOURCES: ResolvedSource[][] = [
  [
    source(9796, { link: action(16), action: "Bash npx playwright test" }),
    source(9940, { station: "實作站", quote: "範例：測試先沒過。", link: { key: KEY, pos: { kind: "said", id: "0123abcd" } } }),
    source(9704, { link: null }),
    source(9725, { action: "Read seed/usage.json" }),
    source(9721),
  ],
  [
    source(9796, { kind: "slow", link: TOTAL, numbers: { duration_ms: 1_500_000, typical_duration_ms: 300_000, tokens: 126_000, typical_tokens: 90_000 } }),
    source(9722, { kind: "slow", station: "規格站", link: TOTAL, numbers: { duration_ms: 300_000, typical_duration_ms: null, tokens: null, typical_tokens: null } }),
    source(9721, { kind: "slow", link: null }),
  ],
  [source(9724, { kind: "tokens", station: "審查站", link: TOTAL, numbers: { duration_ms: null, typical_duration_ms: 60_000, tokens: 20_000_000, typical_tokens: 1_000_000 } })],
];

interface Stub {
  // 來源路由被打了哪幾次（查詢字串）。
  asked: string[];
  fail: string | null;
}

function stub(view: OuterView): Stub {
  const s: Stub = { asked: [], fail: null };
  const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 });
  vi.stubGlobal("fetch", async (input: unknown) => {
    const [path, query = ""] = String(input).split("?");
    if (path === "/api/outer-loop") return json({ ok: true, view });
    if (path === "/api/factory-log") return json({ ok: true, entries: [] });
    if (path === "/api/outer-loop/sources") {
      s.asked.push(query);
      if (s.fail !== null) return json({ ok: false, reason: s.fail });
      const q = new URLSearchParams(query);
      const from = Number(q.get("from"));
      return json({ ok: true, sources: SOURCES[Number(q.get("problem"))]!.slice(from, from + Number(q.get("take"))) });
    }
    return new Response("找不到", { status: 404 });
  });
  return s;
}

let drawer: TaskDrawerValue | null = null;
function Spy(): null {
  drawer = useTaskDrawer();
  return null;
}

async function open(view: OuterView, mobile = false): Promise<{ host: HTMLElement; s: Stub }> {
  const s = stub(view);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <TestShell forceColorScheme="light">
        <TaskDrawerProvider repo="o/r">
          <Spy />
          <OuterLoopPage repo="o/r" now="2026-12-04T12:00:00Z" mobile={mobile} />
        </TaskDrawerProvider>
      </TestShell>,
    );
  });
  await act(async () => {});
  return { host, s };
}

const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => {
    el.click();
    await new Promise((r) => setTimeout(r, 10));
  });
};
const station = (host: HTMLElement, name: OuterStation): HTMLButtonElement =>
  [...host.querySelectorAll<HTMLButtonElement>("[data-station]")].find((b) => b.dataset.station === name)!;
const toggles = (host: HTMLElement): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>('[data-panel="找問題"] button[aria-expanded]')];
const items = (host: ParentNode): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-source]")];
const more = (host: ParentNode): HTMLButtonElement | null => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.startsWith("再看")) ?? null;
const part = (item: HTMLElement, name: string): string | null => item.querySelector(`[data-part="${name}"]`)?.textContent ?? null;
const control = (item: HTMLElement): HTMLElement => item.querySelector<HTMLElement>("a, button")!;

async function findPanel(view = seedView("decide"), mobile = false): Promise<{ host: HTMLElement; s: Stub }> {
  const got = await open(view, mobile);
  await click(station(got.host, "找問題"));
  return got;
}

describe("找問題的來源", () => {
  it("點得開的是有來源的那幾列；上面那句寫點開一列看來源；沒展開不打來源路由", async () => {
    const { host, s } = await findPanel();
    expect(host.querySelector('[data-panel="找問題"]')!.textContent).toContain("錯誤與異常都算，點開一列看來源。");
    expect(toggles(host).map((b) => [b.textContent, b.getAttribute("aria-expanded")])).toEqual([
      ["驗證站等預覽起來逾時", "false"],
      ["實作站跑整套測試太久", "false"],
      ["審查站讀了整份大檔", "false"],
    ]);
    expect(items(host)).toEqual([]);
    expect(s.asked).toEqual([]);
  });

  it("沒有來源的那一列點不開；一個來源都沒有就不寫點開", async () => {
    const view = seedView("decide");
    const problems = view.find!.problems.map((p) => ({ ...p, sources: [] }));
    const { host } = await findPanel({ ...view, find: { ...view.find!, problems } });
    expect(toggles(host)).toEqual([]);
    expect(host.textContent).not.toContain("點開");
  });

  it("錯誤先列 3 筆與「再看 2 筆」：任務編號、哪一站、時間、失敗、動作，有引句才多一行「」", async () => {
    const { host, s } = await findPanel();
    await click(toggles(host)[0]!);
    expect(s.asked).toEqual(["issue=9960&problem=0&from=0&take=3"]);
    expect(toggles(host)[0]!.getAttribute("aria-expanded")).toBe("true");
    const [first, second, third] = items(host);
    expect(items(host)).toHaveLength(3);
    expect(part(first!, "task")).toBe("#9796");
    expect(first!.querySelector(".station-name")!.textContent).toBe("驗證站");
    expect(part(first!, "meta")).toContain(formatTime(AT).slice(5));
    // 原稿：指令不寫工具名 Bash；別的工具照寫。
    expect(part(first!, "what")).toBe("失敗npx playwright test");
    expect(part(first!, "quote")).toBeNull();
    expect(part(second!, "quote")).toBe("「範例：測試先沒過。」");
    expect(control(third!).tagName).toBe("BUTTON");
    expect(more(host)!.textContent).toBe("再看 2 筆");

    await click(more(host)!);
    expect(s.asked[1]).toBe("issue=9960&problem=0&from=3&take=2");
    expect(items(host).map((i) => part(i, "task"))).toEqual(["#9796", "#9940", "#9704", "#9725", "#9721"]);
    expect(part(items(host)[3]!, "what")).toBe("失敗Read seed/usage.json");
    expect(more(host)).toBeNull();
  });

  it("「看紀錄」是位置連結；紀錄已經不在的按鈕不能按", async () => {
    const { host } = await findPanel();
    await click(toggles(host)[0]!);
    const [first, , third] = items(host);
    expect(control(first!).textContent).toBe("看紀錄 ›");
    expect(control(first!).getAttribute("href")).toBe(positionHref(9796, action(16)));
    expect(control(third!).textContent).toBe("紀錄已經不在");
    expect((control(third!) as HTMLButtonElement).disabled).toBe(true);
  });

  it("手機的連結是手機版的位置", async () => {
    width = 390;
    const { host } = await findPanel(seedView("decide"), true);
    await click(toggles(host)[0]!);
    expect(control(items(host)[0]!).getAttribute("href")).toBe(positionHref(9796, action(16), true));
  });

  it("太久先列 2 輪與「再看 1 輪」：異常、這一輪、平常、差幾倍；平常算不出來寫平常不知道", async () => {
    const { host, s } = await findPanel();
    await click(toggles(host)[1]!);
    expect(s.asked).toEqual(["issue=9960&problem=1&from=0&take=2"]);
    expect(items(host)).toHaveLength(2);
    // 兩邊差不到 2 倍的那一個數字不寫倍數。
    expect(part(items(host)[0]!, "what")).toBe(`異常跑了 25 分鐘，平常 5 分鐘，約 5 倍；token ${tokenText(126_000)}，平常 ${tokenText(90_000)}`);
    expect(part(items(host)[1]!, "what")).toBe("異常跑了 5 分鐘，平常不知道；token 沒有紀錄");
    expect(more(host)!.textContent).toBe("再看 1 輪");
    await click(more(host)!);
    // 紀錄不在的那一輪沒有數字，寫動作。
    expect(part(items(host)[2]!, "what")).toBe("異常npm test");
  });

  it("太花 token 的那一種也是異常；一筆就沒有「再看」", async () => {
    const { host } = await findPanel();
    await click(toggles(host)[2]!);
    expect(items(host)).toHaveLength(1);
    expect(part(items(host)[0]!, "what")).toBe(`異常跑了多久沒有紀錄；token ${tokenText(20_000_000)}，平常 ${tokenText(1_000_000)}，約 20 倍`);
    expect(more(host)).toBeNull();
  });

  it("一次只開一列；再點一次收起", async () => {
    const { host } = await findPanel();
    await click(toggles(host)[0]!);
    await click(toggles(host)[1]!);
    expect(toggles(host).map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "true", "false"]);
    expect(items(host).map((i) => part(i, "task"))).toEqual(["#9796", "#9722"]);
    await click(toggles(host)[1]!);
    expect(items(host)).toEqual([]);
  });

  it("讀不到寫原因", async () => {
    const { host, s } = await findPanel();
    s.fail = "讀不到執行紀錄";
    await click(toggles(host)[0]!);
    expect(host.querySelector('[role="alert"]')!.textContent).toBe("讀不到來源：讀不到執行紀錄");
    expect(items(host)).toEqual([]);
  });
});

describe("看紀錄與抽屜", () => {
  const page = (host: HTMLElement): HTMLElement => host.querySelector("h1")!.parentElement!;
  const watching = (host: HTMLElement): (string | null)[] => items(host).map((i) => (i.hasAttribute("data-current") ? part(i, "task") : null));

  it("按了開抽屜停在那個位置，那一筆寫正在看；直接按下一筆就換過去", async () => {
    const { host } = await findPanel();
    await click(toggles(host)[0]!);
    expect(page(host).hasAttribute("data-yield")).toBe(false);
    await click(control(items(host)[0]!));
    expect(drawer!.current).toBe(9796);
    expect(drawer!.currentAt).toEqual(action(16));
    expect(watching(host)).toEqual(["#9796", null, null]);
    expect(control(items(host)[0]!).textContent).toBe("正在看");
    // 抽屜開著：頁面讓出寬度。
    expect(page(host).hasAttribute("data-yield")).toBe(true);

    await click(control(items(host)[1]!));
    expect(drawer!.current).toBe(9940);
    expect(watching(host)).toEqual([null, "#9940", null]);
    expect(control(items(host)[0]!).textContent).toBe("看紀錄 ›");

    await act(async () => drawer!.close());
    expect(watching(host)).toEqual([null, null, null]);
    expect(page(host).hasAttribute("data-yield")).toBe(false);
  });
});

describe("建議卡的來源", () => {
  const card = (host: HTMLElement, k: number): HTMLElement => host.querySelector<HTMLElement>(`[data-suggestion="${k}"]`)!;
  const summary = (host: HTMLElement, k: number): HTMLElement | null => card(host, k).querySelector("summary");

  it("展開才查，跟找問題同一個樣子", async () => {
    const { host, s } = await open(seedView("decide"));
    expect(summary(host, 1)!.textContent).toBe("來源");
    expect(s.asked).toEqual([]);
    await click(summary(host, 1)!);
    expect(s.asked).toEqual(["issue=9960&problem=0&from=0&take=3"]);
    expect(items(card(host, 1))).toHaveLength(3);
    expect(more(card(host, 1))!.textContent).toBe("再看 2 筆");
    await click(summary(host, 2)!);
    expect(s.asked[1]).toBe("issue=9960&problem=1&from=0&take=2");
    expect(more(card(host, 2))!.textContent).toBe("再看 1 輪");
  });

  it("「來源」在三列說明後面、按鈕前面", async () => {
    const { host } = await open(seedView("decide"));
    const details = card(host, 1).querySelector("details")!;
    expect(card(host, 1).querySelector("dl")!.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const approve = [...card(host, 1).querySelectorAll("button")].find((b) => b.textContent === "核准")!;
    expect(details.compareDocumentPosition(approve) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("那一個問題沒有來源就不寫「來源」", async () => {
    const view = seedView("decide");
    const problems = view.find!.problems.map((p) => ({ ...p, sources: [] }));
    const { host } = await open({ ...view, find: { ...view.find!, problems } });
    expect(summary(host, 1)).toBeNull();
  });
});
