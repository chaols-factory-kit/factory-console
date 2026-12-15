// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TaskPage } from "./TaskPage.tsx";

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
  vi.restoreAllMocks();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces: () => ({ get: () => [] }),
  },
});
const tasks = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;

// 一筆在等廠主回答的任務（待補充，「決定」有「回答」輸入框）。
const asking = tasks.find((x) => x.state === "open" && x.place?.state === "waiting" && x.status_labels.length === 1 && x.status_labels[0] === "fac-needs-info")!;
// 另一筆在等廠主的。
const other = tasks.find((x) => x.state === "open" && x.place?.state === "waiting" && x.number !== asking.number)!;
// 沒在等廠主的開著的任務。
const idle = tasks.find((x) => x.state === "open" && x.place?.state !== "waiting")!;
const reread = (): Task[] => tasks.map((x) => ({ ...x }));

let root: Root;
async function mount(number: number, list: Task[] = tasks, extra: Partial<Parameters<typeof TaskPage>[0]> = {}): Promise<{ host: HTMLElement; render: (n: number, l: Task[]) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const render = async (n: number, l: Task[]): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <TaskPage number={n} raw={String(n)} tasks={l} now="2026-01-01T00:00:00Z" repo="seed/example" {...extra} />
        </Providers>,
      );
    });
  };
  await render(number, list);
  return { host, render };
}
const tab = (host: HTMLElement, name: string): HTMLElement =>
  [...host.querySelectorAll<HTMLElement>('[role="tablist"][aria-label="任務頁分頁"] [role="tab"]')].find((t) => t.textContent === name)!;
const selected = (host: HTMLElement): string[] =>
  [...host.querySelectorAll<HTMLElement>('[role="tablist"][aria-label="任務頁分頁"] [role="tab"][aria-selected="true"]')].map((t) => t.textContent ?? "");
const pick = async (host: HTMLElement, name: string): Promise<void> => {
  await act(async () => tab(host, name).click());
};
const box = (host: HTMLElement): HTMLTextAreaElement | null => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="回答"]');
const type = async (el: HTMLTextAreaElement, value: string): Promise<void> => {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("TaskPage 的分頁", () => {
  it("等廠主的任務開「決定」，沒在等的開「經過」", async () => {
    const a = await mount(asking.number);
    expect(selected(a.host)).toEqual(["決定"]);
    document.body.innerHTML = "";
    const b = await mount(idle.number);
    expect(selected(b.host)).toEqual(["經過"]);
  });

  it("路由是 decide：沒在等的任務也開「決定」", async () => {
    const { host } = await mount(idle.number, tasks, { fromDecide: true });
    expect(selected(host)).toEqual(["決定"]);
    expect(host.textContent).toContain(`#${idle.number} 現在沒有要你決定的事`);
  });

  it("分頁不進網址", async () => {
    const before = window.location.hash;
    const { host } = await mount(asking.number);
    await pick(host, "經過");
    await pick(host, "任務");
    expect(window.location.hash).toBe(before);
  });

  it("只掛載選中的分頁：「決定」沒有經過的塊，「經過」「任務」沒有風險說明與按鈕", async () => {
    const { host } = await mount(asking.number);
    expect(host.querySelector('[data-block="risk-note"]')).not.toBeNull();
    expect(host.querySelector('[data-block="walked"]')).toBeNull();
    expect(host.querySelector('[data-block="relations"]')).toBeNull();
    for (const name of ["經過", "任務"]) {
      await pick(host, name);
      expect(host.querySelector('[data-block="risk-note"]'), name).toBeNull();
      expect(host.querySelector('[data-block="stepback"]'), name).toBeNull();
      const buttons = [...host.querySelectorAll("button")].filter(
        (b) => b.getAttribute("role") !== "tab" && !b.className.includes("help-button") && !b.hasAttribute("data-jump") && !b.hasAttribute("data-factory-toggle") && !b.hasAttribute("data-body-toggle"),
      );
      expect(buttons.map((b) => b.textContent), name).toEqual([]);
    }
  });

  it("重讀（換一份 tasks）之後選中的分頁不變", async () => {
    const { host, render } = await mount(asking.number);
    await pick(host, "經過");
    await render(asking.number, reread());
    expect(selected(host)).toEqual(["經過"]);
    await pick(host, "任務");
    await render(asking.number, reread());
    expect(selected(host)).toEqual(["任務"]);
  });

  it("任務從在等變成沒在等：廠主選的分頁不跳", async () => {
    const { host, render } = await mount(asking.number);
    expect(selected(host)).toEqual(["決定"]);
    const cleared = tasks.map((x) => (x.number === asking.number ? { ...x, place: { ...x.place!, state: "running" as const } } : x));
    await render(asking.number, cleared);
    expect(selected(host)).toEqual(["決定"]);
  });

  it("換任務重算預設", async () => {
    const { host, render } = await mount(asking.number);
    await pick(host, "任務");
    await render(idle.number, tasks);
    expect(selected(host)).toEqual(["經過"]);
  });
});

describe("TaskPage 的草稿", () => {
  it("在「決定」打字，切到「經過」再切回，字還在；沒有寫 localStorage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { host } = await mount(asking.number);
    await type(box(host)!, "打到一半");
    expect(box(host)!.value).toBe("打到一半");
    await pick(host, "經過");
    expect(box(host)).toBeNull();
    await pick(host, "決定");
    expect(box(host)!.value).toBe("打到一半");
    expect(setItem).not.toHaveBeenCalled();
  });

  it("換到另一筆任務：字清空", async () => {
    const { host, render } = await mount(asking.number);
    await type(box(host)!, "這一筆的字");
    await render(other.number, tasks);
    await render(asking.number, tasks);
    expect(box(host)!.value).toBe("");
  });
});
