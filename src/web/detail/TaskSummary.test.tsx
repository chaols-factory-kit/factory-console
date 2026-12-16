// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Station, StationTrace, StationView, Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TaskSummary } from "./TaskSummary.tsx";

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

function trace(over: Partial<StationTrace["summary"]>): StationTrace {
  return {
    rounds: [],
    repeated_failure: false,
    summary: {
      rounds: 2,
      failed_rounds: 0,
      tokens: 1000,
      tokens_missing: 0,
      cost: null,
      cost_missing: 0,
      blocked: null,
      blocked_missing: 0,
      duration_ms: 60_000,
      duration_missing: 0,
      models: [],
      ...over,
    },
  };
}

function view(station: Station, tr: StationTrace | null): StationView {
  return { station, visited: true, current: false, skill: `fac-${station}`, label_events: [], comments: [], dispatch: null, trace: tr };
}

function task(over: { stations: StationView[]; place?: Task["place"]; kind_labels?: string[] }): Task {
  return {
    number: 1,
    title: "範例：摘要",
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: over.kind_labels ?? ["fac-kind-bug"],
    line: { stations: over.stations },
    label_events: [],
    place: over.place === undefined ? { box: "實作", state: "running", since: "2026-01-01T00:00:00Z" } : over.place,
    pulls: [],
  } as unknown as Task;
}

async function mount(t: Task): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <TaskSummary task={t} />
      </Providers>,
    );
  });
  return host;
}

describe("TaskSummary", () => {
  it("沒有動作紀錄時只寫「沒有動作紀錄」，畫面上沒有「0 輪」", async () => {
    const host = await mount(task({ stations: [view("分辨", null)] }));
    expect(host.textContent).toContain("沒有動作紀錄");
    expect(host.textContent).not.toContain("0 輪");
  });
  it("有動作紀錄時寫輪數與 token", async () => {
    const host = await mount(task({ stations: [view("實作", trace({}))] }));
    expect(host.textContent).toContain("2 輪");
    expect(host.textContent).toContain("1,000");
    expect(host.textContent).not.toContain("不含缺的");
    expect(host.textContent).not.toContain("沒有動作紀錄");
  });
  it("一站 token 缺時寫出缺了幾輪", async () => {
    const host = await mount(
      task({ stations: [view("實作", trace({})), view("審查", trace({ tokens: null, tokens_missing: 3 }))] }),
    );
    expect(host.textContent).toContain("不含缺的 3 輪");
  });
  it("每一站的 token 都缺時寫「沒有」，不寫 0", async () => {
    const host = await mount(task({ stations: [view("實作", trace({ tokens: null, tokens_missing: 2 }))] }));
    expect(host.querySelector('[data-field="tokens"]')?.textContent).toContain("沒有");
    expect(host.querySelector('[data-field="tokens"]')?.textContent).not.toContain("0");
  });
  it("place 是 null 時寫「已關掉」", async () => {
    const host = await mount(task({ stations: [], place: null }));
    expect(host.querySelector('[data-field="place"]')?.textContent).toContain("已關掉");
  });
  it("有 place 時寫站與狀態", async () => {
    const host = await mount(task({ stations: [] }));
    expect(host.querySelector('[data-field="place"]')?.textContent).toContain("實作");
  });
  describe("排隊的任務：所在", () => {
    const queued = (n: number, blockerStation = true): Task =>
      ({
        number: n,
        title: `任務 ${n}`,
        body: "",
        state: "open",
        status_labels: [],
        kind_labels: [],
        line: { stations: [] },
        label_events: [],
        place: { box: "實作", state: "queued", since: null, blocker_station: blockerStation },
        pulls: [],
      }) as unknown as Task;
    const blocker = { ...queued(10), place: { box: "實作", state: "running", since: null, blocker_station: true } } as unknown as Task;
    const rels = (over: object): RelationsState => ({
      phase: "loaded",
      status: "ok",
      relations: {
        1: { status: "ok", parent: null, children: [], blocked_by: [10], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...over },
      },
    });
    const place = (host: HTMLElement): string => host.querySelector('[data-field="place"]')?.textContent ?? "";
    const mountWith = async (t: Task, tasks: Task[], relations: RelationsState | undefined): Promise<HTMLElement> => {
      const host = document.createElement("div");
      document.body.append(host);
      await act(async () => {
        createTestRoot(host).render(
          <Providers>
            <TaskSummary task={t} tasks={tasks} {...(relations ? { relations } : {})} />
          </Providers>,
        );
      });
      return host;
    };

    it("等待中寫「實作 · 等待中」", async () => {
      const me = queued(1);
      expect(place(await mountWith(me, [me, blocker], rels({})))).toContain("實作 · 等待中");
    });
    it("關係讀不到寫「待派工」", async () => {
      const me = queued(1);
      expect(place(await mountWith(me, [me, blocker], { phase: "failed", reason: "x" }))).toContain("實作 · 待派工");
    });
    it("進行中的任務字不變", async () => {
      const host = await mount(task({ stations: [] }));
      expect(place(host)).toContain("實作 · 進行中");
    });
  });
  it("類型標籤是空的時寫「沒有」", async () => {
    const host = await mount(task({ stations: [], kind_labels: [] }));
    expect(host.querySelector('[data-field="kind"]')?.textContent).toContain("沒有");
  });
  it("有類型標籤時寫標籤", async () => {
    const host = await mount(task({ stations: [] }));
    expect(host.querySelector('[data-field="kind"]')?.textContent).toContain("fac-kind-bug");
  });
});
