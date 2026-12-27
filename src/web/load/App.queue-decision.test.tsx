// @vitest-environment jsdom
// 進去之後、晚到的任務清單到之前做的決定，不能被那份清單蓋掉。
// 晚到的清單（合併佇列、規格檔案、動作紀錄讀完補送）用的是打開時讀的任務資料。見 specs/load-queue-late/design.md B。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task } from "../../shared/model.ts";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

let width = 1280;
beforeAll(() => {
  window.matchMedia = ((query: string) => {
    const m = /^\(max-width:\s*([\d.]+)px\)$/.exec(query);
    return {
      get matches() {
        return m ? width <= Number(m[1]) : false;
      },
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  }) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const make = (number: number, title: string, label: string, box: string): Task =>
  ({
    number,
    title,
    body: "",
    state: "open",
    status_labels: [label],
    gate_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [] },
    label_events: [],
    place: { box, state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

// 決定前：實作站停下來的待裁決。決定後：換成 fac-triage。
const asked = make(7, "決定前", "fac-needs-decision", "待裁決");
const before = { ...asked, place: { ...asked.place!, stopped_from: "實作" } } as Task;
const after = make(7, "決定後", "fac-triage", "分辨");
// 晚到的清單：第 7 筆還是打開時的樣子；另一筆改了標題，看得出清單真的換了。
const other = make(8, "清單還沒到", "fac-ready", "實作");
const late: Task[] = [before, { ...other, title: "清單到了" }];

let push: (...events: LoadEvent[]) => Promise<void>;
let pollAnswer: (() => Response) | null = null;
let posted: string[] = [];

beforeEach(() => {
  width = 1280;
  pollAnswer = null;
  posted = [];
  clearSentDecisions();
  window.location.hash = "";
  window.history.replaceState(null, "", "/?seed-poll-ms=500");
  vi.useFakeTimers();
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  const enc = new TextEncoder();
  push = async (...events) => {
    await act(async () => {
      for (const e of events) controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
      await vi.advanceTimersByTimeAsync(20);
    });
  };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const path = String(url).split("?")[0]!;
    if (path === "/api/load") return new Response(stream);
    if (path === "/api/poll" && pollAnswer !== null) return pollAnswer();
    if (init?.method === "POST") {
      posted.push(path);
      return new Response(JSON.stringify({ ok: true }));
    }
    if (path === "/api/tasks/7/load") {
      const event = { type: "task", task: after, neighbors: [], relations: { status: "ok", raw: { parent: null, sub_issues: [], blocked_by: [], blocking: [], mentioned_by: [] } } };
      return new Response(`${JSON.stringify(event)}\n`);
    }
    return new Response("nope", { status: 500 });
  });
});

afterEach(() => {
  cleanupTestRoots();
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
  return host;
}

async function go(hash: string): Promise<void> {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await vi.advanceTimersByTimeAsync(50);
  });
}

// 進去：佇列、規格檔案、動作紀錄都還在讀。
const enter = async (tasks: Task[] = [before, other]): Promise<void> => {
  const done = (["console", "tasks", "pulls", "timeline"] as const).map((key): LoadEvent => ({ type: "done", key, total: null }));
  await push(
    ...done,
    { type: "run", key: "queue" },
    { type: "ready", info, tasks },
    { type: "done", key: "relations", total: 2 },
    { type: "relations", body: { status: "ok", relations: {} } },
  );
};

const filesRead: LoadEvent[] = [
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
];
const queueList: LoadEvent[] = [{ type: "tasks", tasks: late }, { type: "done", key: "queue", total: 0 }];
const lateLists: [string, LoadEvent[]][] = [
  ["合併佇列讀完", queueList],
  ["規格檔案、動作紀錄讀完", [...filesRead, { type: "tasks", tasks: late }]],
];

const button = (host: HTMLElement, label: string): HTMLButtonElement | null =>
  [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) ?? null;

async function click(host: HTMLElement, label: string): Promise<void> {
  const b = button(host, label);
  expect(b, label).not.toBeNull();
  await act(async () => {
    b!.click();
    await vi.advanceTimersByTimeAsync(50);
  });
}

// 電腦任務頁要等規格檔案與動作紀錄讀完才畫得出來，晚到的只剩合併佇列那一份。
async function decideOnDesktop(): Promise<HTMLElement> {
  const host = await mount("");
  await enter();
  await push(...filesRead);
  await go("#/task/7/implement");
  await click(host, "判定不做");
  return host;
}

describe("晚到的清單不蓋掉剛做完的決定：電腦", () => {
  it("任務頁：做完決定之後，合併佇列的清單到了，仍是決定後的樣子", async () => {
    const host = await decideOnDesktop();
    expect(posted).toEqual(["/api/tasks/7/status"]);
    expect(host.textContent).toContain("決定後");
    expect(button(host, "判定不做")).toBeNull();

    await push(...queueList);
    expect(host.textContent).toContain("決定後");
    expect(button(host, "判定不做")).toBeNull();
    await go("#/");
    expect(host.textContent).toContain("清單到了");
    expect(host.textContent).not.toContain("決定前");
  });

  it("下一次重讀成功還是以重讀為準", async () => {
    const host = await decideOnDesktop();
    await push(...queueList);
    pollAnswer = () => new Response(JSON.stringify({ now: "2026-01-01T03:20:30Z", tasks: [before, other], gaps: [] } satisfies PollResponse));
    await wait(700);
    expect(host.textContent).toContain("決定前");
    expect(host.textContent).not.toContain("決定後");
  });
});

describe.each(lateLists)("晚到的清單（%s）不蓋掉剛做完的決定：手機", (_name, events) => {
  it("回答頁送回分辨之後，清單到了，回待決定與任務頁都是決定後的樣子", async () => {
    width = 390;
    const host = await mount("#/m/line");
    await enter();
    await go("#/m");
    expect(host.querySelector('a[href="#/m/answer/7"]')).not.toBeNull();
    await go("#/m/answer/7");
    await click(host, "送回分辨");
    expect(posted).toEqual(["/api/tasks/7/status"]);

    await push(...events);
    // 還在回答頁：送出的結果照舊看得到，整頁不換掉。
    expect(button(host, "已送回分辨")).not.toBeNull();
    expect(host.textContent).not.toContain("這筆現在不在等回答");

    await go("#/m");
    expect(host.textContent).toContain("清單到了");
    expect(host.querySelector('a[href="#/m/answer/7"]')).toBeNull();
    await go("#/m/task/7");
    expect(host.textContent).toContain("決定後");
    expect(host.textContent).not.toContain("決定前");
    // 再回到回答頁：也是決定後的樣子，按不到第二次。
    await go("#/m/answer/7");
    expect(host.textContent).toContain("這筆現在不在等回答");
    expect(button(host, "送回分辨")).toBeNull();
  });
});
