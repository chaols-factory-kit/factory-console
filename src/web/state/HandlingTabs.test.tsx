// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Handling } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { HandlingTabs } from "./HandlingTabs.tsx";

const t = (n: number): Task => ({ number: n }) as unknown as Task;
const render = (tk: Task, h: Handling): ReactNode => (
  <p key={tk.number} data-card="" data-handling-of={h}>
    #{tk.number}
  </p>
);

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
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

type Groups = Record<Handling, Task[]>;
const G: Groups = { owner: [t(1), t(2)], parked: [], auto: [t(3)] };

function view(groups: Groups): ReactNode {
  return (
    <MantineProvider>
      <HandlingTabs groups={groups} label="待決定" render={render} />
    </MantineProvider>
  );
}

async function mount(groups: Groups): Promise<{ host: HTMLElement; rerender: (g: Groups) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(view(groups));
  });
  return {
    host,
    rerender: async (g) => {
      await act(async () => {
        root.render(view(g));
      });
    },
  };
}

const tabs = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
const cards = (host: HTMLElement): string[] => [...host.querySelectorAll("[data-card]")].map((c) => c.textContent ?? "");

async function click(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}
async function key(el: HTMLElement, k: string): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  });
}

describe("HandlingTabs", () => {
  it("預設選中親自決定，三個 tab 依序、筆數 0 也寫", async () => {
    const { host } = await mount(G);
    expect(host.querySelector('[role="tablist"]')).not.toBeNull();
    expect(tabs(host).map((x) => x.textContent)).toEqual(["親自決定 2", "待開工 0", "自動決定 1"]);
    expect(tabs(host).map((x) => x.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(cards(host)).toEqual(["#1", "#2"]);
  });

  it("點 tab 只列那一段", async () => {
    const { host } = await mount(G);
    await click(tabs(host)[2]!);
    expect(cards(host)).toEqual(["#3"]);
    expect(tabs(host)[2]!.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelectorAll('[role="tabpanel"]')).toHaveLength(1);
  });

  it("選中 0 筆寫「沒有待開工的任務」", async () => {
    const { host } = await mount(G);
    await click(tabs(host)[1]!);
    expect(cards(host)).toEqual([]);
    expect(host.querySelector('[role="tabpanel"]')!.textContent).toBe("沒有待開工的任務");
  });

  it("重新給 groups 後選中不變", async () => {
    const { host, rerender } = await mount(G);
    await click(tabs(host)[2]!);
    await rerender({ owner: [t(9)], parked: [], auto: [t(3), t(4)] });
    expect(tabs(host)[2]!.getAttribute("aria-selected")).toBe("true");
    expect(cards(host)).toEqual(["#3", "#4"]);
  });

  it("鍵盤：左右、Home、End，選中者 tabIndex 0", async () => {
    const { host } = await mount(G);
    await key(tabs(host)[0]!, "ArrowRight");
    expect(tabs(host).map((x) => x.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect(tabs(host).map((x) => x.tabIndex)).toEqual([-1, 0, -1]);
    await key(tabs(host)[1]!, "End");
    expect(tabs(host)[2]!.getAttribute("aria-selected")).toBe("true");
    await key(tabs(host)[2]!, "ArrowRight");
    expect(tabs(host)[0]!.getAttribute("aria-selected")).toBe("true");
    await key(tabs(host)[0]!, "ArrowLeft");
    expect(tabs(host)[2]!.getAttribute("aria-selected")).toBe("true");
    await key(tabs(host)[2]!, "Home");
    expect(tabs(host)[0]!.getAttribute("aria-selected")).toBe("true");
  });
});
