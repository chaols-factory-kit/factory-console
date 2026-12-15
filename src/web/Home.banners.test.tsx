// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console } from "../shared/model.ts";
import { Home } from "./Home.tsx";
import { Providers } from "./Providers.tsx";
import { RelationsRetryContext } from "./relations/RelationsRetryContext.ts";
import { STALE_ESCALATE_MS } from "./poll/staleLevel.ts";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  vi.useRealTimers();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

const AT = "2026-01-01T03:20:00Z";
const T0 = Date.parse(AT);
const info: Console = { repo: "o/r", has_credential: false, source: "github", now: AT, started_at: "2026-01-01T00:00:00Z" };
const gaps = [{ key: "specs" as const, name: "規格檔案", reason: "x", effect: "y" }];
const quota = { state: "out" as const, remaining: 0, reset_at: "2026-01-01T04:00:00Z" };

async function mountHome(props: {
  stale?: boolean;
  all?: boolean;
  info?: Console;
}): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.append(host);
  const tree: ReactNode = (
    <Providers>
      <RelationsRetryContext.Provider value={props.all ? { failed: true, retrying: false, retry: () => {} } : null}>
        <Home
          tasks={[]}
          now={AT}
          info={props.info ?? info}
          quota={props.all ? quota : null}
          gaps={props.all ? gaps : []}
          stale={props.stale ? { at: AT, reason: "x" } : null}
          intervalMs={10000}
        />
      </RelationsRetryContext.Provider>
    </Providers>
  );
  await act(async () => createTestRoot(host).render(tree));
  return host;
}

const BANNERS = [".cred-banner", '[data-quota="out"]', ".load-gap", ".retry-bar", ".stale-banner"];
const position = (host: HTMLElement, sel: string): number => {
  const el = host.querySelector(sel);
  if (el === null) throw new Error(`找不到 ${sel}`);
  return [...host.querySelectorAll("*")].indexOf(el);
};

describe("首頁橫幅的順序", () => {
  it("五條同時出現：憑證、額度、資料沒讀到、關聯讀取失敗、重讀失敗，都在狀態列之前", async () => {
    const host = await mountHome({ all: true, stale: true });
    const at = BANNERS.map((s) => position(host, s));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    const status = host.querySelector(".status-row, [data-status-row]");
    if (status !== null) expect(position(host, ".stale-banner")).toBeLessThan([...host.querySelectorAll("*")].indexOf(status));
  });

  it("重讀失敗升級後仍在最後一個中級位置（關聯讀取失敗之後）", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const host = await mountHome({ all: true, stale: true });
    expect(host.querySelector(".stale-banner")!.classList.contains("banner-light")).toBe(true);
    await act(async () => void vi.advanceTimersByTime(STALE_ESCALATE_MS));
    const banner = host.querySelector(".stale-banner")!;
    expect(banner.classList.contains("banner-medium")).toBe(true);
    expect(position(host, ".retry-bar")).toBeLessThan(position(host, ".stale-banner"));
  });

  it("seed 模式 ?seed-stale-after-ms 縮短升級時間", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    window.history.replaceState(null, "", "/?seed-stale-after-ms=3000");
    const seed = await mountHome({ stale: true, info: { ...info, source: "seed" } });
    await act(async () => void vi.advanceTimersByTime(3000));
    expect(seed.querySelector(".stale-banner")!.classList.contains("banner-medium")).toBe(true);
  });

  it("GitHub 模式忽略 ?seed-stale-after-ms", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    window.history.replaceState(null, "", "/?seed-stale-after-ms=3000");
    const gh = await mountHome({ stale: true });
    await act(async () => void vi.advanceTimersByTime(3000));
    expect(gh.querySelector(".stale-banner")!.classList.contains("banner-light")).toBe(true);
    await act(async () => void vi.advanceTimersByTime(STALE_ESCALATE_MS));
    expect(gh.querySelector(".stale-banner")!.classList.contains("banner-medium")).toBe(true);
  });

  it("沒有任何橫幅時首頁沒有占位", async () => {
    const host = await mountHome({ info: { ...info, has_credential: true } });
    for (const s of BANNERS) expect(host.querySelector(s), s).toBeNull();
    expect(host.querySelector(".banner")).toBeNull();
  });

  it("stale 變成 null：橫幅消失", async () => {
    const host = await mountHome({ stale: false });
    expect(host.querySelector(".stale-banner")).toBeNull();
  });
});
