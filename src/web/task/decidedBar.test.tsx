// @vitest-environment jsdom
// 待裁決、待補充、先放著的任務：決定一送出，那一條出現在中欄原本按鈕的位置，原本的按鈕收掉（#3046）。
import { join, resolve } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { parseDecision } from "../actions/decision.ts";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { Providers } from "../Providers.tsx";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { decideLayout } from "./stations/triageScene.ts";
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

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  window.location.hash = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  clearSentDecisions();
  document.body.innerHTML = "";
  window.sessionStorage.clear();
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

const only = (x: Task, label: string): boolean => x.state === "open" && x.status_labels.length === 1 && x.status_labels[0] === label && !x.line.anomaly;
const needsInfo = tasks.find((x) => only(x, "fac-needs-info") && x.place?.state === "waiting")!;
const parked = tasks.find((x) => only(x, "fac-needs-decision") && parseDecision(x).parked)!;
// 分辨站停下來問的那一種：回答列貼在分辨站中欄底部。
const inTriage = tasks.find((x) => only(x, "fac-needs-decision") && !parseDecision(x).parked && !decideLayout(x))!;
// 其他站的工人停下來問：中欄是待裁決排版。
const onPage = tasks.find((x) => only(x, "fac-needs-decision") && decideLayout(x) && x.line.previous_state === "fac-ready")!;

let root: Root;
let settle: (ok: boolean) => Promise<void>;

async function mount(task: Task): Promise<{ host: HTMLElement; reread: (next: Task) => Promise<void> }> {
  let resolveReply: (r: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Promise<Response>((r) => {
            resolveReply = r;
          })
        : new Promise<Response>(() => {}),
    ),
  );
  settle = async (ok) => {
    await act(async () => resolveReply(new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error: "壞了" }))));
  };
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const render = async (list: Task[]): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <SubtaskProvider tasks={list} relations={{ phase: "loading" }}>
            <TaskPage number={task.number} raw={String(task.number)} tasks={list} now="2026-01-01T00:00:00Z" repo="seed/example" station={null} />
          </SubtaskProvider>
        </Providers>,
      );
    });
  };
  await render(tasks);
  return { host, reread: (next) => render(tasks.map((x) => (x.number === next.number ? next : x))) };
}

const button = (host: Element, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text);
const press = async (host: Element, text: string): Promise<HTMLButtonElement> => {
  const b = button(host, text);
  expect(b, `找不到「${text}」`).toBeDefined();
  await act(async () => b!.click());
  return b!;
};
const type = async (el: HTMLTextAreaElement, v: string): Promise<void> => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const bars = (host: Element): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[data-block="next-bar"]')];
const hidden = (el: Element): boolean => el.closest("[hidden]") !== null;

// 只有一條，而且在中欄裡。
function theBar(host: Element): HTMLElement {
  const all = bars(host);
  expect(all, "應該剛好一條").toHaveLength(1);
  expect(all[0]!.closest(".three-col-mid"), "那一條不在中欄").not.toBeNull();
  return all[0]!;
}

// 回答框有字才送得出去；有選項的題目每一題先選第一個。
async function fillAnswer(host: Element): Promise<HTMLTextAreaElement> {
  for (const group of host.querySelectorAll('[role="radiogroup"]')) {
    const first = group.querySelector<HTMLElement>('[role="radio"], input[type="radio"]');
    if (first !== null) await act(async () => first.click());
  }
  if (host.querySelector("textarea") === null) await press(host, "補充說明");
  const box = host.querySelector("textarea")!;
  await type(box, "打到一半的回答");
  return box;
}

interface Case {
  name: string;
  task: Task;
  label: string;
  answers: boolean;
  flow: boolean;
}

const CASES: Case[] = [
  { name: "待補充：送出回答", task: needsInfo, label: "送出回答", answers: true, flow: false },
  { name: "待裁決（分辨站）：送出回答", task: inTriage, label: "送出回答", answers: true, flow: false },
  { name: "待裁決（分辨站）：送回分辨", task: inTriage, label: "送回分辨", answers: false, flow: false },
  { name: "待裁決（分辨站）：判定不做", task: inTriage, label: "判定不做", answers: false, flow: false },
  { name: "先放著：開始", task: parked, label: "開始", answers: false, flow: true },
  { name: "先放著：判定不做", task: parked, label: "判定不做", answers: false, flow: true },
  { name: "待裁決排版：送出回答", task: onPage, label: "送出回答", answers: true, flow: true },
  { name: "待裁決排版：送回分辨", task: onPage, label: "送回分辨", answers: false, flow: true },
];

describe("seed 裡有要用的四種任務", () => {
  it("待補充、先放著、分辨站待裁決、待裁決排版", () => {
    for (const t of [needsInfo, parked, inTriage, onPage]) expect(t).toBeDefined();
  });
});

describe("按下去：那一條在原本按鈕的位置，原本的按鈕收掉", () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const { host } = await mount(c.task);
      if (c.answers) await fillAnswer(host);
      const pressed = await press(host, c.label);
      const bar = theBar(host);
      expect(bar.textContent).toContain("已送出");
      expect(hidden(pressed), "原本的按鈕還按得到").toBe(true);
      // 貼底的照樣貼底，跟在題目後面的照樣跟在題目後面
      expect(bar.dataset.flow).toBe(c.flow ? "true" : undefined);
      await settle(true);
    });
  }
});

describe("送出失敗、留在這裡", () => {
  for (const c of CASES) {
    it(`${c.name}：失敗之後按鈕與打過的回答都回來`, async () => {
      const { host } = await mount(c.task);
      const box = c.answers ? await fillAnswer(host) : null;
      const pressed = await press(host, c.label);
      await settle(false);
      expect(bars(host)).toHaveLength(0);
      expect(hidden(pressed)).toBe(false);
      expect(button(host, c.label)!.disabled).toBe(false);
      if (box !== null) expect(box.value).toBe("打到一半的回答");
    });

    it(`${c.name}：留在這裡而還沒有結果，按鈕寫已送出、不能按`, async () => {
      const { host } = await mount(c.task);
      if (c.answers) await fillAnswer(host);
      const pressed = await press(host, c.label);
      const stay = button(theBar(host), "留在這裡");
      // 沒有下一筆時條上沒有按鈕（這裡沒有給待決定清單）
      if (stay === undefined) await act(async () => (await import("../actions/sentDecision.ts")).closeBar(c.task.number));
      else await act(async () => stay.click());
      expect(bars(host)).toHaveLength(0);
      expect(hidden(pressed)).toBe(false);
      expect(pressed.textContent).toContain("已送出");
      expect(pressed.disabled).toBe(true);
      await settle(true);
    });
  }
});

describe("成功之後任務換了狀態：那一條留在中欄", () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const { host, reread } = await mount(c.task);
      if (c.answers) await fillAnswer(host);
      await press(host, c.label);
      await settle(true);
      await reread({ ...c.task, status_labels: ["fac-triage"], place: { box: "分辨", state: "queued", since: "2026-02-02T00:00:00Z" } } as Task);
      // 接手之後貼不貼底照原本那一排（next-decision-all-sends 2.3）
      expect(theBar(host).dataset.flow).toBe(c.flow ? "true" : undefined);
    });
  }
});
