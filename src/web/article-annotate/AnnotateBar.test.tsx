// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { AnnotateBar } from "./AnnotateBar.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  document.body.innerHTML = '<div id="host"></div>';
  host = document.getElementById("host") as HTMLDivElement;
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

function mount(onAdd = () => {}, onCancel = () => {}): void {
  act(() => {
    createTestRoot(host).render(
      <MantineProvider>
        <AnnotateBar onAdd={onAdd} onCancel={onCancel} />
      </MantineProvider>,
    );
  });
}

describe("AnnotateBar", () => {
  it("按「加標註」與「取消選取」各呼叫一次", () => {
    const onAdd = vi.fn();
    const onCancel = vi.fn();
    mount(onAdd, onCancel);
    const buttons = [...document.querySelectorAll("button")];
    act(() => buttons.find((b) => b.textContent === "加標註")?.click());
    expect(onAdd).toHaveBeenCalledTimes(1);
    act(() => buttons.find((b) => b.textContent === "取消選取")?.click());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("沒有 visualViewport 時貼在最下面", () => {
    vi.stubGlobal("visualViewport", undefined);
    mount();
    expect((document.querySelector(".annotate-bar") as HTMLElement).style.bottom).toBe("0px");
  });

  it("鍵盤出來時往上移", () => {
    const listeners = new Map<string, () => void>();
    const vv = {
      height: 400,
      offsetTop: 0,
      addEventListener: (t: string, f: () => void) => listeners.set(t, f),
      removeEventListener: () => {},
    };
    vi.stubGlobal("innerHeight", 800);
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    mount();
    expect((document.querySelector(".annotate-bar") as HTMLElement).style.bottom).toBe("400px");
    vv.height = 600;
    act(() => listeners.get("resize")?.());
    expect((document.querySelector(".annotate-bar") as HTMLElement).style.bottom).toBe("200px");
    Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
  });
});
