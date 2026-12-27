// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryResponse } from "../../shared/history.ts";
import type { Task } from "../../shared/model.ts";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { parseRoute } from "../route.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileTask } from "./MobileTask.tsx";

// 手機歷史頁（specs/mobile-task-history）。

const RESPONSE: HistoryResponse = {
  entries: [{ at: "2026-12-22T09:30:00Z", source: "status", text: "任務開了", parts: [{ at: "2026-12-22T09:30:00Z", text: "opened", ref: { kind: "none" } }] }],
  failed: [],
};

let urls: string[] = [];
const historyCalls = (): number => urls.filter((u) => u.includes("/history")).length;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

beforeEach(() => {
  urls = [];
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (urls.push(url), { ok: true, status: 200, json: async () => RESPONSE })),
  );
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const mk = (number: number, over: Partial<Task> = {}): Task =>
  ({
    number,
    title: `任務${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [], current: null, previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    ...over,
  }) as Task;

const relationsOf = (n: number): RelationsState => ({
  phase: "loaded",
  status: "ok",
  relations: { [n]: { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } },
});

// 照 App 的接法：網址解析出來的東西傳給 MobileTask。
function Page({ hash, tasks }: { hash: string; tasks: Task[] }): ReactNode {
  const route = parseRoute(hash);
  if (route.page !== "m-task") return <p>不是任務頁</p>;
  const relations = relationsOf(route.number ?? 0);
  return (
    <SubtaskProvider tasks={tasks} relations={relations}>
      <MobileTask
        tasks={tasks}
        number={route.number}
        raw={route.raw}
        history={route.history === true}
        failure={null}
        relations={relations}
        relation={route.number === null ? undefined : relationOf(relations, route.number)}
        repo="acme/widgets"
        specs={[]}
        now="2026-01-10T09:30:00Z"
        onRetry={() => {}}
      />
    </SubtaskProvider>
  );
}

async function open(hash: string, tasks: Task[] = [mk(12)]) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const go = async (next: string, list: Task[] = tasks): Promise<void> => {
    await act(async () => {
      root.render(
        <MantineProvider>
          <Page hash={next} tasks={list} />
        </MantineProvider>,
      );
    });
  };
  await go(hash);
  return { host, go };
}

describe("手機歷史頁：進得去、回得去", () => {
  it("有「‹ 回到任務」連到任務頁、標題「完整歷史」，不畫任務頁", async () => {
    const { host } = await open("#/m/task/12/history");
    const back = host.querySelector<HTMLAnchorElement>("[data-history-back]")!;
    expect(back.textContent).toBe("‹ 回到任務");
    expect(back.getAttribute("href")).toBe("#/m/task/12");
    expect(host.querySelector("h2")?.textContent).toBe("完整歷史");
    expect(host.querySelector("[data-part='task-head']")).toBeNull();
    expect(host.querySelectorAll("[data-history-row]")).toHaveLength(1);
  });

  it("找不到的編號寫「找不到 #<編號>」，不讀歷史", async () => {
    const { host } = await open("#/m/task/999999/history");
    expect(host.textContent).toContain("找不到 #999999");
    expect(historyCalls()).toBe(0);
  });

  it("掛上時把視窗捲回最上面", async () => {
    await open("#/m/task/12/history");
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });
});

describe("手機歷史頁：何時讀", () => {
  it("假時鐘走 60 秒，/history 剛好 1 次", async () => {
    vi.useFakeTimers();
    await open("#/m/task/12/history");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(historyCalls()).toBe(1);
    expect(urls).toContain("/api/tasks/12/history");
  });

  it("任務頁（沒有 history）不發任何請求", async () => {
    await open("#/m/task/12");
    expect(urls).toEqual([]);
  });

  it("歷史頁、任務頁、歷史頁來回只讀 1 次", async () => {
    const { host, go } = await open("#/m/task/12/history");
    await go("#/m/task/12");
    expect(host.querySelector("[data-part='task-head']")).not.toBeNull();
    await go("#/m/task/12/history");
    expect(host.querySelector("h2")?.textContent).toBe("完整歷史");
    expect(historyCalls()).toBe(1);
  });

  it("已關任務：完整版還在讀的時候不讀歷史，讀好之後讀 1 次", async () => {
    let finish: (r: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        urls.push(url);
        // 讀取畫面另外讀名詞表：只接住單筆讀取那一個。
        if (url.includes("/load")) return new Promise<Response>((r) => (finish = r));
        return Promise.resolve({ ok: true, status: 200, json: async () => RESPONSE });
      }),
    );
    const slim = mk(12, { state: "closed", place: null, slim: true } as never);
    const { host } = await open("#/m/task/12/history", [slim]);
    expect(historyCalls()).toBe(0);
    await act(async () => finish(new Response(`${JSON.stringify({ type: "task", task: mk(12) })}\n`)));
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(historyCalls()).toBe(1);
    expect(host.querySelector("h2")?.textContent).toBe("完整歷史");
  });

  it("完整版讀失敗照樣畫歷史頁", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        if (url.includes("/history")) return { ok: true, status: 200, json: async () => RESPONSE };
        return new Response(`${JSON.stringify({ type: "fail", key: "specs", reason: "爆了" })}\n`);
      }),
    );
    const slim = mk(12, { state: "closed", place: null, slim: true } as never);
    const { host } = await open("#/m/task/12/history", [slim]);
    expect(host.querySelectorAll("[data-history-row]")).toHaveLength(1);
  });
});
