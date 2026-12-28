// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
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

  // #1 排隊、被 #2 擋住：卡上有一個別的任務的連結。
  const queued = (n: number): Task => {
    const t = open(n);
    t.place = { box: "實作", state: "queued", since: null, blocker_station: true, stopped_from: null };
    return t;
  };
  const rel = (blocked_by: number[]) => ({ status: "ok" as const, parent: null, children: [], blocked_by, blocked_by_unlisted: [], blocks: [], mentioned_by: [] });
  const blocked = (): ReactNode => (
    <MobileLine
      tasks={[queued(1), open(2)]}
      now={NOW}
      repo="o/r"
      failure={null}
      relations={{ phase: "loaded", status: "ok", relations: { 1: rel([2]), 2: rel([]) } }}
    />
  );
  const card = (n: number): HTMLElement => [...drawer()!.querySelectorAll<HTMLElement>(".station-card")].find((c) => c.querySelector(".task-no")!.textContent === `#${n}`)!;
  const click = (el: Element): Promise<void> =>
    act(async () => {
      (el as HTMLElement).click();
      await new Promise((r) => setTimeout(r, 50));
    });

  it("手機抽屜用同一張卡；卡本身與別的任務編號都去手機任務頁", async () => {
    window.history.replaceState(null, "");
    window.location.hash = "#/m/line";
    const host = await mount(blocked());
    await pick(host, "實作");
    expect(card(1).querySelector(".sc-note .sc-label")!.textContent).toBe("等待");
    await click(card(1).querySelector("a.sc-ref")!);
    expect(window.location.hash).toBe("#/m/task/2");
    // 實際的 App 換頁就卸掉產線頁；這裡還掛著，抽屜因換頁收起，再開一次。
    await pick(host, "實作");
    await click(card(1).querySelector("a.sc-main")!);
    expect(window.location.hash).toBe("#/m/task/1");
  });

  it("從卡上的連結離開、再按上一頁，抽屜開在同一站、同一個捲動位置", async () => {
    // jsdom 不排版，scrollTop 寫了不會記住。
    const tops = new WeakMap<Element, number>();
    Object.defineProperty(HTMLElement.prototype, "scrollTop", {
      configurable: true,
      get(this: Element) {
        return tops.get(this) ?? 0;
      },
      set(this: Element, v: number) {
        tops.set(this, v);
      },
    });
    onTestFinished(() => void delete (HTMLElement.prototype as { scrollTop?: number }).scrollTop);
    window.history.replaceState(null, "");
    window.location.hash = "#/m/line";
    const host = document.createElement("div");
    document.body.append(host);
    const first = createTestRoot(host);
    await act(async () => {
      first.render(<MantineProvider>{blocked()}</MantineProvider>);
    });
    await pick(host, "實作");
    const list = drawer()!.querySelector<HTMLElement>(".sd-list")!;
    await act(async () => {
      list.scrollTop = 40;
      list.dispatchEvent(new Event("scroll", { bubbles: true }));
      // 捲動位置停下來約 100 毫秒後寫進瀏覽紀錄。
      await new Promise((r) => setTimeout(r, 150));
    });
    await click(card(1).querySelector("a.sc-ref")!);
    // App 換到任務頁時產線頁整個卸掉。
    await act(async () => first.unmount());
    expect(drawer()).toBeNull();
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(window.location.hash).toBe("#/m/line");
    await mount(blocked());
    expect(drawer()!.getAttribute("aria-label")).toBe("實作");
    expect(drawer()!.querySelector<HTMLElement>(".sd-list")!.scrollTop).toBe(40);
  });

  it("樣式檔有手機寬度蓋滿的規則", () => {
    expect(css).toMatch(/@media \(max-width: 639\.98px\)\s*\{\s*\.station-drawer\s*\{[^}]*width:\s*100vw/);
  });
});
