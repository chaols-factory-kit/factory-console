// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Home } from "../Home.tsx";
import { MobileHome } from "./MobileHome.tsx";
import { MobileLine } from "./MobileLine.tsx";
import { MobileStatusCards } from "./MobileStatusCards.tsx";

beforeAll(() => {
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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

const NOW = "2026-01-10T12:00:00Z";
function mk(number: number, title = "t"): never {
  return {
    number,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as never;
}

// 重大那一張會列出的任務。
function mkMajor(number: number, title: string | null = "t"): never {
  const t = mk(number) as unknown as { title: string | null; severity: { level: string } };
  t.title = title;
  t.severity = { ...t.severity, level: "major" };
  return t as never;
}

describe("MobileStatusCards", () => {
  it("四張依序是待決定、重大與重要、進行中、待派工與等待中", async () => {
    const host = await render(<MobileStatusCards tasks={[mk(1)]} now={NOW} />);
    const cards = [...host.querySelectorAll("[data-cell]")];
    expect(cards.map((c) => c.getAttribute("data-cell"))).toEqual(["waiting", "major", "running", "queued"]);
    expect(host.textContent).toContain("待決定");
    expect(host.textContent).toContain("重大與重要");
    expect(host.textContent).toContain("進行中");
    expect(host.textContent).toContain("待派工與等待中");
  });

  it("數字與電腦版 StatusRow 相同，0 筆寫 0", async () => {
    const tasks = [mk(1), mk(2)];
    const mobile = await render(<MobileStatusCards tasks={tasks} now={NOW} />);
    const desktop = await render(<Home tasks={tasks} now={NOW} />);
    const nums = (h: HTMLElement): string[] =>
      [...h.querySelectorAll("#waiting [data-cell]")].map((c) => `${c.getAttribute("data-cell")}:${c.querySelector("[data-count]")?.textContent}`);
    const m = [...mobile.querySelectorAll("[data-cell]")].map((c) => `${c.getAttribute("data-cell")}:${c.querySelector("[data-count]")?.textContent}`);
    // 測試裡讀不到站內時間，進行中卡是讀取失敗：手機寫「讀取失敗」、不寫數字。
    expect(m.filter((s) => !s.startsWith("running:"))).toEqual(nums(desktop).filter((s) => !s.startsWith("running:")));
    expect(m).toContain("waiting:0");
    expect(mobile.querySelector('[data-cell="running"]')?.textContent).toContain("讀取失敗");
    expect(mobile.querySelector('[data-cell="running"] [data-count]')).toBeNull();
  });

  it("收起時卡片是 button、沒有任務列", async () => {
    const host = await render(<MobileStatusCards tasks={[mk(1)]} now={NOW} />);
    const cards = host.querySelectorAll("button[data-cell]");
    expect(cards.length).toBe(4);
    for (const c of cards) expect(c.getAttribute("aria-expanded")).toBe("false");
    expect(host.querySelectorAll("a").length).toBe(0);
  });

  async function click(el: Element): Promise<void> {
    await act(async () => {
      (el as HTMLElement).click();
    });
  }
  const card = (h: HTMLElement, key: string): HTMLElement => h.querySelector(`button[data-cell="${key}"]`) as HTMLElement;
  const rows = (h: HTMLElement): HTMLAnchorElement[] => [...h.querySelectorAll<HTMLAnchorElement>(".m-card-items a")];

  it("點卡展開、再點收起、點另一張換過去", async () => {
    const host = await render(<MobileStatusCards tasks={[mk(1), mk(2)]} now={NOW} />);
    await click(card(host, "waiting"));
    expect(card(host, "waiting").getAttribute("aria-expanded")).toBe("true");
    expect(host.querySelector(".m-card-items")?.textContent).toContain("待決定");
    await click(card(host, "queued"));
    expect(card(host, "waiting").getAttribute("aria-expanded")).toBe("false");
    expect(card(host, "queued").getAttribute("aria-expanded")).toBe("true");
    await click(card(host, "queued"));
    expect(card(host, "queued").getAttribute("aria-expanded")).toBe("false");
    expect(host.querySelector(".m-card-items")).toBeNull();
  });

  it("列與 computeCards 同順序，每一列 href 是 #/task/N，沒有標題寫（沒有標題）", async () => {
    const tasks = [mkMajor(7, "第一筆"), mkMajor(3, "第二筆"), mkMajor(9, null)];
    const host = await render(<MobileStatusCards tasks={tasks} now={NOW} />);
    const { computeCards } = await import("../standing/cells.ts");
    const expected = computeCards(tasks, NOW, null);
    for (const key of ["waiting", "major", "running", "queued"] as const) {
      await click(card(host, key));
      for (const a of rows(host)) expect(a.getAttribute("href")).toMatch(/^#\/task\/\d+$/);
      const want = expected.find((c) => c.key === key)?.items ?? [];
      expect(rows(host).map((a) => a.getAttribute("href"))).toEqual(want.map((i) => i.href));
      await click(card(host, key));
    }
    await click(card(host, "major"));
    expect(rows(host).length).toBe(3);
    const text = host.querySelector(".m-card-items")?.textContent ?? "";
    expect(text).toContain("（沒有標題）");
    expect(text).toContain("第一筆");
  });

  it("0 筆寫沒有任務，進行中讀取失敗寫失敗那一句", async () => {
    const host = await render(<MobileStatusCards tasks={[mk(1)]} now={NOW} />);
    await click(card(host, "waiting"));
    expect(rows(host).length).toBe(0);
    expect(host.querySelector(".m-card-items")?.textContent).toContain("沒有任務");
    await click(card(host, "running"));
    const t = host.querySelector(".m-card-items")?.textContent ?? "";
    expect(t).toContain("這張卡讀取失敗，列不出任務");
    expect(t).not.toContain("沒有任務");
  });

  it("還在讀的那一張展開：畫占位、不寫讀取中；讀失敗的不畫占位", async () => {
    // 站內時間的請求一直沒回來：進行中卡 loading。
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const host = await render(<MobileStatusCards tasks={[mk(1)]} now={NOW} />);
    await click(card(host, "running"));
    const open = host.querySelector(".m-card-items")!;
    expect(open.textContent).not.toContain("讀取中");
    expect(open.querySelector('[role="status"] .skel')).not.toBeNull();
  });

  it("進行中卡讀失敗：寫字、不畫占位", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("壞了"))));
    const host = await render(<MobileStatusCards tasks={[mk(1)]} now={NOW} />);
    await click(card(host, "running"));
    expect(host.querySelector(".m-card-items")?.textContent).toContain("這張卡讀取失敗");
    expect(host.querySelector(".m-card-items .skel")).toBeNull();
  });

  it("展開後換 tasks 仍展開、列表換新", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createTestRoot(host);
    const draw = (tasks: never[]): Promise<void> =>
      act(async () => root.render(<MantineProvider><MobileStatusCards tasks={tasks} now={NOW} /></MantineProvider>));
    await draw([mkMajor(1, "舊")]);
    await click(card(host, "major"));
    expect(rows(host).map((a) => a.getAttribute("href"))).toEqual(["#/task/1"]);
    await draw([mkMajor(5, "新"), mkMajor(6, "新二")]);
    expect(card(host, "major").getAttribute("aria-expanded")).toBe("true");
    expect(rows(host).map((a) => a.getAttribute("href")).sort()).toEqual(["#/task/5", "#/task/6"]);
  });

  it("在 MobileLine 點一列，網址換成 #/m/task/42，不呼叫 window.open", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    window.location.hash = "#/m/line";
    const line = await render(<MobileLine tasks={[mkMajor(42, "某筆")]} now={NOW} repo="o/r" failure={null} />);
    await click(card(line, "major"));
    await click(rows(line)[0]!);
    expect(open).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("#/m/task/42");
  });

  it("樣式表有 44 像素與標題折行", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/web/mobile/mobile.css", "utf8");
    expect(css).toMatch(/\.m-card-row\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("長標題與四位數不放進卡片", async () => {
    const host = await render(<MobileStatusCards tasks={[mk(1234, "很長".repeat(100))]} now={NOW} />);
    expect(host.textContent).not.toContain("很長很長");
  });

  it("手機的產線圖與上面的現況卡之間留白，點開任務列時也一樣", () => {
    const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
    expect(css).toMatch(/\.m-main \.pipeline-map\s*\{[^}]*margin-top:\s*24px/);
  });

  it("首頁、產線、已完成：tasks 還沒到畫占位，不寫讀取中", async () => {
    const { MobileDone } = await import("./MobileDone.tsx");
    for (const node of [
      <MobileHome tasks={null} now={NOW} failure={null} specs={[]} />,
      <MobileLine tasks={null} now={NOW} repo="o/r" failure={null} />,
      <MobileDone tasks={null} repo="o/r" failure={null} relations={{ phase: "loading" }} settled={false} now={NOW} />,
    ]) {
      const host = await render(node);
      expect(host.textContent).not.toContain("讀取中");
      expect(host.querySelector('[role="status"] .skel')).not.toBeNull();
    }
  });

  it("已完成：任務到、關聯未到時寫讀取中，不寫 0 筆", async () => {
    const { MobileDone } = await import("./MobileDone.tsx");
    const closed = { ...(mk(1) as object), state: "closed", closed_at: NOW } as never;
    const host = await render(<MobileDone tasks={[closed]} repo="o/r" failure={null} relations={{ phase: "loading" }} settled={false} now={NOW} />);
    expect(host.querySelector("h1")!.textContent).toBe("已完成");
    expect(host.textContent).toContain("讀取中");
    expect(host.textContent).not.toContain("0 筆");
  });

  it("產線頁有它，待決定頁沒有", async () => {
    const line = await render(<MobileLine tasks={[mk(1)]} now={NOW} repo="o/r" failure={null} />);
    expect(line.querySelector(".m-status-cards")).not.toBeNull();
    const home = await render(<MobileHome tasks={[mk(1)]} now={NOW} failure={null} specs={[]} />);
    expect(home.querySelector(".m-status-cards")).toBeNull();
  });
});
