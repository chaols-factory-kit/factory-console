// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console } from "../shared/model.ts";
import { Home } from "./Home.tsx";
import { Providers } from "./Providers.tsx";
import { RelationsRetryContext } from "./relations/RelationsRetryContext.ts";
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

  it("重讀失敗一出現就是中級，在關聯讀取失敗之後，走過 5 分鐘也不變", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const host = await mountHome({ all: true, stale: true });
    const cls = (): DOMTokenList => host.querySelector(".stale-banner")!.classList;
    expect(cls().contains("banner-medium")).toBe(true);
    expect(host.querySelector(".stale-banner")!.className).toBe("stale-banner banner banner-medium");
    await act(async () => void vi.advanceTimersByTime(5 * 60 * 1000 + 1000));
    expect(cls().contains("banner-medium")).toBe(true);
    expect(host.querySelectorAll(".stale-banner").length).toBe(1);
    expect(position(host, ".retry-bar")).toBeLessThan(position(host, ".stale-banner"));
  });

  it("seed 模式帶不帶 ?seed-stale-after-ms，結果都一樣", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const seedInfo = { ...info, source: "seed" as const };
    const plain = await mountHome({ stale: true, info: seedInfo });
    const a = plain.querySelector(".stale-banner")!.className;
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/?seed-stale-after-ms=3000");
    const withParam = await mountHome({ stale: true, info: seedInfo });
    await act(async () => void vi.advanceTimersByTime(3000));
    expect(withParam.querySelector(".stale-banner")!.className).toBe(a);
    expect(a).toContain("banner-medium");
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
