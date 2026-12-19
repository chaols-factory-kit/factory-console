// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { waitingCards } from "./MobileHome.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };

// 假的 matchMedia：只認 max-width，寬度取自 width。其他查詢（色彩偏好）一律不符合。
let width = 1024;
const listeners = new Set<() => void>();

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  window.matchMedia = ((query: string) => {
    const m = /^\(max-width:\s*([\d.]+)px\)$/.exec(query);
    const cbs = new Map<EventListenerOrEventListenerObject, () => void>();
    return {
      get matches() {
        return m ? width <= Number(m[1]) : false;
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, cb: EventListenerOrEventListenerObject) => {
        const f = (): void => (typeof cb === "function" ? cb(new Event("change")) : cb.handleEvent(new Event("change")));
        cbs.set(cb, f);
        listeners.add(f);
      },
      removeEventListener: (_: string, cb: EventListenerOrEventListenerObject) => {
        const f = cbs.get(cb);
        if (f) listeners.delete(f);
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  }) as typeof window.matchMedia;
});

beforeEach(() => {
  window.location.hash = "";
  window.sessionStorage.clear();
  width = 1024;
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        ([{ type: "ready", info, tasks: [] }, { type: "relations", body: { status: "ok", relations: {} } }] as LoadEvent[])
          .map((e) => `${JSON.stringify(e)}\n`)
          .join(""),
      ),
  );
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function mount(w: number): Promise<HTMLElement> {
  width = w;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  return host;
}

const isMobileShell = (h: HTMLElement): boolean => h.querySelector(".m-shell") !== null;
const isDesktopShell = (h: HTMLElement): boolean => h.querySelector(".shell") !== null;

describe("寬度切換", () => {
  it("639 像素寬是手機外殼", async () => {
    const host = await mount(639);
    expect(isMobileShell(host)).toBe(true);
    expect(isDesktopShell(host)).toBe(false);
  });

  it("640 像素寬是現有外殼", async () => {
    const host = await mount(640);
    expect(isMobileShell(host)).toBe(false);
    expect(isDesktopShell(host)).toBe(true);
  });

  it("視窗改大小時跟著換", async () => {
    const host = await mount(1024);
    expect(isDesktopShell(host)).toBe(true);
    width = 500;
    await act(async () => {
      for (const f of [...listeners]) f();
    });
    expect(isMobileShell(host)).toBe(true);
    width = 800;
    await act(async () => {
      for (const f of [...listeners]) f();
    });
    expect(isDesktopShell(host)).toBe(true);
  });

  it("按「電腦版」之後 639 像素寬也是現有外殼，並記在 sessionStorage", async () => {
    window.location.hash = "#/m/more";
    const host = await mount(639);
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent === "電腦版")!;
    await act(async () => {
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(window.sessionStorage.length).toBe(1);
    expect(isDesktopShell(host)).toBe(true);
    expect(isMobileShell(host)).toBe(false);
  });

  it("已經記著「要電腦版」：重新載入 639 像素寬仍是現有外殼", async () => {
    await mount(639);
    document.body.innerHTML = "";
    window.sessionStorage.setItem("console.want-desktop", "1");
    const host = await mount(639);
    expect(isDesktopShell(host)).toBe(true);
  });
});

describe("手機外殼", () => {
  it("頂端是「Factory Console」與鈴鐺，底部五格，首頁內容是待決定清單，沒有「工廠控制台」", async () => {
    const host = await mount(390);
    const header = host.querySelector(".m-header")!;
    expect(header.textContent).toContain("Factory Console");
    expect(header.textContent).not.toContain("工廠控制台");
    expect(header.querySelector('button[aria-label="通知"]')).not.toBeNull();
    const nav = [...host.querySelectorAll(".m-tabs .m-tab-label")].map((a) => a.textContent);
    expect(nav).toEqual(["產線", "待決定", "已完成", "更新日誌", "更多"]);
    // 橫幅在清單前面（讀不到的幾類同電腦版）；清單照舊，後面沒有前情知識。
    expect(host.querySelector(".m-main")!.textContent).toMatch(/沒有任務待決定$/);
  });

  it("手機路由都畫手機外殼，分頁列都在；「電腦版」只在更多頁", async () => {
    for (const hash of ["#/m", "#/m/spec/x", "#/m/answer/5", "#/m/answer/zzz", "#/m/review/5", "#/m/verify/zzz", "#/m/line", "#/m/done", "#/m/specs", "#/m/specs/x", "#/m/more"]) {
      document.body.innerHTML = "";
      window.location.hash = hash;
      const host = await mount(390);
      expect(isMobileShell(host), hash).toBe(true);
      expect(host.querySelectorAll(".m-tabs a"), hash).toHaveLength(5);
      // 隔壁窗格預讀的頁面（inert）不算：只看使用者現在看得到、點得到的。
      const hasDesktop = [...host.querySelectorAll("a")].some((a) => a.textContent === "電腦版" && a.closest("[inert]") === null);
      expect(hasDesktop, hash).toBe(hash === "#/m/more");
    }
  });

  it("#/m/task/<編號>：手機寬度畫手機外殼、分頁列與「找不到」；找不到時屬產線", async () => {
    window.location.hash = "#/m/task/5";
    const host = await mount(390);
    expect(isMobileShell(host)).toBe(true);
    expect(host.querySelectorAll(".m-tabs a")).toHaveLength(5);
    expect(host.querySelector(".m-main")!.textContent).toContain("找不到 #5");
    const current = [...host.querySelectorAll(".m-tabs a")].filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.querySelector(".m-tab-label")!.textContent)).toEqual(["產線"]);
  });

  it("#/m/task/<編號>：寬度大於等於 640 不畫分頁列", async () => {
    window.location.hash = "#/m/task/5";
    const host = await mount(640);
    expect(host.querySelector(".m-tabs")).toBeNull();
    expect(isDesktopShell(host)).toBe(true);
  });

  it("寬度大於等於 640 不畫分頁列", async () => {
    window.location.hash = "#/m/line";
    const host = await mount(640);
    expect(host.querySelector(".m-tabs")).toBeNull();
    expect(isDesktopShell(host)).toBe(true);
  });

  it("分頁列的待決定筆數等於 waitingCards(tasks).length，也等於電腦版首頁等廠主清單", async () => {
    const mk = (n: number, waiting: boolean): unknown => ({
      number: n,
      title: `任務 ${n}`,
      body: "",
      state: "open",
      status_labels: [],
      kind_labels: [],
      line: { waiting: waiting ? ["看證據"] : [], waiting_items: waiting ? [{ kind: "other", text: "看證據" }] : [] },
      label_events: [],
      place: { box: "驗證關卡", state: waiting ? "waiting" : "running", since: null },
      pulls: [],
      severity: { level: null, labels: [], conflict: false },
    });
    const tasks = [mk(1, true), mk(2, false), mk(3, true), mk(4, true)] as unknown as Task[];
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          ([{ type: "ready", info, tasks }, { type: "relations", body: { status: "ok", relations: {} } }] as LoadEvent[]).map((e) => `${JSON.stringify(e)}\n`).join(""),
        ),
    );
    const host = await mount(390);
    expect(host.querySelector(".m-badge")!.textContent).toBe(String(waitingCards(tasks).length));
    expect(waitingCards(tasks)).toHaveLength(3);
  });

  it("tasks 讀完是 0 筆：不畫數字", async () => {
    const host = await mount(390);
    expect(host.querySelector(".m-badge")).toBeNull();
  });

  it("電腦寬度開手機路由：畫現有外殼的首頁", async () => {
    window.location.hash = "#/m/spec/x";
    const host = await mount(1024);
    expect(isDesktopShell(host)).toBe(true);
    expect(host.querySelector('section[aria-label="產線圖"]')).not.toBeNull();
  });

  it("執行時不插 <style>", async () => {
    await mount(390);
    expect(document.querySelectorAll("style")).toHaveLength(0);
  });
});

describe("手機樣式", () => {
  const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");

  it("頂端：鈴鐺按鈕 44px", () => {
    expect(css).toMatch(/\.m-header \.bell-button[^{]*\{[^}]*height:\s*44px/);
  });

  it("可以按的東西 min-height: 44px", () => {
    expect(css).toMatch(/min-height:\s*44px/);
  });

  it("內容 overflow-wrap: anywhere", () => {
    expect(css).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("頁面不橫向捲動", () => {
    expect(css).toMatch(/overflow-x:\s*hidden/);
  });

  it("分頁首頁的外框固定 100dvh，不比內容區高出一截", () => {
    expect(css).toMatch(/\.m-shell:has\(\.m-main\[data-paged="true"\]\)[^{]*\{[^}]*min-height:\s*100dvh/);
    expect(css).toMatch(/\.m-shell:has\(\.m-main\[data-paged="true"\]\)[^{]*\{[^}]*height:\s*100dvh/);
  });

  it("窗格捲到底不把捲動傳給整頁", () => {
    expect(css).toMatch(/\.m-pane\s*\{[^}]*overscroll-behavior:\s*contain/);
  });

  it("main.tsx 匯入它，由建置產成靜態 CSS", () => {
    expect(readFileSync(join(import.meta.dirname, "..", "main.tsx"), "utf8")).toContain('import "./mobile/mobile.css"');
  });
});
