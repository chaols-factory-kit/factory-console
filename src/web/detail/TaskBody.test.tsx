// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TaskBody } from "./TaskBody.tsx";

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
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

async function mount(body: string): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <TaskBody body={body} />
      </Providers>,
    );
  });
  return host;
}

const lines = (n: number): string =>
  Array.from({ length: n }, (_, i) => `第 ${i + 1} 行`).join("\n");

describe("TaskBody", () => {
  it("空內文寫「沒有描述」，沒有按鈕", async () => {
    const host = await mount("");
    expect(host.textContent).toContain("沒有描述");
    expect(host.querySelector("button:not(.help-button)")).toBeNull();
  });
  it("8 行沒有展開鈕", async () => {
    const host = await mount(lines(8));
    expect(host.querySelector("button:not(.help-button)")).toBeNull();
    expect(host.textContent).toContain("第 8 行");
  });
  it("9 行預設收合，點展開後 aria-expanded 變 true，文字前後相同", async () => {
    const host = await mount(lines(9));
    const btn = host.querySelector<HTMLButtonElement>("button:not(.help-button)")!;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(host.querySelector('[data-collapsed="true"]')).not.toBeNull();
    const before = host.querySelector(".text")!.textContent;
    await act(async () => {
      btn.click();
    });
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(host.querySelector('[data-collapsed="true"]')).toBeNull();
    expect(host.querySelector(".text")!.textContent).toBe(before);
    expect(before).toContain("第 9 行");
  });
  it("再點一次收起", async () => {
    const host = await mount(lines(9));
    const btn = host.querySelector<HTMLButtonElement>("button:not(.help-button)")!;
    await act(async () => {
      btn.click();
    });
    await act(async () => {
      btn.click();
    });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
  });
  it("<script> 字樣當文字顯示，沒有進 DOM 成為元素", async () => {
    const host = await mount("<script>window.__pwned = 1</script>");
    expect(host.querySelector("script")).toBeNull();
    expect(host.textContent).toContain("script");
    expect((window as { __pwned?: number }).__pwned).toBeUndefined();
  });
});
