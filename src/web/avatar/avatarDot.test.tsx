// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { MachineRow, MachinesResponse } from "../../shared/machines.ts";
import type { Console } from "../../shared/model.ts";
import { MachinesProvider } from "../machines/MachinesContext.tsx";
import { MobileAvatar } from "../mobile/MobileAvatar.tsx";
import { RepoChip } from "../nav/RepoChip.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { UsageMenuProvider } from "../usage/UsageMenuContext.tsx";
import type { VersionState } from "../version/useVersion.ts";
import { VersionProvider } from "../version/VersionContext.tsx";
import { anyLost, avatarDot } from "./avatarDot.ts";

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

const row = (key: string, state: MachineRow["state"] = "ok"): MachineRow => ({
  key,
  label: key === "main" ? "主機" : "輔機",
  state,
  slots: 4,
  running: 0,
  last_seen: null,
  stale: false,
  cpu: null,
  memory: null,
});
const machines = (...states: MachineRow["state"][]): MachinesResponse => ({
  machines: [row("main"), ...states.map((s, i) => row(`h${i}`, s))],
  tasks: [],
});

describe("avatarDot：一次只亮一個", () => {
  it("紅、橘、藍、沒有", () => {
    expect(avatarDot({ hasCredential: false, lost: false, newVersion: false })).toBe("credential");
    expect(avatarDot({ hasCredential: true, lost: true, newVersion: false })).toBe("lost");
    expect(avatarDot({ hasCredential: true, lost: false, newVersion: true })).toBe("new");
    expect(avatarDot({ hasCredential: true, lost: false, newVersion: false })).toBeNull();
  });
  it("沒有憑證蓋過其他；連不上蓋過新版本", () => {
    expect(avatarDot({ hasCredential: false, lost: true, newVersion: true })).toBe("credential");
    expect(avatarDot({ hasCredential: true, lost: true, newVersion: true })).toBe("lost");
  });
  it("任何一台輔機連不上才算；讀取中、讀取失敗、還沒讀到不算", () => {
    expect(anyLost(machines("ok", "lost"))).toBe(true);
    expect(anyLost(machines("ok", "loading", "unreadable"))).toBe(false);
    expect(anyLost({ machines: [], tasks: [] })).toBe(false);
    expect(anyLost(null)).toBe(false);
  });
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const C1 = "a".repeat(40);
const C2 = "b".repeat(40);
const newer: VersionState = {
  loaded: { commit: C1, merged_at: "2026-01-01T10:05:00Z", url: `https://github.com/o/r/commit/${C1}` },
  current: { commit: C2, merged_at: "2026-01-02T11:30:00Z", url: `https://github.com/o/r/commit/${C2}` },
};

async function mount(node: ReactNode, m: MachinesResponse | null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <MachinesProvider value={m}>{node}</MachinesProvider>
      </Providers>,
    );
  });
  return host;
}

const chips: [string, (i: Console) => ReactNode, string][] = [
  ["電腦版", (i) => <RepoChip info={i} version={newer} />, ".repo-chip-dot"],
  [
    "手機版",
    (i) => (
      <VersionProvider value={newer}>
        <UsageMenuProvider value={{ state: { usage: null, stale: false }, onOpenChange: () => {} }}>
          <MobileAvatar info={i} />
        </UsageMenuProvider>
      </VersionProvider>
    ),
    ".m-avatar-dot",
  ],
];

for (const [name, chip, selector] of chips) {
  describe(`${name}頭像的點`, () => {
    const labels = (h: HTMLElement): (string | null)[] => [...h.querySelectorAll(selector)].map((e) => e.getAttribute("aria-label"));

    it("連不上而有新版本：選單沒打開就亮橘點，只有一個", async () => {
      const h = await mount(chip(info), machines("lost"));
      expect(labels(h)).toEqual(["輔機連不上"]);
    });
    it("沒有憑證而且連不上：只亮紅點", async () => {
      const h = await mount(chip({ ...info, has_credential: false }), machines("lost"));
      expect(labels(h)).toEqual(["沒有憑證"]);
    });
    it("都連得到：照舊亮藍點", async () => {
      const h = await mount(chip(info), machines("ok"));
      expect(labels(h)).toEqual(["有新版本"]);
    });
  });
}
