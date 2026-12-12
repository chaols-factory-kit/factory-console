// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PendingGate } from "../../shared/gate-notify.ts";
import type { NotificationItem } from "../../shared/notify.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Bell, IDLE_FEED } from "./Bell.tsx";
import type { DesktopState } from "./desktop.ts";
import { GateTip } from "./GateTip.tsx";
import type { ToastBatch } from "./matchToast.ts";
import { OPEN_BELL_EVENT } from "./openBell.ts";
import type { BellFeed } from "./useBellFeed.ts";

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
  vi.unstubAllGlobals();
});

const NOW = "2026-01-02T03:04:05.000Z";
const gate = (number: number, g: PendingGate["gate"] = "驗證關卡"): PendingGate => ({
  number,
  title: `標題${number}`,
  gate: g,
  key: `${number}:${g}`,
  handling: "owner",
});
const item = (number: number, kind: NotificationItem["kind"] = "decision", title = `標題${number}`): NotificationItem => ({
  id: `${number}.${kind}.1`,
  number,
  title,
  kind,
  level: null,
  from: { type: "box", box: "審查" },
  to: { type: "box", box: "驗證關卡" },
  reason: kind === "problem" ? "測試失敗" : null,
  at: "2026-01-02T03:00:00.000Z",
  handled: null,
});
const toastOf = (...numbers: number[]): ToastBatch => ({ gates: numbers.map((n) => gate(n)), problems: [] });

type Latest = BellFeed["latest"];
const feedOf = (latest: Latest, extra: Partial<BellFeed> = {}): BellFeed => ({ ...IDLE_FEED, latest, ...extra });
const feedWith = (items: NotificationItem[], extra: Partial<BellFeed> = {}): BellFeed =>
  feedOf(vi.fn(async () => ({ items, now: NOW })), extra);

async function mount(
  toast: ToastBatch | null,
  feed: BellFeed,
  permission: DesktopState = "granted",
  withBell = false,
): Promise<{ host: HTMLElement; rerender: (t: ToastBatch | null, f?: BellFeed) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = (t: ToastBatch | null, f: BellFeed = feed): Promise<void> =>
    act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          {withBell ? <Bell feed={f} /> : null}
          <GateTip toast={t} feed={f} permission={permission} />
        </Providers>,
      );
    });
  await render(toast);
  return { host, rerender: render };
}

const click = (el: Element): Promise<void> => act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
const buttons = (host: HTMLElement): string[] => [...host.querySelectorAll(".gate-tip button")].map((b) => b.textContent ?? "");

describe("GateTip 內容", () => {
  it("沒有 toast 不畫、也不取資料", async () => {
    const feed = feedWith([]);
    const { host } = await mount(null, feed);
    expect(host.querySelector(".gate-tip")).toBeNull();
    expect(feed.latest).not.toHaveBeenCalled();
  });

  it("一筆：role=status、標題列只寫「新通知」沒有筆數、一列 BellRow", async () => {
    const { host } = await mount(toastOf(109), feedWith([item(109, "decision", "某標題")]));
    const box = host.querySelector(".gate-tip")!;
    expect(box.getAttribute("role")).toBe("status");
    expect(box.querySelector(".gate-tip-head")!.textContent).toContain("新通知");
    expect(box.querySelector(".gate-tip-head")!.textContent).not.toMatch(/\d+ 筆/);
    expect(box.querySelectorAll(".bell-row")).toHaveLength(1);
    expect(box.textContent).toContain("#109");
    expect(box.textContent).toContain("某標題");
    expect(box.querySelector(".gate-tip-more")).toBeNull();
  });

  it("兩筆：標題列接筆數", async () => {
    const { host } = await mount(toastOf(1, 2), feedWith([item(1), item(2)]));
    expect(host.querySelector(".gate-tip-head")!.textContent).toContain("2 筆");
  });

  it("四筆：三列加「還有 1 筆」，第四筆不畫", async () => {
    const { host } = await mount(toastOf(1, 2, 3, 4), feedWith([item(1), item(2), item(3), item(4)]));
    expect(host.querySelectorAll(".gate-tip .bell-row")).toHaveLength(3);
    expect(host.querySelector(".gate-tip-more")!.textContent).toBe("還有 1 筆");
    expect(host.querySelector(".gate-tip-head")!.textContent).toContain("4 筆");
    expect(host.querySelector(".gate-tip")!.textContent).not.toContain("#4");
  });

  it("三筆：沒有「還有」", async () => {
    const { host } = await mount(toastOf(1, 2, 3), feedWith([item(1), item(2), item(3)]));
    expect(host.querySelector(".gate-tip-more")).toBeNull();
  });

  it("出問題的一筆：到哪裡那一格寫原因", async () => {
    const { host } = await mount({ gates: [], problems: [5] }, feedWith([item(5, "problem")]));
    expect(host.querySelector(".gate-tip .kind-fail")).not.toBeNull();
    expect(host.querySelector(".gate-tip .bell-to")!.textContent).toContain("測試失敗");
  });

  it("列不畫未讀紫底與紫點，但列寬的空 <i /> 在", async () => {
    const { host } = await mount(toastOf(1), feedWith([item(1)]));
    const row = host.querySelector(".gate-tip .bell-row")!;
    expect(row.classList.contains("is-unread")).toBe(false);
    expect(row.querySelector(".bell-unread-dot")).toBeNull();
    expect(row.querySelector(".bell-end > i")).not.toBeNull();
  });

  it("配不到（自動通過等）：不畫", async () => {
    const { host } = await mount(toastOf(1), feedWith([item(2)]));
    expect(host.querySelector(".gate-tip")).toBeNull();
  });

  it("取資料失敗與取資料中都不畫", async () => {
    const failed = await mount(toastOf(1), feedOf(vi.fn(() => Promise.reject(new Error("讀取失敗")))));
    expect(failed.host.querySelector(".gate-tip")).toBeNull();
    document.body.innerHTML = "";
    const pending = await mount(toastOf(1), feedOf(() => new Promise<never>(() => {})));
    expect(pending.host.querySelector(".gate-tip")).toBeNull();
  });

  it("標題空字串寫（沒有標題）", async () => {
    const { host } = await mount(toastOf(5), feedWith([item(5, "decision", "")]));
    expect(host.textContent).toContain("（沒有標題）");
  });
});

describe("GateTip 權限", () => {
  it("granted：沒有最下面一行、沒有允許按鈕", async () => {
    const { host } = await mount(toastOf(1), feedWith([item(1)]), "granted");
    expect(host.querySelector(".gate-tip-foot")).toBeNull();
    expect(buttons(host)).toEqual([""]); // 只有叉
  });

  it("default：說明加「允許桌面通知」", async () => {
    const { host } = await mount(toastOf(1), feedWith([item(1)]), "default");
    expect(host.querySelector(".gate-tip-foot")!.textContent).toContain("控制台沒開在前面也想知道？");
    expect(buttons(host)).toContain("允許桌面通知");
  });

  it("denied：寫已拒絕、沒有按鈕", async () => {
    const { host } = await mount(toastOf(1), feedWith([item(1)]), "denied");
    expect(host.querySelector(".gate-tip-foot")!.textContent).toContain("瀏覽器已拒絕桌面通知");
    expect(buttons(host)).not.toContain("允許桌面通知");
  });

  it("按允許只呼叫 Notification.requestPermission()", async () => {
    const request = vi.fn(async () => "granted");
    vi.stubGlobal("Notification", { permission: "default", requestPermission: request });
    const feed = feedWith([item(1)]);
    const { host } = await mount(toastOf(1), feed, "default");
    expect(request).not.toHaveBeenCalled();
    const btn = [...host.querySelectorAll(".gate-tip button")].find((b) => b.textContent === "允許桌面通知")!;
    await click(btn);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("GateTip 叉、取代、點擊", () => {
  it("叉關掉提示，不呼叫 mark；下一批取代", async () => {
    const mark = vi.fn();
    const feed = feedWith([item(1), item(2)], { mark });
    const first = toastOf(1);
    const { host, rerender } = await mount(first, feed);
    await click(host.querySelector('.gate-tip button[aria-label="關閉"]')!);
    expect(host.querySelector(".gate-tip")).toBeNull();
    expect(mark).not.toHaveBeenCalled();
    await rerender(first);
    expect(host.querySelector(".gate-tip")).toBeNull();
    await rerender(toastOf(2));
    expect(host.querySelector(".gate-tip")!.textContent).toContain("#2");
  });

  it("按叉不寫任何儲存", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { host } = await mount(toastOf(1), feedWith([item(1)]));
    await click(host.querySelector('.gate-tip button[aria-label="關閉"]')!);
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  it("新批取代舊的：舊請求被中斷，舊回應不覆蓋新的", async () => {
    const signals: AbortSignal[] = [];
    const resolvers: ((v: { items: NotificationItem[]; now: string }) => void)[] = [];
    const latest = vi.fn(
      (signal?: AbortSignal) =>
        new Promise<{ items: NotificationItem[]; now: string }>((resolve) => {
          if (signal) signals.push(signal);
          resolvers.push(resolve);
        }),
    );
    const feed = feedOf(latest);
    const { host, rerender } = await mount(toastOf(1), feed);
    await rerender(toastOf(2));
    expect(latest).toHaveBeenCalledTimes(2);
    expect(signals[0]!.aborted).toBe(true);
    expect(signals[1]!.aborted).toBe(false);
    await act(async () => resolvers[1]!({ items: [item(2)], now: NOW }));
    await act(async () => resolvers[0]!({ items: [item(1)], now: NOW }));
    const text = host.querySelector(".gate-tip")!.textContent!;
    expect(text).toContain("#2");
    expect(text).not.toContain("#1");
  });

  it("同一個 toast 重畫不重取", async () => {
    const feed = feedWith([item(1)]);
    const t = toastOf(1);
    const { rerender } = await mount(t, feed);
    await rerender(t);
    expect(feed.latest).toHaveBeenCalledTimes(1);
  });

  it("點一列呼叫 mark，沒有 preventDefault", async () => {
    const mark = vi.fn();
    const { host } = await mount(toastOf(7), feedWith([item(7)], { mark }));
    const row = host.querySelector<HTMLElement>(".gate-tip .bell-row")!;
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => void row.dispatchEvent(ev));
    expect(mark).toHaveBeenCalledWith("7.decision.1");
    expect(ev.defaultPrevented).toBe(false);
    expect(row.getAttribute("href")).toBe("#/task/7");
  });

  it("點「還有 N 筆」送出打開鈴鐺的訊號，提示還在", async () => {
    const heard = vi.fn();
    window.addEventListener(OPEN_BELL_EVENT, heard);
    const { host } = await mount(toastOf(1, 2, 3, 4), feedWith([item(1), item(2), item(3), item(4)]));
    await click(host.querySelector(".gate-tip-more")!);
    window.removeEventListener(OPEN_BELL_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(host.querySelector(".gate-tip")).not.toBeNull();
  });

  it("Bell 收到訊號就打開；已經開著不再 open", async () => {
    const open = vi.fn();
    const feed = feedWith([item(1), item(2), item(3), item(4)], { open });
    const { host } = await mount(toastOf(1, 2, 3, 4), feed, "granted", true);
    expect(host.querySelector(".bell-list")).toBeNull();
    await click(host.querySelector(".gate-tip-more")!);
    expect(host.querySelector(".bell-list")).not.toBeNull();
    expect(open).toHaveBeenCalledTimes(1);
    await click(host.querySelector(".gate-tip-more")!);
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe("GateTip 自動關閉", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const advance = (ms: number): Promise<void> => act(async () => void vi.advanceTimersByTime(ms));
  const tip = (host: HTMLElement): Element | null => host.querySelector(".gate-tip");
  const fire = (el: Element, type: string, init: FocusEventInit & MouseEventInit = {}): Promise<void> =>
    act(async () => {
      el.dispatchEvent(
        type.startsWith("focus")
          ? new FocusEvent(type, { bubbles: true, ...init })
          : new MouseEvent(type, { bubbles: true, ...init }),
      );
    });
  const setup = async (feed: BellFeed = feedWith([item(1)])) => {
    vi.useFakeTimers();
    return { feed, ...(await mount(toastOf(1), feed)) };
  };

  it("4999ms 還在，5000ms 關；不呼叫 mark，latest 只一次", async () => {
    const mark = vi.fn();
    const { host, feed } = await setup(feedWith([item(1)], { mark }));
    await advance(4999);
    expect(tip(host)).not.toBeNull();
    await advance(1);
    expect(tip(host)).toBeNull();
    expect(mark).not.toHaveBeenCalled();
    expect(feed.latest).toHaveBeenCalledTimes(1);
  });

  it("游標在上面 10 秒仍在；移出 999ms 還在，1000ms 關", async () => {
    const { host } = await setup();
    await fire(tip(host)!, "mouseover");
    await advance(10_000);
    expect(tip(host)).not.toBeNull();
    await fire(tip(host)!, "mouseout");
    await advance(999);
    expect(tip(host)).not.toBeNull();
    await advance(1);
    expect(tip(host)).toBeNull();
  });

  it("焦點在提示內按鈕 10 秒仍在；失焦 1 秒關；焦點移到提示內另一處不算離開", async () => {
    const { host } = await setup();
    const btn = host.querySelector<HTMLElement>(".gate-tip button")!;
    const other = host.querySelector<HTMLElement>(".gate-tip .bell-row")!;
    await fire(btn, "focusin");
    await advance(10_000);
    expect(tip(host)).not.toBeNull();
    await fire(btn, "focusout", { relatedTarget: other });
    await advance(5000);
    expect(tip(host)).not.toBeNull();
    await fire(other, "focusout", { relatedTarget: null });
    await advance(999);
    expect(tip(host)).not.toBeNull();
    await advance(1);
    expect(tip(host)).toBeNull();
  });

  it("移出 500ms 又移入不關", async () => {
    const { host } = await setup();
    await fire(tip(host)!, "mouseover");
    await fire(tip(host)!, "mouseout");
    await advance(500);
    await fire(tip(host)!, "mouseover");
    await advance(10_000);
    expect(tip(host)).not.toBeNull();
  });

  it("換批從 5 秒重算", async () => {
    const { host, rerender } = await setup(feedWith([item(1), item(2)]));
    await advance(4000);
    await rerender(toastOf(2));
    await advance(4999);
    expect(tip(host)).not.toBeNull();
    await advance(1);
    expect(tip(host)).toBeNull();
  });

  it("游標停在上面時被關掉，下一批仍是 5 秒", async () => {
    const { host, rerender } = await setup(feedWith([item(1), item(2)]));
    await fire(tip(host)!, "mouseover");
    await click(host.querySelector('.gate-tip button[aria-label="關閉"]')!);
    expect(tip(host)).toBeNull();
    await rerender(toastOf(2));
    await advance(4999);
    expect(tip(host)).not.toBeNull();
    await advance(1);
    expect(tip(host)).toBeNull();
  });

  it("按叉立刻關", async () => {
    const { host } = await setup();
    await click(host.querySelector('.gate-tip button[aria-label="關閉"]')!);
    expect(tip(host)).toBeNull();
  });
});

describe("GateTip 樣式與原始碼", () => {
  const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");
  const tipBlocks = css.match(/[^{}]*\.gate-tip[^{}]*\{[^}]*\}/g) ?? [];

  it(".gate-tip* 沒有 animation、transition、@keyframes", () => {
    expect(tipBlocks.length).toBeGreaterThan(0);
    for (const b of tipBlocks) expect(b).not.toMatch(/animation|transition/);
    expect(css).not.toMatch(/@keyframes\s+gate-tip/);
  });

  const lightBlock = (): string => tipBlocks.find((b) => /\.gate-tip\s*\{/.test(b) && !b.includes("dark"))!;
  it("亮暗各有陰影", () => {
    const light = lightBlock();
    const dark = tipBlocks.find((b) => /data-mantine-color-scheme="dark"\]\s+\.gate-tip\s*\{/.test(b))!;
    expect(light).toMatch(/box-shadow:[^;]*0 1px 2px[^;]*0 6px 16px[^;]*0 18px 44px/);
    expect(dark).toMatch(/box-shadow:[^;]*0 1px 2px[^;]*0 18px 44px/);
  });

  it(".gate-tip-rows 四邊有內距，左右 16px，亮暗不各自覆寫", () => {
    const rule = /(?:^|\})\s*\.gate-tip-rows\s*\{([^}]*)\}/m.exec(css);
    expect(rule).not.toBeNull();
    expect(rule![1]).toMatch(/padding:\s*4px 16px\s*;/);
    expect(css).not.toMatch(/data-mantine-color-scheme="dark"\]\s+\.gate-tip-rows/);
  });

  it("窄螢幕寬度上限，z-index 比鈴鐺下拉低", () => {
    const light = lightBlock();
    expect(light).toContain("width: min(420px, calc(100vw - 24px))");
    const z = Number(/z-index:\s*(\d+)/.exec(light)![1]);
    const bellZ = Number(/\.bell-list\s*\{[^}]*z-index:\s*(\d+)/.exec(css)![1]);
    expect(z).toBeLessThan(bellZ);
  });

  it("元件原始碼沒有 audio、animation、fetch、localStorage、Date.now、無參數 new Date()", () => {
    const dir = import.meta.dirname;
    for (const f of ["GateTip.tsx", "openBell.ts", "title.ts", "desktop.ts"]) {
      const src = readFileSync(join(dir, f), "utf8");
      expect(src, f).not.toMatch(/audio|animation|keyframes/i);
      expect(src, f).not.toMatch(/\bfetch\b|localStorage|sessionStorage/);
      expect(src, f).not.toMatch(/Date\.now\(|new Date\(\)/);
    }
  });

  it("畫出來的東西沒有 audio 元素", async () => {
    const { host } = await mount(toastOf(1), feedWith([item(1)]));
    expect(host.querySelector("audio")).toBeNull();
  });
});
