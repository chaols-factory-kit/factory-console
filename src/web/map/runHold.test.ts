import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Box, Station, Task, TaskState } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { applyHolds, HOLD_MS, snapshotOf, startHolds, type Hold, type Snapshot } from "./runHold.ts";

const SINCE = "2026-12-16T01:00:00.000Z";
const LATER = "2026-12-16T01:00:30.000Z";
const EARLIER = "2026-12-16T00:59:00.000Z";

function task(
  number: number,
  box: Box | null,
  opts: { state?: TaskState; since?: string | null; open?: boolean; rounds?: string[] | null; station?: Station } = {},
): Task {
  const station = opts.station ?? "分辨";
  const rounds = opts.rounds === undefined ? [LATER] : opts.rounds;
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state: opts.open === false ? "closed" : "open",
    status_labels: [],
    kind_labels: [],
    line: {
      waiting: [],
      stations: [
        {
          station,
          trace: rounds === null ? null : { rounds: rounds.map((s, i) => ({ id: `r${i}`, started_at: s })) },
        },
      ],
    },
    label_events: [],
    place: box === null ? null : { box, state: opts.state ?? "queued", since: opts.since === undefined ? SINCE : opts.since },
    pulls: [],
    severity: deriveSeverity([]),
  } as unknown as Task;
}

function prevOf(over: Partial<{ box: Box; state: TaskState; since: string | null; shownRunning: boolean; rounds: Partial<Record<Station, number>> }> = {}): Snapshot {
  return new Map([[1, { box: "分辨" as Box, state: "queued" as TaskState, since: SINCE, shownRunning: false, rounds: { 分辨: 0 }, ...over }]]);
}

const visible = new Set([1]);
const none = new Map<number, Hold>();

describe("startHolds：全部成立", () => {
  it("回一筆，回到原站、帶原本的 since", () => {
    const r = startHolds(prevOf(), [task(1, "規格")], visible, none);
    expect([...r.entries()]).toEqual([[1, { box: "分辨", since: SINCE }]]);
  });
});

describe("startHolds：只有一條不成立就不補", () => {
  it("1 prev 是 null", () => {
    expect(startHolds(null, [task(1, "規格")], visible, none).size).toBe(0);
  });
  it("2a 框沒變", () => {
    expect(startHolds(prevOf(), [task(1, "分辨")], visible, none).size).toBe(0);
  });
  it("2b 不在 prev 裡", () => {
    expect(startHolds(new Map(), [task(1, "規格")], visible, none).size).toBe(0);
  });
  it("2c 關掉了", () => {
    expect(startHolds(prevOf(), [task(1, "規格", { open: false })], visible, none).size).toBe(0);
  });
  it("2d place 是 null", () => {
    expect(startHolds(prevOf(), [task(1, null)], visible, none).size).toBe(0);
  });
  it("3 prev 的框不是八站之一", () => {
    expect(startHolds(prevOf({ box: "規格關卡" }), [task(1, "規格")], visible, none).size).toBe(0);
  });
  it("4 現在是待裁決", () => {
    expect(startHolds(prevOf(), [task(1, "待裁決")], visible, none).size).toBe(0);
  });
  it("4 現在是待補充", () => {
    expect(startHolds(prevOf(), [task(1, "待補充")], visible, none).size).toBe(0);
  });
  it("5 畫面顯示過進行中", () => {
    expect(startHolds(prevOf({ shownRunning: true }), [task(1, "規格")], visible, none).size).toBe(0);
  });
  it("6a 沒有動作紀錄", () => {
    expect(startHolds(prevOf(), [task(1, "規格", { rounds: null })], visible, none).size).toBe(0);
  });
  it("6b 輪的開始時間早於 since", () => {
    expect(startHolds(prevOf(), [task(1, "規格", { rounds: [EARLIER] })], visible, none).size).toBe(0);
  });
  it("6c 輪數沒有增加", () => {
    expect(startHolds(prevOf({ rounds: { 分辨: 1 } }), [task(1, "規格")], visible, none).size).toBe(0);
  });
  it("6d prev 的 since 是 null", () => {
    expect(startHolds(prevOf({ since: null }), [task(1, "規格")], visible, none).size).toBe(0);
  });
  it("7 畫不出來", () => {
    expect(startHolds(prevOf(), [task(1, "規格")], new Set(), none).size).toBe(0);
  });
  it("8 已經在補顯示", () => {
    expect(startHolds(prevOf(), [task(1, "規格")], visible, new Map([[1, { box: "分辨" as Station, since: SINCE }]])).size).toBe(0);
  });
  it("空的 tasks 回空 Map", () => {
    expect(startHolds(prevOf(), [], visible, none).size).toBe(0);
  });
  it("同一次兩筆符合，各自一筆", () => {
    const prev: Snapshot = new Map([
      [1, { box: "分辨", state: "queued", since: SINCE, shownRunning: false, rounds: { 分辨: 0 } }],
      [2, { box: "分辨", state: "queued", since: SINCE, shownRunning: false, rounds: { 分辨: 0 } }],
    ]);
    expect(startHolds(prev, [task(1, "規格"), task(2, "實作")], new Set([1, 2]), none).size).toBe(2);
  });
});

describe("applyHolds", () => {
  const holds = new Map<number, Hold>([[1, { box: "分辨", since: SINCE }]]);

  it("有補顯示：place 換成原站、進行中", () => {
    const [t] = applyHolds([task(1, "規格", { since: LATER })], holds);
    expect(t?.place).toMatchObject({ box: "分辨", state: "running", since: SINCE });
  });
  it("關掉的不套用", () => {
    const src = task(1, "規格", { open: false });
    expect(applyHolds([src], holds)[0]).toBe(src);
  });
  it("place 是 null 不套用", () => {
    const src = task(1, null);
    expect(applyHolds([src], holds)[0]).toBe(src);
  });
  it("沒有補顯示的是同一個物件", () => {
    const src = task(2, "規格");
    expect(applyHolds([src], holds)[0]).toBe(src);
  });
});

describe("snapshotOf", () => {
  it("shownRunning 只在進行中而且畫在框裡時為真", () => {
    const ts = [task(1, "分辨", { state: "running" }), task(2, "分辨", { state: "running" }), task(3, "分辨", { state: "queued" })];
    const s = snapshotOf(ts, new Set([1, 3]));
    expect(s.get(1)?.shownRunning).toBe(true);
    expect(s.get(2)?.shownRunning).toBe(false);
    expect(s.get(3)?.shownRunning).toBe(false);
  });
  it("記每一站的輪數；關掉與 place 為 null 的不收", () => {
    const s = snapshotOf([task(1, "分辨", { rounds: [SINCE, LATER] }), task(2, null), task(3, "分辨", { open: false })], new Set());
    expect(s.get(1)?.rounds).toEqual({ 分辨: 2 });
    expect([...s.keys()]).toEqual([1]);
  });
});

describe("模組", () => {
  it("HOLD_MS 是 1000", () => {
    expect(HOLD_MS).toBe(1000);
  });
  it("不碰網路與瀏覽器儲存", () => {
    const src = readFileSync(new URL("./runHold.ts", import.meta.url), "utf8");
    for (const w of ["fetch", "localStorage", "sessionStorage", "document.cookie"]) expect(src).not.toContain(w);
  });
});
