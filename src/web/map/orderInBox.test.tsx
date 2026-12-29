// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, Relations, Task } from "../../shared/model.ts";
import { deriveSeverity, type SeverityLevel } from "../../shared/severity.ts";
import type { BlockView, RelationsInput } from "../../shared/waiting-on.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { classifyQueued } from "./classify.ts";
import { orderInBox, PipelineMap, tasksInBox } from "./PipelineMap.tsx";
import { visibleNumbers } from "./moves.ts";

const NOW = "2026-01-10T12:00:00Z";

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

function task(
  number: number,
  level: SeverityLevel | null,
  state: "running" | "waiting" | "queued",
  extra: { box?: Box; since?: string | null } = {},
): Task {
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box: extra.box ?? "實作", state, since: extra.since ?? null },
    pulls: [],
    severity: level === null ? deriveSeverity([]) : deriveSeverity([`fac-sev-${level}`]),
  } as unknown as Task;
}

const nums = (l: Task[]): number[] => l.map((t) => t.number);
const free: BlockView = { kind: "free" };
const waitingOn: BlockView = { kind: "waiting", blockers: [] };

describe("orderInBox", () => {
  it("等級高的待派工排在等級低的進行中後面", () => {
    const list = [task(1, "major", "queued"), task(2, "normal", "running")];
    expect(nums(orderInBox(list, new Map([[1, free]])))).toEqual([2, 1]);
  });

  it("四組依序：進行中、等廠主、待派工、等待中", () => {
    const list = [
      task(1, "major", "queued"),
      task(2, "major", "queued"),
      task(3, "normal", "waiting"),
      task(4, "normal", "running"),
    ];
    const kinds = new Map<number, BlockView>([[1, waitingOn], [2, free]]);
    expect(nums(orderInBox(list, kinds))).toEqual([4, 3, 2, 1]);
  });

  it("關聯未知、關係還沒讀、kinds 沒有的，與待派工同一組，照等級與編號", () => {
    const list = [
      task(1, "normal", "queued"),
      task(2, "major", "queued"),
      task(3, "normal", "queued"),
      task(4, "normal", "queued"),
    ];
    const kinds = new Map<number, BlockView>([
      [1, { kind: "unknown", reason: "x" }],
      [2, { kind: "pending" }],
      [3, free],
    ]);
    expect(nums(orderInBox(list, kinds))).toEqual([2, 1, 3, 4]);
  });

  it("組內等級高的在前；同級等廠主的等最久在前，找不到 since 的最後", () => {
    const list = [
      task(1, "normal", "waiting", { since: "2026-01-09T00:00:00Z" }),
      task(2, "normal", "waiting", { since: "2026-01-01T00:00:00Z" }),
      task(3, "major", "waiting", { since: "2026-01-09T00:00:00Z" }),
      task(4, "normal", "waiting", { since: null }),
    ];
    expect(nums(orderInBox(list, new Map()))).toEqual([3, 2, 1, 4]);
  });

  it("缺某一組時沒有空位", () => {
    const list = [task(1, "normal", "queued"), task(2, "normal", "running")];
    expect(nums(orderInBox(list, new Map([[1, waitingOn]])))).toEqual([2, 1]);
    expect(orderInBox([], new Map())).toEqual([]);
  });

  it("不改輸入陣列", () => {
    const list = [task(1, "major", "queued"), task(2, "normal", "running")];
    const copy = [...list];
    const out = orderInBox(list, new Map());
    expect(list).toEqual(copy);
    expect(out).not.toBe(list);
  });
});

// 主任務的分類不手寫：用任務與關係經過 classifyQueued，分類與排序接不起來才測得出來。
describe("orderInBox 的主任務", () => {
  const queued = (n: number, level: SeverityLevel): Task => task(n, level, "queued", { box: "規格" });
  // awaiting_children 為真的排隊任務。blocks 是 tasks.md 的塊數。
  const parent = (n: number, level: SeverityLevel, blocks: number | null = null): Task => {
    const t = queued(n, level);
    t.place = { ...t.place!, awaiting_children: true, spec_blocks: blocks };
    return t;
  };
  // 被別的任務擋住的：擋住者 #999 不在清單裡，算還開著。
  const blocked = (n: number, level: SeverityLevel): Task => {
    const t = queued(n, level);
    t.place = { ...t.place!, blocker_station: true };
    return t;
  };
  const openChild = (n: number): Task => task(n, "normal", "queued");
  const closedChild = (n: number, pr: "open" | "merged"): Task =>
    ({ ...openChild(n), state: "closed", place: null, pulls: [{ branch: `task/${n}`, state: pr }] }) as unknown as Task;

  const rel = (over: Partial<Relations>): Relations => ({
    status: "ok",
    parent: null,
    children: [],
    blocked_by: [],
    blocked_by_unlisted: [],
    blocks: [],
    mentioned_by: [],
    ...over,
  });

  const order = (list: Task[], others: Task[], relations: Record<number, Partial<Relations>>): number[] => {
    const all = [...list, ...others];
    const input: RelationsInput = {
      phase: "loaded",
      status: "ok",
      relations: Object.fromEntries(Object.entries(relations).map(([n, o]) => [n, rel(o)])),
    };
    return nums(orderInBox(tasksInBox(all, "規格"), classifyQueued(all, input)));
  };

  it("在等子任務的、子任務都關了等合併的，排在所有待派工後面，等級比較高也一樣", () => {
    const list = [parent(1, "major"), parent(2, "major"), queued(3, "normal"), queued(4, "normal")];
    const others = [openChild(11), closedChild(21, "open")];
    expect(order(list, others, { 1: { children: [11] }, 2: { children: [21] } })).toEqual([3, 4, 1, 2]);
  });

  it("子任務還沒開齊的、子任務都關了而且合併都到了的，留在待派工那一組", () => {
    const list = [queued(1, "normal"), parent(2, "major", 3), parent(3, "important"), blocked(4, "major")];
    const others = [openChild(21), closedChild(31, "merged")];
    expect(order(list, others, { 2: { children: [21] }, 3: { children: [31] }, 4: { blocked_by_unlisted: [999] } })).toEqual([2, 3, 1, 4]);
  });

  it("等待中那一組把等子任務的、等合併的、被別的任務擋住的混排：等級高在前，同級編號小在前", () => {
    const list = [
      parent(12, "normal"),
      blocked(13, "normal"),
      parent(11, "normal"),
      parent(21, "major"),
      blocked(20, "major"),
      queued(30, "normal"),
    ];
    const others = [openChild(121), openChild(211), closedChild(111, "open")];
    const relations = {
      11: { children: [111] },
      12: { children: [121] },
      13: { blocked_by_unlisted: [999] },
      20: { blocked_by_unlisted: [999] },
      21: { children: [211] },
    };
    expect(order(list, others, relations)).toEqual([30, 20, 21, 11, 12, 13]);
  });
});

describe("產線圖與 visibleNumbers 用同一個順序", () => {
  it("畫出的卡加「＋N 筆」收起的卡，等於 orderInBox；visibleNumbers 取同一批", async () => {
    // 實作框 rows 是 2，沒有 ResizeObserver 時一排一張，所以畫兩張、收起一張。
    const tasks = [task(1, "major", "queued"), task(2, "normal", "running"), task(3, "normal", "queued")];
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <PipelineMap tasks={tasks} now={NOW} onPick={() => {}} />
        </Providers>,
      );
    });
    // 畫面上的 relations 還沒讀，queued 都是待派工那一組。
    const expected = nums(orderInBox(tasksInBox(tasks, "實作"), new Map(tasks.map((t) => [t.number, { kind: "pending" } as BlockView]))));
    expect(expected).toEqual([2, 1, 3]);
    const drawn = [...host.querySelectorAll("[data-box='實作'] .map-card")].map((c) => Number(c.closest("a")?.getAttribute("href")?.split("/").pop() ?? c.getAttribute("href")?.split("/").pop()));
    const more = host.querySelector("[data-box='實作'] .more");
    expect(drawn).toEqual([2, 1]);
    expect(more?.textContent).toContain("1");
    const visible = visibleNumbers(tasks, new Map(tasks.map((t) => [t.number, { kind: "pending" } as BlockView])));
    expect([...visible].sort()).toEqual([1, 2]);
  });
});
