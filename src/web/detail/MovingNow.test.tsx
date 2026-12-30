// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { whoIsMoving, type MovingInput, type QueueEvent, type QueueTrail } from "../../shared/queue.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MovingNowView, movingInputOf } from "./MovingNow.tsx";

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

const NOW = "2026-12-14T12:00:00Z";
const SINCE = "2026-12-14T10:00:00Z";

async function show(input: MovingInput): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <MantineProvider>
        <MovingNowView moving={whoIsMoving(input)} now={NOW} />
      </MantineProvider>,
    );
  });
  return host;
}

const base: MovingInput = { entry: null, openBlockers: [], ownerReason: "還沒按合併" };

describe("MovingNowView：Requirement 2 第 3 到 12 條各一種", () => {
  const cases: [string, MovingInput, string][] = [
    ["3", { ...base, nextRound: { since: SINCE } }, "派工：下一輪處理這一筆"],
    ["4", { ...base, checksRunning: { since: SINCE } }, "GitHub CI：跑 PR 的檢查"],
    ["5", { ...base, behind: { since: SINCE } }, "派工：讓 PR 跟上 main"],
    ["6", { ...base, openBlockers: [12, 15], nextRound: { since: SINCE } }, "派工：等 #12、#15 先合併"],
    ["7", { ...base, entry: { position: 3, state: "QUEUED" }, entrySince: SINCE }, "合併佇列：排隊，第 3 位"],
    ["8", { ...base, entry: { position: 1, state: "AWAITING_CHECKS" }, entrySince: SINCE }, "GitHub CI：在佇列裡拿 main 加上這一筆重跑"],
    ["9", { ...base, removedCiRunning: { since: SINCE } }, "派工：被移出佇列，等 CI 停下來"],
    ["10", { ...base, requeuedAfterCancel: { n: 2, since: SINCE } }, "派工：CI 被取消，重新送進佇列（第 2 次）"],
  ];
  for (const [n, input, text] of cases) {
    it(`第 ${n} 條：${text}`, async () => {
      const host = await show(input);
      expect(host.textContent).toContain(text);
      expect(host.querySelectorAll(".moving-now").length).toBe(1);
      // 絕對時間與已多久。
      expect(host.querySelector(".moving-since")?.textContent).toMatch(/從 \d{4}-\d\d-\d\d \d\d:\d\d 起，已2時/);
    });
  }

  it("第 11 條：待決定（規格寫等廠主，名詞表避免）與理由，紫色，沒有起點", async () => {
    const host = await show({ ...base, ownerReason: "CI 紅了" });
    expect(host.textContent).toContain("待決定：CI 紅了");
    expect(host.querySelector("[data-moving='owner']")).not.toBeNull();
    expect(host.querySelector(".moving-tone")?.getAttribute("style")).toContain("--mantine-color-violet-light");
    expect(host.querySelector(".moving-since")).toBeNull();
  });

  it("第 12 條：讀不到與原文，不是任何一種正常列", async () => {
    const host = await show({ ...base, unreadable: "GraphQL 回 403", entry: { position: 1, state: "QUEUED" } });
    expect(host.textContent).toContain("讀不到：GraphQL 回 403");
    expect(host.querySelector("[role='alert']")).not.toBeNull();
    expect(host.textContent).not.toContain("排隊");
  });

  it("起點是 null：寫起點讀不到", async () => {
    const host = await show({ ...base, nextRound: { since: null } });
    expect(host.textContent).toContain("起點讀不到");
  });
});

const task = (over: Record<string, unknown> = {}): Task =>
  ({
    number: 30,
    title: "t",
    body: "",
    state: "open",
    status_labels: ["fac-evidence"],
    kind_labels: [],
    pulls: [{ number: 31, branch: "task/30", state: "open", ci: "success", queue: null }],
    ...over,
  }) as unknown as Task;
const ev = (kind: QueueEvent["kind"], at: string): QueueEvent => ({ kind, at, reason: null, ci_url: null });
const okTrail = (events: QueueEvent[]): QueueTrail => ({ status: "ok", events, enqueued: 0, removed: 0 });

describe("movingInputOf：這一塊什麼時候出現", () => {
  it("不帶 fac-evidence 整塊不出現", () => {
    expect(movingInputOf(task({ status_labels: ["fac-in-pr"] }), okTrail([]), undefined, [], NOW)).toBeNull();
  });
  it("PR 已關或沒有 PR 整塊不出現", () => {
    expect(movingInputOf(task({ pulls: [{ number: 31, state: "closed", ci: "success" }] }), okTrail([]), undefined, [], NOW)).toBeNull();
    expect(movingInputOf(task({ pulls: [] }), okTrail([]), undefined, [], NOW)).toBeNull();
  });
  it("任務關了整塊不出現", () => {
    expect(movingInputOf(task({ state: "closed" }), okTrail([]), undefined, [], NOW)).toBeNull();
  });
  it("在佇列裡：帶位置與最近一次送進的時間", () => {
    const t = task({ pulls: [{ number: 31, state: "open", ci: "success", queue: { position: 2, state: "QUEUED" } }] });
    const input = movingInputOf(t, okTrail([ev("enqueued", SINCE)]), undefined, [], NOW);
    expect(input?.entry).toEqual({ position: 2, state: "QUEUED" });
    expect(input?.entrySince).toBe(SINCE);
  });
  it("讀不到經過：unreadable 優先", () => {
    const input = movingInputOf(task(), { status: "unreadable", reason: "斷線" }, undefined, [], NOW);
    expect(input && whoIsMoving(input)).toEqual({ kind: "unreadable", reason: "斷線" });
  });
  it("等廠主的理由：還沒按合併、CI 紅、派工停手、被移出沒人接手", () => {
    const reason = (t: Task, tr: QueueTrail): string | undefined => movingInputOf(t, tr, undefined, [], NOW)?.ownerReason;
    expect(reason(task(), okTrail([]))).toBe("還沒按合併");
    expect(reason(task({ pulls: [{ number: 31, state: "open", ci: "failure" }] }), okTrail([]))).toBe("CI 紅了");
    expect(reason(task({ dispatch_stopped: { at: SINCE, reason: "要你看差異圖" } }), okTrail([]))).toBe("要你看差異圖");
    expect(reason(task(), okTrail([ev("removed", "2026-12-14T10:00:00Z")]))).toBe("合併佇列把它移出來了，沒有人接手");
  });
  it("被移出一輪內：不算沒人接手", () => {
    const input = movingInputOf(task(), okTrail([ev("removed", "2026-12-14T11:50:00Z")]), undefined, [], NOW);
    expect(input?.ownerReason).toBe("還沒按合併");
  });
  it("被取消後重新送進：最近是送進、前一次是被移出、清單裡沒有它", () => {
    const input = movingInputOf(
      task(),
      okTrail([ev("enqueued", "2026-12-14T08:00:00Z"), ev("removed", "2026-12-14T09:00:00Z"), ev("enqueued", "2026-12-14T09:05:00Z")]),
      undefined,
      [],
      NOW,
    );
    expect(input?.requeuedAfterCancel).toEqual({ n: 2, since: "2026-12-14T09:05:00Z" });
  });
  it("等別筆：只取還開著的擋住者", () => {
    const relations = {
      phase: "loaded",
      status: "ok",
      relations: { 30: { status: "ok", parent: null, children: [], blocked_by: [5, 6], blocked_by_unlisted: [7], blocks: [], mentioned_by: [] } },
    } as never;
    const tasks = [{ number: 5, state: "closed" }, { number: 6, state: "open" }] as unknown as Task[];
    expect(movingInputOf(task(), okTrail([]), relations, tasks, NOW)?.openBlockers).toEqual([6, 7]);
  });
  it("檢查在跑：pending 帶 checksRunning", () => {
    const input = movingInputOf(task({ pulls: [{ number: 31, state: "open", ci: "pending" }] }), okTrail([]), undefined, [], NOW);
    expect(input?.checksRunning).toBeDefined();
  });
});
