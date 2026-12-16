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
import { LegacyTaskPage as TaskPage } from "./LegacyTaskPage.tsx";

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

// 一筆在等廠主回答的任務（待補充，決定頁有「回答」輸入框）。
const asking: Task = (() => {
  const t = tasks.find(
    (x) => x.state === "open" && x.place?.state === "waiting" && x.status_labels.length === 1 && x.status_labels[0] === "fac-needs-info",
  );
  if (!t) throw new Error("seed 裡沒有待補充而且在等廠主的任務");
  return t;
})();
const others = (): Task[] => tasks.filter((t) => t.number !== asking.number);
// 同一筆任務、不同的陣列與物件（重讀之後的樣子）。
const reread = (t: Task): Task[] => [...others().map((x) => ({ ...x })), { ...t }];
// 同一筆，但不再等廠主。
const cleared = (): Task => ({ ...asking, place: { ...asking.place!, state: "running" } });

let root: Root;
async function mount(list: Task[]): Promise<{ host: HTMLElement; render: (list: Task[]) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const render = async (l: Task[]): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <TaskPage fromDecide number={asking.number} raw={String(asking.number)} tasks={l} now="2026-01-01T00:00:00Z" repo="seed/example" />
        </Providers>,
      );
    });
  };
  await render(list);
  return { host, render };
}
const box = (host: HTMLElement): HTMLTextAreaElement => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="回答"]')!;
const type = async (el: HTMLTextAreaElement, value: string): Promise<void> => {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const submit = (host: HTMLElement): HTMLButtonElement =>
  [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("送出回答"))!;

describe("任務頁重讀（換 tasks 陣列重畫）", () => {
  it("在輸入框打字後換 tasks 陣列重畫：字與焦點都還在", async () => {
    const { host, render } = await mount(tasks);
    const before = box(host);
    expect(before).not.toBeNull();
    before.focus();
    await type(before, "我的回答");
    await render(reread(asking));
    const after = box(host);
    expect(after).toBe(before);
    expect(after.value).toBe("我的回答");
    expect(document.activeElement).toBe(after);
  });

  it("任務已不是待決定：輸入框消失，「決定」分頁照樣開著並說明；分頁沒有跳走", async () => {
    const { host, render } = await mount(tasks);
    await type(box(host), "打到一半");
    await render(reread(cleared()));
    expect(box(host)).toBeNull();
    expect(host.textContent).toContain(`#${asking.number} 現在沒有要你決定的事`);
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("決定");
    // 草稿存在任務頁上（requirements 6.4）：變回待決定時，打到一半的字還在。
    await render(reread(asking));
    expect(box(host).value).toBe("打到一半");
  });

  it("送出中的按鈕狀態在重畫後不被重設", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const { host, render } = await mount(tasks);
    await type(box(host), "送出");
    await act(async () => submit(host).click());
    expect(submit(host).disabled).toBe(true);
    await render(reread(asking));
    expect(submit(host).disabled).toBe(true);
  });
});
