// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Providers } from "../Providers.tsx";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Line, Task } from "../../shared/model.ts";
import { LegacyTaskPage as TaskPage } from "../task/LegacyTaskPage.tsx";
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

const fullLine = { stations: [{ station: "入口", visited: true, current: false, skill: "fac-intake", label_events: [], comments: [], dispatch: null, trace: null }], edges: [], waiting: [], waiting_items: [], unknown_labels: [], anomaly_reasons: [], current: null, previous_state: null, anomaly: false } as unknown as Line;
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
function stubFetch(handler: (url: string) => Response | Promise<Response>): void {
  calls = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return handler(url);
  });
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
    stubFetch(() => new Response(JSON.stringify(fullOf(2))));
    const listed = make(2, { title: "清單裡最新的" });
    await mount(<Probe task={listed} />);
    expect(calls).toEqual(["/api/tasks/2"]);
    expect(last.state).toBe("ready");
    expect(last.task!.line.stations.length).toBe(1);
    expect(last.task!.body).toBe("完整內文-2");
    expect(last.task!.title).toBe("清單裡最新的");
    expect(last.task!.slim).toBeUndefined();
  });

  it("讀取中：state 是 loading", async () => {
    stubFetch(() => new Promise<Response>(() => {}));
    await mount(<Probe task={make(3)} />);
    expect(last.state).toBe("loading");
    expect(calls.length).toBe(1);
  });

  it("失敗：reason 是回應原文，retry 再發一次", async () => {
    let ok = false;
    stubFetch(() => (ok ? new Response(JSON.stringify(fullOf(4))) : new Response("壞了原文", { status: 502 })));
    await mount(<Probe task={make(4)} />);
    expect(last.state).toBe("failed");
    expect(last.reason).toBe("壞了原文");
    ok = true;
    await act(async () => last.retry());
    expect(calls.length).toBe(2);
    expect(last.state).toBe("ready");
  });

  it("網路例外：reason 是例外訊息原文", async () => {
    stubFetch(() => {
      throw new Error("連不上");
    });
    await mount(<Probe task={make(5)} />);
    expect(last.state).toBe("failed");
    expect(last.reason).toBe("連不上");
  });

  it("poll 換了新的精簡版：同一筆仍只發過一次", async () => {
    stubFetch(() => new Response(JSON.stringify(fullOf(6))));
    const rerender = await mount(<Probe task={make(6)} />);
    await rerender(<Probe task={make(6, { title: "poll 一" })} />);
    await rerender(<Probe task={make(6, { title: "poll 二" })} />);
    expect(calls.length).toBe(1);
    expect(last.state).toBe("ready");
    expect(last.task!.title).toBe("poll 二");
    expect(last.task!.body).toBe("完整內文-6");
  });
});

// 與 App 的 TaskRoute 一樣：useFullTask 把精簡版換成完整版，再把進度交給任務頁。
function Route({ task }: { task: Task }): ReactNode {
  const full = useFullTask(task);
  const tasks = [full.task ?? task];
  return (
    <TaskPage
      number={task.number}
      raw={String(task.number)}
      tasks={tasks}
      now="2026-01-02T00:00:00Z"
      full={{ state: full.state, reason: full.reason, retry: full.retry }}
    />
  );
}

describe("任務頁打開精簡版任務", () => {
  const page = (t: Task): ReactNode => <Route task={t} />;

  it("讀取中沒有站與時間線；成功後有", async () => {
    let release: (r: Response) => void = () => {};
    stubFetch(() => new Promise<Response>((r) => (release = r)));
    await mount(page(make(7)));
    expect(host!.textContent).toContain("讀取中");
    expect(host!.querySelector("#detail-timeline")).toBeNull();
    expect(host!.querySelector("#detail-stations")).toBeNull();
    await act(async () => release(new Response(JSON.stringify(fullOf(7)))));
    expect(host!.querySelector("#detail-timeline")).not.toBeNull();
    expect(host!.querySelector("#detail-stations")).not.toBeNull();
    // 內文在「任務」分頁，不在「經過」。
    const taskTab = [...host!.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === "任務")!;
    await act(async () => taskTab.click());
    expect(host!.textContent).toContain("完整內文-7");
    expect(calls.filter((u) => u === "/api/tasks/7")).toHaveLength(1);
  });

  it("失敗畫回應原文與重試，按了再發一次", async () => {
    stubFetch(() => new Response("原文錯誤", { status: 500 }));
    await mount(page(make(8)));
    expect(host!.textContent).toContain("原文錯誤");
    expect(host!.querySelector("#detail-timeline")).toBeNull();
    const btn = [...host!.querySelectorAll("button")].find((b) => b.textContent === "重試")!;
    await act(async () => btn.click());
    expect(calls.filter((u) => u === "/api/tasks/8")).toHaveLength(2);
  });
});
