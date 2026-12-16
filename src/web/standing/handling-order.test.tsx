// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { compareWaiting, type HandlingCtx } from "../../shared/handling.ts";
import type { GateSettings, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { decisionQueue, oldestWaiting } from "../decide/queue.ts";
import { MobileHome, waitingCards } from "../mobile/MobileHome.tsx";
import { MainNav } from "../nav/NavBar.tsx";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { computeCards } from "./cells.ts";
import { StatusRow } from "./StatusRow.tsx";
import { WaitingList } from "./WaitingList.tsx";

const NOW = "2026-01-10T12:00:00Z";
const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "stop", design: "auto", tasks: "stop", review: "stop", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings, parent: () => null };

function task(n: number, cell: "design" | "requirements", level: string | null, since: string): Task {
  return {
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: [],
    gate_labels: [],
    kind_labels: [],
    line: { waiting: ["核准"], waiting_items: [{ kind: "spec-gate", text: "核准", gate: cell, cell }] },
    label_events: [],
    place: { box: "規格關卡", state: "waiting", since },
    pulls: [],
    severity: level === null ? deriveSeverity([]) : deriveSeverity([`fac-sev-${level}`]),
  } as unknown as Task;
}

// 先放著：帶 fac-needs-decision，內文第一行是那一句。
function parked(n: number, level: string, since: string): Task {
  return {
    ...task(n, "requirements", level, since),
    body: "先放著，等廠主說開始。\n其餘",
    status_labels: ["fac-needs-decision"],
    line: { waiting: ["裁決"], waiting_items: [{ kind: "other", text: "裁決" }] },
  } as unknown as Task;
}

// 混合：要介入（requirements）、先放著、代處理（design），等級與時間錯開。
const tasks = [
  parked(7, "normal", "2026-01-04T00:00:00Z"),
  parked(6, "important", "2026-01-05T00:00:00Z"),
  task(1, "design", "important", "2026-01-01T00:00:00Z"),
  task(2, "requirements", "normal", "2026-01-09T00:00:00Z"),
  task(3, "design", "normal", "2026-01-02T00:00:00Z"),
  task(4, "requirements", "important", "2026-01-08T00:00:00Z"),
  task(5, "requirements", null, "2026-01-03T00:00:00Z"),
];
const EXPECTED = [4, 2, 5, 6, 7, 1, 3];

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

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const wrap = (node: ReactNode): ReactNode => (
  <Providers>
    <GateSettingsContext.Provider value={settings}>{node}</GateSettingsContext.Provider>
  </Providers>
);

describe("四個清單同一個順序", () => {
  it("決定頁、手機首頁、輪播的順序相同，要介入、先放著、代處理三段", () => {
    const numbers = (l: Task[]) => l.map((t) => t.number);
    expect(numbers(decisionQueue(tasks, { settings, parentOf: () => null }))).toEqual(EXPECTED);
    expect(numbers(waitingCards(tasks, ctx))).toEqual(EXPECTED);
    const card = computeCards(tasks, NOW, null, { phase: "loading" }, ctx).find((c) => c.key === "waiting")!;
    expect(card.items.map((i) => i.number)).toEqual(EXPECTED);
    expect([...tasks].sort(compareWaiting(ctx)).map((t) => t.number)).toEqual(EXPECTED);
  });

  it("導覽的目標是新順序的第一筆", () => {
    expect(oldestWaiting(tasks, { settings, parentOf: () => null })?.number).toBe(4);
  });

  it("待決定那一區的 DOM 順序相同；導覽連到第一筆", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        wrap(
          <>
            <MainNav current={null} tasks={tasks} />
            <WaitingList tasks={tasks} now={NOW} />
          </>,
        ),
      );
    });
    // 一次只畫選中那一段：依 tab 順序逐段讀，接起來就是整個順序。
    const nos: number[] = [];
    for (const tab of host.querySelectorAll<HTMLElement>('[role="tab"]')) {
      await act(async () => {
        tab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      nos.push(...[...host.querySelectorAll(".waiting-card .task-no")].map((e) => Number(e.textContent?.replace("#", ""))));
    }
    expect(nos).toEqual(EXPECTED);
    expect(host.querySelector<HTMLAnchorElement>("nav a.main-nav-item:nth-child(2)")?.getAttribute("href")).toBe("#/task/4");
  });

  it("手機首頁的卡片順序相同", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(wrap(<MobileHome tasks={tasks} now={NOW} failure={null} specs={[]} />));
    });
    const nos: number[] = [];
    for (const tab of host.querySelectorAll<HTMLElement>('[role="tab"]')) {
      await act(async () => {
        tab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      for (const c of host.querySelectorAll(".m-card-title")) nos.push(Number(/#(\d+)/.exec(c.textContent ?? "")?.[1]));
    }
    expect(nos).toEqual(EXPECTED);
  });
});

describe("請求預算", () => {
  it("渲染四處並跑 3 輪輪詢，新增的 fetch 次數為 0", async () => {
    const counts: Record<string, number> = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const p = String(input);
        counts[p] = (counts[p] ?? 0) + 1;
        return new Response("[]", { status: 200 });
      }),
    );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const page = (ts: Task[]): ReactNode =>
      wrap(
        <>
          <MainNav current={null} tasks={ts} />
          <StatusRow tasks={ts} now={NOW} gaps={[]} />
          <WaitingList tasks={ts} now={NOW} />
          <MobileHome tasks={ts} now={NOW} failure={null} specs={[]} />
        </>,
      );
    await act(async () => {
      root.render(page(tasks));
    });
    const afterFirst = JSON.stringify(counts);
    for (let round = 0; round < 3; round++) {
      await act(async () => {
        root.render(page(tasks.map((t) => ({ ...t }))));
      });
    }
    expect(JSON.stringify(counts)).toBe(afterFirst);
  });
});
