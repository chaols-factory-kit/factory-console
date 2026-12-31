// @vitest-environment jsdom
import { act } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { PipelineMap } from "./PipelineMap.tsx";

const NOW = "2026-12-09T12:00:00Z";
// 註解先去掉，不然它會被當成下一條規則的選擇器。
const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function block(selector: string): string {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  let out = "";
  while ((m = re.exec(css)) !== null) {
    if (m[1]!.split(",").map((s) => s.trim()).includes(selector)) out += m[2]!;
  }
  return out;
}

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
  cleanupTestRoots();
  document.body.innerHTML = "";
});

function task(number: number, box: Box, closed = false): Task {
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state: closed ? "closed" : "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: closed ? null : { box, state: "queued", since: null, blocker_station: true, stopped_from: null },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

async function mount(tasks: Task[]): Promise<HTMLElement> {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly cb: ResizeObserverCallback) {}
      observe(target: Element): void {
        this.cb([{ target, contentRect: { width: 400 } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <PipelineMap tasks={tasks} now={NOW} onPick={() => {}} relations={{ phase: "loading" }} />
      </Providers>,
    );
  });
  return host;
}
const heads = (host: HTMLElement): (string | null)[] => [...host.querySelectorAll(".band-head")].map((e) => e.textContent);

describe("帶副標", () => {
  it("各帶的 N 是各框開著的任務加總", async () => {
    const host = await mount([
      task(1, "規格關卡"),
      task(2, "審查關卡"),
      task(3, "審查關卡"),
      task(4, "分辨"),
      task(5, "實作"),
      task(6, "實作"),
      task(7, "上線"),
      task(8, "待裁決"),
      task(9, "異常"),
    ]);
    expect(heads(host)).toEqual(["待核准3 筆", "產線4 筆", "暫停2 筆"]);
  });
  it("已關掉的不算", async () => {
    const host = await mount([task(1, "實作"), task(2, "實作", true), task(3, "待裁決", true)]);
    expect(heads(host)).toEqual(["待核准0 筆", "產線1 筆", "暫停0 筆"]);
  });
  it("全空，三條帶都寫「0 筆」", async () => {
    const host = await mount([]);
    expect(heads(host)).toEqual(["待核准0 筆", "產線0 筆", "暫停0 筆"]);
  });
  it("副標在標題之後，同一個 .band-head，只有一個數字", async () => {
    const host = await mount([task(1, "實作")]);
    for (const head of host.querySelectorAll(".band-head")) {
      const kids = [...head.children].map((e) => e.className);
      expect(kids[0]).toBe("band-name");
      expect(kids[1]).toContain("band-sub");
      expect(kids).toHaveLength(2);
    }
  });
  it("CSS：.band-sub 比 .band-name 小、同一個灰、不換行；.band-head 不換行", () => {
    const sub = Number(/font-size:\s*(\d+)px/.exec(block(".band-sub"))?.[1]);
    const name = Number(/font-size:\s*(\d+)px/.exec(block(".band-name"))?.[1]);
    expect(sub).toBe(12);
    expect(sub).toBeLessThan(name);
    // lighter-titles：筆數不再比分區名淡。
    expect(block(".band-sub")).not.toMatch(/opacity/);
    expect(block(".band-sub")).toMatch(/color:\s*var\(--mantine-color-dimmed\);/);
    expect(block(".band-sub")).toMatch(/white-space:\s*nowrap;/);
    expect(block(".band-head")).toMatch(/flex-wrap:\s*nowrap;/);
    expect(block(".band-head")).toMatch(/align-items:\s*baseline;/);
  });
});
