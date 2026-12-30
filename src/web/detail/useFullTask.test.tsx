// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Providers } from "../Providers.tsx";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Line, Task } from "../../shared/model.ts";
import { useFullTask, type FullTask } from "./useFullTask.ts";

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

const fullLine = { stations: [{ station: "分辨", visited: true, current: false, skill: "fac-triage", label_events: [], comments: [], dispatch: null, trace: null }], edges: [], waiting: [], waiting_items: [], unknown_labels: [], anomaly_reasons: [], current: null, previous_state: null, anomaly: false } as unknown as Line;
const slimLine = { ...fullLine, stations: [], summary: { visited: 1, back: 0 } } as unknown as Line;
const make = (n: number, over: Partial<Task> = {}): Task =>
  ({ number: n, title: `t${n}`, body: "", state: "closed", status_labels: [], kind_labels: [], severity: { level: null, labels: [], conflict: false }, line: slimLine, label_events: [], place: null, pulls: [], closed_at: "2026-01-01T00:00:00Z", slim: true, ...over }) as unknown as Task;
const fullOf = (n: number): Task => make(n, { line: fullLine, body: `完整內文-${n}`, label_events: [{ label: `ev-${n}` }] as never, slim: undefined });

let root: Root | null = null;
let host: HTMLElement | null = null;
let last: FullTask;
let calls: string[] = [];

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.unstubAllGlobals();
});

function Probe({ task }: { task: Task | undefined }): ReactNode {
  last = useFullTask(task);
  return null;
}
async function mount(node: ReactNode): Promise<(n: ReactNode) => Promise<void>> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<Providers>{node}</Providers>);
  });
  return async (next) => {
    await act(async () => {
      root!.render(<Providers>{next}</Providers>);
    });
  };
}
let signals: (AbortSignal | undefined)[] = [];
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
// 先送 head，之後由測試自己送後面的行，不關串流。
function openStream(): { res: Response; push: (e: unknown) => void } {
  const enc = new TextEncoder();
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
  return { res: new Response(body), push: (e) => ctl.enqueue(enc.encode(`${JSON.stringify(e)}\n`)) };
}

describe("useFullTask", () => {
  it("開著的任務與完整版任務：不發請求", async () => {
    stubFetch(() => new Response("{}"));
    const open = make(1, { state: "open", slim: undefined });
    await mount(<Probe task={open} />);
    expect(last.state).toBe("ready");
    expect(last.task).toBe(open);
    expect(calls).toEqual([]);
  });

  it("undefined：ready，不發請求", async () => {
    stubFetch(() => new Response("{}"));
    await mount(<Probe task={undefined} />);
    expect(last).toMatchObject({ state: "ready", task: undefined });
    expect(calls).toEqual([]);
  });

  it("精簡版：讀取中，成功後換成完整版的 line、body、label_events，其餘用清單的", async () => {
    stubFetch(() => ndjson({ type: "run", key: "tasks" }, { type: "task", task: fullOf(2) }));
    const listed = make(2, { title: "清單裡最新的" });
    await mount(<Probe task={listed} />);
    expect(calls).toEqual(["/api/tasks/2/load"]);
    expect(last.state).toBe("ready");
    expect(last.task!.line.stations.length).toBe(1);
    expect(last.task!.body).toBe("完整內文-2");
    expect(last.task!.title).toBe("清單裡最新的");
    expect(last.task!.slim).toBeUndefined();
  });

  it("讀取中：state 是 loading，load 有四項進度推進到 100%", async () => {
    const s = openStream();
    stubFetch(() => s.res);
    await mount(<Probe task={make(3)} />);
    expect(last.state).toBe("loading");
    expect(last.load).not.toBeNull();
    expect(calls.length).toBe(1);
    await act(async () => {
      s.push({ type: "run", key: "tasks" });
      s.push({ type: "count", key: "pulls", done: 1, total: 2 });
    });
    expect(last.load!.lines.find((l) => l.key === "tasks")!.state).toBe("run");
    expect(last.load!.lines.find((l) => l.key === "pulls")!.done).toBe(1);
    await act(async () => {
      for (const key of ["tasks", "pulls", "specs", "timeline"]) s.push({ type: "done", key, total: 2 });
    });
    const lines = last.load!.lines.filter((l) => ["tasks", "pulls", "specs", "timeline"].includes(l.key));
    expect(lines.every((l) => l.state === "done")).toBe(true);
    expect(last.state).toBe("loading");
    await act(async () => s.push({ type: "task", task: fullOf(3) }));
    expect(last.state).toBe("ready");
    expect(last.load).toBeNull();
  });

  it("fail（包含 specs 項）：failed，reason 是原因原文", async () => {
    stubFetch(() => ndjson({ type: "run", key: "specs" }, { type: "fail", key: "specs", reason: "預覽模擬的讀取失敗" }));
    await mount(<Probe task={make(4)} />);
    expect(last.state).toBe("failed");
    expect(last.reason).toBe("預覽模擬的讀取失敗");
    expect(last.load).toBeNull();
  });

  it("HTTP 錯誤：failed，原因帶回應原文；retry 回到 loading、秒數重算，再成功就換成完整版", async () => {
    let ok = false;
    const hold = openStream();
    stubFetch(() => (ok ? hold.res : new Response("壞了原文", { status: 502 })));
    await mount(<Probe task={make(4)} />);
    expect(last.state).toBe("failed");
    expect(last.reason).toContain("壞了原文");
    ok = true;
    await act(async () => last.retry());
    expect(calls.length).toBe(2);
    expect(last.state).toBe("loading");
    expect(last.load!.lines.every((l) => l.state === "wait")).toBe(true);
    await act(async () => hold.push({ type: "task", task: fullOf(4) }));
    expect(last.state).toBe("ready");
  });

  it("串流在讀完之前結束：failed", async () => {
    stubFetch(() => ndjson({ type: "run", key: "tasks" }));
    await mount(<Probe task={make(7)} />);
    expect(last.state).toBe("failed");
    expect(last.reason).toContain("連線中斷");
  });

  it("not-found 事件：state 是 not-found，不是 failed", async () => {
    stubFetch(() => ndjson({ type: "done", key: "tasks", total: 0 }, { type: "not-found" }));
    await mount(<Probe task={make(8)} />);
    expect(last.state).toBe("not-found");
    expect(last.reason).toBeNull();
  });

  it("離開時請求被中止", async () => {
    const s = openStream();
    stubFetch(() => s.res);
    const rerender = await mount(<Probe task={make(9)} />);
    expect(signals[0]!.aborted).toBe(false);
    await rerender(<Probe task={undefined} />);
    expect(signals[0]!.aborted).toBe(true);
  });

  it("預覽參數只放行白名單內的值", async () => {
    const { taskLoadUrl } = await import("./useFullTask.ts");
    expect(taskLoadUrl(5, "?seed-task-slow=1500&seed-task-fail=specs")).toBe("/api/tasks/5/load?seed-task-slow=1500&seed-task-fail=specs");
    expect(taskLoadUrl(5, "?seed-task-slow=abc&seed-task-fail=evil")).toBe("/api/tasks/5/load");
  });

  it("預覽情境 seed-action 只有 queued 帶給 /load", async () => {
    const { taskLoadUrl } = await import("./useFullTask.ts");
    expect(taskLoadUrl(9132, "?seed-action=queued")).toBe("/api/tasks/9132/load?seed-action=queued");
    expect(taskLoadUrl(9132, "?seed-action=enqueued")).toBe("/api/tasks/9132/load");
    expect(taskLoadUrl(9132, "?seed-action=evil")).toBe("/api/tasks/9132/load");
  });

  it("預覽情境 seed-cache 帶給 /load，只放行整數", async () => {
    const { taskLoadUrl } = await import("./useFullTask.ts");
    expect(taskLoadUrl(113, "?seed-cache=113")).toBe("/api/tasks/113/load?seed-cache=113");
    expect(taskLoadUrl(5, "?seed-task-slow=10&seed-cache=5")).toBe("/api/tasks/5/load?seed-task-slow=10&seed-cache=5");
    expect(taskLoadUrl(5, "?seed-cache=abc")).toBe("/api/tasks/5/load");
  });

  it("網路例外：reason 含例外訊息原文", async () => {
    stubFetch(() => {
      throw new Error("連不上");
    });
    await mount(<Probe task={make(5)} />);
    expect(last.state).toBe("failed");
    expect(last.reason).toContain("連不上");
  });

  it("poll 換了新的精簡版：同一筆仍只發過一次", async () => {
    stubFetch(() => ndjson({ type: "task", task: fullOf(6) }));
    const rerender = await mount(<Probe task={make(6)} />);
    await rerender(<Probe task={make(6, { title: "poll 一" })} />);
    await rerender(<Probe task={make(6, { title: "poll 二" })} />);
    expect(calls.length).toBe(1);
    expect(last.state).toBe("ready");
    expect(last.task!.title).toBe("poll 二");
    expect(last.task!.body).toBe("完整內文-6");
  });
});
