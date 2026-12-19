// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileLine } from "./MobileLine.tsx";

const NOW = "2026-01-10T12:00:00Z";
const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

beforeAll(() => {
  // 手機寬度：媒體查詢一律成立，除了減少動態。
  window.matchMedia = ((query: string) => ({
    matches: !query.includes("prefers-reduced-motion"),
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
  vi.restoreAllMocks();
});

function open(number: number): Task {
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state: "open",
    status_labels: ["fac-ready"],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<MantineProvider>{node}</MantineProvider>);
  });
  return host;
}

const pick = async (host: HTMLElement, box: string): Promise<void> => {
  await act(async () => {
    host.querySelector<HTMLElement>(`[data-box="${box}"] .box-head`)!.click();
  });
};
const drawer = (): HTMLElement | null => document.querySelector<HTMLElement>(".station-drawer");
const line = (): ReactNode => <MobileLine tasks={[open(1)]} now={NOW} repo="o/r" failure={null} />;

describe("手機產線頁的抽屜", () => {
  it("點框開該站的抽屜，裡面是該站的卡片；圖下面沒有清單", async () => {
    const host = await mount(line());
    expect(drawer()).toBeNull();
    await pick(host, "實作");
    expect(drawer()!.getAttribute("aria-label")).toBe("實作");
    expect(drawer()!.querySelectorAll(".station-card")).toHaveLength(1);
    expect(host.querySelector(".station-list")).toBeNull();
  });

  it("抽屜不在會位移的分頁橫帶裡面（橫帶的 transform 會把 fixed 的抽屜帶出畫面）", async () => {
    window.history.replaceState(null, "");
    const host = await mount(line());
    await pick(host, "實作");
    expect(drawer()!.closest(".m-pager-strip")).toBeNull();
    expect(host.contains(drawer())).toBe(false);
  });

  it("沒任務的站寫「現在沒有任務」；點另一框內容換掉；再點同框收起", async () => {
    const host = await mount(line());
    await pick(host, "實作");
    await pick(host, "審查");
    expect(drawer()!.getAttribute("aria-label")).toBe("審查");
    expect(drawer()!.textContent).toContain("現在沒有任務");
    await pick(host, "審查");
    expect(drawer()).toBeNull();
  });

  it("回上一頁關抽屜、仍在產線頁；用關閉鈕關掉不增加瀏覽紀錄", async () => {
    window.location.hash = "#/m/line";
    const host = await mount(line());
    const before = window.history.length;
    await pick(host, "實作");
    expect(window.history.length).toBe(before + 1);
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(drawer()).toBeNull();
    expect(window.location.hash).toBe("#/m/line");
    expect(host.querySelector(".pipeline-map")).not.toBeNull();

    const lenBefore = window.history.length;
    await pick(host, "實作");
    await act(async () => {
      drawer()!.querySelector<HTMLElement>(".sd-close")!.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(drawer()).toBeNull();
    expect(window.history.length).toBeLessThanOrEqual(lenBefore + 1);
  });

  it("樣式檔有手機寬度蓋滿的規則", () => {
    expect(css).toMatch(/@media \(max-width: 639\.98px\)\s*\{\s*\.station-drawer\s*\{[^}]*width:\s*100vw/);
  });
});
