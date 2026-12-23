// @vitest-environment jsdom
import { act, useEffect } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PendingGate } from "../../shared/gate-notify.ts";
import type { NotificationItem } from "../../shared/notify.ts";
import { Providers } from "../Providers.tsx";
import { IDLE_FEED } from "../notify/Bell.tsx";
import { GateTip } from "../notify/GateTip.tsx";
import type { ToastBatch } from "../notify/matchToast.ts";
import type { BellFeed } from "../notify/useBellFeed.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { OK_MS, SendFeedProvider, useSendFeed, type SendFeedApi } from "./SendFeed.tsx";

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
  vi.useRealTimers();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const NOW = "2026-01-02T03:04:05.000Z";
const gate: PendingGate = { number: 7, title: "標題7", gate: "驗證關卡", key: "7:驗證關卡", handling: "owner" };
const toast: ToastBatch = { gates: [gate], problems: [] };
const note: NotificationItem = {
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
const feed: BellFeed = { ...IDLE_FEED, latest: vi.fn(async () => ({ items: [note], now: NOW })) };

let api: SendFeedApi;
function Grab(): null {
  const a = useSendFeed();
  useEffect(() => {
    api = a;
  });
  return null;
}

async function mount(t: ToastBatch | null, f: BellFeed | null = feed): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <SendFeedProvider>
          <Grab />
          <GateTip toast={t} feed={f ?? undefined} permission="granted" />
        </SendFeedProvider>
      </Providers>,
    );
  });
  return host;
}

const send = async (key: string, label: string, ok: boolean, task: number | null = 5): Promise<number> => {
  let id = 0;
  await act(async () => {
    id = api.begin({ task, actionKey: key, label });
  });
  await act(async () => api.settle(id, ok ? { ok: true } : { ok: false, error: `原因${key}` }));
  return id;
};
const sec = (host: HTMLElement, name: string): Element | null => host.querySelector(`[data-section="${name}"]`);
const click = (el: Element): Promise<void> => act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));

describe("卡的兩段", () => {
  it("沒有任何東西時不畫卡", async () => {
    const host = await mount(null);
    expect(host.querySelector(".gate-tip")).toBeNull();
  });

  it("只有送出的結果：沒有「工廠來的」", async () => {
    const host = await mount(null);
    await send("5:a", "核准", true);
    expect(sec(host, "sent")).not.toBeNull();
    expect(sec(host, "factory")).toBeNull();
    expect(host.textContent).not.toContain("工廠來的");
  });

  it("只有關卡通知：沒有「你送出的」", async () => {
    const host = await mount(toast);
    expect(sec(host, "factory")).not.toBeNull();
    expect(sec(host, "sent")).toBeNull();
    expect(host.textContent).not.toContain("你送出的");
  });

  it("兩段同時有", async () => {
    const host = await mount(toast);
    await send("5:a", "核准", false);
    expect(sec(host, "sent")).not.toBeNull();
    expect(sec(host, "factory")).not.toBeNull();
    expect(host.querySelectorAll(".gate-tip").length).toBe(1);
  });

  it("沒給 feed：只畫上段", async () => {
    const host = await mount(toast, null);
    expect(host.querySelector(".gate-tip")).toBeNull();
    await send("5:a", "核准", false);
    expect(sec(host, "sent")).not.toBeNull();
    expect(sec(host, "factory")).toBeNull();
  });

  it("失敗的在最上面，寫原因與任務編號", async () => {
    const host = await mount(null);
    await send("5:a", "核准", true);
    await send("5:b", "退回", false);
    const rows = [...host.querySelectorAll("[data-send-row]")].map((r) => r.getAttribute("data-send-row"));
    expect(rows).toEqual(["fail", "ok"]);
    expect(host.textContent).toContain("送出失敗：退回");
    expect(host.textContent).toContain("原因5:b");
    expect(host.textContent).toContain("#5");
  });
});

describe("叉與收掉", () => {
  it("右上角的叉關整張", async () => {
    const host = await mount(toast);
    await send("5:a", "核准", false);
    await click(host.querySelector(".gate-tip-close")!);
    expect(host.querySelector(".gate-tip")).toBeNull();
  });

  it("失敗列的叉只關那一列", async () => {
    const host = await mount(null);
    await send("5:a", "核准", false);
    await send("5:b", "退回", false);
    await click(host.querySelector("[data-send-row=fail] button")!);
    expect(host.querySelectorAll("[data-send-row]").length).toBe(1);
    expect(host.querySelector(".gate-tip")).not.toBeNull();
  });

  it("最後一列成功的移除後卡收掉", async () => {
    vi.useFakeTimers();
    const host = await mount(null);
    await send("5:a", "核准", true);
    expect(host.querySelector(".gate-tip")).not.toBeNull();
    await act(async () => void vi.advanceTimersByTime(OK_MS + 10));
    expect(host.querySelector(".gate-tip")).toBeNull();
  });

  it("有失敗列時不自動關整張卡", async () => {
    vi.useFakeTimers();
    const host = await mount(null);
    await send("5:a", "核准", false);
    await act(async () => void vi.advanceTimersByTime(60_000));
    expect(host.querySelector(".gate-tip")).not.toBeNull();
  });
});

describe("超過三列", () => {
  it("出現「還有 N 則」，點了展開", async () => {
    const host = await mount(null);
    for (let i = 0; i < 5; i++) await send(`5:k${i}`, `動作${i}`, false);
    expect(host.querySelectorAll("[data-send-row]").length).toBe(3);
    const more = [...host.querySelectorAll("button")].find((b) => b.textContent === "還有 2 則")!;
    expect(more).toBeDefined();
    await click(more);
    expect(host.querySelectorAll("[data-send-row]").length).toBe(5);
    expect(host.textContent).not.toContain("還有 2 則");
  });
});
