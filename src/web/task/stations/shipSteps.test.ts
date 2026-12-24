import { describe, expect, it } from "vitest";
import type { Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { shipSteps } from "./shipSteps.ts";

const ev = (label: string, action: "labeled" | "unlabeled", at: string) => ({ label, action, at, actor: "u" });
const comment = (body: string, at: string, extra: Record<string, unknown> = {}) => ({
  body,
  at,
  station: "上線",
  presumed: false,
  impersonated: false,
  ...extra,
});
const row = (n: number, started_at: string, result: RunRow["result"] = "success"): RunRow => ({
  n,
  station: "上線",
  started_at,
  result,
  log: "saved",
  duration_ms: null,
  tokens: null,
  tokens_high: false,
  duration_high: false,
  repeated_failure: false,
});

function task(over: {
  events?: unknown[];
  comments?: unknown[];
  place?: unknown;
  note?: unknown;
  visited?: boolean;
  noStation?: boolean;
  stuck?: boolean;
}): Task {
  return {
    number: 1,
    place: over.place ?? { box: "監控", state: "queued", since: null },
    waiting_note: over.note,
    pulls: over.stuck ? [{ number: 9, state: "open", ci: "failure" }] : [],
    line: {
      stations: over.noStation
        ? []
        : [
            {
              station: "上線",
              visited: over.visited ?? true,
              current: false,
              skill: "",
              label_events: over.events ?? [],
              comments: over.comments ?? [],
              dispatch: null,
              trace: null,
            },
          ],
    },
  } as unknown as Task;
}

const titles = (t: ReturnType<typeof shipSteps>) => t.rounds[0]?.steps.map((s) => s.title);
const states = (t: ReturnType<typeof shipSteps>) => t.rounds[0]?.steps.map((s) => s.state);

const WAITED = [ev("fac-ready", "labeled", "2026-12-02T00:00:00Z")];
const DEPLOY = [comment("已部署", "2026-12-02T01:00:00Z")];

describe("shipSteps", () => {
  it("#2470 形狀：第 1 輪三步，全部 done，沒有做完的待派工", () => {
    const r = shipSteps(task({ events: WAITED, comments: DEPLOY }), [row(1, "2026-12-02T00:10:00Z")]);
    expect(r.rounds).toHaveLength(1);
    expect(r.rounds[0]?.n).toBe(1);
    expect(titles(r)).toEqual(["合併佇列", "執行紀錄", "部署結果"]);
    expect(states(r)).toEqual(["done", "done", "done"]);
  });

  it("等了多久：10 分鐘整有 waited，9 分 59 秒沒有", () => {
    const run = (rowAt: string) => shipSteps(task({ events: WAITED, comments: DEPLOY }), [row(1, rowAt)]).rounds[0]?.steps.find((s) => s.title === "執行紀錄");
    expect(run("2026-12-02T00:10:00Z")?.time.waited).toBe(600_000);
    expect(run("2026-12-02T00:09:59Z")?.time).not.toHaveProperty("waited");
  });

  it("時間：執行紀錄有經過多久與等了多久，部署結果取最新留言的時間", () => {
    const r = shipSteps(task({ events: WAITED, comments: DEPLOY }), [{ ...row(1, "2026-12-02T00:10:00Z"), duration_ms: 23_000 }]);
    const [queue, run, deployed] = r.rounds[0]?.steps ?? [];
    const t0 = Date.parse("2026-12-02T00:00:00Z");
    expect(queue?.time).toEqual({ at: t0, note: null });
    expect(run?.time).toEqual({ at: Date.parse("2026-12-02T00:10:00Z"), note: { prefix: "", ms: 23_000 }, waited: 600_000 });
    expect(deployed?.time).toEqual({ at: Date.parse("2026-12-02T01:00:00Z"), note: null });
    expect(r.rounds[0]?.time).toEqual({ from: t0, to: Date.parse("2026-12-02T01:00:00Z"), running: false });
  });

  it("時間：沒有標籤事件、輪列讀不到時間時，每一格都空著", () => {
    const r = shipSteps(task({ place: { box: "上線", state: "queued", since: null } }), []);
    expect(r.rounds[0]?.steps.map((s) => s.time)).toEqual([
      { at: null, note: null },
      { at: null, note: null },
    ]);
    expect(r.rounds[0]?.time).toEqual({ from: null, to: null, running: false });
  });

  it("PR 卡住：只有合併佇列，而且是 current", () => {
    const r = shipSteps(task({ stuck: true, events: WAITED, comments: DEPLOY }), [row(1, "2026-12-02T00:10:00Z")]);
    expect(titles(r)).toEqual(["合併佇列"]);
    expect(states(r)).toEqual(["current"]);
  });

  it("沒有走過上線：空的輪", () => {
    expect(shipSteps(task({ visited: false, comments: DEPLOY }), []).rounds).toEqual([]);
  });

  it("沒有任何上線站資料：空的輪", () => {
    expect(shipSteps(task({ noStation: true }), []).rounds).toEqual([]);
  });

  it("沒有輪列也沒有等待：沒有待派工", () => {
    const r = shipSteps(task({ comments: DEPLOY }), []);
    expect(titles(r)).toEqual(["合併佇列", "部署結果"]);
  });

  it("輪列之前沒有等待：沒有待派工", () => {
    const r = shipSteps(task({ comments: DEPLOY }), [row(1, "2026-12-02T00:10:00Z")]);
    expect(titles(r)).toEqual(["合併佇列", "執行紀錄", "部署結果"]);
  });

  it("現在在上線站、沒在跑、沒失敗、還沒有輪列：待派工是 current", () => {
    const r = shipSteps(task({ place: { box: "上線", state: "queued", since: null } }), []);
    expect(titles(r)).toEqual(["合併佇列", "待派工"]);
    expect(states(r)).toEqual(["done", "current"]);
  });

  it("正在跑：執行紀錄是 current，沒有待派工", () => {
    const r = shipSteps(task({ place: { box: "上線", state: "running", since: null } }), []);
    expect(titles(r)).toEqual(["合併佇列", "執行紀錄"]);
    expect(states(r)).toEqual(["done", "current"]);
    expect(r.rounds[0]?.steps[1]?.runN).toBeNull();
  });

  it("失敗：執行紀錄是 current", () => {
    const r = shipSteps(task({ place: { box: "上線", state: "queued", since: null } }), [row(2, "2026-12-02T00:10:00Z", "failure")]);
    expect(titles(r)).toEqual(["合併佇列", "執行紀錄"]);
    expect(states(r)).toEqual(["done", "current"]);
    expect(r.rounds[0]?.steps[1]?.runN).toBe(2);
  });

  it("沒有部署留言：沒有部署結果", () => {
    const r = shipSteps(task({}), [row(1, "2026-12-02T00:10:00Z")]);
    expect(titles(r)).not.toContain("部署結果");
  });

  it("冒充的留言不算部署結果", () => {
    const r = shipSteps(task({ comments: [comment("假的", "2026-12-02T01:00:00Z", { impersonated: true })] }), [row(1, "2026-12-02T00:10:00Z")]);
    expect(titles(r)).not.toContain("部署結果");
  });
});
