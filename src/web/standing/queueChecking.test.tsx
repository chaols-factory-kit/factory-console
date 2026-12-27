// @vitest-environment jsdom
// 佇列還沒定的任務怎麼算、怎麼排（specs/load-queue-late/design.md Boundary C）。
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { compareWaiting, countByHandling, type HandlingCtx } from "../../shared/handling.ts";
import type { GateSettings, QueueCheck, Task } from "../../shared/model.ts";
import { pickNext } from "../../shared/nextDecision.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { decisionQueue, neighbours } from "../decide/queue.ts";
import { PipelineMap } from "../map/PipelineMap.tsx";
import { MobileHome } from "../mobile/MobileHome.tsx";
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

const PENDING: QueueCheck = { status: "pending" };
const UNREADABLE: QueueCheck = { status: "unreadable", reason: "502" };

// cell tasks 是停（親自決定），verify 是自動（自動決定）。
function task(n: number, cell: "tasks" | "verify", check?: QueueCheck, severity = "fac-sev-normal", day = n): Task {
  return {
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: ["fac-evidence"],
    gate_labels: [],
    kind_labels: [],
    line: { waiting: ["看"], waiting_items: [{ kind: "other", text: "看", cell }], stations: [] },
    label_events: [],
    place: { box: "驗證關卡", state: "waiting", since: `2026-01-0${day}T00:00:00Z` },
    pulls: [{ number: 100 + n, state: "open", rounds: [] }],
    severity: deriveSeverity([severity]),
    ...(check === undefined ? {} : { queue_check: check }),
  } as unknown as Task;
}

// 沒定的兩筆故意等級高、等最久：照原本的排法會在最前面。
const owner1 = task(1, "tasks");
const auto2 = task(2, "verify");
const checkingOwner = task(3, "tasks", PENDING, "fac-sev-important", 1);
const checkingAuto = task(4, "verify", PENDING, "fac-sev-important", 1);
const unreadable = task(5, "tasks", UNREADABLE);
const mixed = [checkingOwner, checkingAuto, owner1, auto2, unreadable];
const onlyChecking = [checkingOwner, checkingAuto];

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
  cleanupTestRoots();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <GateSettingsContext.Provider value={settings}>{node}</GateSettingsContext.Provider>
      </Providers>,
    );
  });
  return host;
}

const nums = (ts: readonly Task[]): number[] => ts.map((t) => t.number);
const card = (tasks: Task[], key: "waiting" | "major") => computeCards(tasks, NOW, null, { phase: "loading" }, ctx).find((c) => c.key === key)!;

describe("排序與筆數", () => {
  it("沒定的排在原本那一段的最後", () => {
    expect(nums([...mixed].sort(compareWaiting(ctx)))).toEqual([1, 5, 3, 2, 4]);
  });

  it("親自決定與自動決定都不算沒定的；讀不到照原本算", () => {
    expect(countByHandling(mixed, ctx)).toEqual({ owner: 2, parked: 0, auto: 1 });
    expect(countByHandling(onlyChecking, ctx)).toEqual({ owner: 0, parked: 0, auto: 0 });
  });

  it("下一筆略過沒定的", () => {
    const q = [...mixed].sort(compareWaiting(ctx));
    expect(pickNext(q, ctx, new Set())).toEqual({ next: owner1, remaining: 2 });
    expect(pickNext(q, ctx, new Set([1, 5]))).toEqual({ next: null, remaining: 0 });
  });

  it("上一筆、下一筆略過沒定的；目前這一筆沒定就不畫", () => {
    const q = decisionQueue(mixed, { settings, parentOf: () => null });
    expect(neighbours(q, 5)).toMatchObject({ index: 1, total: 3, prev: { number: 1 }, next: { number: 2 } });
    expect(neighbours(q, 3)).toMatchObject({ index: null, prev: null, next: null });
  });
});

describe("待決定卡", () => {
  it("筆數不算沒定的，清單照列，排在段尾", () => {
    const c = card(mixed, "waiting");
    expect(c.count).toBe(3);
    expect(c.handling).toEqual({ owner: 2, parked: 0, auto: 1 });
    expect(c.items.map((i) => i.number)).toEqual([1, 5, 3, 2, 4]);
  });

  it("畫面的筆數不算沒定的；只有沒定的時照樣列出、不變淡", async () => {
    const host = await mount(<StatusRow tasks={onlyChecking} now={NOW} gaps={[]} />);
    const c = host.querySelector<HTMLElement>('[data-cell="waiting"]')!;
    expect(c.querySelector("[data-count]")!.textContent).toBe("0");
    expect(c.querySelectorAll("a.status-item")).toHaveLength(2);
    expect(c.className).not.toContain("is-zero");
  });

  it("重大與重要卡不把沒定的寫成「決定」", () => {
    const items = card(mixed, "major").items;
    expect(items.map((i) => [i.number, i.pill, i.mark?.kind])).toEqual([
      [3, "驗證關卡", "box"],
      [4, "驗證關卡", "box"],
    ]);
    const settled = card([task(6, "tasks", undefined, "fac-sev-important")], "major").items;
    expect(settled[0]).toMatchObject({ pill: "決定", mark: { kind: "decide" } });
  });
});

describe("待決定列表", () => {
  const listed = (host: HTMLElement): number[] =>
    [...host.querySelectorAll(".waiting-card .task-no")].map((e) => Number(e.textContent!.replace("#", "")));
  const tabCounts = (host: HTMLElement): string[] => [...host.querySelectorAll(".handling-tab-count")].map((e) => e.textContent!);

  it("筆數不算沒定的，沒定的排在段尾、仍點得進去", async () => {
    const host = await mount(<WaitingList tasks={mixed} now={NOW} />);
    expect(listed(host)).toEqual([1, 5, 3]);
    expect(tabCounts(host)).toEqual(["2", "0", "1"]);
    // 標題是三段合計，不含沒定的兩筆。
    expect(host.textContent).toContain("待決定任務3 筆");
    expect(host.querySelector('a.waiting-card[href="#/task/3"]')).not.toBeNull();
  });

  it("只有沒定的任務時照樣列出，不寫「沒有任務待決定」", async () => {
    const host = await mount(<WaitingList tasks={onlyChecking} now={NOW} />);
    expect(listed(host)).toEqual([3]);
    expect(tabCounts(host)).toEqual(["0", "0", "0"]);
    expect(host.textContent).not.toContain("沒有任務待決定");
  });

  it("手機首頁：分段的筆數不算沒定的，卡片照列", async () => {
    const host = await mount(<MobileHome tasks={mixed} now={NOW} failure={null} specs={[]} />);
    expect(tabCounts(host)).toEqual(["2", "0", "1"]);
    expect(host.querySelectorAll(".m-card")).toHaveLength(3);
  });
});

describe("產線圖的「N 筆等你」", () => {
  const head = (host: HTMLElement): string => host.querySelector('[data-box="驗證關卡"] .box-count')!.textContent!;

  it("不算沒定的", async () => {
    const host = await mount(<PipelineMap tasks={mixed} now={NOW} onPick={() => {}} />);
    expect(head(host)).toBe("3 筆等你");
  });

  it("框裡只有沒定的：只寫筆數，不叫廠主", async () => {
    const host = await mount(<PipelineMap tasks={onlyChecking} now={NOW} onPick={() => {}} />);
    expect(head(host)).toBe("2 筆");
    expect(host.querySelector('[data-box="驗證關卡"]')!.className).not.toContain("has-waiting");
  });
});
