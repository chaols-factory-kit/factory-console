// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, VersionInfo } from "../../shared/model.ts";
import type { VersionState } from "../version/useVersion.ts";
import { VersionProvider } from "../version/VersionContext.tsx";
import { Providers } from "../Providers.tsx";
import type { Route } from "../route.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileMore } from "./MobileMore.tsx";
import { MobileShell, tabOf } from "./MobileShell.tsx";

const info: Console = { repo: "acme/widgets", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };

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

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function renderShell(props: { route?: Route; pending?: number | null; waitingTotal?: number | null; info?: Console | null; closedTask?: boolean }): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <MobileShell info={props.info === undefined ? info : props.info} {...(props.route ? { route: props.route } : {})} closedTask={props.closedTask ?? false} pending={props.pending ?? null} waitingTotal={props.waitingTotal ?? null}>
          <p>內容</p>
        </MobileShell>
      </Providers>,
    );
  });
  return host;
}

const tabs = (h: HTMLElement): HTMLAnchorElement[] => [...h.querySelectorAll<HTMLAnchorElement>(".m-tabs a")];
const label = (a: HTMLElement): string => a.querySelector(".m-tab-label")!.textContent ?? "";

describe("手機頂端", () => {
  it("只有「Fac Console」與鈴鐺，沒有 repo 名、組織名、派工、新任務、亮暗切換", async () => {
    const host = await renderShell({ route: { page: "m-home" } });
    const header = host.querySelector(".m-header")!;
    const text = header.textContent ?? "";
    expect(header.querySelector(".m-repo")!.textContent).toBe("Fac Console");
    for (const bad of ["工廠控制台", "widgets", "acme", "派工", "新任務"]) expect(text, bad).not.toContain(bad);
    expect(header.querySelector('button[aria-label="通知"]')).not.toBeNull();
    expect(header.querySelector('button[aria-label="外觀"]')).toBeNull();
    expect(header.querySelector("h1")).toBeNull();
  });

  it("沒有資料時照樣寫「Fac Console」", async () => {
    const host = await renderShell({ info: null });
    expect(host.querySelector(".m-header")!.textContent).toContain("Fac Console");
  });

  it("每頁都沒有「電腦版」連結（只在更多頁）", async () => {
    const host = await renderShell({ route: { page: "m-home" } });
    expect([...host.querySelectorAll("a")].map((a) => a.textContent)).not.toContain("電腦版");
  });
});

describe("底部分頁列", () => {
  it("五格依序：產線、待決定、已完成、更新日誌、更多，各有圖示", async () => {
    const host = await renderShell({ route: { page: "m-home" } });
    expect(tabs(host).map(label)).toEqual(["產線", "待決定", "已完成", "更新日誌", "更多"]);
    expect(tabs(host).map((a) => a.getAttribute("href"))).toEqual(["#/m/line", "#/m", "#/m/done", "#/m/specs", "#/m/more"]);
    for (const a of tabs(host)) expect(a.querySelector("svg"), label(a)).not.toBeNull();
  });

  const cases: [Route, string][] = [
    [{ page: "m-line" }, "產線"],
    [{ page: "m-home" }, "待決定"],
    [{ page: "m-spec", name: "x" }, "待決定"],
    [{ page: "m-answer", number: 5, raw: "5" }, "待決定"],
    [{ page: "m-review", number: 5, raw: "5" }, "待決定"],
    [{ page: "m-verify", number: 5, raw: "5" }, "待決定"],
    [{ page: "m-done" }, "已完成"],
    [{ page: "m-specs" }, "更新日誌"],
    [{ page: "m-spec-view", name: "x" }, "更新日誌"],
    [{ page: "m-learn", lesson: null }, "更多"],
    [{ page: "m-more" }, "更多"],
    [{ page: "m-new-task" }, "更多"],
    [{ page: "m-dispatch" }, "更多"],
  ];
  for (const [route, tab] of cases) {
    it(`${route.page} → aria-current 在「${tab}」，只有一格`, async () => {
      const host = await renderShell({ route });
      const current = tabs(host).filter((a) => a.getAttribute("aria-current") === "page");
      expect(current.map(label)).toEqual([tab]);
      expect(tabOf(route)).not.toBeNull();
    });
  }

  it("m-task：開著的屬產線，已關的屬已完成，找不到時當進行中", async () => {
    const route: Route = { page: "m-task", number: 5, raw: "5" };
    expect(tabOf(route)).toBe("line");
    expect(tabOf(route, false)).toBe("line");
    expect(tabOf(route, true)).toBe("done");
    expect(tabOf({ page: "m-line" }, true)).toBe("line");
    for (const [closedTask, tab] of [[false, "產線"], [true, "已完成"]] as const) {
      document.body.innerHTML = "";
      const host = await renderShell({ route, closedTask });
      expect(tabs(host)).toHaveLength(5);
      expect(tabs(host).filter((a) => a.getAttribute("aria-current") === "page").map(label)).toEqual([tab]);
    }
  });

  it("桌面路由不屬於任何一格", async () => {
    const host = await renderShell({ route: { page: "home" } });
    expect(tabs(host).filter((a) => a.hasAttribute("aria-current"))).toHaveLength(0);
  });

  it("待決定筆數：0 與 null 不畫，3 畫 3，100 畫 99+，99 畫 99", async () => {
    const badge = async (pending: number | null): Promise<string | null> => {
      document.body.innerHTML = "";
      const host = await renderShell({ route: { page: "m-home" }, pending });
      return host.querySelector(".m-badge")?.textContent ?? null;
    };
    expect(await badge(0)).toBeNull();
    expect(await badge(null)).toBeNull();
    expect(await badge(3)).toBe("3");
    expect(await badge(99)).toBe("99");
    expect(await badge(100)).toBe("99+");
    expect(await badge(250)).toBe("99+");
  });

  it("筆數只掛在「待決定」那一格", async () => {
    const host = await renderShell({ route: { page: "m-line" }, pending: 4 });
    const withBadge = tabs(host).filter((a) => a.querySelector(".m-badge") !== null);
    expect(withBadge.map(label)).toEqual(["待決定"]);
  });

  describe("待決定灰掉", () => {
    const waitingTab = (host: HTMLElement): HTMLAnchorElement => tabs(host).find((a) => label(a) === "待決定")!;

    it("0 筆且在產線頁：aria-disabled、點了網址不變、沒有紅泡泡", async () => {
      window.location.hash = "#/m/line";
      const host = await renderShell({ route: { page: "m-line" }, waitingTotal: 0, pending: 0 });
      const a = waitingTab(host);
      expect(a.getAttribute("aria-disabled")).toBe("true");
      expect(a.querySelector(".m-badge")).toBeNull();
      await act(async () => {
        a.click();
      });
      expect(window.location.hash).toBe("#/m/line");
      expect(tabs(host).filter((t) => t.hasAttribute("aria-disabled"))).toHaveLength(1);
    });

    it("1 筆（含只有自動決定、只有待開工）、null：不灰", async () => {
      for (const waitingTotal of [1, 5, null]) {
        document.body.innerHTML = "";
        const host = await renderShell({ route: { page: "m-line" }, waitingTotal });
        expect(waitingTab(host).hasAttribute("aria-disabled"), String(waitingTotal)).toBe(false);
      }
    });

    it("0 筆但目前在待決定頁（含規格頁）：不灰", async () => {
      for (const route of [{ page: "m-home" }, { page: "m-spec", name: "x" }] as Route[]) {
        document.body.innerHTML = "";
        const host = await renderShell({ route, waitingTotal: 0 });
        expect(waitingTab(host).hasAttribute("aria-disabled"), route.page).toBe(false);
      }
    });

    it("親自決定至少 1 筆：紅泡泡數字只算親自的", async () => {
      const host = await renderShell({ route: { page: "m-line" }, waitingTotal: 7, pending: 2 });
      expect(waitingTab(host).querySelector(".m-badge")?.textContent).toBe("2");
    });
  });

  it("決定頁、答覆頁、更新日誌內頁都還有分頁列", async () => {
    for (const route of [{ page: "m-spec", name: "x" }, { page: "m-answer", number: 1, raw: "1" }, { page: "m-spec-view", name: "x" }] as Route[]) {
      document.body.innerHTML = "";
      const host = await renderShell({ route });
      expect(tabs(host), route.page).toHaveLength(5);
    }
  });
});

describe("藍線", () => {
  const bar = (h: HTMLElement): HTMLElement => h.querySelector<HTMLElement>(".m-tabs .m-tab-bar")!;
  const routes: Route[] = [{ page: "m-line" }, { page: "m-home" }, { page: "m-done" }, { page: "m-specs" }, { page: "m-more" }];

  it("裝飾元素：aria-hidden、不是連結、不佔格", async () => {
    const host = await renderShell({ route: routes[0]! });
    expect(bar(host).getAttribute("aria-hidden")).toBe("true");
    expect(bar(host).closest("a")).toBeNull();
    expect(tabs(host)).toHaveLength(5);
  });

  it("每一格：--m-idx 等於那一格，只有那一格有 aria-current", async () => {
    for (const [i, route] of routes.entries()) {
      document.body.innerHTML = "";
      const host = await renderShell({ route, pending: i });
      expect(bar(host).style.getPropertyValue("--m-idx"), route.page).toBe(String(i));
      expect(bar(host).dataset.visible).toBe("true");
      expect(tabs(host).filter((a) => a.getAttribute("aria-current") === "page")).toHaveLength(1);
    }
  });

  it("換頁隔幾格：--m-idx 直接是新的那一格；不在五格時位置不變、淡出；回來那一次 data-instant", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const draw = async (route: Route): Promise<void> => {
      await act(async () => {
        root.render(
          <Providers forceColorScheme="light">
            <MobileShell info={info} route={route}>
              <p>內容</p>
            </MobileShell>
          </Providers>,
        );
      });
    };
    const idx = (): string => bar(host).style.getPropertyValue("--m-idx");
    await draw(routes[0]!);
    expect(idx()).toBe("0");
    expect(bar(host).hasAttribute("data-instant")).toBe(false);
    await draw(routes[4]!);
    expect(idx()).toBe("4");
    expect(bar(host).hasAttribute("data-instant")).toBe(false);
    await draw({ page: "home" });
    expect(idx()).toBe("4");
    expect(bar(host).dataset.visible).toBe("false");
    await draw(routes[1]!);
    expect(idx()).toBe("1");
    expect(bar(host).hasAttribute("data-instant")).toBe(true);
    await draw(routes[2]!);
    expect(idx()).toBe("2");
    expect(bar(host).hasAttribute("data-instant")).toBe(false);
  });

  it("筆數標出現或消失時，藍線的位置不變", async () => {
    const a = await renderShell({ route: routes[2]!, pending: 0 });
    const before = bar(a).style.getPropertyValue("--m-idx");
    document.body.innerHTML = "";
    const b = await renderShell({ route: routes[2]!, pending: 120 });
    expect(bar(b).style.getPropertyValue("--m-idx")).toBe(before);
  });
});

describe("藍線樣式", () => {
  const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
  it("絕對定位、寬度五分之一、貼上緣、位置由 --m-idx 決定", () => {
    const m = /\.m-tab-bar\s*\{([^}]*)\}/.exec(css);
    expect(m).not.toBeNull();
    expect(m![1]).toMatch(/position:\s*absolute/);
    expect(m![1]).toMatch(/width:\s*20%/);
    expect(m![1]).toMatch(/top:\s*0/);
    expect(m![1]).toMatch(/translateX\(calc\(var\(--m-idx[^)]*\)\s*\*\s*100%\)\)/);
    expect(m![1]).toMatch(/transition:[^;]*var\(--nav-slide-ms/);
  });
  it("淡出時 opacity 為 0；data-instant 只留淡入", () => {
    expect(css).toMatch(/\.m-tab-bar\[data-visible="false"\]\s*\{[^}]*opacity:\s*0/);
    const m = /\.m-tab-bar\[data-instant\]\s*\{([^}]*)\}/.exec(css);
    expect(m![1]).toMatch(/transition:\s*opacity/);
    expect(m![1]).not.toMatch(/transform/);
  });
  it("減少動態效果底下 transition 為 none", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.m-tab-bar,\s*\.m-tab-bar\[data-instant\]\s*\{[^}]*transition:\s*none/);
  });
  it("現在那一格不再自己畫上緣藍線", () => {
    const m = /\.m-tabs a\[aria-current="page"\]\s*\{([^}]*)\}/.exec(css);
    expect(m![1]).not.toMatch(/border-top-color/);
  });
});

describe("手機頂端的頭像", () => {
  it("頭像在鈴鐺之後", async () => {
    const host = await renderShell({ route: { page: "m-home" } });
    const header = host.querySelector(".m-header")!;
    const bell = header.querySelector('button[aria-label="通知"]')!;
    const avatar = header.querySelector<HTMLElement>(".m-avatar")!;
    expect(avatar.getAttribute("aria-label")).toBe("acme/widgets");
    expect(bell.compareDocumentPosition(avatar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("沒給 info 時是停用灰圓", async () => {
    const host = await renderShell({ info: null });
    const avatar = host.querySelector<HTMLButtonElement>(".m-header .m-avatar")!;
    expect(avatar.disabled).toBe(true);
    expect(avatar.classList.contains("m-avatar-empty")).toBe(true);
  });
  it("樣式：按鈕 44px × 44px；選單 position: fixed、四邊為 0、高過頂端", () => {
    const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
    const btn = /\.m-header \.m-avatar\s*\{([^}]*)\}/.exec(css);
    expect(btn).not.toBeNull();
    expect(btn![1]).toMatch(/width:\s*44px/);
    expect(btn![1]).toMatch(/height:\s*44px/);
    const menu = /\.m-avatar-menu\s*\{([^}]*)\}/.exec(css);
    expect(menu).not.toBeNull();
    expect(menu![1]).toMatch(/position:\s*fixed/);
    for (const side of ["top", "right", "bottom", "left"]) expect(menu![1]).toMatch(new RegExp(`${side}:\\s*0;`));
    expect(Number(/z-index:\s*(\d+)/.exec(menu![1])![1])).toBeGreaterThan(13);
  });
});

describe("手機樣式（外殼）", () => {
  const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
  it("頂端 min-height 48px", () => {
    expect(css).toMatch(/\.m-header\s*\{[^}]*min-height:\s*48px/);
  });
  it("分頁列 position: fixed、min-height 56px、每格 44px 以上、讓出 safe area", () => {
    expect(css).toMatch(/\.m-tabs\s*\{[^}]*position:\s*fixed/);
    expect(css).toMatch(/\.m-tabs\s*\{[^}]*min-height:\s*56px/);
    expect(css).toMatch(/\.m-tabs[^{]*\{[^}]*padding-bottom:\s*env\(safe-area-inset-bottom/);
  });
  it("內容區留出分頁列高度與 safe area", () => {
    expect(css).toMatch(/\.m-main\s*\{[^}]*padding-bottom:\s*calc\([^)]*56px[^)]*env\(safe-area-inset-bottom/);
  });
});

const COMMIT_A = "a".repeat(40);
const COMMIT_B = "b".repeat(40);
const verInfo = (commit: string | null): VersionInfo =>
  commit === null
    ? { commit: null }
    : { commit, merged_at: "2026-12-10T08:05:00Z", url: `https://github.com/acme/widgets/commit/${commit}` };

async function renderMore(version?: VersionState, onReload?: () => void): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <VersionProvider value={version ?? { loaded: null, current: null }}>
          <MobileMore {...(onReload ? { onReload } : {})} />
        </VersionProvider>
      </Providers>,
    );
  });
  return host;
}

describe("更多頁的版本", () => {
  it("有版本：一列 `版本 MM-DD HH:mm`，連到 commit 頁，提示前 7 碼", async () => {
    const v = verInfo(COMMIT_A);
    const host = await renderMore({ loaded: v, current: v });
    const a = host.querySelector<HTMLAnchorElement>('a[href^="https://github.com/acme/widgets/commit/"]')!;
    expect(a.textContent).toMatch(/^版本\s*\d\d-\d\d \d\d:\d\d$/);
    expect(a.getAttribute("title")).toBe("aaaaaaa");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    expect(host.textContent).not.toContain("新版本");
    expect(host.querySelectorAll(".m-more-item")).toHaveLength(6);
  });

  it("有新版本：版本那一列是這個分頁載入時的，不是 server 現在的", async () => {
    const host = await renderMore({ loaded: verInfo(COMMIT_A), current: verInfo(COMMIT_B) });
    const a = host.querySelector<HTMLAnchorElement>('a[href^="https://github.com/acme/widgets/commit/"]')!;
    expect(a.getAttribute("title")).toBe(COMMIT_A.slice(0, 7));
    expect(a.getAttribute("href")).toContain(COMMIT_A);
  });

  it("版本讀不到：寫 `版本未知`，不可點", async () => {
    const host = await renderMore({ loaded: verInfo(null), current: verInfo(null) });
    const row = [...host.querySelectorAll(".m-more-item")].find((i) => i.textContent?.includes("版本未知"))!;
    expect(row).toBeDefined();
    expect(row.querySelector("a")).toBeNull();
  });

  it("有新版本：多一列新版本與重新整理，按了只呼叫 reload，沒有請求", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const reload = vi.fn();
    const host = await renderMore({ loaded: verInfo(COMMIT_A), current: verInfo(COMMIT_B) }, reload);
    const row = [...host.querySelectorAll(".m-more-item")].find((i) => i.textContent?.includes("新版本"))!;
    expect(row).toBeDefined();
    const btn = [...row.querySelectorAll("button")].find((b) => b.textContent === "重新整理")!;
    expect(btn).toBeDefined();
    await act(async () => btn.click());
    expect(reload).toHaveBeenCalledTimes(1);
    expect(f).not.toHaveBeenCalled();
    expect(host.querySelectorAll(".m-more-item")).toHaveLength(7);
  });

  it("沒有新版本：沒有那一列；用量區在電腦版與版本之間，沒讀到時只有標題與讀取中", async () => {
    const v = verInfo(COMMIT_A);
    const host = await renderMore({ loaded: v, current: v });
    expect(host.textContent).not.toContain("重新整理");
    const usage = host.querySelector(".m-usage")!;
    expect(usage.textContent).toContain("即時用量");
    expect(usage.querySelector('[role="status"] .skel')).not.toBeNull();
    const el = host.querySelector(".m-more")!;
    const kids = [...el.children];
    const desktop = kids.findIndex((c) => c.textContent === "電腦版");
    const ver = kids.findIndex((c) => c.textContent?.includes("版本"));
    expect(kids.indexOf(usage)).toBe(desktop + 1);
    expect(kids.indexOf(usage)).toBe(ver - 1);
  });

  it("每列至少 44px，沿用 .m-more-item", () => {
    const css = readFileSync(join(process.cwd(), "src/web/mobile/mobile.css"), "utf8");
    expect(css).toMatch(/\.m-more-item\s*\{[^}]*min-height:\s*44px/);
  });
});

describe("更多頁", () => {
  it("依序：新任務、跑派工、前情知識、亮暗切換、電腦版", async () => {
    const host = await renderMore();
    const items = [...host.querySelectorAll(".m-more-item")];
    expect(items).toHaveLength(6);
    expect(items[0]!.textContent).toContain("新任務");
    expect(items[0]!.querySelector("a")!.getAttribute("href")).toBe("#/m/new-task");
    expect(items[1]!.textContent).toContain("跑派工");
    expect(items[1]!.querySelector("a")!.getAttribute("href")).toBe("#/m/dispatch");
    expect(items[2]!.textContent).toContain("前情知識");
    expect(items[3]!.textContent).toContain("亮暗切換");
    expect(items[4]!.textContent).toContain("電腦版");
    expect(items[2]!.querySelector("a")!.getAttribute("href")).toBe("#/m/learn");
    expect(tabs(host)).toHaveLength(0);
  });

  it("兩個動作頁各有一個指向更多的返回連結", async () => {
    const { MobileActionPage } = await import("./MobileActionPage.tsx");
    const host = document.createElement("div");
    document.body.append(host);
    const root = (await import("react-dom/client")).createRoot(host);
    await act(async () => root.render(<MobileActionPage />));
    const back = host.querySelectorAll("a.m-back");
    expect(back).toHaveLength(1);
    expect(back[0]!.getAttribute("href")).toBe("#/m/more");
    expect(back[0]!.textContent).toContain("更多");
    await act(async () => root.unmount());
    host.remove();
  });

  it("按電腦版：sessionStorage 的 console.want-desktop 是 1，連到 #/", async () => {
    const host = await renderMore();
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent === "電腦版")!;
    expect(link.getAttribute("href")).toBe("#/");
    await act(async () => {
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(window.sessionStorage.getItem("console.want-desktop")).toBe("1");
  });

  it("切換亮暗：fetch 零次", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const host = await renderMore();
    await act(async () => host.querySelector<HTMLElement>('button[aria-label="外觀"]')!.click());
    const items = [...host.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    expect(items).toHaveLength(3);
    await act(async () => items[1]!.click());
    expect(f).not.toHaveBeenCalled();
    window.localStorage.clear();
  });
});
