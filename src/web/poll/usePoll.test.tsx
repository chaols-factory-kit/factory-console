// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, PollResponse, Task } from "../../shared/model.ts";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { seedDecisionQuery, usePoll, type PollView } from "./usePoll.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const seedInfo: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const ghInfo: Console = { ...seedInfo, source: "github" };
const task = (n: number): Task => ({ number: n, title: `t${n}`, state: "open" }) as Task;
const T0: Task[] = [task(1)];
const T1: Task[] = [task(2)];

let root: Root | null = null;
let host: HTMLElement | null = null;
let view: PollView;
let calls: { url: string; init?: RequestInit }[] = [];
let answers: (() => Promise<Response>)[] = [];
let abortedSignals: AbortSignal[] = [];

const okBody = (now: string, tasks: Task[] = T1): PollResponse => ({ now, tasks, gaps: [] });
const ok = (b: unknown): (() => Promise<Response>) => async () => new Response(JSON.stringify(b));
const bad = (status = 502, text = "讀取失敗：x"): (() => Promise<Response>) => async () => new Response(text, { status });

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  answers = [];
  abortedSignals = [];
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (init?.signal) abortedSignals.push(init.signal);
    const next = answers.shift() ?? bad();
    return next();
  });
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Probe(p: { active: boolean; info: Console | null; search: string; readAtOnce: boolean; waitFirst?: boolean }): ReactNode {
  view = usePoll({ active: p.active, info: p.info, search: p.search, readAtOnce: p.readAtOnce, waitFirst: p.waitFirst ?? false });
  return null;
}

async function mount(
  p: { active?: boolean; info?: Console | null; search?: string; readAtOnce?: boolean } = {},
): Promise<(next: Partial<{ active: boolean; readAtOnce: boolean; waitFirst: boolean }>) => Promise<void>> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const cur = {
    active: p.active ?? true,
    info: p.info === undefined ? seedInfo : p.info,
    search: p.search ?? "",
    readAtOnce: p.readAtOnce ?? false,
  };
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

describe("重讀狀態機", () => {
  it("剛打開不發；一個間隔後打一次 /api/poll", async () => {
    await mount({ info: ghInfo });
    expect(calls).toHaveLength(0);
    await advance(POLL_INTERVAL_MS - 1);
    expect(calls).toHaveLength(0);
    answers.push(ok(okBody("2026-01-01T00:00:30Z")));
    await advance(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("/api/poll?open=");
  });

  it("沒有任何請求用 POST", async () => {
    await mount({ info: ghInfo });
    for (let i = 0; i < 3; i++) {
      answers.push(ok(okBody("2026-01-01T00:00:30Z")));
      await advance(POLL_INTERVAL_MS);
    }
    expect(calls.length).toBeGreaterThanOrEqual(3);
    for (const c of calls) expect((c.init?.method ?? "GET").toUpperCase()).toBe("GET");
  });

  it("請求還沒回來，不發第二個；回來之後才排下一次", async () => {
    await mount({ info: ghInfo });
    let release: (r: Response) => void = () => {};
    answers.push(() => new Promise<Response>((r) => (release = r)));
    await advance(POLL_INTERVAL_MS);
    expect(calls).toHaveLength(1);
    expect(view.status).toBe("reading");
    await advance(90_000);
    expect(calls).toHaveLength(1);
    answers.push(ok(okBody("2026-01-01T00:02:00Z")));
    await act(async () => {
      release(new Response(JSON.stringify(okBody("2026-01-01T00:02:00Z"))));
    });
    await advance(POLL_INTERVAL_MS - 1_000);
    expect(calls).toHaveLength(1);
    await advance(1_000);
    expect(calls).toHaveLength(2);
  });

  it("成功：整份換 tasks、清 stale、lastOk 是回應的 now", async () => {
    await mount({ info: ghInfo });
    expect(view.tasks).toBeNull();
    answers.push(ok(okBody("2026-01-01T00:00:30Z", T1)));
    await advance(POLL_INTERVAL_MS);
    expect(view.tasks).toEqual(T1);
    expect(view.status).toBe("fresh");
    expect(view.stale).toBeNull();
    expect(view.lastOk).toBe("2026-01-01T00:00:30Z");
  });

  it("成功帶回的 gaps 換掉舊的", async () => {
    await mount({ info: ghInfo });
    answers.push(ok({ now: "2026-01-01T00:00:30Z", tasks: T1, gaps: [{ key: "specs", reason: "壞了" }] }));
    await advance(POLL_INTERVAL_MS);
    expect(view.gaps).toEqual([{ key: "specs", reason: "壞了" }]);
    answers.push(ok(okBody("2026-01-01T00:01:00Z")));
    await advance(POLL_INTERVAL_MS);
    expect(view.gaps).toEqual([]);
  });

  it("帶合法 rate：PollView.rate 有值；沒有時是 null", async () => {
    await mount({ info: ghInfo });
    expect(view.rate).toBeNull();
    const rate = { remaining: 42, reset: "2026-01-01T01:00:00.000Z" };
    answers.push(ok({ ...okBody("2026-01-01T00:00:30Z"), rate }));
    await advance(POLL_INTERVAL_MS);
    expect(view.rate).toEqual(rate);
    answers.push(ok(okBody("2026-01-01T00:01:00Z")));
    await advance(POLL_INTERVAL_MS);
    expect(view.rate).toBeNull();
  });

  it.each([
    { remaining: "x", reset: "2026-01-01T01:00:00.000Z" },
    { remaining: null, reset: "2026-01-01T01:00:00.000Z" },
    { remaining: 5, reset: "不是時間" },
    { remaining: 5 },
    "壞",
  ])("rate 壞值 %j：資料照收、rate 為 null", async (rate) => {
    await mount({ info: ghInfo });
    answers.push(ok({ ...okBody("2026-01-01T00:00:30Z", T1), rate }));
    await advance(POLL_INTERVAL_MS);
    expect(view.tasks).toEqual(T1);
    expect(view.stale).toBeNull();
    expect(view.rate).toBeNull();
  });

  it("502 帶 X-GitHub-Reset：rate.reset 等於標頭值，stale 照舊標記", async () => {
    await mount({ info: ghInfo });
    answers.push(async () => new Response("讀取失敗：限速", { status: 502, headers: { "X-GitHub-Reset": "2026-01-01T01:00:00.000Z" } }));
    await advance(POLL_INTERVAL_MS);
    expect(view.rate).toEqual({ remaining: 0, reset: "2026-01-01T01:00:00.000Z" });
    expect(view.stale?.reason).toBe("讀取失敗：限速");
  });

  it("502 沒有標頭：rate 不動", async () => {
    await mount({ info: ghInfo });
    const rate = { remaining: 42, reset: "2026-01-01T01:00:00.000Z" };
    answers.push(ok({ ...okBody("2026-01-01T00:00:30Z"), rate }));
    await advance(POLL_INTERVAL_MS);
    answers.push(bad());
    await advance(POLL_INTERVAL_MS);
    expect(view.rate).toEqual(rate);
    expect(view.stale).not.toBeNull();
  });

  it("失敗：tasks 不動、stale 記原因與最後一次成功的時間；之後成功就清掉；持續失敗每個間隔再試", async () => {
    await mount({ info: ghInfo });
    answers.push(ok(okBody("2026-01-01T00:00:30Z", T1)));
    await advance(POLL_INTERVAL_MS);
    const before = view.tasks;
    answers.push(bad(502, "讀取失敗：額度用完"));
    await advance(POLL_INTERVAL_MS);
    expect(view.tasks).toBe(before);
    expect(view.status).toBe("stale");
    expect(view.stale).toEqual({ at: "2026-01-01T00:00:30Z", reason: "讀取失敗：額度用完" });
    answers.push(bad());
    await advance(POLL_INTERVAL_MS);
    expect(calls).toHaveLength(3);
    answers.push(bad());
    await advance(POLL_INTERVAL_MS);
    expect(calls).toHaveLength(4);
    expect(view.stale?.at).toBe("2026-01-01T00:00:30Z");
    answers.push(ok(okBody("2026-01-01T00:02:30Z", T0)));
    await advance(POLL_INTERVAL_MS);
    expect(view.stale).toBeNull();
    // 合併：開著的沒提到的留著（#2），新的加進來（#1）。
    expect(view.tasks).toEqual([...T1, ...T0]);
  });

  it("第一次就失敗：stale 的時間是打開時的 now", async () => {
    await mount({ info: ghInfo });
    answers.push(bad());
    await advance(POLL_INTERVAL_MS);
    expect(view.stale?.at).toBe(ghInfo.now);
  });

  it("回應壞掉（不是 JSON、缺欄位）當失敗", async () => {
    await mount({ info: ghInfo });
    answers.push(async () => new Response("<html>"));
    await advance(POLL_INTERVAL_MS);
    expect(view.status).toBe("stale");
    answers.push(ok({ now: "2026-01-01T00:01:00Z" }));
    await advance(POLL_INTERVAL_MS);
    expect(view.status).toBe("stale");
    expect(view.tasks).toBeNull();
    answers.push(ok({ now: "2026-01-01T00:01:00Z", tasks: [], gaps: [{ key: "x", reason: "y" }] }));
    await advance(POLL_INTERVAL_MS);
    expect(view.status).toBe("stale");
  });

  it("網路斷掉也當失敗，原因是錯誤訊息", async () => {
    await mount({ info: ghInfo });
    answers.push(async () => {
      throw new Error("斷線了");
    });
    await advance(POLL_INTERVAL_MS);
    expect(view.stale?.reason).toContain("斷線了");
  });

  it("離開首頁：中止在路上的請求、取消排程；回首頁立刻發一次", async () => {
    const set = await mount({ info: ghInfo });
    answers.push(() => new Promise<Response>(() => {}));
    await advance(POLL_INTERVAL_MS);
    expect(calls).toHaveLength(1);
    await set({ active: false });
    expect(abortedSignals[0]!.aborted).toBe(true);
    expect(view.status).toBe("off");
    await advance(120_000);
    expect(calls).toHaveLength(1);
    answers.push(ok(okBody("2026-01-01T00:03:00Z")));
    await set({ active: true });
    await advance(0);
    expect(calls).toHaveLength(2);
  });

  it("沒有 info（還沒 ready）不發", async () => {
    await mount({ info: null });
    await advance(120_000);
    expect(calls).toHaveLength(0);
  });
});

describe("waitFirst", () => {
  it("停掉再開始時 waitFirst 為真：不馬上讀，等一個間隔", async () => {
    const set = await mount({ info: ghInfo });
    await set({ active: false });
    await set({ active: true, waitFirst: true });
    expect(calls).toHaveLength(0);
    await advance(POLL_INTERVAL_MS);
    expect(calls).toHaveLength(1);
  });
});

describe("readAtOnce 與 polled", () => {
  it("readAtOnce 為真：第一次請求不等間隔；為假：要等", async () => {
    answers.push(ok(okBody("2026-01-01T00:00:01Z")));
    await mount({ info: ghInfo, readAtOnce: true });
    await advance(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("/api/poll?open=");
    document.body.innerHTML = "";
    act(() => root?.unmount());
    calls = [];
    await mount({ info: ghInfo, readAtOnce: false });
    await advance(0);
    expect(calls).toHaveLength(0);
  });

  it("polled：第一次成功前為假，成功後為真", async () => {
    await mount({ info: ghInfo });
    expect(view.polled).toBe(false);
    answers.push(ok(okBody("2026-01-01T00:00:30Z")));
    await advance(POLL_INTERVAL_MS);
    expect(view.polled).toBe(true);
  });

  it("第一次就失敗：polled 仍為假，stale 有值", async () => {
    answers.push(bad());
    await mount({ info: ghInfo, readAtOnce: true });
    await advance(0);
    expect(view.polled).toBe(false);
    expect(view.stale).not.toBeNull();
  });

  it("中途改 readAtOnce：不取消在路上的請求，也不重排排程", async () => {
    const set = await mount({ info: ghInfo, readAtOnce: true });
    answers.push(() => new Promise<Response>(() => {}));
    await set({ readAtOnce: true });
    await advance(0);
    const before = calls.length;
    await set({ readAtOnce: false });
    expect(abortedSignals.every((s) => !s.aborted)).toBe(true);
    await advance(0);
    expect(calls).toHaveLength(before);
  });

  it("中途改 readAtOnce：已排的下一次不被取消重來", async () => {
    const set = await mount({ info: ghInfo, readAtOnce: false });
    await advance(POLL_INTERVAL_MS / 2);
    await set({ readAtOnce: true });
    answers.push(ok(okBody("2026-01-01T00:00:30Z")));
    await advance(POLL_INTERVAL_MS / 2);
    expect(calls).toHaveLength(1);
  });

  it("info 是 null 時，readAtOnce 為真也不讀", async () => {
    await mount({ info: null, readAtOnce: true });
    await advance(120_000);
    expect(calls).toHaveLength(0);
  });
});

describe("預覽模擬參數", () => {
  it("GitHub 模式的網址不含 step 與 seed-script，間隔也不看 seed-poll-ms", async () => {
    await mount({ info: ghInfo, search: "?seed-poll-ms=2000&seed-poll-script=ok,fail,ok" });
    await advance(2_000);
    expect(calls).toHaveLength(0);
    await advance(POLL_INTERVAL_MS - 2_000);
    expect(calls[0]!.url).toBe("/api/poll?open=");
    expect(calls[0]!.url).not.toContain("step");
    expect(calls[0]!.url).not.toContain("seed-script");
  });

  it("seed 模式 ?seed-poll-ms=2000：每 2 秒打一次，帶 step 與 seed-script", async () => {
    await mount({ search: "?seed-poll-ms=2000&seed-poll-script=ok,fail,ok" });
    for (let i = 1; i <= 3; i++) {
      answers.push(ok(okBody("2026-01-01T00:00:30Z")));
      await advance(2_000);
      expect(calls).toHaveLength(i);
      const u = new URL(calls[i - 1]!.url, "http://x");
      expect(u.pathname).toBe("/api/poll");
      expect(u.searchParams.get("step")).toBe(String(i));
      expect(u.searchParams.get("seed-script")).toBe("ok,fail,ok");
    }
  });

  it("?seed-poll-ms=100 超出範圍：用預設間隔", async () => {
    await mount({ search: "?seed-poll-ms=100" });
    await advance(POLL_INTERVAL_MS - 1_000);
    expect(calls).toHaveLength(0);
    await advance(1_000);
    expect(calls).toHaveLength(1);
  });

  it("seed 模式 ?seed-fail=specs,traces,queue：網址帶這三個，其餘丟掉", async () => {
    await mount({ search: "?seed-poll-ms=2000&seed-fail=specs,traces,queue,junk" });
    await advance(2_000);
    expect(new URL(calls[0]!.url, "http://x").searchParams.get("seed-fail")).toBe("specs,traces,queue");
  });

  it("seed 模式 ?seed-fail=queue：重讀也帶它，不然第一次重讀就把「讀不到」蓋掉", async () => {
    await mount({ search: "?seed-poll-ms=2000&seed-fail=queue" });
    await advance(2_000);
    expect(new URL(calls[0]!.url, "http://x").searchParams.get("seed-fail")).toBe("queue");
  });

  it("GitHub 模式 ?seed-fail=specs：網址沒有 seed-fail", async () => {
    await mount({ info: ghInfo, search: "?seed-fail=specs" });
    await advance(POLL_INTERVAL_MS);
    expect(calls[0]!.url).not.toContain("seed-fail");
  });

  it("seed 模式沒帶 seed-poll-script：網址沒有 seed-script", async () => {
    await mount({ search: "?seed-poll-ms=2000" });
    await advance(2_000);
    expect(calls[0]!.url).not.toContain("seed-script");
  });
});

describe("seed-decision 帶給重讀", () => {
  it("只放行 last、only-wont-do", () => {
    expect(seedDecisionQuery("?seed-decision=last")).toBe("&seed-decision=last");
    expect(seedDecisionQuery("?a=1&seed-decision=only-wont-do")).toBe("&seed-decision=only-wont-do");
    for (const s of ["", "?seed-decision=all", "?seed-decision="]) expect(seedDecisionQuery(s)).toBe("");
  });
});

describe("seedQuery", () => {
  it("seed 模式：還沒成功過是空字串，第 2 次成功後含 step=2 與 seed-script", async () => {
    await mount({ search: "?seed-poll-ms=2000&seed-poll-script=ok,ok" });
    expect(view.seedQuery).toBe("");
    answers.push(ok(okBody("2026-01-01T00:00:30Z")), ok(okBody("2026-01-01T00:01:00Z")));
    await advance(2_000);
    expect(view.seedQuery).toBe("step=1&seed-script=ok%2Cok");
    await advance(2_000);
    expect(view.seedQuery).toContain("step=2");
    expect(view.seedQuery).toContain("seed-script=");
  });

  it("失敗那一次不換：仍是上一次成功的", async () => {
    await mount({ search: "?seed-poll-ms=2000" });
    answers.push(ok(okBody("2026-01-01T00:00:30Z")), bad());
    await advance(2_000);
    await advance(2_000);
    expect(view.stale).not.toBeNull();
    expect(view.seedQuery).toBe("step=1");
  });

  it("GitHub 模式永遠是空字串", async () => {
    await mount({ info: ghInfo, search: "?seed-poll-ms=2000&seed-poll-script=ok" });
    answers.push(ok(okBody("2026-01-01T00:00:30Z")));
    await advance(30_000);
    expect(view.polled).toBe(true);
    expect(view.seedQuery).toBe("");
  });
});

describe("背景分頁暫停", () => {
  const setVisibility = (state: string | undefined): void => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  };
  const flip = async (state: string): Promise<void> => {
    setVisibility(state);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  };
  afterEach(() => {
    delete (document as unknown as { visibilityState?: unknown }).visibilityState;
  });

  it("看不見時 60 秒 /api/poll 為 0 次；切回來馬上 1 次", async () => {
    setVisibility("hidden");
    await mount({ info: ghInfo });
    await advance(60_000);
    expect(calls).toHaveLength(0);
    answers.push(ok(okBody("2026-01-01T00:01:00Z")));
    await flip("visible");
    expect(calls).toHaveLength(1);
  });

  it("讀過一次之後看不見：多個間隔不再發 /api/poll；變看得見立刻多一次，之後照間隔", async () => {
    await mount({ info: ghInfo });
    answers.push(ok(okBody("2026-01-01T00:00:30Z")));
    await advance(POLL_INTERVAL_MS);
    expect(calls).toHaveLength(1);
    await flip("hidden");
    await advance(POLL_INTERVAL_MS * 6);
    expect(calls).toHaveLength(1);
    answers.push(ok(okBody("2026-01-01T00:03:30Z")));
    await flip("visible");
    expect(calls).toHaveLength(2);
    answers.push(ok(okBody("2026-01-01T00:04:00Z")));
    await advance(POLL_INTERVAL_MS);
    expect(calls).toHaveLength(3);
  });

  it("看得見時開著，切走之後排好的計時器被清掉", async () => {
    await mount({ info: ghInfo });
    await advance(POLL_INTERVAL_MS / 2);
    await flip("hidden");
    await advance(60_000);
    expect(calls).toHaveLength(0);
  });

  it("切走時進行中的請求讀完且未被中止，之後不排下一次", async () => {
    await mount({ info: ghInfo });
    let release: (r: Response) => void = () => {};
    answers.push(() => new Promise<Response>((r) => (release = r)));
    await advance(POLL_INTERVAL_MS);
    expect(calls).toHaveLength(1);
    await flip("hidden");
    expect(abortedSignals[0]!.aborted).toBe(false);
    await act(async () => {
      release(new Response(JSON.stringify(okBody("2026-01-01T00:00:30Z"))));
    });
    expect(view.tasks).toEqual(T1);
    expect(abortedSignals[0]!.aborted).toBe(false);
    await advance(120_000);
    expect(calls).toHaveLength(1);
  });

  it("切回時已有請求在進行，不重發", async () => {
    await mount({ info: ghInfo });
    let release: (r: Response) => void = () => {};
    answers.push(() => new Promise<Response>((r) => (release = r)));
    await advance(POLL_INTERVAL_MS);
    await flip("hidden");
    await flip("visible");
    expect(calls).toHaveLength(1);
    answers.push(ok(okBody("2026-01-01T00:01:00Z")));
    await act(async () => {
      release(new Response(JSON.stringify(okBody("2026-01-01T00:00:30Z"))));
    });
    await advance(POLL_INTERVAL_MS - 1_000);
    expect(calls).toHaveLength(1);
    await advance(1_000);
    expect(calls).toHaveLength(2);
  });

  it("切回並讀成功後恢復每個間隔一次", async () => {
    setVisibility("hidden");
    await mount({ info: ghInfo });
    answers.push(ok(okBody("2026-01-01T00:01:00Z")));
    await flip("visible");
    expect(calls).toHaveLength(1);
    answers.push(ok(okBody("2026-01-01T00:01:30Z")));
    await advance(POLL_INTERVAL_MS - 1);
    expect(calls).toHaveLength(1);
    await advance(1);
    expect(calls).toHaveLength(2);
  });

  it("沒有 visibilityState 照舊間隔", async () => {
    setVisibility(undefined);
    await mount({ info: ghInfo });
    await advance(POLL_INTERVAL_MS - 1);
    expect(calls).toHaveLength(0);
    answers.push(ok(okBody("2026-01-01T00:00:30Z")));
    await advance(1);
    expect(calls).toHaveLength(1);
  });

  it("看不見期間 stale 為 null、lastOk 不變", async () => {
    await mount({ info: ghInfo });
    const before = view.lastOk;
    await flip("hidden");
    await advance(120_000);
    expect(view.stale).toBeNull();
    expect(view.lastOk).toBe(before);
  });
});

describe("closedSince：讀到哪", () => {
  const goneClosed = (number: number, closed_at: string) => ({ number, result: "closed", task: { number, title: `t${number}`, state: "closed", closed_at } });
  const body = (gone: unknown[] = [], gaps: unknown[] = []) => ok({ now: "2026-01-01T00:00:30Z", tasks: [], gone, gaps });
  const since = (i: number): string | null => new URL(calls[i]!.url, "http://x").searchParams.get("closed_since");
  let show: (p: { closedSince: boolean; readAtOnce?: boolean }) => Promise<void>;

  function ClosedProbe(p: { closedSince: boolean; readAtOnce?: boolean }): ReactNode {
    view = usePoll({ active: true, info: ghInfo, search: "", tasks: [], closedSince: p.closedSince, readAtOnce: p.readAtOnce });
    return null;
  }
  async function start(closedSince: boolean, readAtOnce = false): Promise<void> {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    show = async (p) => {
      await act(async () => {
        root!.render(<ClosedProbe {...p} />);
      });
    };
    await show({ closedSince, readAtOnce });
  }

  it("起始是打開時的 now；往後推到收到的最晚 closed_at，不往回退", async () => {
    await start(true);
    answers.push(body([goneClosed(1, "2025-12-31T23:58:00Z")]));
    await advance(POLL_INTERVAL_MS);
    expect(since(0)).toBe(ghInfo.now);
    answers.push(body([goneClosed(2, "2026-01-01T00:00:20Z"), goneClosed(3, "2026-01-01T00:00:10Z")]));
    await advance(POLL_INTERVAL_MS);
    expect(since(1)).toBe(ghInfo.now);
    answers.push(body());
    await advance(POLL_INTERVAL_MS);
    expect(since(2)).toBe("2026-01-01T00:00:20Z");
  });

  // 預覽的初始資料有關閉時間在「現在」之後的任務。照它推的話，之後關掉的都要不到。
  it("closed_at 比回應的 now 晚：起點只推到 now", async () => {
    await start(true);
    answers.push(body([goneClosed(1, "2026-01-05T00:00:00Z")]));
    await advance(POLL_INTERVAL_MS);
    answers.push(body());
    await advance(POLL_INTERVAL_MS);
    expect(since(1)).toBe("2026-01-01T00:00:30Z");
  });

  it("有 gone 缺口時起點不動，下一次再要", async () => {
    await start(true);
    answers.push(body([goneClosed(2, "2026-01-01T00:00:20Z")], [{ key: "gone", reason: "x" }]));
    await advance(POLL_INTERVAL_MS);
    answers.push(bad());
    await advance(POLL_INTERVAL_MS);
    answers.push(body());
    await advance(POLL_INTERVAL_MS);
    expect([since(0), since(1), since(2)]).toEqual([ghInfo.now, ghInfo.now, ghInfo.now]);
  });

  it("不在已完成頁不帶；那期間收到的 closed_at 不推起點", async () => {
    await start(false);
    answers.push(body([goneClosed(2, "2026-01-01T00:00:20Z")]));
    await advance(POLL_INTERVAL_MS);
    expect(since(0)).toBeNull();
    await show({ closedSince: true });
    answers.push(body());
    await advance(POLL_INTERVAL_MS);
    expect(since(1)).toBe(ghInfo.now);
  });

  it("重讀中途進來、要馬上讀：那一次回來就接著讀，不等一個間隔", async () => {
    await start(false);
    let release: (r: Response) => void = () => {};
    answers.push(() => new Promise<Response>((r) => (release = r)));
    await advance(POLL_INTERVAL_MS);
    await show({ closedSince: true, readAtOnce: true });
    expect(calls).toHaveLength(1);
    answers.push(body());
    await act(async () => {
      release(new Response(JSON.stringify(okBody("2026-01-01T00:00:30Z", []))));
    });
    await advance(0);
    expect(calls).toHaveLength(2);
    expect(since(1)).toBe(ghInfo.now);
  });

  it("閒著的時候進來、要馬上讀：馬上讀；不要求的就等下一次", async () => {
    await start(false);
    await show({ closedSince: true });
    expect(calls).toHaveLength(0);
    await show({ closedSince: false });
    answers.push(body());
    await show({ closedSince: true, readAtOnce: true });
    expect(calls).toHaveLength(1);
    expect(since(0)).toBe(ghInfo.now);
  });
});

describe("open 與合併", () => {
  const closedTask = (n: number): Task => ({ number: n, title: `t${n}`, state: "closed" }) as Task;
  function LoadedProbe(p: { initial: Task[] }): ReactNode {
    view = usePoll({ active: true, info: ghInfo, search: "", tasks: p.initial });
    return null;
  }
  async function mountLoaded(initial: Task[]): Promise<void> {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<LoadedProbe initial={initial} />);
    });
  }

  it("請求網址帶 open= 與手上開著的編號", async () => {
    await mountLoaded([task(1), closedTask(2), task(3)]);
    answers.push(ok(okBody("2026-01-01T00:00:30Z", [task(1), task(3)])));
    await advance(POLL_INTERVAL_MS);
    expect(calls[0]!.url).toBe("/api/poll?open=1,3");
  });

  it("一筆關掉：已完成加一，其他任務沒有消失；下一輪 open 不再帶它", async () => {
    await mountLoaded([task(1), closedTask(2), task(3)]);
    answers.push(
      ok({ now: "2026-01-01T00:00:30Z", tasks: [task(3)], gone: [{ number: 1, result: "closed", task: closedTask(1) }], gaps: [] }),
    );
    await advance(POLL_INTERVAL_MS);
    expect(view.tasks!.filter((t) => t.state === "closed").map((t) => t.number).sort()).toEqual([1, 2]);
    expect(view.tasks!.map((t) => t.number).sort()).toEqual([1, 2, 3]);
    answers.push(ok(okBody("2026-01-01T00:01:00Z", [task(3)])));
    await advance(POLL_INTERVAL_MS);
    expect(calls[1]!.url).toBe("/api/poll?open=3");
  });

  it("gaps 的 gone 收得下；刪掉的從清單拿掉", async () => {
    await mountLoaded([task(1), task(3)]);
    answers.push(
      ok({ now: "2026-01-01T00:00:30Z", tasks: [task(3)], gone: [{ number: 1, result: "deleted" }], gaps: [{ key: "gone", reason: "x" }] }),
    );
    await advance(POLL_INTERVAL_MS);
    expect(view.stale).toBeNull();
    expect(view.gaps).toEqual([{ key: "gone", reason: "x" }]);
    expect(view.tasks!.map((t) => t.number)).toEqual([3]);
  });
});
