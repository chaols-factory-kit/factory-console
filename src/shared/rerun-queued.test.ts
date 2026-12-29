import { describe, expect, it } from "vitest";
import type { GateSettings, Task } from "./model.ts";
import { applyRerunQueued } from "./rerun-queued.ts";

// 標籤名稱只從設定讀，所以這裡用一個跟真的不一樣的名字。
const LABEL = "fac-gate-again";
const settings = { status: "ok", rerun_label: LABEL } as unknown as GateSettings;

const task = (over: Record<string, unknown> = {}): Task =>
  ({
    number: 1,
    state: "open",
    status_labels: ["fac-ready"],
    gate_labels: [LABEL],
    place: { box: "實作", state: "waiting", since: "2026-01-10T09:00:00Z" },
    ...over,
  }) as unknown as Task;

const place = (over: Record<string, unknown>): Record<string, unknown> => ({
  place: { box: "實作", state: "waiting", since: "2026-01-10T09:00:00Z", ...over },
});

describe("applyRerunQueued", () => {
  it("帶標籤的停下來任務：改算待派工、記 rerun_queued，box 與 since 不動", () => {
    const t = task();
    const [out] = applyRerunQueued([t], settings);
    expect(out!.rerun_queued).toBe(true);
    expect(out!.place).toEqual({ box: "實作", state: "queued", since: "2026-01-10T09:00:00Z" });
    // 原本的那一筆不被改到
    expect(t.place!.state).toBe("waiting");
    expect(t.rerun_queued).toBeUndefined();
  });

  it("本來就在待派工的也記 rerun_queued", () => {
    const [out] = applyRerunQueued([task(place({ state: "queued" }))], settings);
    expect(out!.rerun_queued).toBe(true);
    expect(out!.place!.state).toBe("queued");
  });

  it("上線沒成功是停下來等廠主：帶標籤一樣改算待派工，ship 不動", () => {
    const [out] = applyRerunQueued([task(place({ box: "上線", ship: "failed" }))], settings);
    expect(out!.rerun_queued).toBe(true);
    expect(out!.place).toEqual({ box: "上線", state: "queued", since: "2026-01-10T09:00:00Z", ship: "failed" });
  });

  const untouched: [string, Task, GateSettings | null][] = [
    ["關掉的任務", task({ state: "closed" }), settings],
    ["沒有 place", task({ place: null }), settings],
    ["沒帶標籤", task({ gate_labels: ["fac-gate-reviewed"] }), settings],
    ["舊資料沒有 gate_labels", task({ gate_labels: undefined }), settings],
    ["工人已經接走（running）", task(place({ state: "running" })), settings],
    ["等上線", task(place({ ship: "waiting" })), settings],
    ["上線中", task(place({ ship: "running" })), settings],
    ["設定沒讀到", task(), null],
    ["設定裡沒有標籤名稱", task({ gate_labels: [""] }), { status: "ok", rerun_label: "" } as unknown as GateSettings],
    ["舊的設定沒有這一欄", task(), { status: "ok" } as unknown as GateSettings],
  ];
  for (const [name, t, s] of untouched) {
    it(`${name}：回原物件`, () => {
      const tasks = [t];
      const out = applyRerunQueued(tasks, s);
      expect(out[0]).toBe(t);
      expect(out).toBe(tasks);
    });
  }

  it("混在一起：只換帶標籤的那一筆，其他參照不變", () => {
    const other = task({ number: 2, gate_labels: [] });
    const out = applyRerunQueued([task(), other], settings);
    expect(out[0]!.rerun_queued).toBe(true);
    expect(out[1]).toBe(other);
  });

  it("套兩次跟套一次一樣，第二次回原物件", () => {
    const once = applyRerunQueued([task()], settings);
    expect(applyRerunQueued(once, settings)).toBe(once);
  });
});
