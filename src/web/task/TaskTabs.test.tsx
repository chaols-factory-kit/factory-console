// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, useState, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { TabId } from "./defaultTab.ts";
import { TaskTabs } from "./TaskTabs.tsx";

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

function Harness({ initial = "decide" }: { initial?: TabId }): ReactNode {
  const [selected, setSelected] = useState<TabId>(initial);
  return (
    <MantineProvider>
      <TaskTabs selected={selected} onSelect={setSelected}>
        <p data-panel={selected}>{selected}</p>
      </TaskTabs>
    </MantineProvider>
  );
}

async function mount(initial?: TabId): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Harness {...(initial ? { initial } : {})} />);
  });
  return host;
}

const tabs = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
const selectedOf = (host: HTMLElement): string[] => tabs(host).filter((t) => t.getAttribute("aria-selected") === "true").map((t) => t.textContent ?? "");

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

describe("TaskTabs", () => {
  it("三個 role=tab，由左往右決定、經過、任務，aria-selected 只有一個是 true", async () => {
    const host = await mount("trace");
    expect(tabs(host).map((t) => t.textContent)).toEqual(["決定", "經過", "任務"]);
    expect(selectedOf(host)).toEqual(["經過"]);
    expect(host.querySelectorAll('[role="tablist"]').length).toBe(1);
    expect(host.querySelectorAll('[role="tabpanel"]').length).toBe(1);
  });

  it("點一個分頁：只畫那一個分頁的內容", async () => {
    const host = await mount("decide");
    await click(tabs(host)[2]!);
    expect(selectedOf(host)).toEqual(["任務"]);
    expect(host.querySelectorAll("[data-panel]").length).toBe(1);
    expect(host.querySelector("[data-panel]")?.getAttribute("data-panel")).toBe("task");
  });

  it("選中的 tabIndex 是 0，其他是 -1", async () => {
    const host = await mount("decide");
    expect(tabs(host).map((t) => t.tabIndex)).toEqual([0, -1, -1]);
  });

  it("方向鍵左右循環，Home 與 End 到頭尾，焦點跟著走", async () => {
    const host = await mount("decide");
    await key(tabs(host)[0]!, "ArrowRight");
    expect(selectedOf(host)).toEqual(["經過"]);
    expect(document.activeElement).toBe(tabs(host)[1]);
    await key(tabs(host)[1]!, "End");
    expect(selectedOf(host)).toEqual(["任務"]);
    await key(tabs(host)[2]!, "ArrowRight");
    expect(selectedOf(host)).toEqual(["決定"]);
    await key(tabs(host)[0]!, "ArrowLeft");
    expect(selectedOf(host)).toEqual(["任務"]);
    await key(tabs(host)[2]!, "Home");
    expect(selectedOf(host)).toEqual(["決定"]);
  });
});
