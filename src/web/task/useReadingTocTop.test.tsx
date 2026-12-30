// @vitest-environment jsdom
import { act, useRef, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useReadingToc, type ReadingToc as Toc } from "./useReadingToc.ts";

// 目錄「現在讀到哪」從頁首下緣算起（specs/sticky-header/design.md 6.4）。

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
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

let last: Toc;
function Probe({ pageTop }: { pageTop: string | null }): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  last = useReadingToc(ref, "a");
  return (
    <div
      ref={(el) => {
        ref.current = el;
        if (el !== null && pageTop !== null) el.style.setProperty("--page-top", pageTop);
      }}
      dangerouslySetInnerHTML={{ __html: '<h2 id="one">甲</h2><h2 id="two">乙</h2><h2 id="three">丙</h2>' }}
    />
  );
}

// 掛起來、把三個標題放到指定的高度，再讓 IntersectionObserver 叫一次。
async function scrolled(pageTop: string | null, tops: number[]): Promise<{ rootMargin: string | undefined }> {
  let fire = (): void => {};
  let rootMargin: string | undefined;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: () => void, options?: { rootMargin?: string }) {
        fire = cb;
        rootMargin = options?.rootMargin;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () =>
    root.render(
      <Providers forceColorScheme="light">
        <Probe pageTop={pageTop} />
      </Providers>,
    ),
  );
  ["one", "two", "three"].forEach((id, i) => {
    const h = document.getElementById(id)!;
    h.getBoundingClientRect = () => ({ top: tops[i] }) as DOMRect;
  });
  await act(async () => fire());
  return { rootMargin };
}

describe("現在讀到哪", () => {
  it("有 --page-top：停在頁首下面的那一個標題", async () => {
    const { rootMargin } = await scrolled("64px", [-200, 64, 500]);
    expect(last.activeId).toBe("two");
    expect(rootMargin).toBe("-64px 0px -80% 0px");
  });

  it("沒有 --page-top：跟以前一樣，只算越過視窗上緣 8px 的", async () => {
    const { rootMargin } = await scrolled(null, [-200, 64, 500]);
    expect(last.activeId).toBe("one");
    expect(rootMargin).toBe("0px 0px -80% 0px");
  });
});
