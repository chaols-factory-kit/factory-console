// @vitest-environment jsdom
// 抽屜外框（specs/drawer-side-by-side 1.1、1.2）：位置與圖層寫在樣式檔，根元素的兩個記號，兩種抽屜一次只開一個。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { Home } from "../Home.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TaskDrawerProvider, type TaskDrawerValue, useTaskDrawer } from "./TaskDrawerContext.tsx";
import { TaskLinkDrawer } from "./TaskLinkDrawer.tsx";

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
});

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  window.history.replaceState(null, "");
  vi.unstubAllGlobals();
});

const read = (name: string): string => readFileSync(join(import.meta.dirname, "..", name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
// 選擇器整個相同的第一條規則。
const rule = (css: string, selector: string): string => {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1]!.replace(/\s+/g, " ").trim() === selector);
  expect(found, `找不到 ${selector}`).toBeDefined();
  return found![2]!;
};
const phoneStation = (css: string): string => /@media \(max-width: 639\.98px\)\s*\{\s*\.station-drawer\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
const z = (body: string): number => Number(/z-index:\s*(\d+)/.exec(body)?.[1] ?? Number.NaN);

const drawerCss = read("taskDrawer/TaskLinkDrawer.module.css");
const styles = read("styles.css");
const BELOW_HEADER = /(^|[;\s])top:\s*var\(--top-bar-h, 64px\);/;

describe("樣式", () => {
  it("兩種抽屜的上緣是頁首下面，手機版是 0", () => {
    expect(rule(drawerCss, ".drawer")).toMatch(BELOW_HEADER);
    expect(rule(styles, ".station-drawer")).toMatch(BELOW_HEADER);
    expect(rule(drawerCss, ".mobile")).toMatch(/(^|[;\s])top:\s*0;/);
    expect(phoneStation(styles)).toMatch(/(^|[;\s])top:\s*0;/);
  });

  it("手機版蓋滿，兩種抽屜都沒有左邊框", () => {
    expect(rule(drawerCss, ".mobile")).toMatch(/border-left:\s*none/);
    expect(phoneStation(styles)).toMatch(/border-left:\s*none/);
  });

  it("任一種抽屜開著時頁首升到 160：高過抽屜，低過視窗", () => {
    const raised = z(rule(styles, ":root[data-side-drawer] .top-wrap, :root[data-station-drawer] .top-wrap"));
    expect(raised).toBe(160);
    expect(raised).toBeGreaterThan(z(rule(drawerCss, ".drawer")));
    expect(raised).toBeGreaterThan(z(rule(styles, ".station-drawer")));
    expect(raised).toBeLessThan(200);
  });

  // 手機選了「電腦版」，外殼是電腦版而寬度仍小於 640：蓋不蓋滿只看寬度（requirements 4.1）。
  it("寬度小於 640 時頁首不升到抽屜上面", () => {
    const wide = /@media \(min-width: 640px\)\s*\{\s*:root\[data-side-drawer\] \.top-wrap,\s*:root\[data-station-drawer\] \.top-wrap\s*\{[^}]*\}\s*\}/;
    expect(styles).toMatch(wide);
    expect(styles.replace(wide, "")).not.toMatch(/data-(side|station)-drawer/);
  });

  it("寬度小於 640 時任務抽屜照寬度蓋滿，不看是哪一種外殼", () => {
    const narrow = /@media \(max-width: 639\.98px\)\s*\{\s*\.drawer\s*\{([^}]*)\}/.exec(drawerCss)?.[1] ?? "";
    expect(narrow).toMatch(/(^|[;\s])top:\s*0;/);
    expect(narrow).toMatch(/(^|[;\s])width:\s*100vw;/);
    expect(narrow).toMatch(/border-left:\s*none/);
  });

  it("站抽屜寬 480；寬度小於 640 照舊蓋滿；任務抽屜的寬度沒改", () => {
    expect(rule(styles, ".station-drawer")).toMatch(/(^|[;\s])width:\s*min\(480px, 100vw\);/);
    expect(styles).toMatch(/@media \(max-width: 639\.98px\)\s*\{\s*\.station-drawer\s*\{[^}]*width:\s*100vw/);
    expect(rule(drawerCss, ".drawer")).toMatch(/(^|[;\s])width:\s*min\(480px, 100vw\);/);
  });

  it("手機版頂端兩顆圖示各至少 44px 見方；標題太長截成一行", () => {
    const tool = rule(drawerCss, ".mobile .tool");
    expect(tool).toMatch(/min-width:\s*44px/);
    expect(tool).toMatch(/min-height:\s*44px/);
    const title = rule(drawerCss, ".title");
    expect(title).toMatch(/overflow:\s*hidden/);
    expect(title).toMatch(/white-space:\s*nowrap/);
    expect(title).toMatch(/text-overflow:\s*ellipsis/);
  });

  // 最上面那一列照畫面稿（docs/design/drawer-side-by-side/mock.html 的 .dh 與 .ib）：字小一級、內距小，手機的標題才看得到。
  it("最上面那一列的字級、間距、按鈕大小照畫面稿；編號不用等寬字", () => {
    const head = rule(drawerCss, ".head");
    expect(head).toMatch(/gap:\s*8px;/);
    expect(head).toMatch(/padding:\s*6px 8px 6px 12px;/);
    expect(head).toMatch(/font-size:\s*15px;/);
    expect(rule(drawerCss, ".btn")).toMatch(/padding:\s*0;/);
    for (const name of [".back", ".kind"]) {
      const body = rule(drawerCss, name);
      expect(body).toMatch(/font-size:\s*14px;/);
      expect(body).toMatch(/color:\s*var\(--mantine-color-dimmed\);/);
    }
    expect(drawerCss).not.toMatch(/monospace/);
    const tool = rule(drawerCss, ".tool");
    expect(tool).toMatch(/(^|[;\s])width:\s*36px;/);
    expect(tool).toMatch(/(^|[;\s])height:\s*36px;/);
    const touch = rule(drawerCss, ".mobile .tool");
    expect(touch).toMatch(/(^|[;\s])width:\s*44px;/);
    expect(touch).toMatch(/(^|[;\s])height:\s*44px;/);
  });
});

const NOW = "2026-01-01T12:00:00Z";
const task = (n: number): Task =>
  ({
    number: n,
    title: `任務${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], stations: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: null },
    pulls: [],
    severity: { level: "normal", labels: [], conflict: false },
  }) as unknown as Task;
const TASKS = [task(1), task(2)];

let drawer: TaskDrawerValue;
function Probe(): ReactNode {
  drawer = useTaskDrawer()!;
  return null;
}

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <TaskDrawerProvider repo="acme/factory">
          <Probe />
          <Home tasks={TASKS} now={NOW} />
          <TaskLinkDrawer tasks={TASKS} relations={{ phase: "loading" }} now={NOW} repo="acme/factory" pollAt={null} seedQuery="" settled />
        </TaskDrawerProvider>
      </Providers>,
    );
  });
  return host;
}

const click = (el: Element): Promise<void> => act(async () => void (el as HTMLElement).click());
const station = (): HTMLElement | null => document.querySelector<HTMLElement>(".station-drawer");
const side = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"]');
const openStation = (host: HTMLElement): Promise<void> => click(host.querySelector('[data-box="實作"] .box-head')!);
const openTask = (n: number): Promise<void> => act(async () => drawer.open(n));
const marks = (): { side: boolean; station: boolean } => ({
  side: document.documentElement.hasAttribute("data-side-drawer"),
  station: document.documentElement.hasAttribute("data-station-drawer"),
});

describe("根元素的記號與一次只開一個", () => {
  it("各自掛上與拿掉", async () => {
    const host = await mount();
    expect(marks()).toEqual({ side: false, station: false });
    await openTask(1);
    expect(marks()).toEqual({ side: true, station: false });
    await act(async () => drawer.close());
    expect(marks()).toEqual({ side: false, station: false });
    await openStation(host);
    expect(marks()).toEqual({ side: false, station: true });
    await click(station()!.querySelector('[aria-label="關閉"]')!);
    expect(marks()).toEqual({ side: false, station: false });
  });

  it("任務抽屜一打開，站抽屜收起；開站抽屜先關任務抽屜；記號不互相清掉", async () => {
    const host = await mount();
    await openStation(host);
    await openTask(1);
    expect(station()).toBeNull();
    expect(side()).not.toBeNull();
    expect(marks()).toEqual({ side: true, station: false });
    await openStation(host);
    expect(side()).toBeNull();
    expect(station()).not.toBeNull();
    expect(marks()).toEqual({ side: false, station: true });
    await openTask(2);
    expect(station()).toBeNull();
    expect(side()?.getAttribute("aria-label")).toBe("任務 #2");
    expect(marks()).toEqual({ side: true, station: false });
  });

  it("最上面那一列：「上一筆」是小的灰字，兩顆圖示 18px", async () => {
    await mount();
    await openTask(1);
    const back = [...side()!.querySelectorAll("button")].find((b) => b.textContent === "上一筆")!;
    // 樣式模組在測試裡的類別名帶原名。
    expect(back.className).toMatch(/back/);
    const icons = [...side()!.querySelectorAll('[aria-label="在新分頁開啟"] svg, [aria-label="關閉"] svg')];
    expect(icons.map((i) => i.getAttribute("width"))).toEqual(["18", "18"]);
  });

  it("站抽屜沒有新分頁按鈕，點外面照舊關", async () => {
    const host = await mount();
    await openStation(host);
    expect(station()!.querySelector('[aria-label="在新分頁開啟"], [target="_blank"]')).toBeNull();
    await click(document.body);
    expect(station()).toBeNull();
    expect(marks().station).toBe(false);
  });
});
