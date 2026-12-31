// @vitest-environment jsdom
// 標題不用粗體：設計稿沒畫到的地方（抽屜、通知、設定、腳手架差異、讀取畫面等）。specs/lighter-titles 第 4 項。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { parseUpgradeFile } from "../server/local/scaffold-upgrade.ts";
import { buildScaffoldView } from "../server/scaffold/view.ts";
import type { SeedScaffold, SeedScaffoldName } from "../server/source/seed-scaffold.ts";
import { LoadingScreen } from "./load/LoadingScreen.tsx";
import { Tip } from "./load/Tip.tsx";
import { initialLoad, type LoadState } from "./load/useLoad.ts";
import { Providers } from "./Providers.tsx";
import { ScaffoldDiffPage } from "./scaffold/ScaffoldDiffPage.tsx";
import scaffold from "./scaffold/ScaffoldDiffPage.module.css";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

const read = (...path: string[]): string => readFileSync(join(import.meta.dirname, ...path), "utf8");
// 註解先去掉，不然它會被當成下一條規則的選擇器。
const sheet = (...path: string[]): string => read(...path).replace(/\/\*[\s\S]*?\*\//g, "");

const styles = sheet("styles.css");
const mobile = sheet("mobile", "mobile.css");
const drawer = sheet("taskDrawer", "TaskLinkDrawer.module.css");
const diff = sheet("scaffold", "ScaffoldDiffPage.module.css");
const door = sheet("scaffold", "ScaffoldDoor.module.css");
const sendRows = sheet("feedback", "SendRows.module.css");

/** 這個選擇器在整份檔案裡寫到的每一個屬性，後寫的蓋前寫的。 */
function decls(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const list = m[1]!.split(",").map((s) => s.trim().replace(/\s+/g, " "));
    if (!list.includes(selector)) continue;
    for (const d of m[2]!.split(";")) {
      const at = d.indexOf(":");
      if (at > 0) out[d.slice(0, at).trim()] = d.slice(at + 1).trim();
    }
  }
  return out;
}

const weight = (css: string, selector: string): string | undefined => decls(css, selector)["font-weight"];

describe("抽屜、通知、設定、選單改細", () => {
  it("抽屜標題細；「已關閉」的提示不動", () => {
    expect(weight(drawer, ".title")).toBe("400");
    expect(weight(drawer, ".closed")).toBe("600");
  });

  it.each([".sd-name", ".bell-day", ".settings-title", ".settings-presets", ".repo-popover-repo", ".usage-title", ".container-name", ".loading-screen .tip .w"])(
    "%s 細",
    (selector) => {
      expect(weight(styles, selector)).toBe("400");
    },
  );

  it("容器警示框裡逐行的失敗提示跟容器名稱共用樣式，要自己寫粗", () => {
    expect(weight(styles, ".gate-alert-row .container-name")).toBe("700");
  });

  it.each([".m-avatar-repo", ".m-sheet-head", ".m-usage-title"])("手機 %s 細", (selector) => {
    expect(weight(mobile, selector)).toBe("400");
  });

  it("手機換站清單的「關閉」是按鈕，跟著標題列繼承字型，要自己寫粗", () => {
    expect(weight(mobile, ".m-sheet-close")).toBe("700");
  });

  it.each([".bell-head b", ".gate-tip-head b", ".gate-tip-sub b"])("通知的小標題 %s 細", (selector) => {
    expect(weight(styles, selector)).toBe("400");
  });

  it.each([
    [".bell-to", "700"],
    [".bell-tab.is-on", "600"],
    [".banner-main", "700"],
    [".load-gap-row .gap-k", "700"],
    [".gate-alert-title", "700"],
  ])("%s 照舊粗", (selector, expected) => {
    expect(weight(styles, selector)).toBe(expected);
  });
});

describe("腳手架差異與其他標題改細", () => {
  it.each([".title", ".name", ".emptyTitle"])("腳手架差異 %s 細", (selector) => {
    expect(weight(diff, selector)).toBe("400");
  });

  it.each(['.row[aria-expanded="true"] .name', ".released .name"])("展開與改鬆那一列 %s 照舊粗", (selector) => {
    expect(weight(diff, selector)).toBe("700");
  });

  it("失敗的粗體寫在 .title 後面（兩條一樣重，後寫的贏）", () => {
    expect(weight(diff, ".alert")).toBe("700");
    expect(diff.indexOf(".alert")).toBeGreaterThan(diff.indexOf(".title"));
  });

  it("升級入口、下一筆、送出完成的標題細；「送出失敗」沒有被改細", () => {
    expect(weight(door, ".offer b")).toBe("400");
    expect(weight(styles, ".next-bar-info b")).toBe("400");
    expect(weight(sendRows, ".ok b")).toBe("400");
    expect(weight(sendRows, ".fail b")).toBeUndefined();
  });

  it("標註頁的「標註（N）」細", () => {
    expect(read("specs", "annotate", "AnnotatePage.tsx")).toMatch(/<Text fz="md" fw=\{400\}>\s*標註（/);
  });

  it("讀取畫面的失敗標題寫明 700", () => {
    expect(weight(styles, ".loading-screen h1.is-alert")).toBe("700");
  });
});

describe("渲染出來的失敗標題帶粗體", () => {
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
    cleanupTestRoots();
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  async function mount(node: ReactNode): Promise<HTMLElement> {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(createElement(Providers, { forceColorScheme: "light", children: node }));
    });
    for (let i = 0; i < 5; i += 1) await act(async () => {});
    return host;
  }

  async function scaffoldPage(name: SeedScaffoldName): Promise<HTMLElement> {
    const seed = JSON.parse(read("..", "..", "seed", "scaffold-diff", `${name}.json`)) as SeedScaffold;
    const view = buildScaffoldView({ file: parseUpgradeFile(seed.upgrade), installed: seed.installed, requests: { ok: true, list: seed.requests } });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(view)));
    return mount(createElement(ScaffoldDiffPage));
  }

  const heading = (host: HTMLElement, text: string): HTMLElement => {
    const found = [...host.querySelectorAll<HTMLElement>("h1, h2")].find((h) => h.textContent === text);
    if (found === undefined) throw new Error(`找不到標題「${text}」`);
    return found;
  };

  it("「查不到」帶粗體", async () => {
    const host = await scaffoldPage("unknown");
    expect(heading(host, "查不到").classList.contains(scaffold["alert"]!)).toBe(true);
  });

  it("「不能直接升級」帶粗體", async () => {
    const host = await scaffoldPage("blocked");
    expect(heading(host, "不能直接升級").classList.contains(scaffold["alert"]!)).toBe(true);
  });

  it("「可以直接升級」不帶", async () => {
    const host = await scaffoldPage("available");
    expect(heading(host, "可以直接升級").classList.contains(scaffold["alert"]!)).toBe(false);
  });

  it("腳手架差異的「讀取中」不帶", async () => {
    // 一直沒回應，畫面停在讀取中。
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    const host = await mount(createElement(ScaffoldDiffPage));
    expect(heading(host, "讀取中").classList.contains(scaffold["alert"]!)).toBe(false);
  });

  it("名詞提示的名詞本身細：沒有另外包在 b 或 strong 裡", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response(JSON.stringify({ status: "ok", missing: [], entries: [{ term: "站", definition: "一道工序", source: "CONTEXT.md" }] })),
    );
    const host = await mount(createElement("div", { className: "loading-screen" }, createElement(Tip)));
    // 直接裝著名詞文字的那個元素，不是外面任何一層。
    const holder = [...host.querySelectorAll<HTMLElement>(".tip *")].find((el) =>
      [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent === "站"),
    );
    expect(holder?.closest("b, strong")).toBeNull();
    expect(holder?.matches(".loading-screen .tip .w")).toBe(true);
  });

  const failed: LoadState = { ...initialLoad(0), failed: true };

  async function loading(state: LoadState, quota: unknown): Promise<HTMLElement> {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ quota })));
    return mount(createElement(LoadingScreen, { state, noTip: true }));
  }

  it("「讀取失敗」帶粗體", async () => {
    const host = await loading(failed, null);
    expect(heading(host, "讀取失敗").classList.contains("is-alert")).toBe(true);
  });

  it("「GitHub 額度用完」帶粗體", async () => {
    const host = await loading(failed, { state: "out", remaining: 0, reset_at: "2026-12-31T10:00:00Z" });
    expect(heading(host, "GitHub 額度用完").classList.contains("is-alert")).toBe(true);
  });

  it("讀取中的標題不帶", async () => {
    const host = await loading(initialLoad(0), null);
    expect(heading(host, "正在讀取工廠").classList.contains("is-alert")).toBe(false);
  });
});
