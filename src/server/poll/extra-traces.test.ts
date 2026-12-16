import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readTraceIndex, type RoundRead, type TraceIndex } from "../local/traces.ts";
import { mergeTraces, resolveSeedScript } from "./overlay.ts";

const SEED = join(import.meta.dirname, "..", "..", "..", "seed");
const round = (id: string): RoundRead => ({ id }) as RoundRead;
const index = (rows: Record<string, RoundRead[]>): TraceIndex => ({ get: (task, station) => rows[`${task}|${station}`] ?? [] });

describe("mergeTraces", () => {
  it("兩邊的輪接在一起，底下的在前", () => {
    const m = mergeTraces(index({ "1|分辨": [round("a")] }), index({ "1|分辨": [round("b")], "2|規格": [round("c")] }));
    expect(m.get(1, "分辨").map((r) => r.id)).toEqual(["a", "b"]);
    expect(m.get(2, "規格").map((r) => r.id)).toEqual(["c"]);
    expect(m.get(3, "分辨")).toEqual([]);
  });
});

// station-run-hold：補顯示要「輪數比上一次多」。預覽的輪詢要自己多出一輪，打開頁面時不能已經有。
describe("hold-fast 的動作紀錄在輪詢之後才多出來", () => {
  it("變化檔指向一個動作紀錄目錄，會補的那筆打開時那一站沒有輪、套用後多一輪", () => {
    const sim = resolveSeedScript(SEED, "change:hold-fast", "1");
    if (sim.fail || sim.change?.traces === undefined) throw new Error("hold-fast 沒有 traces");
    const base = readTraceIndex(join(SEED, "traces"));
    const merged = mergeTraces(base, readTraceIndex(join(SEED, "poll", sim.change.traces)));
    expect(base.get(321, "分辨")).toHaveLength(0);
    expect(merged.get(321, "分辨")).toHaveLength(1);
    expect(merged.get(322, "分辨")).toHaveLength(0);
  });
});
