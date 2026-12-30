// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AddressesResponse, MachineRow, MachinesResponse } from "../../shared/machines.ts";
import type { UsageResponse } from "../../shared/model.ts";
import { MachinesProvider } from "../machines/MachinesContext.tsx";
import { MobileUsageSection } from "../mobile/MobileUsageSection.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { UsageState } from "../usage/useUsage.ts";
import styles from "./MachinesTable.module.css";
import { UsageMenuSection } from "./UsageMenuSection.tsx";

// 位址介面的假回應。每一條測試可以換掉。
let addresses: AddressesResponse["addresses"];
let fetchSpy: ReturnType<typeof vi.fn<(url: string) => Promise<Response>>>;

beforeEach(() => {
  addresses = { main: "192.0.2.10", h0: "192.0.2.20" };
  fetchSpy = vi.fn(async (_url: string) => ({ ok: true, json: async () => ({ addresses }) }) as Response);
  vi.stubGlobal("fetch", fetchSpy);
});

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
  vi.unstubAllGlobals();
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

async function mountLive(node: ReactNode, machines: MachinesResponse | null) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (next: ReactNode, data: MachinesResponse | null): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <MachinesProvider value={data}>{next}</MachinesProvider>
        </Providers>,
      );
    });
  };
  await render(node, machines);
  return { host, render };
}

const mount = async (node: ReactNode, machines: MachinesResponse | null): Promise<HTMLElement> => (await mountLive(node, machines)).host;

// 每一列位址那一行的字，照列的順序。沒有那一行是 null。
const addressLines = (h: HTMLElement): (string | null)[] =>
  machineRows(h).map((r) => r.querySelector("th [data-machine-address]")?.textContent ?? null);

const ready: UsageState = { usage, stale: false };
const head = (h: HTMLElement): string[] => [...h.querySelectorAll("thead th")].map((e) => e.textContent ?? "");
const machineRows = (h: HTMLElement): HTMLElement[] => [...h.querySelectorAll<HTMLElement>("tbody tr")];
const bars = (h: HTMLElement): number => h.querySelectorAll('[role="progressbar"]').length;

describe("有位址那一行時的欄寬與置中", () => {
  const css = readFileSync(join(import.meta.dirname, "MachinesTable.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (selector: string): string => new RegExp(`${selector}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("名稱欄固定 96 px，整列上下置中", () => {
    expect(rule("\\.addressed thead th:first-child")).toMatch(/\bwidth: 96px;/);
    expect(rule("\\.addressed tbody th,\\s*\\.addressed tbody td")).toMatch(/vertical-align: middle;/);
    // 後面三欄不寫寬度，固定版面自己平分。
    expect(css.match(/\bwidth:/g)).toHaveLength(1);
  });
});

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
        ["主機192.0.2.10", "4 / 4", "78%", "42%"],
        ["輔機192.0.2.20", "2 / 4", "39%", "31%"],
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
      expect(helper.textContent).toMatch(/^輔機192\.0\.2\.20連不上，最後看到 \d\d:\d\d$/);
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

    it("每一台名稱的下一行寫位址介面同一鍵的值", async () => {
      addresses = { main: "192.0.2.11", h0: "192.0.2.21", h1: "192.0.2.31" };
      const three: MachinesResponse = { machines: [row("main", "主機"), row("h0", "輔機 A"), row("h1", "輔機 B")], tasks: [] };
      const h = await mount(section(ready), three);
      expect(addressLines(h)).toEqual(["192.0.2.11", "192.0.2.21", "192.0.2.31"]);
      expect(fetchSpy.mock.calls.map((c) => c[0])).toEqual(["/api/machines/addresses"]);
      expect(h.querySelector("table")!.classList.contains(styles["addressed"]!)).toBe(true);
    });

    it.each([
      ["連不上", { state: "lost" as const, last_seen: "2026-12-03T20:15:00Z" }],
      ["讀取中", { state: "loading" as const }],
      ["讀取失敗", { state: "unreadable" as const }],
      ["過舊", { stale: true }],
    ])("輔機%s時位址照樣寫", async (_what, over) => {
      const h = await mount(section(ready), { machines: [row("main", "主機"), row("h0", "輔機", over)], tasks: [] });
      expect(addressLines(h)).toEqual(["192.0.2.10", "192.0.2.20"]);
    });

    it("讀不到的那一台寫「位址讀取失敗」", async () => {
      addresses = { main: null, h0: "192.0.2.20" };
      const h = await mount(section(ready), two);
      expect(addressLines(h)).toEqual(["位址讀取失敗", "192.0.2.20"]);
    });

    it("位址還沒讀到：第二行在、是空的，欄寬先照有位址排", async () => {
      fetchSpy.mockImplementation(() => new Promise<Response>(() => {}));
      const h = await mount(section(ready), two);
      expect(addressLines(h)).toEqual(["", ""]);
      expect(h.querySelector("table")!.classList.contains(styles["addressed"]!)).toBe(true);
    });

    it("開著期間資料重讀好幾輪，位址介面只被叫 1 次", async () => {
      const { host, render } = await mountLive(section(ready), two);
      for (let i = 1; i <= 5; i += 1) {
        const next: UsageState = { usage: { ...usage }, stale: false };
        await render(section(next), { machines: [row("main", "主機"), row("h0", "輔機", { running: i % 4 })], tasks: [] });
      }
      expect(machineRows(host)[1]!.children[1]!.textContent).toBe("1 / 4");
      expect(addressLines(host)).toEqual(["192.0.2.10", "192.0.2.20"]);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("沒有輔機不讀位址", async () => {
      const h = await mount(section(ready), { machines: [], tasks: [] });
      expect(h.querySelector("[data-machine-address]")).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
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
