import { describe, expect, it } from "vitest";
import { FULL_LOG_MAX_CALLS, RECENT_CALLS, RECENT_NOTE, pickLog } from "./liveLog.ts";

const call = (i: number) => ({ name: "Read", input: `f${i}`, status: "ok", error: null });
const liveOf = (n: number) =>
  ({
    n: 1,
    state: {
      phase: "loaded",
      record: { steps: Array.from({ length: Math.ceil(n / 10) }, (_, s) => ({ calls: Array.from({ length: Math.min(10, n - s * 10) }, (_, k) => call(s * 10 + k)) })) },
    },
  }) as never;

describe("pickLog", () => {
  it("上限是 200", () => expect(FULL_LOG_MAX_CALLS).toBe(200));
  it("0 個動作：empty", () => expect(pickLog(liveOf(0)).kind).toBe("empty"));
  it("1 個動作：整份", () => expect(pickLog(liveOf(1)).kind).toBe("full"));
  it("剛好 200 個：整份", () => expect(pickLog(liveOf(200)).kind).toBe("full"));
  it("201 個：最近的動作，帶說明", () => {
    const p = pickLog(liveOf(201));
    expect(p.kind).toBe("recent");
    if (p.kind !== "recent") return;
    expect(p.calls).toHaveLength(RECENT_CALLS);
    expect(p.calls.at(-1)?.input).toBe("f200");
    expect(p.note).toBe(RECENT_NOTE);
  });
  it("live 沒有：loading", () => expect(pickLog(null).kind).toBe("loading"));
  it("live 還在讀：loading", () => expect(pickLog({ n: 1, state: { phase: "loading" } }).kind).toBe("loading"));
  it("live 失敗：帶原因", () => {
    expect(pickLog({ n: 1, state: { phase: "failed", reason: "壞了" } })).toEqual({ kind: "failed", reason: "壞了" });
  });
  it("live 沒有 record：帶原因", () => {
    expect(pickLog({ n: 1, state: { phase: "no-record", reason: "沒有" } })).toEqual({ kind: "failed", reason: "沒有" });
  });
});
