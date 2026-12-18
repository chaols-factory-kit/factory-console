// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Providers } from "../Providers.tsx";
import { RelationsBar } from "../relations/RelationsBar.tsx";
import { RelationsNoticeContext } from "../relations/RelationsNoticeContext.ts";
import { ReadyRegistry, ReadyWhen } from "../ready/ReadyRegistry.tsx";
import type { Route } from "../route.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileShell } from "./MobileShell.tsx";

// 手機同一頁只有一條關係提示列：隔壁窗格預讀的頁不畫，它是 inert 的看不到。

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: true,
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
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 300 });
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
});

describe("手機橫帶的關係提示列", () => {
  it("目前窗格一條，隔壁窗格不畫", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <RelationsNoticeContext.Provider value="failed">
            <ReadyRegistry routeKey="a">
              <MobileShell route={{ page: "m-home" } as Route} renderTab={() => <RelationsBar />}>
                <ReadyWhen k="x" done />
                <RelationsBar />
              </MobileShell>
            </ReadyRegistry>
          </RelationsNoticeContext.Provider>
        </Providers>,
      );
    });
    expect(host.querySelectorAll(".m-pane[data-pane='prev'] .relations-bar, .m-pane[data-pane='next'] .relations-bar")).toHaveLength(0);
    expect(host.querySelectorAll(".relations-bar")).toHaveLength(1);
  });
});
