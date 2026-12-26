// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";
import type { Console } from "../shared/model.ts";
import type { NotificationItem } from "../shared/notify.ts";
import { Home } from "./Home.tsx";
import { IDLE_FEED } from "./notify/Bell.tsx";
import type { ToastBatch } from "./notify/matchToast.ts";
import type { BellFeed } from "./notify/useBellFeed.ts";
import { Providers } from "./Providers.tsx";
import { RelationsNoticeContext, type RelationsNotice } from "./relations/RelationsNoticeContext.ts";
import type { Route } from "./route.ts";
import { Shell } from "./Shell.tsx";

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
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

const info: Console = { repo: "seed/example", has_credential: false } as Console;

async function render(i: Console, scheme?: "light" | "dark", route: Route = { page: "home" }): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme={scheme}>
        <Shell info={i} route={route}>
          <Home tasks={[]} />
        </Shell>
      </Providers>,
    );
  });
}

describe("右上的通知提示（gate-notify）", () => {
  const PAGE_ITEM: NotificationItem = {
    id: "7.decide.1",
    number: 7,
    title: "範例",
    kind: "decision",
    level: null,
    from: { type: "box", box: "審查" },
    to: { type: "box", box: "驗證關卡" },
    reason: null,
    at: "2026-01-02T03:00:00.000Z",
    handled: null,
  };
  const tipFeed: BellFeed = { ...IDLE_FEED, latest: async () => ({ items: [PAGE_ITEM], now: "2026-01-02T03:04:05.000Z" }) };
  const ONE: ToastBatch = {
    gates: [{ number: 7, title: "範例", gate: "驗證關卡", key: "7:驗證關卡", handling: "owner" }],
    problems: [],
  };

  async function renderGate(toast?: ToastBatch | null, feed: BellFeed | undefined = tipFeed): Promise<void> {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers forceColorScheme="light">
          <Shell info={info} route={{ page: "home" }} toast={toast} feed={feed}>
            <Home tasks={[]} />
          </Shell>
        </Providers>,
      );
    });
  }

  it("按叉就收起這一批提示", async () => {
    await renderGate(ONE);
    const close = document.querySelector<HTMLElement>('.gate-tip button[aria-label="關閉"]')!;
    await act(async () => close.click());
    expect(document.querySelector(".gate-tip")).toBeNull();
  });

  it("feed 有給：紅點與清單來自它；沒給也有鈴鐺", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const feed: BellFeed = {
      ...IDLE_FEED,
      unread: 2,
      now: "2026-01-02T03:04:05.000Z",
      tabs: {
        unread: {
          phase: "ready",
          pages: [
            [
              {
                id: "9.decide.1767323045",
                number: 9,
                title: "被通知",
                kind: "decision",
                level: null,
                from: { type: "box", box: "分辨" },
                to: { type: "box", box: "待裁決" },
                reason: null,
                at: "2026-01-02T03:00:00.000Z",
                handled: null,
              },
            ],
          ],
          next: null,
          more: "idle",
        },
        all: { phase: "loading" },
      },
    };
    await act(async () => {
      createTestRoot(host).render(
        <Providers forceColorScheme="light">
          <Shell info={info} route={{ page: "home" }} feed={feed}>
            <Home tasks={[]} />
          </Shell>
        </Providers>,
      );
    });
    expect(document.querySelector(".bell-dot")).not.toBeNull();
    await act(async () => document.querySelector<HTMLElement>('button[aria-label="通知"]')!.click());
    const list = document.querySelector(".bell-list")!;
    expect(list.textContent).toContain("#9");
    expect(list.textContent).toContain("被通知");
    expect(list.textContent).toContain("待裁決");
  });

  it("toast 是 null 或沒給：不畫提示", async () => {
    await renderGate(null);
    expect(document.querySelector(".gate-tip")).toBeNull();
    document.body.innerHTML = "";
    await renderGate();
    expect(document.querySelector(".gate-tip")).toBeNull();
  });

  it("有 toast：畫出 GateTip，寫編號、標題、到哪裡", async () => {
    await renderGate(ONE);
    const tip = document.querySelector<HTMLElement>('main .gate-tip[role="status"]')!;
    expect(tip.textContent).toContain("#7");
    expect(tip.textContent).toContain("範例");
    expect(tip.textContent).toContain("驗證關卡");
  });

  it("GateTip 外面沒有 .shell-tip；沒有提示時 main 裡沒有空的包裝層", async () => {
    await renderGate(ONE);
    expect(document.querySelector(".shell-tip")).toBeNull();
    expect(document.querySelector(".gate-tip")!.parentElement!.tagName).toBe("MAIN");
    document.body.innerHTML = "";
    await renderGate(null);
    expect(document.querySelector(".shell-tip")).toBeNull();
    expect(document.querySelector("main")!.querySelector(":scope > div:empty")).toBeNull();
  });

  it("styles.css：.gate-tip 是 fixed、z-index 50，沒有 .shell-tip 規則", () => {
    const css = readFileSync(resolve(import.meta.dirname, "styles.css"), "utf8");
    const block = css.match(/\.gate-tip\s*\{[^}]*\}/)![0];
    expect(block).toMatch(/position:\s*fixed/);
    expect(block).toMatch(/z-index:\s*50\b/);
    expect(block).toMatch(/overflow:\s*auto/);
    expect(block).toMatch(/overflow-wrap:\s*anywhere/);
    expect(css).not.toMatch(/\.shell-tip/);
  });
});

describe("警告在麵包屑上面（warning-above-breadcrumb）", () => {
  async function renderWithNotice(notice: RelationsNotice): Promise<void> {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers forceColorScheme="light">
          <RelationsNoticeContext.Provider value={notice}>
            <Shell info={info} route={{ page: "spec", name: "alpha" }}>
              <Home tasks={[]} />
            </Shell>
          </RelationsNoticeContext.Provider>
        </Providers>,
      );
    });
  }

  it("警告失敗時，警告早於麵包屑", async () => {
    await renderWithNotice("failed");
    const bar = document.querySelector(".relations-bar")!;
    const crumb = document.querySelector('main nav[aria-label="麵包屑"]')!;
    expect(bar.compareDocumentPosition(crumb) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("沒有警告時，沒有 relations-bar，main 裡也沒有多出的空節點", async () => {
    await renderWithNotice(null);
    expect(document.querySelector(".relations-bar")).toBeNull();
    expect(document.querySelector("main")!.querySelector(":scope > :empty")).toBeNull();
  });

  it("styles.css：.shell-main .relations-bar 下外距 12px", () => {
    const css = readFileSync(resolve(import.meta.dirname, "styles.css"), "utf8");
    const block = css.match(/\.shell-main\s+\.relations-bar\s*\{[^}]*\}/)![0];
    expect(block).toMatch(/margin-bottom:\s*12px/);
  });
});

describe("版面與頂端一條（R1.1、R1.2、R1.6）", () => {
  it("沒有側欄；頂端一條在內容區上面，有標題、主導覽、設定", async () => {
    await render(info);
    expect(document.querySelector("aside")).toBeNull();
    const bar = document.querySelector("header.top-bar")!;
    expect(bar.textContent).toContain("Factory Console");
    expect(bar.textContent).not.toContain("工廠控制台");
    expect(bar.querySelector('nav[aria-label="主導覽"]')).not.toBeNull();
    expect(bar.querySelector('button[aria-label="設定"]')).not.toBeNull();
    expect(bar.querySelector("select")).toBeNull();
    const main = document.querySelector("main")!;
    expect(bar.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main.querySelector('nav[aria-label="主導覽"]')).toBeNull();
  });

  it("沒有憑證時，頂端有 repo 與紅點，點開選單有「GitHub 未登入」與 gh auth login，不在內容區", async () => {
    await render(info);
    const bar = document.querySelector("header.top-bar")!;
    expect(bar.querySelector(".repo-chip-button")!.getAttribute("aria-label")).toBe("seed/example");
    expect(bar.querySelector(".repo-chip-button")!.textContent).toBe("EX");
    expect(bar.querySelector(".repo-chip-dot")).not.toBeNull();
    expect(bar.textContent).not.toContain("GitHub 未登入");
    await act(async () => bar.querySelector<HTMLButtonElement>(".repo-chip-button")!.click());
    expect(bar.textContent).toContain("GitHub 未登入");
    expect(bar.textContent).toContain("gh auth login");
    expect(document.querySelector("main")!.textContent).not.toContain("沒有憑證");
  });

  it("有憑證時不標沒有憑證", async () => {
    await render({ ...info, has_credential: true });
    expect(document.body.textContent).not.toContain("沒有憑證");
  });

  it("規格內頁：主導覽「更新日誌」帶 aria-current，內容區有麵包屑", async () => {
    await render(info, undefined, { page: "spec", name: "alpha" });
    const cur = [...document.querySelectorAll('nav[aria-label="主導覽"] [aria-current="page"]')];
    expect(cur.map((a) => a.textContent)).toEqual(["更新日誌"]);
    expect(document.querySelector('main nav[aria-label="麵包屑"]')).not.toBeNull();
  });

  it("點導覽不呼叫 fetch", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await render(info, undefined, { page: "update-log" });
    f.mockClear();
    const a = document.querySelector<HTMLAnchorElement>('nav[aria-label="主導覽"] a')!;
    await act(async () => {
      a.click();
    });
    expect(f).not.toHaveBeenCalled();
  });

  it("執行時不插 <style>", async () => {
    await render(info, "light");
    expect(document.querySelectorAll("style")).toHaveLength(0);
  });
});
