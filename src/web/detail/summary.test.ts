import { describe, expect, it } from "vitest";
import type { LabelEvent, Station, StationTrace, StationView } from "../../shared/model.ts";
import { bodyLineCount, labelTimeline, traceTotals } from "./summary.ts";

function trace(over: Partial<StationTrace["summary"]>): StationTrace {
  return {
    rounds: [],
    repeated_failure: false,
    summary: {
      rounds: 1,
      failed_rounds: 0,
      tokens: 10,
      tokens_missing: 0,
      cost: null,
      cost_missing: 0,
      blocked: null,
      blocked_missing: 0,
      duration_ms: 1000,
      duration_missing: 0,
      models: [],
      ...over,
    },
  };
}

function view(
  station: Station,
  tr: StationTrace | null,
  label_events: LabelEvent[] = [],
): StationView {
  return {
    station,
    visited: true,
    current: false,
    skill: `fac-${station}`,
    label_events,
    comments: [],
    dispatch: null,
    trace: tr,
  };
}

function ev(at: string, label: string, action: LabelEvent["action"] = "labeled"): LabelEvent {
  return { at, label, action, actor: "bot" };
}

describe("traceTotals", () => {
  it("沒有任何一站有動作紀錄回 null", () => {
    expect(traceTotals([])).toBeNull();
    expect(traceTotals([view("實作" as Station, null), view("分辨" as Station, null)])).toBeNull();
  });

  it("加總各站的輪數、token、時間", () => {
    const r = traceTotals([
      view("實作" as Station, trace({ rounds: 2, tokens: 5, duration_ms: 100 })),
      view("分辨" as Station, trace({ rounds: 3, tokens: 7, duration_ms: 200 })),
    ]);
    expect(r).toEqual({
      rounds: 5,
      tokens: 12,
      tokens_missing: 0,
      duration_ms: 300,
      duration_missing: 0,
    });
  });

  it("一站 token 缺時合計不含它，tokens_missing 等於缺的輪數", () => {
    const r = traceTotals([
      view("實作" as Station, trace({ tokens: 5 })),
      view("分辨" as Station, trace({ rounds: 3, tokens: null, tokens_missing: 3 })),
      view("規格" as Station, trace({ tokens: 4, tokens_missing: 1 })),
    ]);
    expect(r?.tokens).toBe(9);
    expect(r?.tokens_missing).toBe(4);
  });

  it("每一站的 token 都缺時 tokens 是 null，不是 0", () => {
    const r = traceTotals([
      view("實作" as Station, trace({ tokens: null, tokens_missing: 1 })),
      view("分辨" as Station, trace({ tokens: null, tokens_missing: 2 })),
    ]);
    expect(r?.tokens).toBeNull();
    expect(r?.tokens_missing).toBe(3);
  });

  it("時間缺的處理與 token 相同", () => {
    const r = traceTotals([
      view("實作" as Station, trace({ duration_ms: null, duration_missing: 1 })),
      view("分辨" as Station, trace({ duration_ms: 50, duration_missing: 2 })),
    ]);
    expect(r?.duration_ms).toBe(50);
    expect(r?.duration_missing).toBe(3);
    const all = traceTotals([view("實作" as Station, trace({ duration_ms: null, duration_missing: 1 }))]);
    expect(all?.duration_ms).toBeNull();
  });

  it("沒有動作紀錄的站不影響合計", () => {
    const r = traceTotals([view("實作" as Station, null), view("分辨" as Station, trace({ rounds: 4 }))]);
    expect(r?.rounds).toBe(4);
  });
});

describe("labelTimeline", () => {
  it("由舊到新，每一列帶站名", () => {
    const rows = labelTimeline([
      view("實作" as Station, null, [ev("2026-01-02T00:00:00Z", "b")]),
      view("分辨" as Station, null, [ev("2026-01-01T00:00:00Z", "a", "unlabeled")]),
    ]);
    expect(rows).toEqual([
      { at: "2026-01-01T00:00:00Z", station: "分辨", actor: "bot", action: "unlabeled", label: "a" },
      { at: "2026-01-02T00:00:00Z", station: "實作", actor: "bot", action: "labeled", label: "b" },
    ]);
  });

  it("at 相同時保持原順序：先站的順序，再站內的順序", () => {
    const t = "2026-01-01T00:00:00Z";
    const rows = labelTimeline([
      view("實作" as Station, null, [ev(t, "1"), ev(t, "2")]),
      view("分辨" as Station, null, [ev(t, "3")]),
    ]);
    expect(rows.map((r) => r.label)).toEqual(["1", "2", "3"]);
  });

  it("沒有標籤事件回空陣列", () => {
    expect(labelTimeline([])).toEqual([]);
    expect(labelTimeline([view("實作" as Station, null)])).toEqual([]);
  });
});

describe("bodyLineCount", () => {
  it("空字串 0、1 行 1、8 行 8、9 行 9", () => {
    expect(bodyLineCount("")).toBe(0);
    expect(bodyLineCount("a")).toBe(1);
    expect(bodyLineCount(Array(8).fill("x").join("\n"))).toBe(8);
    expect(bodyLineCount(Array(9).fill("x").join("\n"))).toBe(9);
  });
});
