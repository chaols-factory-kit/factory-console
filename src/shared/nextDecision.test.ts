import { describe, expect, it } from "vitest";
import { compareWaiting, NO_HANDLING_CTX, type HandlingCtx } from "./handling.ts";
import type { GateSettings, Task, WaitingItem } from "./model.ts";
import { pickNext } from "./nextDecision.ts";

const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "stop", design: "auto", tasks: "stop", review: "stop", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings, parent: () => null };

interface Over {
  number: number;
  labels?: string[];
  since?: string | null;
  items?: Pick<WaitingItem, "cell">[];
}
function task(o: Over): Task {
  return {
    number: o.number,
    title: `t${o.number}`,
    state: "open",
    status_labels: o.labels ?? [],
    gate_labels: [],
    place: { box: "規格關卡", state: "waiting", since: o.since === undefined ? "2026-01-01T00:00:00Z" : o.since },
    severity: { level: null, labels: [], conflict: false },
    line: { waiting: [], waiting_items: o.items ?? [{ cell: "requirements" }] },
  } as unknown as Task;
}
const none: ReadonlySet<number> = new Set();

describe("pickNext", () => {
  it("空清單回 next null、remaining 0", () => {
    expect(pickNext([], ctx, none)).toEqual({ next: null, remaining: 0 });
  });

  it("remaining 含 next 那一筆", () => {
    const q = [task({ number: 1 }), task({ number: 2 }), task({ number: 3 })];
    const r = pickNext(q, ctx, none);
    expect(r.next?.number).toBe(1);
    expect(r.remaining).toBe(3);
  });

  it("自動決定不算", () => {
    const q = [task({ number: 1, items: [{ cell: "design" }] }), task({ number: 2 })];
    const r = pickNext(q, ctx, none);
    expect(r.next?.number).toBe(2);
    expect(r.remaining).toBe(1);
  });

  it("待開工（先放著）不算", () => {
    const parked = { ...task({ number: 1, labels: ["fac-needs-decision"] }), body: "先放著，等廠主說開始。\n其他" } as Task;
    const r = pickNext([parked, task({ number: 2 })], ctx, none);
    expect(r.next?.number).toBe(2);
    expect(r.remaining).toBe(1);
  });

  it("全是自動決定與待開工回空", () => {
    const q = [task({ number: 1, items: [{ cell: "verify" }] })];
    expect(pickNext(q, ctx, none)).toEqual({ next: null, remaining: 0 });
  });

  it("帶 fac-wont-do 的不算（即使判成親自）", () => {
    const q = [task({ number: 1, labels: ["fac-wont-do"] }), task({ number: 2 })];
    const r = pickNext(q, ctx, none);
    expect(r.next?.number).toBe(2);
    expect(r.remaining).toBe(1);
  });

  it("只剩 fac-wont-do 回空", () => {
    const q = [task({ number: 1, labels: ["fac-wont-do"] })];
    expect(pickNext(q, NO_HANDLING_CTX, none)).toEqual({ next: null, remaining: 0 });
  });

  it("skip 裡的編號不算", () => {
    const q = [task({ number: 1 }), task({ number: 2 }), task({ number: 3 })];
    const r = pickNext(q, ctx, new Set([1, 3]));
    expect(r.next?.number).toBe(2);
    expect(r.remaining).toBe(1);
  });

  it("全部都在 skip 裡回空", () => {
    const q = [task({ number: 1 })];
    expect(pickNext(q, ctx, new Set([1]))).toEqual({ next: null, remaining: 0 });
  });

  it("順序同 compareWaiting：沿用傳進來的順序，不再排序", () => {
    const q = [
      task({ number: 5, since: "2026-03-01T00:00:00Z" }),
      task({ number: 9, since: "2026-01-01T00:00:00Z" }),
      task({ number: 2, since: "2026-02-01T00:00:00Z" }),
    ];
    const sorted = [...q].sort(compareWaiting(ctx));
    expect(pickNext(sorted, ctx, none).next?.number).toBe(9);
    // 傳進來什麼順序就是什麼順序
    expect(pickNext(q, ctx, none).next?.number).toBe(5);
    expect(pickNext(q, ctx, new Set([5])).next?.number).toBe(9);
  });

  it("不改傳進來的清單", () => {
    const q = [task({ number: 1 }), task({ number: 2 })];
    pickNext(q, ctx, new Set([1]));
    expect(q.map((t) => t.number)).toEqual([1, 2]);
  });
});
