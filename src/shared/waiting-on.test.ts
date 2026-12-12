import { describe, expect, it } from "vitest";
import type { Box, Place, Relations, Task, TaskState } from "./model.ts";
import { blockerState, sourceText, sourceWord, waitingOn, type RelationsInput } from "./waiting-on.ts";

const place = (over: Partial<Place> = {}): Place => ({
  box: "實作",
  state: "queued",
  since: null,
  blocker_station: true,
  stopped_from: null,
  ...over,
});

interface T {
  number: number;
  state: "open" | "closed";
  place: Place | null;
}
const open = (number: number, over: Partial<Place> = {}): T => ({ number, state: "open", place: place(over) });
const closed = (number: number): T => ({ number, state: "closed", place: null });

const rel = (o: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...o,
});
const loaded = (relations: Record<number, Relations>): RelationsInput => ({ phase: "loaded", status: "ok", relations });

describe("sourceWord：來源的字", () => {
  const mk = (over: Partial<Task> = {}, from: Place["stopped_from"] = null): Task =>
    ({ status_labels: ["fac-needs-decision"], body: "先放著，等廠主說開始。", place: place({ stopped_from: from }), ...over }) as unknown as Task;
  const notParked = (from: Place["stopped_from"]): Task => mk({ body: "派工提醒：外迴圈到期" }, from);

  it("待開工：stopped_from 是站名、來源不明、null、上線、place 缺，都回待開工", () => {
    for (const from of ["分辨", "來源不明", null, "上線"] as const) expect(sourceWord(mk({}, from))).toBe("待開工");
    expect(sourceWord(mk({ place: null }))).toBe("待開工");
    expect(sourceText(mk({}, "上線"))).toBe("待開工");
  });
  it("不是待開工：站名、來源不明、null 照舊", () => {
    expect(sourceWord(notParked("分辨"))).toBe("分辨");
    expect(sourceWord(notParked("來源不明"))).toBe("來源不明");
    expect(sourceWord(notParked(null))).toBeNull();
    expect(sourceWord(mk({ place: null, body: "x" }))).toBeNull();
    expect(sourceText(notParked("分辨"))).toBe("來源：分辨站");
  });
  it("派工提醒仍是來源不明", () => {
    expect(sourceText(notParked("來源不明"))).toBe("來源不明");
  });
  it("body 缺欄位：不丟錯，退回照舊", () => {
    const t = mk({}, "實作");
    delete (t as unknown as { body?: string }).body;
    expect(sourceWord(t)).toBe("實作");
  });
  it("內文含別的字：輸出只有固定字串", () => {
    const t = mk({ body: "先放著，等廠主說開始。\n機密標題" }, "實作");
    expect(sourceText(t)).toBe("待開工");
  });
});

const numbers =(v: ReturnType<typeof waitingOn>) => (v.kind === "waiting" ? v.blockers.map((b) => b.number) : v);

describe("waitingOn 情況表", () => {
  it("自己擋：在等，via 是 self，box 是擋住者現在的框", () => {
    const all = [open(7), open(3, { box: "審查" as Box, state: "running" as TaskState })];
    const v = waitingOn(all[0]!, loaded({ 7: rel({ blocked_by: [3] }), 3: rel() }), all);
    expect(v).toEqual({ kind: "waiting", blockers: [{ number: 3, via: "self", box: "審查", state: "running", waitingFor: [] }] });
  });

  it("主任務擋：via 是 parent，帶主任務編號", () => {
    const all = [open(7), open(5, { box: "規格關卡", state: "waiting" }), open(2)];
    const v = waitingOn(all[0]!, loaded({ 7: rel({ parent: 5 }), 5: rel({ blocked_by: [2] }), 2: rel() }), all);
    expect(v).toEqual({ kind: "waiting", blockers: [{ number: 2, via: "parent", parent: 5, box: "實作", state: "queued", waitingFor: [] }] });
  });

  it("擋住者已關：不在等", () => {
    const all = [open(7), closed(3)];
    expect(waitingOn(all[0]!, loaded({ 7: rel({ blocked_by: [3] }), 3: rel() }), all)).toEqual({ kind: "free" });
  });

  it("擋住者一關一開：只留開著的", () => {
    const all = [open(7), closed(3), open(4)];
    expect(numbers(waitingOn(all[0]!, loaded({ 7: rel({ blocked_by: [3, 4] }) }), all))).toEqual([4]);
  });

  it("兩者重疊：自己與主任務擋同一筆，只留一筆，算自己的", () => {
    const all = [open(7), open(5), open(2)];
    const v = waitingOn(all[0]!, loaded({ 7: rel({ parent: 5, blocked_by: [2] }), 5: rel({ blocked_by: [2] }) }), all);
    expect(v).toEqual({ kind: "waiting", blockers: [{ number: 2, via: "self", box: "實作", state: "unlinked", waitingFor: [] }] });
  });

  it("擋住者不在清單：當作還開著，box 是 null", () => {
    const all = [open(7)];
    const v = waitingOn(all[0]!, loaded({ 7: rel({ blocked_by_unlisted: [97] }) }), all);
    expect(v).toEqual({ kind: "waiting", blockers: [{ number: 97, via: "self", box: null, state: "unlinked", waitingFor: [] }] });
  });

  it("擋住者是自己：丟掉", () => {
    const all = [open(7)];
    expect(waitingOn(all[0]!, loaded({ 7: rel({ blocked_by: [7], blocked_by_unlisted: [7] }) }), all)).toEqual({ kind: "free" });
  });

  it("擋住者重複：只有一筆", () => {
    const all = [open(7), open(3)];
    const v = waitingOn(all[0]!, loaded({ 7: rel({ blocked_by: [3, 3], blocked_by_unlisted: [3] }) }), all);
    expect(numbers(v)).toEqual([3]);
  });

  it("主任務自己是擋住者（主任務被這一筆擋）：丟掉", () => {
    const all = [open(7), open(5)];
    expect(waitingOn(all[0]!, loaded({ 7: rel({ parent: 5 }), 5: rel({ blocked_by: [7] }) }), all)).toEqual({ kind: "free" });
  });

  it("擋住者由小到大", () => {
    const all = [open(7), open(9), open(3)];
    expect(numbers(waitingOn(all[0]!, loaded({ 7: rel({ blocked_by: [9, 3] }) }), all))).toEqual([3, 9]);
  });

  it("沒有擋住者：free", () => {
    const all = [open(7)];
    expect(waitingOn(all[0]!, loaded({ 7: rel() }), all)).toEqual({ kind: "free" });
  });
});

describe("站", () => {
  const withBlocker = (p: Partial<Place>) => {
    const all = [open(7, p), open(3)];
    return waitingOn(all[0]!, loaded({ 7: rel({ blocked_by: [3] }) }), all);
  };

  it("blocker_station 為假：永遠 free，不管擋住者（規格 requirements、非實作站）", () => {
    expect(withBlocker({ box: "規格", blocker_station: false })).toEqual({ kind: "free" });
    expect(withBlocker({ box: "審查", blocker_station: false })).toEqual({ kind: "free" });
  });

  it("blocker_station 為假：連 phase 是 loading 或 failed 也是 free", () => {
    const t = open(7, { blocker_station: false });
    expect(waitingOn(t, { phase: "loading" }, [t])).toEqual({ kind: "free" });
    expect(waitingOn(t, { phase: "failed", reason: "x" }, [t])).toEqual({ kind: "free" });
  });

  it("規格 implementing 以外的規格站（blocker_station 為真）：會判在等", () => {
    expect(numbers(withBlocker({ box: "規格", blocker_station: true }))).toEqual([3]);
  });

  it("只有 queued 的任務被分類：running 與 waiting 一律 free", () => {
    expect(withBlocker({ state: "running" })).toEqual({ kind: "free" });
    expect(withBlocker({ state: "waiting" })).toEqual({ kind: "free" });
  });

  it("沒有 place（已關掉）：free", () => {
    expect(waitingOn({ number: 7, place: null }, loaded({ 7: rel({ blocked_by: [3] }) }), [])).toEqual({ kind: "free" });
  });
});

describe("讀不到", () => {
  const t = open(7);
  const all = [t, open(3)];

  it("關係還沒讀到（loading）：pending，不當成沒在等", () => {
    expect(waitingOn(t, { phase: "loading" }, all)).toEqual({ kind: "pending" });
  });

  it("整批失敗（failed）：unknown，帶原因", () => {
    expect(waitingOn(t, { phase: "failed", reason: "502" }, all)).toEqual({ kind: "unknown", reason: "502" });
  });

  it("沒有憑證：unknown", () => {
    const v = waitingOn(t, { phase: "loaded", status: "no-credential", relations: {} }, all);
    expect(v.kind).toBe("unknown");
  });

  it("這一筆 unreadable：unknown", () => {
    const v = waitingOn(t, loaded({ 7: rel({ status: "unreadable", reason: "GitHub 說不行" }) }), all);
    expect(v).toEqual({ kind: "unknown", reason: "GitHub 說不行" });
  });

  it("回應裡沒有這一筆（關聯比任務舊）：pending", () => {
    expect(waitingOn(t, loaded({}), all)).toEqual({ kind: "pending" });
  });

  it("沒有這一筆，而重讀失敗過：unknown", () => {
    const stale: RelationsInput = { phase: "loaded", status: "ok", relations: {}, refreshFailed: true };
    expect(waitingOn(t, stale, all).kind).toBe("unknown");
  });

  it("這一筆有，主任務不在，而重讀失敗過：unknown", () => {
    const stale: RelationsInput = { phase: "loaded", status: "ok", relations: { 7: rel({ parent: 5 }) }, refreshFailed: true };
    expect(waitingOn(t, stale, all).kind).toBe("unknown");
  });

  it("主任務的關係讀不到：unknown，就算自己有擋住者", () => {
    const v = waitingOn(t, loaded({ 7: rel({ parent: 5, blocked_by: [3] }), 5: rel({ status: "unreadable" }) }), all);
    expect(v.kind).toBe("unknown");
  });

  it("主任務不在回應裡：pending", () => {
    expect(waitingOn(t, loaded({ 7: rel({ parent: 5 }) }), all)).toEqual({ kind: "pending" });
  });
});

describe("blockerState 判斷表", () => {
  const rels = loaded({ 3: rel() });

  it("不在清單：unlinked，空", () => {
    expect(blockerState(99, rels, [open(7)])).toEqual({ state: "unlinked", waitingFor: [], box: null });
  });

  it("在清單但 place 是 null：unlinked，空", () => {
    expect(blockerState(3, rels, [{ number: 3, state: "open", place: null }])).toMatchObject({ state: "unlinked", waitingFor: [] });
  });

  it("running：running，空", () => {
    expect(blockerState(3, rels, [open(3, { state: "running" })])).toMatchObject({ state: "running", waitingFor: [] });
  });

  it("waiting：waiting，空", () => {
    expect(blockerState(3, rels, [open(3, { state: "waiting" })])).toMatchObject({ state: "waiting", waitingFor: [] });
  });

  it("queued 且 classify 得 waiting：holding，帶它的擋住者", () => {
    const all = [open(3), open(8)];
    const r = loaded({ 3: rel({ blocked_by: [8] }) });
    expect(blockerState(3, r, all)).toEqual({ state: "holding", waitingFor: [8], box: "實作" });
  });

  it("queued 且 classify 得 unknown 或 pending：unlinked，空", () => {
    const all = [open(3)];
    expect(blockerState(3, loaded({}), all)).toMatchObject({ state: "unlinked", waitingFor: [] });
    expect(blockerState(3, { phase: "loading" }, all)).toMatchObject({ state: "unlinked", waitingFor: [] });
  });

  it("queued 且 classify 得 free：queued，空", () => {
    expect(blockerState(3, rels, [open(3)])).toMatchObject({ state: "queued", waitingFor: [] });
  });

  it("waitingFor 由小到大", () => {
    const all = [open(3), open(9), open(4)];
    expect(blockerState(3, loaded({ 3: rel({ blocked_by: [9, 4] }) }), all).waitingFor).toEqual([4, 9]);
  });

  it("A 擋 B、B 擋 A：不無限遞迴，兩邊都是 holding", () => {
    const all = [open(1), open(2)];
    const r = loaded({ 1: rel({ blocked_by: [2] }), 2: rel({ blocked_by: [1] }) });
    const v = waitingOn(all[0]!, r, all);
    expect(v).toEqual({
      kind: "waiting",
      blockers: [{ number: 2, via: "self", box: "實作", state: "holding", waitingFor: [1] }],
    });
  });

  it("沒有憑證、讀取失敗、還沒讀到：擋住者是 unlinked，空", () => {
    const all = [open(3)];
    const none: RelationsInput[] = [
      { phase: "loaded", status: "no-credential", relations: {} },
      { phase: "failed", reason: "502" },
      { phase: "loading" },
    ];
    for (const r of none) expect(blockerState(3, r, all)).toMatchObject({ state: "unlinked", waitingFor: [] });
  });
});
