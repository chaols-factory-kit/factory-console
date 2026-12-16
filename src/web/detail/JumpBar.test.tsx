// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { JumpBar } from "./JumpBar.tsx";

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
  window.location.hash = "";
});

async function mount(el: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers>{el}</Providers>);
  });
  return host;
}

describe("頁內跳轉", () => {
  it("點了捲到那一區，window.location.hash 沒變", async () => {
    window.location.hash = "#/task/107";
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    const host = await mount(
      <div>
        <div id="detail-a" />
        <JumpBar items={[{ id: "detail-a", label: "甲" }]} />
      </div>,
    );
    const btn = host.querySelector<HTMLButtonElement>("button[data-jump]");
    expect(btn, "要有跳到那一區的按鈕").not.toBeNull();
    await act(async () => {
      btn!.click();
    });
    expect(scrolled).toEqual(["detail-a"]);
    expect(window.location.hash).toBe("#/task/107");
  });
  it("沒有對到 id 的那一顆不畫", async () => {
    const host = await mount(
      <div>
        <div id="detail-a" />
        <JumpBar
          items={[
            { id: "detail-a", label: "甲" },
            { id: "detail-missing", label: "乙" },
          ]}
        />
      </div>,
    );
    const labels = [...host.querySelectorAll("button[data-jump]")].map((b) => b.textContent);
    expect(labels).toEqual(["甲"]);
  });
});
