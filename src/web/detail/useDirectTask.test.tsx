// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import type { Route } from "../route.ts";
import { neighborTasks, toRelations, useDirectTask, type DirectTask } from "./useDirectTask.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const task = (n: number): Task => ({ number: n, title: `t${n}`, state: "open" }) as unknown as Task;
const taskRoute = (n: number | null): Route => ({ page: "task", number: n, raw: String(n), station: null });
const home: Route = { page: "home" };

let root: Root | null = null;
let host: HTMLElement | null = null;
let last: DirectTask;
let calls: string[] = [];
let signals: (AbortSignal | undefined)[] = [];

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.unstubAllGlobals();
});

function Probe({ route, hasReady }: { route: Route; hasReady: boolean }): ReactNode {
  last = useDirectTask(route, hasReady);
  return null;
}
async function mount(route: Route, hasReady: boolean): Promise<(r: Route, ready: boolean) => Promise<void>> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<Probe route={route} hasReady={hasReady} />);
  });
  return async (r, ready) => {
    await act(async () => {
      root!.render(<Probe route={r} hasReady={ready} />);
    });
  };
}
function stubFetch(handler: (url: string) => Response | Promise<Response>): void {
  calls = [];
  signals = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push(url);
    signals.push(init?.signal ?? undefined);
    return handler(url);
  });
}
const ndjson = (...events: unknown[]): Response => new Response(events.map((e) => JSON.stringify(e)).join("\n") + "\n");
const okRelations = { status: "ok", raw: { parent: 5, sub_issues: [6], blocked_by: [7], mentioned_by: [], blocking: [8] } };

describe("useDirectTask", () => {
  it("ready 已有：不發請求，phase 是 idle", async () => {
    stubFetch(() => new Response("{}"));
    await mount(taskRoute(1), true);
    expect(calls).toEqual([]);
    expect(last.phase).toBe("idle");
  });

  it("不是任務頁：不發請求", async () => {
    stubFetch(() => new Response("{}"));
    await mount(home, false);
    expect(calls).toEqual([]);
    expect(last.phase).toBe("idle");
    expect(last.settled).toBe(false);
  });

  it("讀完換成任務，帶關係與別筆卡片；一次進入只讀一次", async () => {
    stubFetch(() =>
      ndjson({ type: "run", key: "tasks" }, { type: "task", task: task(1), relations: okRelations, neighbors: [{ number: 5, title: "父", state: "open" }] }),
    );
    const rerender = await mount(taskRoute(1), false);
    expect(calls).toEqual(["/api/tasks/1/load"]);
    expect(last.phase).toBe("ready");
    expect(last.task?.number).toBe(1);
    expect(last.settled).toBe(true);
    expect(last.neighbors).toEqual([{ number: 5, title: "父", state: "open" }]);
    expect(last.relations).toMatchObject({ phase: "loaded", status: "ok" });
    // 重畫、ready 到手都不再讀。
    await rerender(taskRoute(1), false);
    await rerender(taskRoute(1), true);
    expect(calls).toHaveLength(1);
    expect(last.phase).toBe("ready");
  });

  it("讀的時候是 loading，帶讀取進度，settled 是 false", async () => {
    const enc = new TextEncoder();
    let ctl!: ReadableStreamDefaultController<Uint8Array>;
    stubFetch(() => new Response(new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) })));
    await mount(taskRoute(2), false);
    expect(last.phase).toBe("loading");
    expect(last.settled).toBe(false);
    await act(async () => {
      ctl.enqueue(enc.encode(`${JSON.stringify({ type: "run", key: "tasks" })}\n`));
    });
    expect(last.load?.lines.find((l) => l.key === "tasks")?.state).toBe("run");
    expect(last.load?.lines.some((l) => l.key === "relations")).toBe(true);
  });

  it("失敗：原文與重試，settled 是 true；重試從頭再讀一次", async () => {
    let n = 0;
    stubFetch(() => (n++ === 0 ? ndjson({ type: "fail", key: "pulls", reason: "壞了：原文" }) : ndjson({ type: "task", task: task(3), relations: okRelations, neighbors: [] })));
    await mount(taskRoute(3), false);
    expect(last.phase).toBe("failed");
    expect(last.reason).toBe("壞了：原文");
    expect(last.settled).toBe(true);
    await act(async () => last.retry());
    expect(calls).toHaveLength(2);
    expect(last.phase).toBe("ready");
  });

  it("HTTP 失敗帶原文", async () => {
    stubFetch(() => new Response("伺服器錯誤", { status: 500 }));
    await mount(taskRoute(3), false);
    expect(last.phase).toBe("failed");
    expect(last.reason).toContain("500");
    expect(last.settled).toBe(true);
  });

  it("找不到：phase 是 not-found，settled 是 true", async () => {
    stubFetch(() => ndjson({ type: "not-found" }));
    await mount(taskRoute(9), false);
    expect(last.phase).toBe("not-found");
    expect(last.settled).toBe(true);
  });

  it("關係讀失敗不擋任務：relations 是 failed，task 照給", async () => {
    stubFetch(() =>
      ndjson({ type: "fail", key: "relations", reason: "關係壞了" }, { type: "task", task: task(4), relations: { status: "unreadable", reason: "關係壞了" }, neighbors: [] }),
    );
    await mount(taskRoute(4), false);
    expect(last.phase).toBe("ready");
    expect(last.relations).toEqual({ phase: "failed", reason: "關係壞了" });
  });

  it("離開那一筆就中止", async () => {
    stubFetch(() => new Response(new ReadableStream<Uint8Array>({ start: () => {} })));
    const rerender = await mount(taskRoute(1), false);
    expect(signals[0]?.aborted).toBe(false);
    await rerender(home, false);
    expect(signals[0]?.aborted).toBe(true);
    expect(last.phase).toBe("idle");
  });

  it("沒有編號的任務網址：不發請求", async () => {
    stubFetch(() => new Response("{}"));
    await mount(taskRoute(null), false);
    expect(calls).toEqual([]);
    expect(last.phase).toBe("idle");
  });
});

describe("toRelations、neighborTasks", () => {
  it("原始關係換成畫面用的形狀", () => {
    expect(toRelations(okRelations.raw as never)).toEqual({
      status: "ok",
      parent: 5,
      children: [6],
      blocked_by: [7],
      blocked_by_unlisted: [],
      blocks: [8],
      mentioned_by: [],
    });
  });

  it("別筆卡片：有標題與狀態的畫成卡片，只有編號的先不畫", () => {
    const got = neighborTasks([{ number: 5, title: "父", state: "open" }, { number: 6 }]);
    expect(got.map((t) => [t.number, t.title, t.state])).toEqual([[5, "父", "open"]]);
  });
});
