// @vitest-environment jsdom
// 讀取畫面的「合併佇列」那一行、斷線的退路、預覽參數。見 specs/load-queue-late/design.md B。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Console, LoadEvent, Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Details } from "./Details.tsx";
import { percentOf } from "./LoadingScreen.tsx";
import { BLOCKING, initialLoad, LOAD_KEYS, loadUrl, reduceLoad, type LoadAction, type LoadState } from "./useLoad.ts";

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

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const apply = (actions: LoadAction[], from: LoadState = initialLoad(0), at = 1000): LoadState =>
  actions.reduce((s, a) => reduceLoad(s, a, at), from);

async function show(state: LoadState): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <Details lines={state.lines} now={2000} failed={state.failed} />
      </Providers>,
    );
  });
  return host;
}
const open = async (host: HTMLElement): Promise<void> => {
  const b = host.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
  if (b.getAttribute("aria-expanded") === "true") return;
  await act(async () => b.click());
};
const row = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>('[data-key="queue"]')!;

describe("合併佇列那一行", () => {
  it("順序：走過的路之後、規格檔案之前，不擋進入", () => {
    expect(LOAD_KEYS).toEqual(["console", "tasks", "pulls", "timeline", "queue", "specs", "traces", "relations"]);
    expect(BLOCKING.has("queue")).toBe(false);
  });

  it("在「進去之後再讀」那一組第一行，有名稱、副標、「不擋進入」", async () => {
    const host = await show(initialLoad(0));
    await open(host);
    const later = [...host.querySelectorAll('[data-group="later"] [data-key]')].map((r) => r.getAttribute("data-key"));
    expect(later).toEqual(["queue", "specs", "traces", "relations"]);
    expect(row(host).textContent).toContain("合併佇列");
    expect(row(host).textContent).toContain("預設分支上排隊中的 PR");
    expect(row(host).textContent).toContain("不擋進入");
  });

  it("百分比不含它", () => {
    const blocking = apply(["console", "tasks", "pulls", "timeline"].map((key) => ({ type: "done", key, total: null }) as LoadAction));
    expect(percentOf(blocking)).toBe(100);
    expect(percentOf(apply([{ type: "done", key: "queue", total: 3 }]))).toBe(0);
  });

  it.each([
    [3, "3 筆"],
    [0, "0 筆"],
  ])("讀完顯示 PR 筆數與秒數：%i 筆", async (total, text) => {
    let s = reduceLoad(initialLoad(0), { type: "run", key: "queue" }, 100);
    s = reduceLoad(s, { type: "done", key: "queue", total }, 1350);
    const host = await show(s);
    await open(host);
    expect(row(host).textContent).toContain(text);
    expect(row(host).textContent).toContain("1.3s");
  });

  it("失敗：詳細列表自己展開，原因照原文", async () => {
    const reason = "讀取失敗：502 <b>Bad</b>";
    const host = await show(apply([{ type: "run", key: "queue" }, { type: "fail", key: "queue", reason }]));
    expect(host.querySelector("button[aria-expanded]")!.getAttribute("aria-expanded")).toBe("true");
    expect(row(host).querySelector(".why")!.textContent).toBe(reason);
  });

  it("佇列失敗不算整個讀取失敗", () => {
    expect(apply([{ type: "fail", key: "queue", reason: "x" }]).failed).toBe(false);
  });
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };
const tasks = [
  { number: 1, queue_check: { status: "pending" } },
  { number: 2 },
] as unknown as Task[];
const ready: LoadEvent = { type: "ready", info, tasks };
const running: LoadAction[] = [ready, { type: "run", key: "queue" }];
const checks = (s: LoadState): unknown[] => s.ready!.tasks.map((t) => t.queue_check);

describe("ready 之後的退路：pending 改成 unreadable", () => {
  it("串流斷了而佇列那一行沒結束", () => {
    const s = apply([...running, { type: "broken", reason: "連線中斷：x" }]);
    expect(checks(s)).toEqual([{ status: "unreadable", reason: "連線中斷：x" }, undefined]);
    expect(s.lines.find((l) => l.key === "queue")?.state).toBe("fail");
  });

  it("佇列那一行還沒開始就斷了", () => {
    const s = apply([ready, { type: "broken", reason: "斷" }]);
    expect(checks(s)[0]).toEqual({ status: "unreadable", reason: "斷" });
  });

  it("tasks 在 ready 之後失敗", () => {
    const s = apply([...running, { type: "fail", key: "tasks", reason: "組不起來" }]);
    expect(checks(s)).toEqual([{ status: "unreadable", reason: "組不起來" }, undefined]);
  });

  it("tasks 失敗之後串流再斷，佇列那一行也結束，不會停在讀取中", () => {
    const s = apply([...running, { type: "fail", key: "tasks", reason: "組不起來" }, { type: "broken", reason: "斷" }]);
    expect(s.lines.find((l) => l.key === "queue")?.state).toBe("fail");
    expect(s.lines.find((l) => l.key === "tasks")?.reason).toBe("組不起來");
    expect(s.ready!.tasks.some((t) => t.queue_check?.status === "pending")).toBe(false);
  });

  it("佇列那一行已經結束，正常收尾不動清單", () => {
    const s = apply([...running, { type: "done", key: "queue", total: 0 }, { type: "broken", reason: "斷" }]);
    expect(checks(s)[0]).toEqual({ status: "pending" });
  });

  it("ready 之前失敗不受影響", () => {
    const s = apply([{ type: "fail", key: "tasks", reason: "x" }]);
    expect(s.ready).toBeNull();
    expect(s.failed).toBe(true);
  });
});

describe("loadUrl：預覽參數", () => {
  it("帶 seed-queue-slow 與 seed-load-slow", () => {
    expect(loadUrl("?seed-queue-slow=30000&seed-poll-ms=60000")).toBe("/api/load?seed-queue-slow=30000");
    expect(loadUrl("?seed-load-slow=3000")).toBe("/api/load?seed-load-slow=3000");
    expect(loadUrl("?seed-fail=queue&seed-load-slow=3000")).toBe("/api/load?seed-fail=queue&seed-load-slow=3000");
  });

  it("不是整數的丟掉", () => {
    expect(loadUrl("?seed-queue-slow=abc&seed-load-slow=-1")).toBe("/api/load");
    expect(loadUrl("?seed-queue-slow=1%261")).toBe("/api/load");
  });
});
