// @vitest-environment jsdom
// 頁首的外迴圈 icon。specs/outer-loop-entry 子任務 2.2。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { OuterStatus, OuterTone } from "../../shared/outer-loop.ts";
import { MobileShell } from "../mobile/MobileShell.tsx";
import { LiveAgeProvider } from "../nav/LiveAgeContext.tsx";
import { TopBar } from "../nav/TopBar.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { OuterBadge } from "./OuterBadge.tsx";
import { OuterStatusContext } from "./OuterStatusContext.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const of = (tone: OuterTone, text: string, mark: string | null = null): OuterStatus => ({ ok: true, ran: true, badge: { tone, mark, text } });

async function mount(status: OuterStatus | null, node: ReactNode): Promise<HTMLElement> {
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <OuterStatusContext.Provider value={{ status, take: () => () => {}, refresh: () => {} }}>{node}</OuterStatusContext.Provider>
      </Providers>,
    );
  });
  return host;
}

const badge = (h: HTMLElement): HTMLAnchorElement | null => h.querySelector<HTMLAnchorElement>("a[data-outer-badge]");
const mark = (h: HTMLElement): string | null => badge(h)?.querySelector("[data-part='mark']")?.textContent ?? null;

const CASES: [string, OuterStatus, OuterTone, string | null, string][] = [
  ["等派工", of("queue", "外迴圈：已經送出，等派工"), "queue", null, "外迴圈：已經送出，等派工"],
  ["正在跑", of("station", "外迴圈：正在找問題、查原因、分層級"), "station", null, "外迴圈：正在找問題、查原因、分層級"],
  ["等你決定", of("wait", "外迴圈：還有 2 個建議等你決定", "2"), "wait", "2", "外迴圈：還有 2 個建議等你決定"],
  ["停下來", of("wait", "外迴圈：工人停下來了，等你看", "!"), "wait", "!", "外迴圈：工人停下來了，等你看"],
  ["失敗", of("error", "外迴圈：停在「查原因」", "!"), "error", "!", "外迴圈：停在「查原因」"],
  ["讀不到", { ok: false }, "error", "!", "讀不到外迴圈的狀態"],
];

describe("每一種狀況", () => {
  for (const [name, status, tone, want, text] of CASES) {
    for (const mobile of [false, true]) {
      it(`${name}（${mobile ? "手機" : "電腦"}）`, async () => {
        const host = await mount(status, <OuterBadge mobile={mobile} />);
        const a = badge(host)!;
        expect(a.dataset.tone).toBe(tone);
        expect(mark(host)).toBe(want);
        expect(a.getAttribute("aria-label")).toBe(text);
        expect(a.getAttribute("href")).toBe(mobile ? "#/m/outer-loop" : "#/outer-loop");
        expect(a.querySelector("svg")).not.toBeNull();
        // 只有藍色的線在跑動。
        expect(a.querySelector("svg[data-running]") !== null).toBe(tone === "station");
        expect(a.querySelectorAll("svg path")).toHaveLength(tone === "station" ? 2 : 1);
      });
    }
  }

  it("還沒讀到、或沒有 badge：什麼都不畫，空格子也沒有", async () => {
    for (const status of [null, { ok: true, ran: true, badge: null } as OuterStatus]) {
      for (const mobile of [false, true]) {
        const host = await mount(status, <div data-box>{<OuterBadge mobile={mobile} />}</div>);
        expect(host.querySelector("[data-box]")!.childNodes).toHaveLength(0);
        document.body.innerHTML = "";
      }
    }
  });
});

describe("浮出的說明", () => {
  const TEXT = "外迴圈：已經送出，等派工";
  const tip = (): string | null => document.querySelector("[role='tooltip']")?.textContent ?? null;
  const hover = (a: HTMLElement) =>
    act(async () => {
      a.dispatchEvent(new MouseEvent("mouseenter"));
      await new Promise((r) => setTimeout(r, 0));
    });
  const focus = (a: HTMLElement) =>
    act(async () => {
      a.focus();
      await new Promise((r) => setTimeout(r, 0));
    });

  it("電腦版：滑鼠停上去看得到", async () => {
    const host = await mount(of("queue", TEXT), <OuterBadge mobile={false} />);
    expect(tip()).toBeNull();
    await hover(badge(host)!);
    expect(tip()).toBe(TEXT);
  });

  it("電腦版：鍵盤選到看得到", async () => {
    const host = await mount(of("queue", TEXT), <OuterBadge mobile={false} />);
    await focus(badge(host)!);
    expect(tip()).toBe(TEXT);
  });

  it("手機版不浮出", async () => {
    const host = await mount(of("queue", TEXT), <OuterBadge mobile />);
    await hover(badge(host)!);
    await focus(badge(host)!);
    expect(tip()).toBeNull();
  });
});

describe("頁首的位置：更新時間與鈴鐺之間", () => {
  const age = { show: true, now: "2026-01-01T00:00:03Z", serverNow: "2026-01-01T00:00:03Z", lastOk: "2026-01-01T00:00:00Z", reading: false, stale: null };
  const after = (a: Element, b: Element): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  const check = (host: HTMLElement): void => {
    const a = badge(host)!;
    expect(after(host.querySelector(".live-age")!, a)).toBe(true);
    expect(after(a, host.querySelector('button[aria-label="通知"]')!)).toBe(true);
  };

  it("電腦版", async () => {
    const host = await mount(
      of("queue", "x"),
      <LiveAgeProvider value={age}>
        <TopBar info={null} route={{ page: "done" }} tasks={[]} />
      </LiveAgeProvider>,
    );
    check(host);
    expect(badge(host)!.getAttribute("href")).toBe("#/outer-loop");
    expect(badge(host)!.closest(".top-right")).not.toBeNull();
  });

  it("手機版", async () => {
    const host = await mount(
      of("queue", "x"),
      <LiveAgeProvider value={age}>
        <MobileShell route={{ page: "m-more" }} />
      </LiveAgeProvider>,
    );
    check(host);
    expect(badge(host)!.getAttribute("href")).toBe("#/m/outer-loop");
    expect(badge(host)!.closest(".m-header")).not.toBeNull();
  });
});

describe("寬 1100 到 1200 的頂端", () => {
  it("右邊那一組多了 icon 也放得下一行：間距收窄", () => {
    const styles = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(styles).toMatch(/@media\s*\(min-width:\s*1100px\)\s*and\s*\(max-width:\s*1199\.98px\)\s*\{\s*\.top-bar \.top-right\s*\{[^}]*column-gap:\s*0\.375rem/);
  });
});

describe("OuterBadge.module.css", () => {
  const css = readFileSync(join(import.meta.dirname, "OuterBadge.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (sel: string): string => new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.[\]"=()]/g, "\\$&")}\\s*\\{[^}]*\\}`).exec(css)?.[0] ?? "";

  it("顏色只用 --chip-*", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb|hsl|--mantine-color/);
    for (const tone of ["queue", "station", "wait", "error"]) {
      const r = rule(`.link[data-tone="${tone}"]`);
      for (const part of ["bg", "line", "fg"]) expect(r, tone).toContain(`var(--chip-${tone}-${part})`);
    }
  });

  it("圓 36px、手機可按範圍 44px、角標在右上角", () => {
    expect(rule(".circle")).toMatch(/width:\s*36px/);
    expect(rule(".circle")).toMatch(/height:\s*36px/);
    expect(rule(".circle")).toMatch(/border-radius:\s*50%/);
    expect(rule(".link[data-mobile]")).toMatch(/width:\s*44px/);
    expect(rule(".link[data-mobile]")).toMatch(/height:\s*44px/);
    expect(rule(".mark")).toMatch(/top:\s*-/);
    expect(rule(".mark")).toMatch(/right:\s*-/);
  });

  it("線會跑動；減少動態時停掉，畫完整的 ∞", () => {
    expect(css).toMatch(/\[data-part="move"\]\s*\{[^}]*animation:/);
    const reduced = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?\})\s*\}/.exec(css)?.[1] ?? "";
    expect(reduced).toMatch(/animation:\s*none/);
    expect(reduced).toMatch(/stroke-dasharray:\s*none/);
  });
});

describe(".factory/contract.json", () => {
  it("容許清單有跑動中的 icon", () => {
    const c = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", ".factory", "contract.json"), "utf8")) as {
      allowance: { kind: string; value: string; why: string }[];
    };
    const a = c.allowance.find((x) => x.value === '[data-outer-badge][data-tone="station"]');
    expect(a?.kind).toBe("selector");
    expect(a?.why).not.toBe("");
  });
});
