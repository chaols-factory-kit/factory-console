// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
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

  it("卡片裡沒有 a 與 button", async () => {
    const host = await render(<MobileStatusCards tasks={[mk(1)]} now={NOW} />);
    expect(host.querySelectorAll("a, button").length).toBe(0);
  });

  it("長標題與四位數不放進卡片", async () => {
    const host = await render(<MobileStatusCards tasks={[mk(1234, "很長".repeat(100))]} now={NOW} />);
    expect(host.textContent).not.toContain("很長很長");
  });

  it("產線頁有它，待決定頁沒有", async () => {
    const line = await render(<MobileLine tasks={[mk(1)]} now={NOW} repo="o/r" failure={null} />);
    expect(line.querySelector(".m-status-cards")).not.toBeNull();
    const home = await render(<MobileHome tasks={[mk(1)]} now={NOW} failure={null} specs={[]} />);
    expect(home.querySelector(".m-status-cards")).toBeNull();
  });
});
