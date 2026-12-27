// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HandlingCtx } from "../../shared/handling.ts";
import type { Console, GateSettings, Task } from "../../shared/model.ts";
import type { NotifyWatchResponse } from "../../shared/notify-watch.ts";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";
import * as desktop from "./desktop.ts";
import { useGateWatch, type GateWatch } from "./useGateWatch.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const info: Console = { repo: "o/r", has_credential: true, source: "github", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const seedInfo: Console = { ...info, source: "seed" };
const mk = (n: number, label: string | null): Task =>
  ({
    number: n,
    title: `t${n}`,
    state: "open",
    status_labels: label === null ? [] : [label],
  }) as unknown as Task;

let root: Root | null = null;
let host: HTMLElement | null = null;
let view: GateWatch;
let calls: string[] = [];
let answers: (() => Promise<Response>)[] = [];
let sent: unknown[] = [];

const ok = (tasks: Task[]): (() => Promise<Response>) => async () =>
  new Response(JSON.stringify({ now: "2026-01-01T00:00:30Z", tasks } satisfies NotifyWatchResponse));
const bad = (): (() => Promise<Response>) => async () => new Response("x", { status: 502 });

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  answers = [];
  sent = [];
  vi.spyOn(desktop, "sendDesktop").mockImplementation((b) => void sent.push(b));
  vi.stubGlobal("fetch", (url: string) => {
    calls.push(url);
    return (answers.shift() ?? bad())();
  });
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface Props {
  info: Console | null;
  onHome: boolean;
  homeTasks: Task[] | null;
  search: string;
  handling?: HandlingCtx;
}

function Probe(p: Props): ReactNode {
  view = useGateWatch(p);
  return null;
}

async function mount(p: Partial<Props> = {}): Promise<(next: Partial<Props>) => Promise<void>> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const cur: Props = { info, onHome: true, homeTasks: null, search: "", ...p };
  await act(async () => {
    root!.render(<Probe {...cur} />);
  });
  return async (next) => {
    Object.assign(cur, next);
    await act(async () => {
      root!.render(<Probe {...cur} />);
    });
  };
}

const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe("露出 tasks（手機泡泡用）", () => {
  it("第一次讀到之前是 homeTasks；讀成功換成新的；讀失敗仍是上一次的", async () => {
    const first = [mk(1, "fac-evidence")];
    const second = [mk(1, "fac-evidence"), mk(2, "fac-needs-spec")];
    answers = [ok(second), bad()];
    await mount({ homeTasks: first });
    expect(view.tasks).toBe(first);
    await advance(POLL_INTERVAL_MS);
    expect(view.tasks?.map((t) => t.number)).toEqual([1, 2]);
    await advance(POLL_INTERVAL_MS);
    expect(calls).toHaveLength(2);
    expect(view.tasks?.map((t) => t.number)).toEqual([1, 2]);
  });

  it("什麼都沒有時是 null", async () => {
    await mount({ homeTasks: null });
    expect(view.tasks).toBeNull();
  });
});

describe("合併佇列還沒定的任務", () => {
  const pendingTask = (n: number): Task => ({ ...mk(n, "fac-evidence"), queue_check: { status: "pending" } }) as Task;

  it("不算進數字，但記成看過：讀完回來不通知", async () => {
    const set = await mount({ homeTasks: [pendingTask(1), mk(2, "fac-needs-spec")] });
    expect(view.pendingCount).toBe(1);
    expect(view.pendingByHandling).toEqual({ owner: 1, parked: 0, auto: 0 });
    await set({ homeTasks: [mk(1, "fac-evidence"), mk(2, "fac-needs-spec")] });
    expect(view.pendingCount).toBe(2);
    expect(view.pendingByHandling).toEqual({ owner: 2, parked: 0, auto: 0 });
    expect(sent).toHaveLength(0);
    expect(view.toast).toBeNull();
  });

  it("進來之後才出現的沒定任務：當下不通知，之後也不通知", async () => {
    const set = await mount({ homeTasks: [] });
    await set({ homeTasks: [pendingTask(1)] });
    await set({ homeTasks: [mk(1, "fac-evidence")] });
    expect(sent).toHaveLength(0);
  });
});

describe("首頁：用 usePoll 的輸出", () => {
  it("沒有任務時 pendingCount 是 0、batch 是空的", async () => {
    await mount({ homeTasks: [] });
    expect(view.pendingCount).toBe(0);
    expect(view.batch).toEqual([]);
  });

  it("沒有設定可判時，兩種筆數全算要介入，合計等於 pendingCount", async () => {
    await mount({ homeTasks: [mk(1, "fac-evidence"), mk(2, "fac-needs-spec")] });
    expect(view.pendingByHandling).toEqual({ owner: 2, parked: 0, auto: 0 });
  });

  it("待開工不進 pendingCount、不通知；第一行拿掉之後通知一次", async () => {
    const parkedTask = { ...mk(2, "fac-needs-decision"), body: "先放著，等廠主說開始。\n內文" } as Task;
    const set = await mount({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [mk(1, null), parkedTask] });
    expect(view.pendingCount).toBe(0);
    expect(view.pendingByHandling).toEqual({ owner: 0, parked: 1, auto: 0 });
    expect(sent).toHaveLength(0);
    await set({ homeTasks: [mk(1, null), { ...parkedTask, body: "內文" } as Task] });
    expect(view.pendingByHandling).toEqual({ owner: 1, parked: 0, auto: 0 });
    expect(sent).toHaveLength(1);
    await set({ homeTasks: [mk(1, null), { ...parkedTask, body: "內文 2" } as Task] });
    expect(sent).toHaveLength(1);
  });

  it("第一次拿到清單不通知也不設 batch，但筆數算進去", async () => {
    await mount({ homeTasks: [mk(1, "fac-evidence")] });
    expect(view.pendingCount).toBe(1);
    expect(view.batch).toEqual([]);
    expect(sent).toHaveLength(0);
  });

  it("第二次多一筆：通知一次並設 batch", async () => {
    const set = await mount({ homeTasks: [mk(1, "fac-evidence")] });
    await set({ homeTasks: [mk(1, "fac-evidence"), mk(2, "fac-needs-spec")] });
    expect(view.pendingCount).toBe(2);
    expect(view.batch.map((g) => g.key)).toEqual(["2:規格關卡"]);
    expect(sent).toHaveLength(1);
  });

  it("同一個 key 再出現不重複；離開再回到同一關卡也不重複", async () => {
    const set = await mount({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [mk(1, "fac-evidence")] });
    expect(sent).toHaveLength(1);
    await set({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [mk(1, "fac-evidence")] });
    expect(sent).toHaveLength(1);
    expect(view.pendingCount).toBe(1);
  });

  it("沒讀到新清單（homeTasks 不變）時不清掉 batch", async () => {
    const set = await mount({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [mk(1, "fac-evidence")] });
    const b = view.batch;
    await set({ search: "?x" });
    expect(view.batch).toBe(b);
  });

  it("首頁也每個間隔打 /api/notify-watch，不打 /api/poll", async () => {
    await mount({ homeTasks: [mk(1, null)] });
    expect(calls).toHaveLength(0);
    answers.push(ok([mk(1, null)]));
    await advance(POLL_INTERVAL_MS);
    expect(calls).toEqual(["/api/notify-watch"]);
    await advance(POLL_INTERVAL_MS * 3);
    expect(calls).toHaveLength(4);
    expect(calls.some((u) => u.includes("/api/poll"))).toBe(false);
  });
});

describe("代處理", () => {
  const okSettings = {
    status: "ok",
    gates: [],
    presets: [],
    cells: { requirements: "stop", design: "auto", tasks: "stop", review: "auto", verify: "auto" },
    reviewed_label: "fac-gate-reviewed",
  } as unknown as GateSettings;
  const autoCtx: HandlingCtx = { settings: okSettings, parent: () => null };
  afterEach(() => window.localStorage.clear());
  const full = (n: number, label: string): Task =>
    ({
      ...mk(n, label),
      gate_labels: [],
      place: { box: "驗證關卡", state: "waiting", since: null },
      severity: { level: null, labels: [], conflict: false },
      line: { waiting: [], waiting_items: [{ cell: "verify" }] },
    }) as unknown as Task;
  const sentAutos = (): boolean[] => (sent as { handling: string }[][]).flat().map((g) => g.handling === "auto");

  it("代處理與要介入新到都各發一次，auto 各自帶著", async () => {
    const set = await mount({ homeTasks: [mk(1, null)], handling: autoCtx });
    await set({ homeTasks: [mk(1, null), full(2, "fac-evidence")] });
    await set({ homeTasks: [mk(1, null), full(2, "fac-evidence"), full(3, "fac-needs-decision")] });
    expect(sent).toHaveLength(2);
    expect(sentAutos()).toEqual([true, false]);
    expect(view.batch.map((g) => g.handling)).toEqual(["owner"]);
  });

  it("同一個 key 之後改成要介入不再發", async () => {
    const set = await mount({ homeTasks: [mk(1, null)], handling: autoCtx });
    await set({ homeTasks: [full(1, "fac-evidence")] });
    expect(sent).toHaveLength(1);
    await set({ handling: { settings: null, parent: () => null } });
    expect(sent).toHaveLength(1);
    expect(view.pendingByHandling).toEqual({ owner: 1, parked: 0, auto: 0 });
  });

  it("設定讀不到時不標代處理", async () => {
    const set = await mount({ homeTasks: [mk(1, null)], handling: { settings: null, parent: () => null } });
    await set({ homeTasks: [full(1, "fac-evidence")] });
    expect(sentAutos()).toEqual([false]);
  });
});

describe("不再記跳過的通知", () => {
  const ev = (n: number): Task => mk(n, "fac-evidence");

  afterEach(() => window.localStorage.clear());

  it("回傳只有 pendingCount、pendingByHandling、batch、toast、reads、tasks；沒有 skipped 與 dismiss", async () => {
    await mount({ homeTasks: [ev(1)] });
    expect(Object.keys(view).sort()).toEqual(["batch", "pendingByHandling", "pendingCount", "reads", "tasks", "toast"]);
  });

  it("下一批新到取代上一批，batch 與桌面通知照舊，什麼都沒寫進 localStorage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const set = await mount({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [mk(1, null), ev(2)] });
    expect(view.batch.map((g) => g.key)).toEqual(["2:驗證關卡"]);
    await set({ homeTasks: [mk(1, null), ev(2), ev(3)] });
    expect(view.batch.map((g) => g.key)).toEqual(["3:驗證關卡"]);
    expect(sent).toHaveLength(2);
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
  });
});

describe("出問題的提示（toast）", () => {
  const broken = (n: number): Task => ({ ...mk(n, null), place: { box: "異常", state: "waiting", since: null } }) as unknown as Task;
  const closedBroken = (n: number): Task => ({ ...broken(n), state: "closed" }) as unknown as Task;
  const ev = (n: number): Task => mk(n, "fac-evidence");

  it("沒有新批時 toast 是 null", async () => {
    await mount({ homeTasks: [mk(1, null)] });
    expect(view.toast).toBeNull();
  });

  it("第一次讀到的異常不通知", async () => {
    await mount({ homeTasks: [broken(1)] });
    expect(view.toast).toBeNull();
  });

  it("之後新進異常有 toast.problems；離開再進再通知", async () => {
    const set = await mount({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [broken(1)] });
    expect(view.toast).toEqual({ gates: [], problems: [1] });
    await set({ homeTasks: [broken(1), mk(2, null)] });
    expect(view.toast).toEqual({ gates: [], problems: [1] });
    await set({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [broken(1)] });
    expect(view.toast).toEqual({ gates: [], problems: [1] });
  });

  it("同一個異常沒離開不重複通知", async () => {
    const set = await mount({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [broken(1)] });
    const t = view.toast;
    await set({ homeTasks: [broken(1), mk(2, null)] });
    expect(view.toast).toBe(t);
  });

  it("已關閉的任務不算出問題", async () => {
    const set = await mount({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [closedBroken(1)] });
    expect(view.toast).toBeNull();
  });

  it("關卡與異常同一輪出現時在同一個 toast", async () => {
    const set = await mount({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [mk(1, null), ev(2), broken(3)] });
    expect(view.toast?.gates.map((g) => g.key)).toEqual(["2:驗證關卡"]);
    expect(view.toast?.problems).toEqual([3]);
    expect(view.batch.map((g) => g.key)).toEqual(["2:驗證關卡"]);
  });

  it("只有異常新到的那一輪：筆數、batch、桌面通知都與沒有它時相同", async () => {
    const set = await mount({ homeTasks: [ev(1)] });
    const before = { count: view.pendingCount, by: view.pendingByHandling, batch: view.batch };
    await set({ homeTasks: [ev(1), broken(2)] });
    expect(view.toast).not.toBeNull();
    expect(view.pendingCount).toBe(before.count);
    expect(view.pendingByHandling).toEqual(before.by);
    expect(view.batch).toBe(before.batch);
    expect(sent).toHaveLength(0);
  });

  it("關卡新到時 toast.gates 與 batch 一致", async () => {
    const set = await mount({ homeTasks: [mk(1, null)] });
    await set({ homeTasks: [mk(1, null), ev(2)] });
    expect(view.toast).toEqual({ gates: view.batch, problems: [] });
  });
});

describe("自己讀 /api/notify-watch", () => {
  it("分頁看不見也照常讀、判出新關卡、送桌面通知", async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    try {
      await mount({ onHome: false, homeTasks: [mk(1, null)] });
      answers.push(ok([mk(1, null)]));
      await advance(POLL_INTERVAL_MS);
      answers.push(ok([mk(1, null), mk(2, "fac-evidence")]));
      await advance(POLL_INTERVAL_MS);
      expect(calls).toEqual(["/api/notify-watch", "/api/notify-watch"]);
      expect(view.batch.map((g) => g.key)).toEqual(["2:驗證關卡"]);
      expect(sent).toHaveLength(1);
    } finally {
      delete (document as unknown as { visibilityState?: unknown }).visibilityState;
    }
  });

  it("每個間隔讀一次，只打 /api/notify-watch、GET，同時只有一個請求", async () => {
    await mount({ onHome: false, homeTasks: [mk(1, null)] });
    expect(calls).toHaveLength(0);
    answers.push(ok([mk(1, null)]));
    await advance(POLL_INTERVAL_MS);
    expect(calls).toEqual(["/api/notify-watch"]);
    let release: (r: Response) => void = () => {};
    answers.push(() => new Promise<Response>((r) => (release = r)));
    await advance(POLL_INTERVAL_MS);
    await advance(90_000);
    expect(calls).toHaveLength(2);
    release(new Response("x", { status: 502 }));
  });

  it("reads：每讀成功一次加一，失敗不加（手機版的版本靠它重讀）", async () => {
    await mount({ onHome: false, homeTasks: [mk(1, null)] });
    expect(view.reads).toBe(0);
    answers.push(ok([mk(1, null)]));
    await advance(POLL_INTERVAL_MS);
    expect(view.reads).toBe(1);
    answers.push(bad());
    await advance(POLL_INTERVAL_MS);
    expect(view.reads).toBe(1);
    answers.push(ok([mk(1, null)]));
    await advance(POLL_INTERVAL_MS);
    expect(view.reads).toBe(2);
  });

  it("第二次讀到新的：通知並設 batch；第一次的清單是基準", async () => {
    await mount({ onHome: false, homeTasks: [mk(1, null)] });
    answers.push(ok([mk(1, null)]));
    await advance(POLL_INTERVAL_MS);
    expect(sent).toHaveLength(0);
    answers.push(ok([mk(1, null), mk(2, "fac-evidence")]));
    await advance(POLL_INTERVAL_MS);
    expect(view.pendingCount).toBe(1);
    expect(view.batch.map((g) => g.key)).toEqual(["2:驗證關卡"]);
    expect(sent).toHaveLength(1);
  });

  it("讀取失敗：不通知，已有的 batch 不清掉，之後再試", async () => {
    await mount({ onHome: false, homeTasks: [mk(1, null)] });
    answers.push(ok([mk(1, "fac-evidence")]));
    await advance(POLL_INTERVAL_MS);
    expect(view.batch).toHaveLength(1);
    const b = view.batch;
    answers.push(bad());
    await advance(POLL_INTERVAL_MS);
    expect(view.batch).toBe(b);
    expect(sent).toHaveLength(1);
    answers.push(ok([mk(1, "fac-evidence")]));
    await advance(POLL_INTERVAL_MS);
    expect(calls).toHaveLength(3);
  });

  it("卸載就中止請求並停止排程", async () => {
    await mount({ onHome: false, homeTasks: [mk(1, null)] });
    let signal: AbortSignal | undefined;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      calls.push(url);
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    await advance(POLL_INTERVAL_MS);
    expect(signal?.aborted).toBe(false);
    act(() => root?.unmount());
    root = null;
    expect(signal?.aborted).toBe(true);
    await advance(120_000);
    expect(calls).toHaveLength(1);
  });

  it("seed 模式帶 step 與 seed-script，間隔讀 seed-poll-ms", async () => {
    await mount({
      info: seedInfo,
      onHome: false,
      homeTasks: [],
      search: "?seed-poll-ms=2000&seed-poll-script=change:change",
    });
    answers.push(ok([]));
    await advance(2000);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatch(/^\/api\/notify-watch\?step=1&/);
    expect(calls[0]).toContain("seed-script=change%3Achange");
  });

  it("還沒 ready（info 是 null）不讀", async () => {
    await mount({ info: null, onHome: false, homeTasks: null });
    await advance(60_000);
    expect(calls).toHaveLength(0);
  });
});
