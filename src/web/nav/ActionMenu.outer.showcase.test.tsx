// @vitest-environment jsdom
// 展示版沒有「啟動外迴圈」「工廠外迴圈」，也不讀外迴圈。outer-loop-page 11.1。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MobileMore } from "../mobile/MobileMore.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ActionMenu } from "./ActionMenu.tsx";

vi.mock("../showcase/flag.ts", () => ({ SHOWCASE: true }));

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
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("展示版", () => {
  it("動作選單整個不畫，更多頁沒有這兩項，一次請求都沒有", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers forceColorScheme="light">
          <ActionMenu dispatch={{ run: null, error: undefined, onRun: () => {} }} />
          <MobileMore />
        </Providers>,
      );
    });
    expect(host.querySelector(".action-button")).toBeNull();
    expect(host.textContent).not.toContain("外迴圈");
    expect(f).not.toHaveBeenCalled();
  });
});
