// @vitest-environment jsdom
// 「合併中」接進 App 之後：手機任務頁自己重讀、按鈕回來、被擋下後不等輪詢（specs/merging-line/design.md 第 6 節）。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { clearQueuedLocal } from "../actions/queuedLocal.ts";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { clearBlocked } from "./blocked.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  // 手機寬度 390：只認 max-width。
  window.matchMedia = ((query: string) => {
    const m = /^\(max-width:\s*([\d.]+)px\)$/.exec(query);
    return {
      matches: m ? 390 <= Number(m[1]) : false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  }) as typeof window.matchMedia;
});

const NOW = "2026-12-04T12:00:00Z";
const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: NOW, started_at: NOW };
const QUEUE = { position: 1, state: "QUEUED", enqueued_at: "2026-12-04T11:55:00Z", typical: { min: 6, max: 9 } };
const FULL = "合併中，第 1 位，已經 5 分鐘，平常 6 到 9 分鐘";

const pull = (queued: boolean): PullRequest =>
  ({
    number: 11,
    state: "open",
    ci: "success",
    head_sha: "sha11",
    risk_note: null,
    evidence: { body: "## 證據 — 11\n證據內文", at: "2026-12-04T10:00:00Z", commit: "sha11" },
    evidence_valid: true,
    reviews: [],
    ...(queued ? { queue: QUEUE } : {}),
  }) as unknown as PullRequest;

const task = (queued: boolean): Task =>
  ({
    number: 7,
    title: "任務7",
    body: "",
    state: "open",
    status_labels: ["fac-evidence"],
    kind_labels: [],
    gate_labels: [],
    line: { waiting: [], waiting_items: [], stations: [] },
    label_events: [],
    place: { box: "驗證關卡", state: "waiting", since: "2026-12-04T10:00:00Z" },
    pulls: [pull(queued)],
    severity: deriveSeverity(["fac-sev-normal"]),
  }) as unknown as Task;

let fetched: string[] = [];
let pollAnswers: Task[] = [];
let mergeAnswer: unknown = { ok: true };
let loadAnswer: Task | null = null;

function stub(first: Task): void {
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: [first] },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  let last = first;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    fetched.push(url);
    if (url.startsWith("/api/poll")) {
      last = pollAnswers.shift() ?? last;
      return new Response(JSON.stringify({ now: NOW, tasks: [last], gaps: [] } satisfies PollResponse));
    }
    if (url.startsWith("/api/pulls/11/merge")) return new Response(JSON.stringify(mergeAnswer));
    if (url.startsWith("/api/tasks/7/load") && loadAnswer !== null) {
      return new Response(`${JSON.stringify({ type: "task", task: loadAnswer, neighbors: [], relations: { status: "unreadable", reason: "x" } })}\n`);
    }
    return new Response("nope", { status: 500 });
  });
}

beforeEach(() => {
  fetched = [];
  pollAnswers = [];
  mergeAnswer = { ok: true };
  loadAnswer = null;
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/?seed-poll-ms=10000");
  window.location.hash = "";
  vi.useFakeTimers();
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  clearSentDecisions();
  clearBlocked();
  clearQueuedLocal();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

const wait = (ms: number): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

async function mount(hash: string): Promise<HTMLElement> {
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await wait(20);
  return host;
}

async function go(hash: string): Promise<void> {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  await wait(20);
}

const polls = (): number => fetched.filter((u) => u.startsWith("/api/poll")).length;
const lines = (host: Element): string[] => [...host.querySelectorAll('[data-merging] [role="status"]')].map((e) => e.textContent ?? "");
const alerts = (host: Element): number => host.querySelectorAll('[data-merging] [role="alert"]').length;
const button = (host: Element, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text);
const press = async (host: Element, text: string): Promise<void> => {
  await act(async () => button(host, text)!.click());
  await wait(20);
};

describe("手機任務頁自己更新", () => {
  it("沒有在佇列的任務不打重讀", async () => {
    stub(task(false));
    const host = await mount("#/m/task/7");
    await wait(60_000);
    expect(polls()).toBe(0);
    expect(lines(host)).toEqual([]);
  });

  it("在佇列裡：等一個間隔才重讀；移出之後停在這一頁繼續讀", async () => {
    stub(task(true));
    const host = await mount("#/m/task/7");
    expect(lines(host)).toEqual([FULL]);
    await wait(9000);
    expect(polls()).toBe(0);
    pollAnswers.push(task(false));
    await wait(2000);
    expect(polls()).toBe(1);
    expect(lines(host)).toEqual([]);
    await wait(10_000);
    expect(polls()).toBe(2);
  });

  it("從待決定頁點進來：不馬上重讀，先看得到那一行", async () => {
    stub(task(true));
    await mount("#/m");
    const before = polls();
    await go("#/m/task/7");
    expect(polls()).toBe(before);
  });
});

describe("按下去之後", () => {
  it("被擋下：不用等輪詢就出現「合併中」與原因；移出之後原因清掉", async () => {
    stub(task(false));
    mergeAnswer = { ok: false, error: "這個 PR 已經在合併佇列裡", in_queue: true };
    loadAnswer = task(true);
    const host = await mount("#/m/verify/7");
    await press(host, "合併 PR");
    await press(host, "確定合併");
    expect(polls()).toBe(0);
    expect(lines(host)).toEqual([FULL]);
    expect(alerts(host)).toBe(1);
    pollAnswers.push(task(false), task(true));
    await wait(10_000);
    expect(lines(host)).toEqual([]);
    await wait(10_000);
    expect(lines(host)).toEqual([FULL]);
    expect(alerts(host)).toBe(0);
  });

  it("送進佇列：server 讀到在佇列裡、又移出之後，30 秒內按鈕就回來", async () => {
    stub(task(false));
    mergeAnswer = { ok: true, queued: true, position: 1 };
    const host = await mount("#/m/verify/7");
    await press(host, "合併 PR");
    await press(host, "確定合併");
    expect(lines(host)).toEqual(["合併中，第 1 位"]);
    pollAnswers.push(task(true), task(false));
    await wait(10_000);
    expect(lines(host)).toEqual([FULL]);
    await wait(10_000);
    expect(lines(host)).toEqual([]);
    expect(button(host, "合併 PR")!.disabled).toBe(false);
  });
});
