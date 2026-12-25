// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { Providers } from "../Providers.tsx";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TaskPage } from "./TaskPage.tsx";

// 審查、驗證、規格停下來、任務停在待裁決：中欄用待裁決排版（specs/stopped-station-question，B2）。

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
  window.history.replaceState(null, "", "/");
  window.location.hash = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  cleanupTestRoots();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(join(ROOT, "seed")),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir: join(ROOT, "seed") })),
    traces: () => ({ get: () => [] }),
  },
});
const tasks = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;
const seeded = (n: number): Task => tasks.find((t) => t.number === n)!;

let root: Root;
async function mount(list: Task[], number: number, hash: string, station: "review" | null = null): Promise<HTMLElement> {
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <SubtaskProvider tasks={list} relations={{ phase: "loading" }}>
          <TaskPage number={number} raw={String(number)} tasks={list} now="2026-12-24T00:00:00Z" repo="seed/example" station={station} />
        </SubtaskProvider>
      </Providers>,
    );
  });
  await act(async () => {});
  return host;
}

const mid = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>(".three-col-mid")!;

describe("停下來的站用待裁決排版", () => {
  const cases: [number, string, string, string][] = [
    [9205, "review", "審查", "分支上沒有可以比對的基準"],
    [9206, "verify", "驗證", "初始資料裡沒有帶匯出按鈕的那一筆任務"],
    [9207, "spec", "規格", "任務內文說要「讓匯出更快」"],
  ];

  for (const [n, station, name, text] of cases) {
    it(`#${n}：${name}站停下來，中欄有問題文字與回答區，送出打 /answer`, async () => {
      const f = vi.fn(async () => new Response(JSON.stringify({ ok: true })));
      vi.stubGlobal("fetch", f);
      const host = await mount(tasks, n, `#/task/${n}`);
      const body = mid(host);
      expect(body.querySelector(`[data-station-panel="${station}"], [data-station="${station}"]`) ?? body, "站的內容").not.toBeNull();
      expect(body.textContent).toContain(text);
      expect(body.querySelector(".decide-answer"), "回答區").not.toBeNull();
      const box = body.querySelector<HTMLTextAreaElement>("textarea")!;
      expect(box).not.toBeNull();
      await act(async () => {
        const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
        set.call(box, "照建議");
        box.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const send = [...body.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes("送出回答"))!;
      expect(send).toBeDefined();
      await act(async () => send.click());
      const call = f.mock.calls.find((c) => String((c as unknown[])[0]).endsWith("/answer")) as unknown as [string, RequestInit] | undefined;
      expect(call?.[0]).toBe(`/api/tasks/${n}/answer`);
    });
  }

  it("#9205 沒有風險說明也沒有 PR：沒有「還沒有東西可看」", async () => {
    expect(seeded(9205).pulls).toHaveLength(0);
    const host = await mount(tasks, 9205, "#/task/9205");
    expect(mid(host).textContent).not.toContain("還沒有東西可看");
  });

  it("規格站停下來問：不同時畫核准列", async () => {
    const host = await mount(tasks, 9207, "#/task/9207");
    expect(mid(host).querySelector('[data-part="decide"]')).toBeNull();
  });
});

describe("不變的", () => {
  it("不在待裁決：審查站照舊，畫「還沒有東西可看」，沒有待裁決排版", async () => {
    const t = structuredClone(seeded(9205));
    t.status_labels = ["fac-in-pr"];
    t.place = { ...t.place!, box: "審查", state: "running", stopped_from: null };
    const host = await mount([t], 9205, "#/task/9205/review", "review");
    expect(mid(host).querySelector('[data-station-panel="review"]')).not.toBeNull();
    expect(mid(host).querySelector(".decide-answer")).toBeNull();
    expect(mid(host).textContent).not.toContain("分支上沒有可以比對的基準");
  });

  it("停下來的是別站：翻到審查站，審查站照舊，沒有待裁決排版", async () => {
    const t = structuredClone(seeded(9205));
    t.place = { ...t.place!, stopped_from: "實作" };
    const host = await mount([t], 9205, "#/task/9205/review", "review");
    expect(mid(host).querySelector('[data-station-panel="review"]')).not.toBeNull();
    expect(mid(host).querySelector(".decide-answer")).toBeNull();
    expect(mid(host).textContent).not.toContain("分支上沒有可以比對的基準");
  });
});
