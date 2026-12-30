// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, Line, PollResponse, Task } from "../../shared/model.ts";
import { mergeSlim } from "./mergeSlim.ts";
import { usePoll, type PollView } from "./usePoll.ts";

// 照原樣呼叫真的 mergeSlim，只多記一筆它被呼叫時的 known。
vi.mock("./mergeSlim.ts", async (orig) => {
  const real = await orig<typeof import("./mergeSlim.ts")>();
  return {
    ...real,
    mergeSlim: (incoming: Task[], known: Map<number, Task>) => {
      const knownHad = [...known.keys()];
      const out = real.mergeSlim(incoming, known);
      merged.push({ incoming, knownHad, out });
      return out;
    },
  };
});

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const fullLine = (tag: string): Line =>
  ({ stations: [{ station: "分辨", tag }], edges: [{ from: "分辨", to: "規格", count: 1 }], waiting: [] }) as unknown as Line;
const slimLine = (): Line => ({ stations: [], edges: [], waiting: [] }) as unknown as Line;

const full = (n: number, over: Partial<Task> = {}): Task =>
  ({
    number: n,
    title: `t${n}`,
    body: `body-${n}`,
    state: "closed",
    status_labels: [],
    line: fullLine(`full-${n}`),
    label_events: [{ label: `ev-${n}` }],
    place: null,
    pulls: [],
    closed_at: "2026-01-01T00:00:00Z",
    ...over,
  }) as unknown as Task;
const slim = (n: number, over: Partial<Task> = {}): Task =>
  ({ ...full(n), slim: true, line: slimLine(), body: "", label_events: [], ...over }) as unknown as Task;

describe("mergeSlim", () => {
  it("沒有 slim：原樣用，並記進 known（取代舊的）", () => {
    const known = new Map<number, Task>([[1, full(1, { title: "舊" })]]);
    const incoming = full(1, { title: "新" });
    const out = mergeSlim([incoming], known);
    expect(out[0]).toBe(incoming);
    expect(known.get(1)).toBe(incoming);
  });

  it("slim 而且 known 有：line、body、label_events 用 known 的，其餘用 incoming 的", () => {
    const old = full(2);
    const known = new Map<number, Task>([[2, old]]);
    const incoming = slim(2, {
      state: "closed",
      status_labels: ["新標籤"],
      place: "上線" as unknown as Task["place"],
      pulls: [{ number: 9 } as unknown as Task["pulls"][number]],
      closed_at: "2026-02-02T00:00:00Z",
    });
    const [t] = mergeSlim([incoming], known);
    expect(t!.line).toBe(old.line);
    expect(t!.body).toBe(old.body);
    expect(t!.label_events).toBe(old.label_events);
    expect(t!.status_labels).toEqual(["新標籤"]);
    expect(t!.place).toBe("上線");
    expect(t!.pulls).toEqual(incoming.pulls);
    expect(t!.closed_at).toBe("2026-02-02T00:00:00Z");
    expect(t!.slim).toBeUndefined();
  });

  it("slim 而且 known 沒有：照瘦的用", () => {
    const incoming = slim(3);
    const [t] = mergeSlim([incoming], new Map());
    expect(t).toBe(incoming);
    expect(t!.line.stations).toEqual([]);
  });

  it("slim 而且 known 也是 slim：照 incoming 用，保留 slim 與 summary，不貼回空的 line", () => {
    const summary = { visited: 3, back: 1 };
    const oldSlim = slim(7, { line: { ...slimLine(), summary } as Line });
    const known = new Map<number, Task>([[7, oldSlim]]);
    const incoming = slim(7, { title: "新", line: { ...slimLine(), summary: { visited: 4, back: 2 } } as Line });
    const [t] = mergeSlim([incoming], known);
    expect(t).toBe(incoming);
    expect(t!.slim).toBe(true);
    expect(t!.line.stations).toEqual([]);
    expect(t!.line.summary).toEqual({ visited: 4, back: 2 });
  });

  it("完整版 incoming：用 incoming，記進 known（known 是 slim 也一樣）", () => {
    const known = new Map<number, Task>([[8, slim(8)]]);
    const incoming = full(8);
    const [t] = mergeSlim([incoming], known);
    expect(t).toBe(incoming);
    expect(known.get(8)).toBe(incoming);
  });

  it("incoming 沒有的編號從 known 移掉", () => {
    const known = new Map<number, Task>([
      [1, full(1)],
      [2, full(2)],
    ]);
    mergeSlim([full(1)], known);
    expect([...known.keys()]).toEqual([1]);
  });

  it("開著變關掉：state 用 incoming 的，line 是關掉之前的樣子（已知落差）", () => {
    const old = full(4, { state: "open" });
    const known = new Map<number, Task>([[4, old]]);
    const [t] = mergeSlim([slim(4, { state: "closed" })], known);
    expect(t!.state).toBe("closed");
    expect(t!.line).toBe(old.line);
  });
});

// ---- hook 接上 ----
const seedInfo: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
let root: Root | null = null;
let host: HTMLElement | null = null;
let view: PollView;
let answers: Task[][] = [];
const merged: { incoming: Task[]; knownHad: number[]; out: Task[] }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  answers = [];
  vi.stubGlobal("fetch", async () => {
    // 最後一份答案重複用：時鐘走過幾個間隔就讀幾次。
    const tasks = (answers.length > 1 ? answers.shift() : answers[0]) ?? [];
    return new Response(JSON.stringify({ now: "2026-01-01T00:00:30Z", tasks, gaps: [] } satisfies PollResponse));
  });
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function PollProbe(p: { initial: Task[] }): ReactNode {
  view = usePoll({ active: true, info: seedInfo, search: "", tasks: p.initial });
  return null;
}
async function mount(node: ReactNode): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(node);
  });
}
const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe("usePoll 接上 mergeSlim", () => {
  it("收到 slim 的已關掉任務：仍帶 ready.tasks 的 stations 與 edges", async () => {
    const initial = [full(5)];
    answers = [[slim(5)]];
    await mount(<PollProbe initial={initial} />);
    await tick(60_000);
    expect(view.polled).toBe(true);
    expect(view.tasks![0]!.line.stations.length).toBe(1);
    expect(view.tasks![0]!.line.edges.length).toBe(1);
    expect(view.tasks![0]!.body).toBe("body-5");
  });

  it("不帶 slim 的回應：輸出與收到的逐欄相同", async () => {
    const next = full(5, { title: "改過" });
    answers = [[next]];
    await mount(<PollProbe initial={[full(5)]} />);
    await tick(60_000);
    expect(view.tasks).toEqual([next]);
  });
});

describe("known 是精簡版時重讀", () => {
  it("usePoll：輸出仍是精簡版", async () => {
    answers = [[slim(9)]];
    await mount(<PollProbe initial={[slim(9)]} />);
    await tick(60_000);
    expect(view.polled).toBe(true);
    expect(view.tasks![0]!.slim).toBe(true);
    expect(view.tasks![0]!.line.stations).toEqual([]);
  });

});

// ---- 讀取點清單 ----
// 掃 src/web 裡（非測試）讀 `.line.stations`、`.line.edges`、或把 line 傳進去讀 `line.stations/edges` 的檔案。
// 每個檔案寫明：它讀的 task 一律來自 usePoll／useGateWatch 已過 mergeSlim 的 tasks，所以只對完整版；
// 或寫明它會讀到空陣列時怎麼辦。多一個檔案讀、這份清單沒有，這個測試就紅。
const READERS: Record<string, string> = {
  "actions/Triage.tsx": "只對完整版：任務頁的 task，來自 mergeSlim 之後的 tasks；開著的任務才有分辨動作",
  "actions/decision.ts": "只對完整版：決定分頁的 task，來自任務頁（同 TaskPage）；讀到空陣列時 source 是 null，不丟錯",
  "actions/WontDo.tsx": "只對完整版：任務頁的 task，來自 mergeSlim 之後的 tasks；讀到空陣列時理由寫「沒有寫理由」，只有開著且帶 fac-wont-do 的任務才畫",
  "detail/StationTabs.tsx": "任務頁：已關掉的任務由 mergeSlim 換回完整版（本檔的 usePoll 測試涵蓋）",
  "detail/TaskSummary.tsx": "任務頁：同上；traceTotals 對空陣列得 0",
  "detail/Timeline.tsx": "任務頁：同上；labelTimeline 對空陣列得空列",
  "detail/Walked.tsx": "任務頁：同上；trail 對空 edges 得空",
  "detail/factoryRows.ts": "只對完整版：find 得 undefined 時回 null",
  "history/threads.ts": "歷史頁：stations 與 edges 是空的而有 line.summary 就讀 summary，沒有照舊算；不讀單筆",
  "done/model.ts": "已完成頁的退回次數：stations 與 edges 是空的而有 line.summary 就讀 summary，沒有照舊算；不讀單筆",
  "line/LineView.tsx": "任務頁的線：同 StationTabs，由 mergeSlim 換回",
  "line/graph.ts": "任務頁的線：同 StationTabs，空陣列畫出空圖，不丟錯",
  "mobile/MobileAnswer.tsx": "只對完整版：手機不啟動 poll，用 /api/load 的完整版",
  "map/runHold.ts": "只讀開著的任務（精簡版只有已關掉的）：先判 state 與 place；find 得 undefined 或 trace 是 null 時當沒有證據，不補",
  "task/run/useRunShare.ts": "只對完整版：掛在任務頁，同 TaskPage；line 缺時當沒有站，不丟錯",
  "task/history/HistoryPage.tsx": "只對完整版：歷史頁掛在任務頁中間，同 TaskPage；line 缺時留言數當 0，不丟錯",
  "task/run/FailedRunLink.tsx": "只對完整版：掛在任務頁中間，同 TaskPage；line 缺時當沒有站，找不到失敗的那一輪就不畫連結，不丟錯",
  "task/taskKind.ts": "只對完整版：任務種類，來自任務頁的 task；line 缺時當沒有走過任何站，不丟錯",
  "task/steps.ts":"只對完整版：左欄的步驟，來自任務頁的 task；find 得 undefined 或 trace 是 null 時當沒有失敗，不丟錯",
  "task/stations/Implement.tsx": "只對完整版：掛在任務頁的實作站，同 TaskPage；line 缺時當沒有站，輪的列表是空的就畫「還沒有東西可看」，不丟錯",
  "task/stations/Verify.tsx": "只對完整版：掛在任務頁的驗證站，同 TaskPage；line 缺時當沒有輪列，不丟錯",
  "task/stations/Review.tsx":"只對完整版：掛在任務頁的審查站，同 TaskPage；line 缺時當沒有輪列，不丟錯",
  "task/stations/Ship.tsx": "只對完整版：掛在任務頁的上線站，同 TaskPage；find 得 undefined 時寫還沒上線，不丟錯",
  "task/stations/Spec.tsx": "只對完整版：掛在任務頁的規格站，同 TaskPage；find 得 undefined 或沒有留言時當沒有退回原文與開工標籤，不丟錯",
  "task/stations/specSteps.ts":"只對完整版：規格站的歷史步驟，來自任務頁的 task；line 缺或 find 得 undefined 時當沒有開工標籤，不丟錯",
  "task/stations/implementSteps.ts": "只對完整版：實作站的歷史步驟，同 task/stations/Triage.tsx；line 缺或 find 得 undefined 時回空的輪，不丟錯",
  "task/stations/shipSteps.ts": "只對完整版：上線站的步驟，同 task/stations/Ship.tsx；find 得 undefined 或還沒走到上線站時回空的輪，不丟錯",
  "task/stations/triageScene.ts": "只對完整版：分辨站中欄的情境判斷，同 task/stations/Triage.tsx；find 得 undefined 時當沒有路線說明，不丟錯",
  "task/stations/Triage.tsx":"只對完整版：掛在任務頁的分辨站，同 TaskPage；find 得 undefined 或沒有留言時寫沒有留言，不丟錯",
  "task/stations/TriageScene.tsx": "只對完整版：手機版與詳細頁的分辨站，同 task/stations/Triage.tsx；find 得 undefined 或沒有留言時當沒有，不丟錯",
  "task/stations/triageSteps.ts": "只對完整版：分辨站的歷史步驟，同 task/stations/Triage.tsx；find 得 undefined 時回空的輪，不丟錯",
};

function webSources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) webSources(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("讀取點清單", () => {
  it("src/web 裡讀 line.stations／line.edges 的檔案與清單一致", () => {
    const root = join(process.cwd(), "src/web");
    const found = webSources(root)
      .filter((f) => /\bline\??\.(stations|edges)\b/.test(readFileSync(f, "utf8")))
      .map((f) => f.slice(root.length + 1))
      .sort();
    expect(found).toEqual(Object.keys(READERS).sort());
  });
});
