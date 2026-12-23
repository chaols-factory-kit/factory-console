// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Line, Task } from "../../shared/model.ts";
import { overlayRefreshed } from "../App.tsx";
import { readTaskOnce } from "../detail/readTaskOnce.ts";
import { useFullTask, type FullTask } from "../detail/useFullTask.ts";
import { useDirectTask, type DirectTask } from "../detail/useDirectTask.ts";
import { RefreshTaskContext, useRefreshTask } from "./RefreshTask.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const line = { stations: [], edges: [], waiting: [], waiting_items: [] } as unknown as Line;
const make = (n: number, over: Partial<Task> = {}): Task =>
  ({ number: n, title: `t${n}`, body: "", state: "open", status_labels: [], kind_labels: [], severity: { level: null, labels: [], conflict: false }, line, label_events: [], place: null, pulls: [], ...over }) as unknown as Task;

const ndjson = (...events: unknown[]): Response => new Response(events.map((e) => JSON.stringify(e)).join("\n") + "\n");
const taskEvent = (t: Task): unknown => ({ type: "task", task: t, neighbors: [], relations: { status: "ok", raw: { parent: null, sub_issues: [], blocked_by: [], blocking: [], mentioned_by: [] } } });

let root: Root | null = null;
let host: HTMLElement | null = null;
let calls: string[] = [];

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.unstubAllGlobals();
});

function stubFetch(handler: (url: string) => Response | Promise<Response>): void {
  calls = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return handler(url);
  });
}
async function mount(node: ReactNode): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(node);
  });
}

describe("overlayRefreshed", () => {
  it("換掉那一筆，其他任務原樣（同一個物件）", () => {
    const list = [make(1), make(2), make(3)];
    const next = make(2, { title: "新" });
    const out = overlayRefreshed(list, new Map([[2, next]]));
    expect(out[1]).toBe(next);
    expect(out[0]).toBe(list[0]);
    expect(out[2]).toBe(list[2]);
  });
  it("清單裡沒有的補在後面；沒有要換的回原本那個陣列", () => {
    const list = [make(1)];
    expect(overlayRefreshed(list, new Map([[9, make(9)]])).map((t) => t.number)).toEqual([1, 9]);
    expect(overlayRefreshed(list, null)).toBe(list);
    expect(overlayRefreshed(list, new Map())).toBe(list);
  });
});

describe("readTaskOnce", () => {
  it("讀 /api/tasks/:n/load 一次，拿到 task 事件", async () => {
    stubFetch(() => ndjson(taskEvent(make(5, { title: "新的" }))));
    const got = await readTaskOnce(5);
    expect(got?.task.title).toBe("新的");
    expect(calls).toEqual(["/api/tasks/5/load"]);
  });
  it("讀失敗或沒有 task 事件：回 null，不丟錯", async () => {
    stubFetch(() => new Response("壞了", { status: 500 }));
    expect(await readTaskOnce(5)).toBeNull();
    stubFetch(() => ndjson({ type: "not-found" }));
    expect(await readTaskOnce(5)).toBeNull();
    vi.stubGlobal("fetch", async () => {
      throw new Error("斷線");
    });
    expect(await readTaskOnce(5)).toBeNull();
  });
});

describe("useFullTask.refresh", () => {
  let last: FullTask;
  function Probe({ task }: { task: Task }): ReactNode {
    last = useFullTask(task);
    return null;
  }
  it("換掉讀過的那一份；失敗畫面維持原樣", async () => {
    const slim = make(7, { slim: true, state: "closed" } as Partial<Task>);
    stubFetch(() => ndjson(taskEvent(make(7, { body: "第一版" }))));
    await mount(<Probe task={slim} />);
    expect(last.task?.body).toBe("第一版");
    stubFetch(() => ndjson(taskEvent(make(7, { body: "第二版" }))));
    await act(async () => {
      await last.refresh();
    });
    expect(last.task?.body).toBe("第二版");
    expect(calls).toEqual(["/api/tasks/7/load"]);
    stubFetch(() => new Response("壞了", { status: 500 }));
    await act(async () => {
      await last.refresh();
    });
    expect(last.task?.body).toBe("第二版");
    expect(last.state).toBe("ready");
  });
});

describe("useDirectTask.refresh", () => {
  let last: DirectTask;
  function Probe(): ReactNode {
    last = useDirectTask({ page: "task", number: 4, raw: "4", station: null }, false);
    return null;
  }
  it("換掉手上這一筆；別筆編號不動；失敗不換", async () => {
    stubFetch(() => ndjson(taskEvent(make(4, { title: "舊" }))));
    await mount(<Probe />);
    expect(last.task?.title).toBe("舊");
    stubFetch(() => ndjson(taskEvent(make(4, { title: "新" }))));
    await act(async () => {
      await last.refresh(4);
    });
    expect(last.task?.title).toBe("新");
    await act(async () => {
      await last.refresh(99, { task: make(99), neighbors: [], relations: { status: "ok", raw: { parent: null, sub_issues: [], blocked_by: [], blocking: [], mentioned_by: [] } } as never });
    });
    expect(last.task?.number).toBe(4);
    stubFetch(() => new Response("壞了", { status: 500 }));
    await act(async () => {
      await last.refresh(4);
    });
    expect(last.task?.title).toBe("新");
    expect(last.phase).toBe("ready");
  });
});

describe("useRefreshTask", () => {
  it("沒有提供者什麼都不做，不整頁重讀", async () => {
    let fn: ReturnType<typeof useRefreshTask> | null = null;
    function P(): ReactNode {
      fn = useRefreshTask();
      return null;
    }
    await mount(<P />);
    await expect(fn!(1)).resolves.toBeUndefined();
  });
  it("有提供者就用它", async () => {
    const spy = vi.fn(() => Promise.resolve());
    let fn: ReturnType<typeof useRefreshTask> | null = null;
    function P(): ReactNode {
      fn = useRefreshTask();
      return null;
    }
    await mount(
      <RefreshTaskContext.Provider value={spy}>
        <P />
      </RefreshTaskContext.Provider>,
    );
    await fn!(3);
    expect(spy).toHaveBeenCalledWith(3);
  });
});
