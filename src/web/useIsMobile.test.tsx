// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";
import { useIsMobile } from "./useIsMobile.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  window.sessionStorage.clear();
});

// matchMedia 一律說 max-width 成立，innerWidth 由測試給。
function mobileOf(innerWidth: number): boolean {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: innerWidth });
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
  let seen = false;
  function Probe(): null {
    seen = useIsMobile();
    return null;
  }
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  act(() => root.render(<Probe />));
  return seen;
}

describe("useIsMobile", () => {
  it("寬度 400 的視窗是手機", () => {
    expect(mobileOf(400)).toBe(true);
  });

  // 整頁截圖會把視窗暫時縮成 0 或 1 像素寬。那不是真的視窗，換成手機版會把標註畫面拆掉。
  it("寬度 0 或 1 不是真的視窗，不換手機版", () => {
    expect(mobileOf(0)).toBe(false);
    expect(mobileOf(1)).toBe(false);
  });
});
