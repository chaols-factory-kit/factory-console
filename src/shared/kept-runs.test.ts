import { describe, expect, it } from "vitest";
import { keptRows } from "./kept-runs.ts";
import type { RunRow } from "./run-rows.ts";
import type { Station } from "./model.ts";

function row(n: number, station: Station, result: RunRow["result"] = "success"): RunRow {
  return {
    n,
    station,
    started_at: `2026-12-01T${String(n % 24).padStart(2, "0")}:00:00.000Z`,
    result,
    log: "saved",
    duration_ms: null,
    tokens: null,
    tokens_high: false,
    duration_high: false,
    repeated_failure: false,
  };
}

describe("keptRows", () => {
  it("只留這一站的輪", () => {
    const rows = [row(4, "審查"), row(3, "實作"), row(2, "實作", "failure"), row(1, "分辨")];
    expect(keptRows(rows, "implement").map((r) => r.n)).toEqual([3, 2]);
    expect(keptRows(rows, "triage").map((r) => r.n)).toEqual([1]);
  });

  it("保持輸入的順序，新的在上", () => {
    const rows = [row(5, "實作"), row(3, "實作"), row(2, "實作")];
    expect(keptRows(rows, "implement").map((r) => r.n)).toEqual([5, 3, 2]);
  });

  it("整筆最新一輪而且還沒有結果的，去掉", () => {
    const rows = [row(3, "實作", null), row(2, "實作"), row(1, "實作", "failure")];
    expect(keptRows(rows, "implement").map((r) => r.n)).toEqual([2, 1]);
  });

  it("最新一輪沒結果，但它在別的站：這一站的輪照留", () => {
    const rows = [row(3, "驗證", null), row(2, "實作"), row(1, "實作")];
    expect(keptRows(rows, "implement").map((r) => r.n)).toEqual([2, 1]);
    expect(keptRows(rows, "verify")).toEqual([]);
  });

  it("舊的沒有結果的輪留著", () => {
    const rows = [row(3, "實作"), row(2, "實作", null), row(1, "實作")];
    expect(keptRows(rows, "implement").map((r) => r.n)).toEqual([3, 2, 1]);
  });

  it("空陣列回空陣列", () => {
    expect(keptRows([], "implement")).toEqual([]);
  });

  it("這一站沒有輪回空陣列", () => {
    expect(keptRows([row(1, "實作")], "ship")).toEqual([]);
  });

  it("14 輪全留，不截斷", () => {
    const rows = Array.from({ length: 14 }, (_, i) => row(14 - i, "實作"));
    const kept = keptRows(rows, "implement");
    expect(kept).toHaveLength(rows.length);
    expect(kept.map((r) => r.n)).toEqual(rows.map((r) => r.n));
  });

  it("不改輸入", () => {
    const rows = [row(2, "實作", null), row(1, "實作")];
    const copy = JSON.stringify(rows);
    keptRows(rows, "implement");
    expect(JSON.stringify(rows)).toBe(copy);
  });
});
