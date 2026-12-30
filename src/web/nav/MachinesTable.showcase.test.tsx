// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MachineRow, MachinesResponse } from "../../shared/machines.ts";
import type { UsageResponse } from "../../shared/model.ts";
import { MachinesProvider } from "../machines/MachinesContext.tsx";
import { MobileUsageSection } from "../mobile/MobileUsageSection.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { UsageState } from "../usage/useUsage.ts";
import styles from "./MachinesTable.module.css";
import { UsageMenuSection } from "./UsageMenuSection.tsx";

vi.mock("../showcase/flag.ts", () => ({ SHOWCASE: true }));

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

// 快照的 /api/usage 沒有 machine；/api/machines 的 cpu、memory 是 null。
const usage: UsageResponse = {
  cooldown: { ok: true, minutes_left: 0 },
  workers: { ok: true, runs: [], limit: 4 },
  quota: { rest: { state: "none" }, graphql: { state: "none" } },
  claude: { ok: true, today: { cost: 1, tokens: 1 }, avg7: null },
};
const row = (key: string, label: string, over: Partial<MachineRow> = {}): MachineRow => ({
  key,
  label,
  state: "ok",
  slots: 4,
  running: 0,
  last_seen: null,
  stale: false,
  cpu: null,
  memory: null,
  ...over,
});
const two: MachinesResponse = { machines: [row("main", "主機"), row("h0", "輔機", { stale: true })], tasks: [] };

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

const state: UsageState = { usage, stale: false };

for (const [name, section] of [
  ["電腦版", <UsageMenuSection state={state} />],
  ["手機版", <MobileUsageSection state={state} />],
] as const) {
  describe(`展示版的${name}選單`, () => {
    it("單台：CPU、記憶體寫不提供", async () => {
      const h = await mount(section, null);
      for (const key of ["cpu", "memory"]) {
        const r = h.querySelector(`[data-usage="${key}"]`)!;
        expect(r.textContent).toContain("不提供");
        expect(r.textContent).not.toContain("讀取失敗");
        expect(r.querySelector('[role="progressbar"]')).toBeNull();
      }
    });

    it("多台：每一台的 CPU、記憶體寫不提供，不寫讀取失敗或過舊", async () => {
      const h = await mount(section, two);
      expect([...h.querySelectorAll("tbody tr")].map((r) => [...r.children].map((c) => c.textContent))).toEqual([
        ["主機", "0 / 4", "不提供", "不提供"],
        ["輔機", "0 / 4", "不提供", "不提供"],
      ]);
    });

    it("多台：只寫名稱，沒有位址那一行，欄寬照舊，一次請求都沒有", async () => {
      const fetch = vi.fn();
      vi.stubGlobal("fetch", fetch);
      const h = await mount(section, two);
      expect(h.querySelector("[data-machine-address]")).toBeNull();
      expect(h.textContent).not.toContain("位址讀取失敗");
      expect(h.querySelector("table")!.classList.contains(styles["addressed"]!)).toBe(false);
      expect(fetch).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
    });
  });
}
