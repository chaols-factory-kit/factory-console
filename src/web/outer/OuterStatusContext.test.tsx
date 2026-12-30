// @vitest-environment jsdom
// 前端讀到外迴圈的狀況。specs/outer-loop-entry 子任務 2.1。
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console } from "../../shared/model.ts";
import type { OuterStatus } from "../../shared/outer-loop.ts";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { useGateWatch } from "../notify/useGateWatch.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { OuterStatusContext, useOuterStatus, type OuterStatusStore } from "./OuterStatusContext.tsx";
import { useOuterSend } from "./useOuterSend.ts";
import { useOuterStart, type OuterStart } from "./useOuterStart.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

const info: Console = { repo: "o/r", has_credential: true, source: "github", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const status = (text: string): OuterStatus => ({ ok: true, ran: true, badge: { tone: "station", mark: null, text } });
const json = (body: unknown, code = 200): Response => new Response(JSON.stringify(body), { status: code });
const only = (s: OuterStatus) => () => json({ now: info.now, outer: s });
const watched = (s?: OuterStatus) => () => json({ now: info.now, tasks: [], ...(s === undefined ? {} : { outer: s }) });

let calls: string[] = [];
let answers: (() => Response | Promise<Response>)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  answers = [];
  window.history.replaceState(null, "", "/#/");
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(String(url));
    return (answers.shift() ?? (() => json({}, 502)))();
  });
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

let store: OuterStatusStore;

function Probe({ console: c }: { console: Console | null }): ReactNode {
  store = useOuterStatus(c);
  useGateWatch({ info: c, homeTasks: null, takeOuter: store.take });
  return null;
}

async function mount(c: Console | null = info): Promise<(next: Console | null) => Promise<void>> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (next: Console | null): Promise<void> => {
    await act(async () => {
      root.render(<Probe console={next} />);
    });
  };
  await render(c);
  return render;
}

const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe("useOuterStatus", () => {
  it("還沒讀到是 null；info 到手才讀一次 ?only=outer", async () => {
    answers = [only(status("甲"))];
    const set = await mount(null);
    expect(store.status).toBeNull();
    expect(calls).toEqual([]);
    await set(info);
    expect(calls).toEqual(["/api/notify-watch?only=outer"]);
    expect(store.status).toEqual(status("甲"));
  });

  it("之後跟著通知那一支每 10 秒套用", async () => {
    answers = [only(status("甲")), watched(status("乙")), watched(status("丙"))];
    await mount();
    await advance(POLL_INTERVAL_MS);
    expect(store.status).toEqual(status("乙"));
    await advance(POLL_INTERVAL_MS);
    expect(store.status).toEqual(status("丙"));
    expect(calls).toEqual(["/api/notify-watch?only=outer", "/api/notify-watch", "/api/notify-watch"]);
  });

  const failures: [string, () => Response | Promise<Response>][] = [
    ["HTTP 錯誤", () => json({}, 502)],
    ["連不上", () => Promise.reject(new Error("offline"))],
    ["讀不懂：不是 JSON", () => new Response("<html>")],
    ["讀不懂：少了任務清單", () => json({ now: info.now })],
    ["讀不懂：outer 的形狀不對", () => json({ now: info.now, tasks: [], outer: { ok: true, badge: { tone: "pink" } } })],
  ];
  for (const [name, fail] of failures) {
    it(`${name}：變成讀不到，下一次讀到就恢復`, async () => {
      answers = [only(status("甲")), fail, watched(status("乙"))];
      await mount();
      await advance(POLL_INTERVAL_MS);
      expect(store.status).toEqual({ ok: false });
      await advance(POLL_INTERVAL_MS);
      expect(store.status).toEqual(status("乙"));
    });
  }

  it("開頁那一次讀不到也是讀不到", async () => {
    answers = [() => json({}, 500)];
    await mount();
    expect(store.status).toEqual({ ok: false });
  });

  it("回應沒有 outer 欄位：不動", async () => {
    answers = [only(status("甲")), watched()];
    await mount();
    await advance(POLL_INTERVAL_MS);
    expect(store.status).toEqual(status("甲"));
  });

  it("比較早開始的讀取晚回來，不蓋新的", async () => {
    let release: (r: Response) => void = () => {};
    answers = [() => new Promise<Response>((r) => (release = r)), watched(status("新"))];
    await mount();
    await advance(POLL_INTERVAL_MS);
    expect(store.status).toEqual(status("新"));
    await act(async () => release(json({ now: info.now, outer: status("舊") })));
    expect(store.status).toEqual(status("新"));
  });

  it("refresh 馬上讀一次 ?only=outer", async () => {
    answers = [only(status("甲")), only(status("乙"))];
    await mount();
    await act(async () => store.refresh());
    expect(calls).toEqual(["/api/notify-watch?only=outer", "/api/notify-watch?only=outer"]);
    expect(store.status).toEqual(status("乙"));
  });
});

describe("送出成功後叫 refresh", () => {
  let start: OuterStart;
  let post: ReturnType<typeof useOuterSend>["post"];

  function Buttons(): ReactNode {
    start = useOuterStart(true, "#/outer-loop");
    post = useOuterSend(5, "k").post;
    return null;
  }

  async function mountButtons(send: () => Response): Promise<ReturnType<typeof vi.fn>> {
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return send();
      if (url === "/api/outer-loop") return json({ ok: true, view: { last_started: null, can_start: true } });
      return json({}, 404);
    });
    const refresh = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <WithFeed>
            <OuterStatusContext.Provider value={{ status: null, take: () => () => {}, refresh }}>
              <Buttons />
            </OuterStatusContext.Provider>
          </WithFeed>
        </Providers>,
      );
    });
    return refresh;
  }

  it("啟動成功叫一次", async () => {
    const refresh = await mountButtons(() => json({ ok: true }));
    await act(async () => start.start());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("啟動失敗不叫", async () => {
    const refresh = await mountButtons(() => json({ ok: false, error: "不行" }));
    await act(async () => start.start());
    expect(refresh).not.toHaveBeenCalled();
  });

  it("決定送出成功叫一次", async () => {
    const refresh = await mountButtons(() => json({ ok: true }));
    await act(async () => post("/api/outer-loop/decide", {}, "核准", () => {}));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("決定送出失敗不叫", async () => {
    const refresh = await mountButtons(() => json({ ok: false, error: "不行" }));
    await act(async () => post("/api/outer-loop/decide", {}, "核准", () => {}));
    expect(refresh).not.toHaveBeenCalled();
  });
});
