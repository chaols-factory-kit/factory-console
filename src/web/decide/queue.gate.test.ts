import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { interpretSettings } from "../../server/settings/gates.ts";
import { REVIEW_GATE } from "../../shared/effective.ts";
import type { GateSettings, Task } from "../../shared/model.ts";
import { decisionQueue, oldestWaiting, waitingOnOwner } from "./queue.ts";

const dir = new URL("../../../seed/factory/", import.meta.url);
const base: GateSettings = interpretSettings(
  { ok: true, content: readFileSync(new URL("gates.json", dir), "utf8"), sha: "g" },
  { ok: true, content: readFileSync(new URL("factory-preset.json", dir), "utf8"), sha: "f" },
);
const REVIEWED = base.reviewed_label;
const withReview = (v: "stop" | "auto"): GateSettings => ({ ...base, task_default: { ...base.task_default, [REVIEW_GATE]: v } });

function task(number: number, status: string, gate: string[] = [], waiting = status === "fac-review-flagged"): Task {
  return {
    number,
    title: `t${number}`,
    body: "",
    state: "open",
    status_labels: [status],
    kind_labels: [],
    gate_labels: gate,
    line: { waiting: [] },
    label_events: [],
    place: { box: "審查關卡", state: waiting ? "waiting" : "queued", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

const gateOf = (settings: GateSettings, parents: Record<number, number> = {}) => ({
  settings,
  parentOf: (n: number) => parents[n] ?? null,
});
const numbers = (ts: Task[]) => ts.map((t) => t.number);

describe("待決定：審查那一格", () => {
  // review 停／自動 × clean／flagged × 有無 reviewed_label
  const rows: [string, "stop" | "auto", string, boolean, boolean][] = [
    ["停、clean、沒看過", "stop", "fac-review-clean", false, true],
    ["停、clean、看過了", "stop", "fac-review-clean", true, false],
    ["停、flagged、沒看過", "stop", "fac-review-flagged", false, true],
    ["停、flagged、看過了", "stop", "fac-review-flagged", true, false],
    ["自動、clean、沒看過", "auto", "fac-review-clean", false, false],
    ["自動、clean、看過了", "auto", "fac-review-clean", true, false],
    ["自動、flagged、沒看過", "auto", "fac-review-flagged", false, true],
    ["自動、flagged、看過了", "auto", "fac-review-flagged", true, true],
  ];
  for (const [name, review, status, seen, inQueue] of rows) {
    it(`${name} → ${inQueue ? "算" : "不算"}待決定`, () => {
      const t = task(1, status, seen ? [REVIEWED] : []);
      const got = waitingOnOwner([t], gateOf(withReview(review)));
      expect(numbers(got)).toEqual(inQueue ? [1] : []);
      expect(numbers(decisionQueue([t], gateOf(withReview(review))))).toEqual(inQueue ? [1] : []);
    });
  }

  it("重新派工已送出的：審查那一格不把它加回待決定", () => {
    for (const status of ["fac-review-clean", "fac-review-flagged"]) {
      const t = { ...task(1, status, [], false), rerun_queued: true as const };
      expect(waitingOnOwner([t], gateOf(withReview("stop")))).toEqual([]);
      expect(decisionQueue([t], gateOf(withReview("stop")))).toEqual([]);
    }
  });

  it("沒給設定：照原來的判法", () => {
    const tasks = [task(1, "fac-review-clean"), task(2, "fac-review-flagged")];
    expect(numbers(waitingOnOwner(tasks))).toEqual([2]);
  });

  it("設定讀不出來：照原來的判法", () => {
    const broken = { ...withReview("stop"), status: "unreadable" as const };
    expect(numbers(waitingOnOwner([task(1, "fac-review-clean")], gateOf(broken)))).toEqual([]);
  });

  it("不是審查狀態的任務不受影響", () => {
    const t = task(1, "fac-in-pr");
    expect(waitingOnOwner([t], gateOf(withReview("stop")))).toEqual([]);
  });

  it("已關掉的任務不算", () => {
    const t = { ...task(1, "fac-review-clean"), state: "closed" as const };
    expect(waitingOnOwner([t], gateOf(withReview("stop")))).toEqual([]);
  });

  describe("來源", () => {
    const stopId = base.presets.find((p) => p.gates[REVIEW_GATE] === "stop");
    const autoId = base.presets.find((p) => p.gates[REVIEW_GATE] === "auto");

    it("自己帶模式：以自己的為準，蓋過預設", () => {
      expect(stopId && autoId).toBeTruthy();
      const own = task(1, "fac-review-clean", [(stopId as { label: string }).label]);
      expect(numbers(waitingOnOwner([own], gateOf(withReview("auto"))))).toEqual([1]);
      const auto = task(2, "fac-review-flagged", [(autoId as { label: string }).label], true);
      expect(numbers(waitingOnOwner([auto], gateOf(withReview("stop"))))).toEqual([2]);
    });

    it("子任務沿用主任務的模式", () => {
      const parent = { ...task(10, "fac-ready", [(stopId as { label: string }).label]), place: null } as unknown as Task;
      const child = task(11, "fac-review-clean");
      expect(numbers(waitingOnOwner([parent, child], gateOf(withReview("auto"), { 11: 10 })))).toEqual([11]);
      expect(numbers(waitingOnOwner([parent, child], gateOf(withReview("auto"))))).toEqual([]);
    });
  });

  it("排序：照等最久的在前，加進來的與原本的一起排", () => {
    const early = task(5, "fac-review-clean");
    (early.place as { since: string }).since = "2026-01-01T00:00:00Z";
    const late = task(3, "fac-review-flagged");
    const q = decisionQueue([late, early], gateOf(withReview("stop")));
    expect(numbers(q)).toEqual([5, 3]);
    expect(oldestWaiting([late, early], gateOf(withReview("stop")))?.number).toBe(5);
  });
});
