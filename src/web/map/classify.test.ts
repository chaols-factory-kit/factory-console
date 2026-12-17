import { describe, expect, it } from "vitest";
import type { Box, Relations, Task, TaskState } from "../../shared/model.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { classifyQueued, countsOf, unknownNote } from "./classify.ts";

function task(
  number: number,
  box: Box,
  state: TaskState,
  extra: { station?: boolean; closed?: boolean } = {},
): Task {
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state: extra.closed ? "closed" : "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: extra.closed ? null : { box, state, since: null, blocker_station: extra.station ?? true, stopped_from: null },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

function rel(blocked_by: number[] = [], extra: Partial<Relations> = {}): Relations {
  return { status: "ok", parent: null, children: [], blocked_by, blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...extra };
}
const loaded = (relations: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations });

describe("classifyQueued", () => {
  const tasks = [
    task(1, "實作", "queued"),
    task(2, "實作", "queued"),
    task(3, "實作", "queued"),
    task(4, "實作", "running"),
    task(5, "上線", "waiting"),
    task(6, "實作", "queued", { closed: true }),
    task(7, "分辨", "queued", { station: false }),
    task(9, "實作", "queued"),
  ];
  const relations = loaded({ 1: rel([9]), 2: rel(), 3: rel([6]), 7: rel([9]), 9: rel() });

  it("只分類開著、排隊的任務：進行中、等廠主、已關掉都不在結果裡", () => {
    const kinds = classifyQueued(tasks, relations);
    expect([...kinds.keys()].sort((a, b) => a - b)).toEqual([1, 2, 3, 7, 9]);
  });
  it("擋住者還開著是等待中；沒有擋住者與擋住者已關掉是 free；站不因擋住者而停是 free", () => {
    const kinds = classifyQueued(tasks, relations);
    expect(kinds.get(1)?.kind).toBe("waiting");
    expect(kinds.get(2)?.kind).toBe("free");
    expect(kinds.get(3)?.kind).toBe("free");
    expect(kinds.get(7)?.kind).toBe("free");
  });
  it("關係還沒讀：要等的站是 pending，不當成 free", () => {
    const kinds = classifyQueued(tasks, { phase: "loading" });
    expect(kinds.get(1)?.kind).toBe("pending");
    expect(kinds.get(7)?.kind).toBe("free");
  });
  it("關係讀取失敗與沒有憑證：unknown", () => {
    expect(classifyQueued(tasks, { phase: "failed", reason: "x" }).get(1)?.kind).toBe("unknown");
    expect(classifyQueued(tasks, { phase: "loaded", status: "no-credential", relations: {} }).get(1)?.kind).toBe("unknown");
  });

  it("countsOf：待派工只算 free，等待中、不知道、還沒讀各自分開", () => {
    const c = countsOf(classifyQueued(tasks, relations));
    expect(c).toEqual({ free: 4, waiting: 1, unknown: 0, pending: 0 });
    const p = countsOf(classifyQueued(tasks, { phase: "loading" }));
    expect(p).toEqual({ free: 1, waiting: 0, unknown: 0, pending: 4 });
  });
});

describe("unknownNote：讀取中與讀取失敗兩種字，原因不抄關係讀取回來的字", () => {
  it("還沒讀：不回字，畫面畫占位", () => expect(unknownNote({ kind: "pending" }, { phase: "loading" })).toBeNull());
  it("失敗", () => {
    const t = unknownNote({ kind: "unknown", reason: "<b>500 內部錯誤</b>" }, { phase: "failed", reason: "<b>500 內部錯誤</b>" });
    expect(t).toBe("關聯讀取失敗");
  });
  it("沒有憑證：與失敗同一個字", () => {
    const t = unknownNote({ kind: "unknown", reason: "x" }, { phase: "loaded", status: "no-credential", relations: {} });
    expect(t).toBe("關聯讀取失敗");
  });
  it("只有這一筆讀不到", () => {
    const t = unknownNote({ kind: "unknown", reason: "x" }, loaded({}));
    expect(t).toBe("關聯讀取失敗");
  });
});
