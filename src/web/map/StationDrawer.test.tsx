// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, Task } from "../../shared/model.ts";
import { Home } from "../Home.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { StationCard } from "./StationDrawer.tsx";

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  window.history.replaceState(null, "");
  vi.unstubAllGlobals();
});

const NOW = "2026-01-01T12:00:00Z";
const task = (n: number, box: Box, state: "running" | "waiting" | "queued", title = `任務${n}`, level: Task["severity"]["level"] = "normal"): Task =>
  ({
    number: n,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box, state, since: state === "waiting" ? "2026-01-01T00:00:00Z" : null },
    pulls: [],
    severity: { level, labels: [], conflict: false },
  }) as unknown as Task;

const LONG = "很長的標題".repeat(40);
const TASKS = [
  task(1, "實作", "waiting"),
  task(2, "實作", "running"),
  task(3, "實作", "queued"),
  task(4, "實作", "queued", LONG, null),
  task(5, "審查關卡", "running"),
];

async function mount(tasks: Task[] = TASKS): Promise<HTMLElement> {
  const fetchSpy = vi.fn(async () => new Response("{}", { status: 404 }));
  vi.stubGlobal("fetch", fetchSpy);
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <Home tasks={tasks} now={NOW} />
      </Providers>,
    );
  });
  return host;
}

const head = (host: HTMLElement, box: string): HTMLButtonElement => host.querySelector<HTMLButtonElement>(`[data-box="${box}"] .box-head`)!;
// 抽屜掛在 body 底下，不在 host 裡。
// 一條測試掛兩份時，最後掛的那一份在最後面。
const drawer = (_host: HTMLElement): HTMLElement | null => [...document.querySelectorAll<HTMLElement>(".station-drawer")].at(-1) ?? null;
const click = (el: Element): Promise<void> => act(async () => void (el as HTMLElement).click());

describe("懸浮視窗", () => {
  it("點站開、再點同站收起、點別站換內容；首頁沒有 .station-list", async () => {
    const host = await mount();
    expect(drawer(host)).toBeNull();
    await click(head(host, "實作"));
    expect(drawer(host)!.getAttribute("aria-label")).toBe("實作");
    expect(drawer(host)!.textContent).toContain("4 筆");
    expect(host.querySelector(".station-list")).toBeNull();
    await click(head(host, "審查關卡"));
    expect(drawer(host)!.getAttribute("aria-label")).toBe("審查關卡");
    expect(drawer(host)!.textContent).toContain("1 筆");
    await click(head(host, "審查關卡"));
    expect(drawer(host)).toBeNull();
  });

  it("關閉鈕、Esc、點外面收起；Esc 後焦點回到那一站", async () => {
    const host = await mount();
    await click(head(host, "實作"));
    await click(drawer(host)!.querySelector('[aria-label="關閉"]')!);
    expect(drawer(host)).toBeNull();

    await click(head(host, "實作"));
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(drawer(host)).toBeNull();
    expect(document.activeElement).toBe(head(host, "實作"));

    await click(head(host, "實作"));
    await click(document.body);
    expect(drawer(host)).toBeNull();

    // 點視窗裡面不收起
    await click(head(host, "實作"));
    await click(drawer(host)!.querySelector(".sd-head")!);
    expect(drawer(host)).not.toBeNull();
  });

  it("空站寫沒有任務；視窗裡只有關閉鈕一個 button，沒有「點一筆打開整頁」", async () => {
    const host = await mount();
    await click(head(host, "驗證關卡"));
    expect(drawer(host)!.textContent).toContain("現在沒有任務");
    await click(head(host, "實作"));
    expect(drawer(host)!.textContent).not.toContain("點一筆打開整頁");
    const buttons = [...drawer(host)!.querySelectorAll("button")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["關閉"]);
  });

  it("「不處理」抽屜：每一筆只有卡片，沒有「關掉」「送回分辨」、輸入欄、理由；別的站也沒有；0 筆顯示沒有任務", async () => {
    const wont = (n: number): Task => {
      const t = task(n, "不處理", "queued");
      t.status_labels = ["fac-wont-do"];
      t.line = { stations: [{ station: "分辨", comments: [{ at: NOW, body: `理由${n}` }] }] } as never;
      return t;
    };
    const host = await mount([wont(11), wont(12), ...TASKS]);
    await click(head(host, "不處理"));
    const d = drawer(host)!;
    expect(d.querySelectorAll(".station-card")).toHaveLength(2);
    expect(d.querySelector(".station-card-wrap")).toBeNull();
    const labels = [...d.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).not.toContain("關掉");
    expect(labels).not.toContain("送回分辨");
    expect(d.querySelector("input, textarea")).toBeNull();
    expect(d.textContent).not.toContain("理由11");
    expect(d.textContent).not.toContain("理由12");
    await click(head(host, "實作"));
    expect([...drawer(host)!.querySelectorAll("button")].map((b) => b.textContent)).not.toContain("關掉");
    const empty = await mount(TASKS);
    await click(head(empty, "不處理"));
    expect(drawer(empty)!.textContent).toContain("現在沒有任務");
  });

  it("history.state 記著一站：直接開在那一站；收起後那一格是空的", async () => {
    window.history.replaceState({ other: 1, stationDrawer: { name: "審查關卡", scroll: 0 } }, "");
    const host = await mount();
    expect(drawer(host)!.getAttribute("aria-label")).toBe("審查關卡");
    await click(drawer(host)!.querySelector('[aria-label="關閉"]')!);
    expect(window.history.state?.stationDrawer).toBeUndefined();
    expect(window.history.state?.other).toBe(1);
  });

  it("history.state 的站名不是現有的框就不開", async () => {
    window.history.replaceState({ stationDrawer: { name: "亂寫", scroll: 0 } }, "");
    const host = await mount();
    expect(drawer(host)).toBeNull();
  });
});

describe("StationCard", () => {
  const card = async (t: Task, view?: Parameters<typeof StationCard>[0]["view"]): Promise<HTMLElement> => {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <StationCard task={t} now={NOW} view={view} />
        </Providers>,
      );
    });
    return host;
  };

  it("待決定：編號、等級、等多久；其他寫狀態而且沒有等多久", async () => {
    const w = await card(task(1, "實作", "waiting", "標題", "important"));
    expect(w.textContent).toContain("#1");
    expect(w.textContent).toContain("重要");
    expect(w.querySelector(".age-badge")!.textContent).toContain("已等 12 小時");
    expect(w.querySelector("a")!.getAttribute("href")).toBe("#/task/1");
    expect(w.querySelector("button")).toBeNull();
    expect(w.querySelectorAll("a")).toHaveLength(1);

    const r = await card(task(2, "實作", "running"));
    expect(r.textContent).toContain("進行中");
    expect(r.querySelector(".age-badge")).toBeNull();
    expect(r.querySelector("a")!.getAttribute("href")).toBe("#/task/2");
    const q = await card(task(3, "實作", "queued"));
    expect(q.textContent).toContain("待派工");
    expect(q.querySelector("a")!.getAttribute("href")).toBe("#/task/3");
    const h = await card(task(3, "實作", "queued"), { kind: "waiting", blockers: [] } as never);
    expect(h.textContent).toContain("等待中");
    expect(h.querySelector("a")!.getAttribute("href")).toBe("#/task/3");
    expect(h.textContent).not.toContain("待派工");
  });

  it("沒分級寫還沒分級；很長的標題完整在 DOM 裡", async () => {
    const c = await card(task(4, "實作", "queued", LONG, null));
    expect(c.textContent).toContain("還沒分級");
    expect(c.querySelector(".sc-title")!.textContent).toBe(LONG);
  });

  it("時間算不出寫不知道等多久", async () => {
    const t = task(5, "實作", "waiting");
    t.place!.since = null;
    expect((await card(t)).textContent).toContain("不知道等多久");
  });

  it("PR 開著而且排在合併佇列裡才寫「合併中」，其餘照舊", async () => {
    const withPull = (pull: object): Task => {
      const t = task(6, "驗證關卡", "queued");
      t.pulls = [pull] as never;
      return t;
    };
    const queue = { position: 2, state: "QUEUED" };

    const q = await card(withPull({ number: 7, state: "open", queue }));
    expect(q.querySelector("[data-merging]")!.textContent).toBe("合併中");
    expect(q.textContent).toContain("待派工");

    for (const pull of [{ number: 7, state: "open" }, { number: 7, state: "merged", queue }]) {
      const c = await card(withPull(pull));
      expect(c.querySelector("[data-merging]")).toBeNull();
      expect(c.textContent).not.toContain("合併中");
    }
  });

  // 產線圖的框只畫前幾張，排在佇列裡的排在等廠主的後面，常常只有視窗裡看得到它。
  it("框裡畫不下的那一筆，點開視窗看得到「合併中」", async () => {
    const waiting = [11, 12, 13, 14, 15, 16].map((n) => task(n, "驗證關卡", "waiting"));
    const merging = task(17, "驗證關卡", "queued");
    merging.pulls = [{ number: 18, state: "open", queue: { position: 1, state: "QUEUED" } }] as never;
    const host = await mount([...waiting, merging]);
    expect(host.querySelector('[data-box="驗證關卡"]')!.textContent).not.toContain("#17");
    await click(head(host, "驗證關卡"));
    const found = [...drawer(host)!.querySelectorAll(".station-card")].find((c) => c.textContent!.includes("#17"))!;
    expect(found.textContent).toContain("合併中");
  });
});

describe("請求預算", () => {
  it("開關視窗與換站十次，新增的 fetch 次數是 0", async () => {
    const host = await mount();
    const fetchSpy = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const before = fetchSpy.mock.calls.length;
    for (let i = 0; i < 10; i++) {
      await click(head(host, i % 2 === 0 ? "實作" : "審查關卡"));
      await click(head(host, i % 2 === 0 ? "審查關卡" : "實作"));
      await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    }
    expect(fetchSpy.mock.calls.length - before).toBe(0);
  });
});

describe("樣式", () => {
  const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("position: fixed、有 prefers-reduced-motion 規則、沒有遮罩、標題自動換行", () => {
    expect(css).toMatch(/\.station-drawer\s*\{[^}]*position:\s*fixed;/);
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.station-drawer\s*\{[^}]*transition:\s*none;/);
    expect(css).not.toMatch(/\.station-drawer[-\w]*(backdrop|overlay|mask)/i);
    expect(css).toMatch(/\.sc-title\s*\{[^}]*overflow-wrap:\s*anywhere;/);
  });
});
