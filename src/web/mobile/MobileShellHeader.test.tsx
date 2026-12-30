// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileShell } from "./MobileShell.tsx";

// 手機頁首的高度寫進根元素的 --top-bar-h（specs/sticky-header/design.md 6.1）。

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
  document.documentElement.style.removeProperty("--top-bar-h");
  vi.unstubAllGlobals();
});

async function render(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <MobileShell route={{ page: "m-home" }}>
          <p>內容</p>
        </MobileShell>
      </Providers>,
    );
  });
  return host;
}

describe("手機頁首的高度", () => {
  it("量到多少就寫多少，換高度跟著改；卸載時不再量", async () => {
    const observed = new Map<Element, () => void>();
    const released: Element[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        private targets: Element[] = [];
        constructor(private cb: () => void) {}
        observe(el: Element): void {
          this.targets.push(el);
          observed.set(el, this.cb);
        }
        unobserve(): void {}
        disconnect(): void {
          released.push(...this.targets);
        }
      },
    );
    const host = await render();
    const header = host.querySelector<HTMLElement>("header.m-header")!;
    expect(observed.has(header)).toBe(true);
    const set = (n: number): void => {
      Object.defineProperty(header, "offsetHeight", { configurable: true, value: n });
      observed.get(header)!();
    };
    const h = (): string => document.documentElement.style.getPropertyValue("--top-bar-h");
    await act(async () => set(49));
    expect(h()).toBe("49px");
    await act(async () => set(96));
    expect(h()).toBe("96px");
    expect(released).not.toContain(header);
    cleanupTestRoots();
    expect(released).toContain(header);
  });

  it("沒有 ResizeObserver 不丟錯", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const host = await render();
    expect(host.querySelector("header.m-header")).not.toBeNull();
  });
});
