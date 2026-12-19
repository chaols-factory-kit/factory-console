// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Console, UsageResponse } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { UsageState } from "../usage/useUsage.ts";
import { RepoChip } from "./RepoChip.tsx";
import { UsageMenuSection } from "./UsageMenuSection.tsx";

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

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const usage: UsageResponse = {
  cooldown: { ok: true, minutes_left: 0 },
  workers: { ok: true, runs: [{ task: 1, station: "實作" as never, started_at: "x" }], limit: 4 },
  quota: {
    rest: { state: "ok", remaining: 400, limit: 5000, reset_at: "2026-12-11T11:40:00Z" },
    graphql: { state: "ok", remaining: 0, limit: 5000, reset_at: "2026-12-11T11:40:00Z" },
  },
  claude: { ok: true, today: { cost: 145, tokens: 374_000_000 }, avg7: null },
  machine: { ok: true, cpu: { now: 37, avg: 37, minutes: 5 }, memory: { percent: 25, used_gb: 4, total_gb: 16 } },
};

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers forceColorScheme="light">{node}</Providers>);
  });
  return host;
}

describe("UsageMenuSection", () => {
  it("六行依序，標題旁有狀態，沒有更新時間", async () => {
    const h = await mount(<UsageMenuSection state={{ usage, stale: false }} />);
    const names = [...h.querySelectorAll(".usage-name")].map((e) => e.textContent);
    expect(names).toEqual(["工人", "REST", "GraphQL", "CPU", "記憶體", "Claude 今日"]);
    expect(h.querySelector('[data-usage="status"]')!.textContent).toBe("執行中");
    expect(h.textContent).toContain("1 / 4");
    expect(h.textContent).toContain("$145 · 374M tokens");
    expect(h.textContent).not.toMatch(/更新|截至/);
  });

  it("前五行有進度條，Claude 沒有", async () => {
    const h = await mount(<UsageMenuSection state={{ usage, stale: false }} />);
    expect(h.querySelectorAll('[role="progressbar"]').length).toBe(5);
    expect(h.querySelector('[data-usage="claude"] [role="progressbar"]')).toBeNull();
  });

  it("REST 4600 黃、GraphQL 用完紅", async () => {
    const h = await mount(<UsageMenuSection state={{ usage, stale: false }} />);
    expect(h.querySelector('[data-usage="rest"]')!.getAttribute("data-tone")).toBe("warn");
    expect(h.querySelector('[data-usage="graphql"]')!.getAttribute("data-tone")).toBe("full");
  });

  it("從沒讀到：讀取中，沒有條；失敗：讀取失敗", async () => {
    const a = await mount(<UsageMenuSection state={{ usage: null, stale: false }} />);
    expect(a.querySelector('[role="status"]')!.getAttribute("aria-label")).toBe("讀取中");
    expect(a.querySelector('[role="status"] .skel')).not.toBeNull();
    expect(a.textContent).not.toContain("讀取中");
    // 名稱已知，直接寫出來；數值與條才是占位塊
    expect([...a.querySelectorAll(".usage-name")].map((e) => e.textContent)).toEqual(["工人", "REST", "GraphQL", "CPU", "記憶體", "Claude 今日"]);
    for (const k of ["workers", "rest", "graphql", "cpu", "memory"]) {
      expect(a.querySelectorAll(`[data-usage="${k}"] .skel`).length, k).toBe(2);
    }
    expect(a.querySelectorAll('[data-usage="claude"] .skel').length).toBe(1);
    expect(a.querySelectorAll('[role="progressbar"]').length).toBe(0);
    const b = await mount(<UsageMenuSection state={{ usage: null, stale: true }} />);
    expect(b.querySelector('[data-usage="status"]')!.textContent).toBe("讀取失敗");
    expect(b.querySelector(".skel")).toBeNull();
    expect(b.querySelector('[role="status"]')).toBeNull();
  });

  it("stale：標題旁讀取失敗，數字保留", async () => {
    const h = await mount(<UsageMenuSection state={{ usage, stale: true }} />);
    expect(h.querySelector('[data-usage="status"]')!.textContent).toBe("讀取失敗");
    expect(h.textContent).toContain("1 / 4");
  });

  it("某塊 ok:false 只有那一行寫讀取失敗", async () => {
    const bad: UsageState = { usage: { ...usage, claude: { ok: false, today: { cost: 0, tokens: 0 }, avg7: null } }, stale: false };
    const h = await mount(<UsageMenuSection state={bad} />);
    expect(h.querySelector('[data-usage="claude"]')!.textContent).toContain("讀取失敗");
    expect(h.querySelector('[data-usage="rest"]')!.textContent).not.toContain("讀取失敗");
  });
});

describe("RepoChip 與用量區", () => {
  const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };

  it("開了才畫用量區；開關回報給外層", async () => {
    const seen: boolean[] = [];
    const h = await mount(<RepoChip info={info} usage={{ usage, stale: false }} onOpenChange={(o) => seen.push(o)} />);
    expect(h.querySelector(".usage-menu")).toBeNull();
    expect(seen).toEqual([false]);
    await act(async () => h.querySelector<HTMLButtonElement>(".repo-chip-button")!.click());
    expect(h.querySelector(".usage-menu")).not.toBeNull();
    expect(seen).toEqual([false, true]);
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(seen).toEqual([false, true, false]);
  });
});
