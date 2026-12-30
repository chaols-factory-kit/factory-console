import { describe, expect, it } from "vitest";
import type { RunGap } from "../../../shared/run-record.ts";
import { insertGaps, timesLine } from "./gapRows.ts";

const call = (index: number) => ({ kind: "call" as const, row: { index } });
const said = (index: number) => ({ kind: "said" as const, row: { index } });
const gap = (kind: RunGap["kind"], after_calls: number, said_before: number): RunGap => ({ kind, after_calls, said_before, duration_ms: 12_000 });
const order = (items: ReturnType<typeof insertGaps<{ kind: "call" | "said"; row: { index: number } }>>): string[] =>
  items.map((it) => (it.kind === "gap" ? it.gap.kind : `${it.kind}${it.row.index}`));

describe("insertGaps", () => {
  it("插在兩個動作之間", () => {
    expect(order(insertGaps([call(0), call(1)], [gap("prep", 1, 0)]))).toEqual(["call0", "prep", "call1"]);
  });

  it("接在那一次的「工人說」下面，下一次說的話上面", () => {
    const items = [call(0), said(0), said(1), call(1)];
    expect(order(insertGaps(items, [gap("wait", 1, 1), gap("wait", 1, 2), gap("prep", 1, 2)]))).toEqual([
      "call0",
      "said0",
      "wait",
      "said1",
      "wait",
      "prep",
      "call1",
    ]);
  });

  it("那一次沒有「工人說」：寫在原本的位置", () => {
    // said 第 0 筆列不出來（畫面上沒有那一列），等背景仍在第 1 個動作之前。
    expect(order(insertGaps([call(0), call(1), said(1), call(2)], [gap("wait", 1, 1)]))).toEqual(["call0", "wait", "call1", "said1", "call2"]);
  });

  it("排在清單最後：停下來之後還沒有下一個動作", () => {
    expect(order(insertGaps([call(0), said(0)], [gap("wait", 1, 1)]))).toEqual(["call0", "said0", "wait"]);
  });
});

describe("timesLine", () => {
  it("滿 1 分鐘寫整數分鐘，四捨五入", () => {
    expect(timesLine({ wait_ms: 22 * 60_000 + 10_000, action_ms: 16 * 60_000 - 20_000, prep_ms: 90_000 })).toBe("等背景 22m · 動作 16m · 準備 2m");
  });

  it("不到 1 分鐘寫秒；59.5 秒進位成 1m", () => {
    expect(timesLine({ wait_ms: 59_400, action_ms: 59_500, prep_ms: 400 })).toBe("等背景 59s · 動作 1m · 準備 0s");
  });

  it("沒有等背景工作：不寫那一項", () => {
    expect(timesLine({ wait_ms: null, action_ms: 5_000, prep_ms: 12_000 })).toBe("動作 5s · 準備 12s");
  });
});
