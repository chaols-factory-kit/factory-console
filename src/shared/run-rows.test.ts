import { describe, expect, it } from "vitest";
import type { Station, StationView, TraceRound } from "./model.ts";
import type { RunEntry } from "./run-log.ts";
import { runRows } from "./run-rows.ts";

function round(started_at: string, over: Partial<TraceRound> = {}): TraceRound {
  return {
    id: started_at, started_at, result: "success", turns: null, model: null, tokens: 1000, cost: null,
    blocked: null, duration_ms: 60_000, tokens_high: false, duration_high: false, tools: [], ...over,
  };
}

function view(station: Station, rounds: TraceRound[], repeated_failure = false): StationView {
  return {
    station, visited: true, current: false, skill: "", label_events: [], comments: [], dispatch: null,
    trace: {
      rounds,
      repeated_failure,
      summary: {
        rounds: rounds.length, failed_rounds: 0, tokens: null, tokens_missing: 0, cost: null, cost_missing: 0,
        blocked: null, blocked_missing: 0, duration_ms: null,
      } as never,
    },
  };
}

function run(n: number, station: Station, started_at: string | null, result: RunEntry["result"] = "success"): RunEntry {
  return { n, station, started_at, result, log: "saved" };
}

describe("runRows", () => {
  it("配得上：帶跑多久與 token 與偏高", () => {
    const rows = runRows(
      [run(1, "實作", "2026-12-03T10:00:00Z")],
      [view("實作", [round("2026-12-03T10:00:30Z", { duration_ms: 5000, tokens: 42, tokens_high: true })])],
    );
    expect(rows[0]).toMatchObject({ n: 1, duration_ms: 5000, tokens: 42, tokens_high: true, duration_high: false });
  });

  it("配不上：差超過 120 秒，欄位是 null 不是 0", () => {
    const rows = runRows([run(1, "實作", "2026-12-03T10:00:00Z")], [view("實作", [round("2026-12-03T10:02:01Z")])]);
    expect(rows[0]).toMatchObject({ duration_ms: null, tokens: null, tokens_high: false });
  });

  it("剛好差 120 秒還配得上", () => {
    const rows = runRows([run(1, "實作", "2026-12-03T10:00:00Z")], [view("實作", [round("2026-12-03T10:02:00Z")])]);
    expect(rows[0]?.tokens).toBe(1000);
  });

  it("沒有開始時間、站沒有 trace：都配不上", () => {
    const rows = runRows([run(1, "實作", null), run(2, "審查", "2026-12-03T10:00:00Z")], [view("實作", [round("2026-12-03T10:00:00Z")])]);
    expect(rows.every((r) => r.tokens === null)).toBe(true);
  });

  it("同一站多輪一對一：一個 TraceRound 只配一次", () => {
    const rows = runRows(
      [run(1, "實作", "2026-12-03T10:00:00Z"), run(2, "實作", "2026-12-03T10:01:00Z")],
      [view("實作", [round("2026-12-03T10:00:50Z", { tokens: 7 })])],
    );
    const by = new Map(rows.map((r) => [r.n, r]));
    // 第 2 輪離它較近，拿走；第 1 輪不能共用。
    expect(by.get(2)?.tokens).toBe(7);
    expect(by.get(1)?.tokens).toBeNull();
  });

  it("同一站多輪各配各的", () => {
    const rows = runRows(
      [run(1, "實作", "2026-12-03T10:00:00Z"), run(2, "實作", "2026-12-03T11:00:00Z")],
      [view("實作", [round("2026-12-03T10:00:05Z", { tokens: 1 }), round("2026-12-03T11:00:05Z", { tokens: 2 })])],
    );
    expect(rows.map((r) => [r.n, r.tokens])).toEqual([[2, 2], [1, 1]]);
  });

  it("不跨站配", () => {
    const rows = runRows([run(1, "審查", "2026-12-03T10:00:00Z")], [view("實作", [round("2026-12-03T10:00:00Z")])]);
    expect(rows[0]?.tokens).toBeNull();
  });

  it("正在跑的排最上面，新的在上", () => {
    const rows = runRows(
      [run(1, "實作", "2026-12-03T10:00:00Z"), run(3, "審查", "2026-12-03T12:00:00Z", null), run(2, "實作", "2026-12-03T11:00:00Z")],
      [],
    );
    expect(rows.map((r) => r.n)).toEqual([3, 2, 1]);
    expect(rows[0]?.result).toBeNull();
  });

  it("失敗多次只標失敗的列", () => {
    const rows = runRows(
      [run(1, "實作", "2026-12-03T10:00:00Z", "success"), run(2, "實作", "2026-12-03T11:00:00Z", "failure"), run(3, "審查", "2026-12-03T12:00:00Z", "failure")],
      [view("實作", [], true), view("審查", [], false)],
    );
    const by = new Map(rows.map((r) => [r.n, r.repeated_failure]));
    expect(by.get(1)).toBe(false);
    expect(by.get(2)).toBe(true);
    expect(by.get(3)).toBe(false);
  });

  it("空清單回空", () => {
    expect(runRows([], [])).toEqual([]);
  });
});
