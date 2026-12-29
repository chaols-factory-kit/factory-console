// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { MachineRow, MachinesResponse } from "../../shared/machines.ts";
import type { UsageResponse } from "../../shared/model.ts";
import { MachinesProvider } from "../machines/MachinesContext.tsx";
import { MobileUsageSection } from "../mobile/MobileUsageSection.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { UsageState } from "../usage/useUsage.ts";
import { UsageMenuSection } from "./UsageMenuSection.tsx";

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
});

const usage: UsageResponse = {
  cooldown: { ok: true, minutes_left: 0 },
  workers: { ok: true, runs: [{ task: 1, station: "實作" as never, started_at: "x" }], limit: 4 },
  quota: {
    rest: { state: "ok", remaining: 4100, limit: 5000, reset_at: "2026-12-11T11:40:00Z" },
    graphql: { state: "ok", remaining: 4900, limit: 5000, reset_at: "2026-12-11T11:40:00Z" },
  },
  claude: { ok: true, today: { cost: 170, tokens: 396_000_000 }, avg7: null },
  machine: { ok: true, cpu: { now: 78, avg: 70, minutes: 5 }, memory: { percent: 42, used_gb: 6.7, total_gb: 16 } },
};

const row = (key: string, label: string, over: Partial<MachineRow> = {}): MachineRow => ({
  key,
  label,
  state: "ok",
  slots: 4,
  running: key === "main" ? 4 : 2,
  last_seen: null,
  stale: false,
  cpu: key === "main" ? null : 39,
  memory: key === "main" ? null : 31,
  ...over,
});
const two: MachinesResponse = { machines: [row("main", "主機"), row("h0", "輔機")], tasks: [] };
const lost: MachinesResponse = {
  machines: [row("main", "主機"), row("h0", "輔機", { state: "lost", last_seen: "2026-12-03T20:15:00Z" })],
  tasks: [],
};

async function mount(node: ReactNode, machines: MachinesResponse | null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <MachinesProvider value={machines}>{node}</MachinesProvider>
      </Providers>,
    );
  });
  return host;
}

const ready: UsageState = { usage, stale: false };
const head = (h: HTMLElement): string[] => [...h.querySelectorAll("thead th")].map((e) => e.textContent ?? "");
const machineRows = (h: HTMLElement): HTMLElement[] => [...h.querySelectorAll<HTMLElement>("tbody tr")];
const bars = (h: HTMLElement): number => h.querySelectorAll('[role="progressbar"]').length;

for (const [name, section] of [
  ["電腦版", (state: UsageState) => <UsageMenuSection state={state} />],
  ["手機版", (state: UsageState) => <MobileUsageSection state={state} />],
] as const) {
  describe(`${name}選單的機器`, () => {
    it("有輔機：「機器」一台一列，下面是「共用」；沒有即時用量、執行中", async () => {
      const h = await mount(section(ready), two);
      expect(h.querySelector('[aria-label="機器"]')).not.toBeNull();
      expect(h.querySelector('[aria-label="共用"]')).not.toBeNull();
      expect(head(h)).toEqual(["", "工人", "CPU", "記憶體"]);
      expect(machineRows(h).map((r) => [...r.children].map((c) => c.textContent))).toEqual([
        ["主機", "4 / 4", "78%", "42%"],
        ["輔機", "2 / 4", "39%", "31%"],
      ]);
      expect(h.textContent).not.toMatch(/即時用量|執行中|閒置/);
      expect([...h.querySelectorAll("[data-usage]")].map((e) => e.getAttribute("data-usage"))).toEqual(["rest", "graphql", "claude"]);
      expect(h.textContent).toContain("$170 · 396M tokens");
      // 表裡 6 條，共用的 REST、GraphQL 2 條。
      expect(bars(h.querySelector("table")!)).toBe(6);
      expect(bars(h)).toBe(8);
    });

    it("連不上那一列只寫紅字，沒有條", async () => {
      const h = await mount(section(ready), lost);
      const helper = machineRows(h)[1]!;
      expect(helper.textContent).toMatch(/^輔機連不上，最後看到 \d\d:\d\d$/);
      expect(helper.querySelector("td")!.getAttribute("colspan")).toBe("3");
      expect(helper.querySelector(".usage-failed")).not.toBeNull();
      expect(bars(helper)).toBe(0);
    });

    it("冷卻中寫在「機器」標題右邊", async () => {
      const h = await mount(section({ usage: { ...usage, cooldown: { ok: true, minutes_left: 12 } }, stale: false }), two);
      const status = h.querySelector('[aria-label="機器"] [data-usage="status"]')!;
      expect(status.textContent).toBe("冷卻中 12 分");
      expect(status.className).toContain("usage-status-error");
    });

    it("用量還在讀：照樣是機器的版面，主機的 CPU、記憶體與共用是占位塊", async () => {
      const h = await mount(section({ usage: null, stale: false }), two);
      expect(h.textContent).not.toContain("即時用量");
      expect(machineRows(h)[0]!.querySelectorAll(".skel").length).toBe(2);
      expect(machineRows(h)[1]!.querySelectorAll(".skel").length).toBe(0);
      expect(h.querySelector('[aria-label="共用"] [role="status"] .skel')).not.toBeNull();
    });

    it("沒有輔機（空清單或還沒讀到）：跟現在一樣", async () => {
      for (const machines of [null, { machines: [], tasks: [] }]) {
        document.body.innerHTML = "";
        const h = await mount(section(ready), machines);
        expect(h.querySelector("table")).toBeNull();
        expect(h.textContent).toContain("即時用量");
        expect([...h.querySelectorAll("[data-usage]")].map((e) => e.getAttribute("data-usage"))).toEqual(["status", "workers", "rest", "graphql", "cpu", "memory", "claude"]);
      }
    });
  });
}
