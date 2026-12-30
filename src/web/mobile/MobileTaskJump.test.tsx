// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Decision, Relations, Task } from "../../shared/model.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileTask } from "./MobileTask.tsx";

// 點一筆決定：換站、展開、捲過去、亮（specs/mobile-task-info 的 Requirement 5）。

// 捲的當下，那一步的內容在不在。
let scrolls: { el: Element; opened: boolean }[] = [];

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

const scrollOptions: unknown[] = [];

beforeEach(() => {
  scrolls = [];
  scrollOptions.length = 0;
  Element.prototype.scrollIntoView = function (this: Element, opts?: unknown) {
    scrolls.push({ el: this, opened: this.querySelector("[data-stepper-body]") !== null });
    scrollOptions.push(opts);
  };
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const commit = (at: string, sha: string) => ({
  commit: sha,
  risk_note: { body: `風險 ${sha}`, at, commit: sha },
  evidence: { body: `證據 ${sha}`, at, commit: sha },
  evidence_valid: true,
});

const dec = (station: Decision["station"], at: string, result: string): Decision => ({ station, at, what: "問", result, who: "owner" });

// 順序：d-0 舊的驗證（第 1 輪，收著）、d-1 新的驗證（第 2 輪）、d-2 審查、d-3 規格、d-4 找不到的驗證。
const DECISIONS: Decision[] = [
  dec("verify", "2026-01-03T01:00:00Z", "舊驗證"),
  dec("verify", "2026-01-05T01:00:00Z", "新驗證"),
  dec("review", "2026-01-05T02:00:00Z", "審查過"),
  { ...dec("spec", "2026-01-01T00:00:00Z", "規格過"), gate: "design" },
  dec("verify", "2025-12-01T00:00:00Z", "找不到"),
];

function mk(over: Partial<Task> = {}): Task {
  return {
    number: 5,
    title: "任務5",
    body: "內文",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: {
      waiting: [],
      waiting_items: [],
      // 不含規格：走過規格的會被當成主任務，步驟列就沒有審查與驗證。
      stations: ["分辨", "實作", "審查", "驗證"].map((station) => ({ station, visited: true, comments: [] })),
      edges: [],
      current: "上線",
      previous_state: null,
      anomaly: false,
      anomaly_reasons: [],
      unknown_labels: [],
    },
    label_events: [],
    place: { box: "上線", state: "queued", since: "2026-01-10T09:00:00Z" },
    pulls: [
      {
        number: 9,
        state: "merged",
        head_sha: "bbb",
        ci: "success",
        rounds: [commit("2026-01-05T00:00:00Z", "bbb"), commit("2026-01-03T00:00:00Z", "aaa")],
      },
    ],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    decisions: DECISIONS,
    ...over,
  } as unknown as Task;
}

const rel = (over: Partial<Relations> = {}): Relations => ({ status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...over });

async function render(task: Task = mk(), relations: Record<number, Relations> = { 5: rel() }, tasks: Task[] = [task]): Promise<HTMLElement> {
  const state: RelationsState = { phase: "loaded", status: "ok", relations };
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  const node: ReactNode = (
    <MantineProvider>
      <SubtaskProvider tasks={tasks} relations={state}>
        <MobileTask
          tasks={tasks}
          number={task.number}
          raw={String(task.number)}
          failure={null}
          relations={state}
          relation={relationOf(state, task.number)}
          repo="acme/widgets"
          specs={[]}
          now="2026-01-10T09:30:00Z"
          onRetry={() => {}}
        />
      </SubtaskProvider>
    </MantineProvider>
  );
  await act(async () => root.render(node));
  return host;
}

const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => el.click());
};
const decision = (host: HTMLElement, result: string): HTMLButtonElement =>
  [...host.querySelectorAll<HTMLButtonElement>('button[data-part="decision"]')].find((b) => b.querySelector(".m-decision-result")!.textContent === result)!;
const step = (host: HTMLElement, key: string): HTMLButtonElement => host.querySelector<HTMLButtonElement>(`#m-step-${key}`)!;
const selected = (host: HTMLElement): string[] => [...host.querySelectorAll('.m-task button[data-part="step"][aria-current="true"]')].map((b) => b.id);
const keyed = (host: HTMLElement, key: string): HTMLElement | null => host.querySelector<HTMLElement>(`#m-step-content [data-decision-key="${key}"]`);
const flashed = (host: HTMLElement): Element[] => [...host.querySelectorAll("[data-flash]")];
const isOpen = (el: HTMLElement): boolean => el.querySelector("[data-stepper-body]") !== null;
const content = (host: HTMLElement): Element => host.querySelector("#m-step-content")!.parentElement!;

describe("手機任務頁：點了決定", () => {
  it("點驗證的決定：換到驗證、捲到那一步、亮", async () => {
    const host = await render();
    await click(step(host, "body"));
    await click(decision(host, "新驗證"));
    expect(selected(host)).toEqual(["m-step-verify"]);
    const hit = keyed(host, "d-1")!;
    expect(scrolls).toEqual([{ el: hit, opened: true }]);
    expect(scrollOptions).toEqual([{ block: "center" }]);
    expect(flashed(host)).toEqual([hit]);
  });

  it("收著的那一步先展開，捲的時候內容已經在", async () => {
    const host = await render();
    await click(step(host, "verify"));
    expect(isOpen(keyed(host, "d-0")!)).toBe(false);
    await click(step(host, "body"));
    await click(decision(host, "舊驗證"));
    const hit = keyed(host, "d-0")!;
    expect(isOpen(hit)).toBe(true);
    expect(scrolls).toEqual([{ el: hit, opened: true }]);
    expect(flashed(host)).toEqual([hit]);
  });

  it("點審查的決定換到審查", async () => {
    const host = await render();
    await click(decision(host, "審查過"));
    expect(selected(host)).toEqual(["m-step-review"]);
    const hit = keyed(host, "d-2")!;
    expect(scrolls).toEqual([{ el: hit, opened: true }]);
    expect(flashed(host)).toEqual([hit]);
  });

  it("點規格的決定：只換到規格、捲到內容開頭、沒有東西亮", async () => {
    const host = await render();
    await click(decision(host, "規格過"));
    expect(selected(host)).toEqual(["m-step-spec"]);
    expect(scrolls.map((s) => s.el)).toEqual([content(host)]);
    expect(scrollOptions).toEqual([{ block: "start" }]);
    expect(flashed(host)).toEqual([]);
  });

  it("那一站找不到那個決定：只換站、捲到內容開頭", async () => {
    const host = await render();
    await click(decision(host, "找不到"));
    expect(selected(host)).toEqual(["m-step-verify"]);
    expect(scrolls.map((s) => s.el)).toEqual([content(host)]);
    expect(flashed(host)).toEqual([]);
  });

  it("步驟列裡沒有那一站：什麼都不變", async () => {
    // 子任務的步驟列沒有規格。
    const task = mk();
    const parent = mk({ number: 1, decisions: [] });
    const host = await render(task, { 5: rel({ parent: 1 }), 1: rel({ children: [5] }) }, [task, parent]);
    expect(step(host, "spec")).toBeNull();
    const before = selected(host);
    await click(decision(host, "規格過"));
    expect(selected(host)).toEqual(before);
    expect(scrolls).toEqual([]);
    expect(flashed(host)).toEqual([]);
  });

  it("已經選著那一站：照樣捲、亮；收起來再點會再展開", async () => {
    const host = await render();
    await click(decision(host, "舊驗證"));
    const hit = keyed(host, "d-0")!;
    await click(hit.querySelector<HTMLButtonElement>("[data-stepper-title]")!);
    expect(isOpen(hit)).toBe(false);
    scrolls = [];
    await click(decision(host, "舊驗證"));
    expect(isOpen(hit)).toBe(true);
    expect(scrolls).toEqual([{ el: hit, opened: true }]);
    expect(flashed(host)).toEqual([hit]);
  });

  it("動畫跑完拿掉 data-flash；裡面元素的動畫跑完不算", async () => {
    const host = await render();
    await click(decision(host, "新驗證"));
    const hit = keyed(host, "d-1")!;
    await act(async () => {
      hit.querySelector("[data-stepper-title]")!.dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(flashed(host)).toEqual([hit]);
    await act(async () => {
      hit.dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(flashed(host)).toEqual([]);
  });

  it("點下一筆時，上一筆的亮先拿掉", async () => {
    const host = await render();
    await click(decision(host, "舊驗證"));
    await click(decision(host, "新驗證"));
    expect(flashed(host)).toEqual([keyed(host, "d-1")]);
    await click(decision(host, "規格過"));
    expect(flashed(host)).toEqual([]);
  });

  it("自己換走再換回來：不自動展開、沒有東西亮", async () => {
    const host = await render();
    await click(decision(host, "舊驗證"));
    await click(step(host, "body"));
    await click(step(host, "verify"));
    expect(isOpen(keyed(host, "d-0")!)).toBe(false);
    expect(flashed(host)).toEqual([]);
  });

  it("按狀態那一行換步驟也一樣清掉", async () => {
    const host = await render(mk({ place: { box: "驗證", state: "queued", since: "2026-01-10T09:00:00Z" } } as never));
    await click(decision(host, "舊驗證"));
    await click(host.querySelector<HTMLButtonElement>("button[data-part='status']")!);
    expect(flashed(host)).toEqual([]);
  });

  it("網址不變", async () => {
    window.location.hash = "#/m/task/5";
    const host = await render();
    for (const r of ["新驗證", "審查過", "規格過"]) {
      await click(decision(host, r));
      expect(window.location.hash).toBe("#/m/task/5");
    }
    window.location.hash = "";
  });
});
