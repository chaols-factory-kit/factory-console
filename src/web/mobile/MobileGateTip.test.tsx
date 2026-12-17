// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PendingGate } from "../../shared/gate-notify.ts";
import type { NotificationItem } from "../../shared/notify.ts";
import { IDLE_FEED } from "../notify/Bell.tsx";
import { GateTip } from "../notify/GateTip.tsx";
import type { ToastBatch } from "../notify/matchToast.ts";
import type { BellFeed } from "../notify/useBellFeed.ts";
import { Providers } from "../Providers.tsx";
import type { Route } from "../route.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileShell } from "./MobileShell.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const NOW = "2026-01-02T03:04:05.000Z";
const gate: PendingGate = { number: 7, title: "標題7", gate: "驗證關卡", key: "7:驗證關卡", handling: "owner" };
const toast: ToastBatch = { gates: [gate], problems: [] };
const item: NotificationItem = {
  id: "7.decision.1",
  number: 7,
  title: "標題7",
  kind: "decision",
  level: null,
  from: { type: "box", box: "審查" },
  to: { type: "box", box: "驗證關卡" },
  reason: null,
  at: "2026-01-02T03:00:00.000Z",
  handled: null,
};
const feed: BellFeed = { ...IDLE_FEED, latest: vi.fn(async () => ({ items: [item], now: NOW })) };

async function mount(route: Route, t: ToastBatch | null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <MobileShell route={route} feed={feed} toast={t}>
          <p>內容</p>
        </MobileShell>
      </Providers>,
    );
  });
  return host;
}

const ROUTES: Route[] = [
  { page: "m-home" },
  { page: "m-line" },
  { page: "m-done" },
  { page: "m-specs" },
  { page: "m-more" },
  { page: "m-learn", lesson: null } as Route,
];

describe("手機頁內提示", () => {
  it.each(ROUTES.map((r) => [r.page, r] as const))("%s 頁畫得出提示，位置在頂端與內容之間", async (_n, route) => {
    const host = await mount(route, toast);
    const tip = host.querySelector(".gate-tip");
    expect(tip).not.toBeNull();
    expect(tip!.previousElementSibling?.className).toBe("m-header");
    expect(tip!.nextElementSibling?.className).toBe("m-main");
  });

  it("沒有 toast 就不畫", async () => {
    const host = await mount({ page: "m-home" }, null);
    expect(host.querySelector(".gate-tip")).toBeNull();
  });

  it("提示裡沒有「允許桌面通知」與「瀏覽器已拒絕桌面通知」", async () => {
    const host = await mount({ page: "m-home" }, toast);
    const text = host.querySelector(".gate-tip")!.textContent ?? "";
    expect(text).not.toContain("允許桌面通知");
    expect(text).not.toContain("瀏覽器已拒絕桌面通知");
    expect(host.querySelector(".gate-tip-foot")).toBeNull();
  });

  it("按叉後提示收起", async () => {
    const host = await mount({ page: "m-home" }, toast);
    await act(async () => host.querySelector<HTMLElement>(".gate-tip-close")!.click());
    expect(host.querySelector(".gate-tip")).toBeNull();
  });
});

describe("GateTip hideDesktopAllow", () => {
  async function tip(permission: "default" | "denied", hide: boolean): Promise<string> {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <GateTip toast={toast} feed={feed} permission={permission} hideDesktopAllow={hide} />
        </Providers>,
      );
    });
    return host.querySelector(".gate-tip")?.textContent ?? "";
  }

  it("不帶旗標：電腦版照舊畫那一行", async () => {
    expect(await tip("default", false)).toContain("允許桌面通知");
    expect(await tip("denied", false)).toContain("瀏覽器已拒絕桌面通知");
  });

  it("帶旗標：兩種都不畫", async () => {
    expect(await tip("default", true)).not.toContain("允許桌面通知");
    expect(await tip("denied", true)).not.toContain("瀏覽器已拒絕桌面通知");
  });
});
