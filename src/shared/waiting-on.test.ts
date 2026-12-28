import { describe, expect, it } from "vitest";
import type { Box, Place, Relations, Task, TaskState } from "./model.ts";
import { blockerState, QUEUED_STATE, readRelations, sourceText, sourceWord, waitingOn, type RelationsInput } from "./waiting-on.ts";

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

describe("readRelations：只看這一筆自己的關聯讀不讀得到", () => {
  const t = open(7, { state: "running" });
  const stale: RelationsInput = { phase: "loaded", status: "ok", relations: {}, refreshFailed: true };

  it("讀到了：ok。進行中的任務也一樣判", () => {
    expect(readRelations(t, loaded({ 7: rel() }))).toBe("ok");
  });

  it("讀不到：failed（整批失敗、沒有憑證、這一筆 unreadable、重讀失敗過而沒有這一筆）", () => {
    expect(readRelations(t, { phase: "failed", reason: "502" })).toBe("failed");
    expect(readRelations(t, { phase: "loaded", status: "no-credential", relations: {} })).toBe("failed");
    expect(readRelations(t, loaded({ 7: rel({ status: "unreadable" }) }))).toBe("failed");
    expect(readRelations(t, stale)).toBe("failed");
  });

  it("還沒讀到：pending（讀取中、關聯比任務舊）", () => {
    expect(readRelations(t, { phase: "loading" })).toBe("pending");
    expect(readRelations(t, loaded({}))).toBe("pending");
  });
});

describe("母任務在等子任務", () => {
  const parentPlace: Partial<Place> = { box: "規格", blocker_station: false, awaiting_children: true, spec_blocks: null };
  const parent = (over: Partial<Place> = {}): T => open(1, { ...parentPlace, ...over });
  // 子任務：關了的、還開著的（預設實作站排隊）。
  const kid = (n: number, over: Partial<Place> = {}): T => open(n, { blocker_station: false, ...over });
  const kidsOf = (...ns: number[]) => loaded({ 1: rel({ children: ns }), ...Object.fromEntries(ns.map((n) => [n, rel({ parent: 1 })])) });

  it("0 筆開著（子任務都關了、沒有未合併的 PR）：free", () => {
    const all = [parent(), closed(2), closed(3)];
    expect(waitingOn(all[0]!, kidsOf(2, 3), all)).toEqual({ kind: "free" });
  });

  it("沒有掛任何子任務：free", () => {
    const all = [parent()];
    expect(waitingOn(all[0]!, kidsOf(), all)).toEqual({ kind: "free" });
  });

  it("1 筆開著：children，只列開著的，帶狀態", () => {
    const all = [parent(), closed(2), kid(3, { state: "running" })];
    const v = waitingOn(all[0]!, kidsOf(2, 3), all);
    const item = { number: 3, state: "running", waitingFor: [] };
    expect(v).toEqual({ kind: "children", open: [item], more: 0, all: [item] });
  });

  it("3 筆開著：全列，more 是 0", () => {
    const all = [parent(), kid(2), kid(3), kid(4)];
    const v = waitingOn(all[0]!, kidsOf(4, 2, 3), all);
    expect(v.kind === "children" && v.open.map((c) => c.number)).toEqual([2, 3, 4]);
    expect(v.kind === "children" && v.more).toBe(0);
  });

  it("4 筆開著：列編號最小的 3 筆，more 是 1", () => {
    const all = [parent(), kid(9), kid(5), kid(7), kid(6)];
    const v = waitingOn(all[0]!, kidsOf(9, 5, 7, 6), all);
    expect(v.kind === "children" && v.open.map((c) => c.number)).toEqual([5, 6, 7]);
    expect(v.kind === "children" && v.more).toBe(1);
    expect(v.kind === "children" && v.all?.map((c) => c.number)).toEqual([5, 6, 7, 9]);
  });

  it("關一筆，下次少一筆", () => {
    const before = [parent(), kid(2), kid(3), kid(4), kid(5)];
    const after = [parent(), kid(2), kid(3), kid(4), closed(5)];
    const a = waitingOn(before[0]!, kidsOf(2, 3, 4, 5), before);
    const b = waitingOn(after[0]!, kidsOf(2, 3, 4, 5), after);
    expect(a.kind === "children" && a.more).toBe(1);
    expect(b.kind === "children" && [b.open.length, b.more]).toEqual([3, 0]);
  });

  it("子任務停在待裁決：那一筆不帶來源，母任務不是等廠主", () => {
    const stopped: T & { status_labels: string[]; body: string } = {
      ...kid(2, { box: "待裁決", state: "waiting", stopped_from: "實作" }),
      status_labels: ["fac-needs-decision"],
      body: "要選",
    };
    const all = [parent(), stopped, kid(3)];
    const v = waitingOn(all[0]!, kidsOf(2, 3), all);
    expect(v.kind).toBe("children");
    expect(v.kind === "children" && v.open[0]).toEqual({ number: 2, state: "waiting", waitingFor: [] });
    expect(v.kind === "children" && v.open[1]).toEqual({ number: 3, state: "queued", waitingFor: [] });
    expect(QUEUED_STATE[v.kind]).toBe("holding");
  });

  it("子任務停在別的等廠主的框：一樣只有三個欄位", () => {
    const all = [parent(), kid(2, { box: "審查關卡", state: "waiting" })];
    const v = waitingOn(all[0]!, kidsOf(2), all);
    expect(v.kind === "children" && v.open[0]).toEqual({ number: 2, state: "waiting", waitingFor: [] });
  });

  it("子任務自己被擋：holding，帶它在等的那幾筆", () => {
    const all = [parent(), kid(2, { blocker_station: true }), kid(3)];
    const r = loaded({ 1: rel({ children: [2, 3] }), 2: rel({ parent: 1, blocked_by: [3] }), 3: rel({ parent: 1 }) });
    const v = waitingOn(all[0]!, r, all);
    expect(v.kind === "children" && v.open[0]).toMatchObject({ number: 2, state: "holding", waitingFor: [3] });
  });

  it("子任務不在清單裡：unlinked，沒有被省略", () => {
    const all = [parent(), kid(2)];
    const v = waitingOn(all[0]!, kidsOf(2, 40), all);
    expect(v.kind === "children" && v.open).toEqual([
      { number: 2, state: "queued", waitingFor: [] },
      { number: 40, state: "unlinked", waitingFor: [] },
    ]);
  });

  it("掛上的筆數少於塊數：spawning，不回 children", () => {
    const all = [parent({ spec_blocks: 5 }), kid(2), kid(3)];
    expect(waitingOn(all[0]!, kidsOf(2, 3), all)).toEqual({ kind: "spawning", got: 2, blocks: 5 });
  });

  it("掛上的筆數等於塊數：children。關掉的也算掛上的", () => {
    const all = [parent({ spec_blocks: 3 }), closed(2), closed(3), kid(4)];
    expect(waitingOn(all[0]!, kidsOf(2, 3, 4), all).kind).toBe("children");
  });

  it("塊數是 null 或 0：不判補開", () => {
    for (const blocks of [null, 0]) {
      const all = [parent({ spec_blocks: blocks }), kid(2)];
      expect(waitingOn(all[0]!, kidsOf(2), all).kind).toBe("children");
    }
  });

  it("子任務都關了，其中一筆的 task/N PR 還開著：merging", () => {
    const withPr = { ...closed(2), pulls: [{ branch: "task/2", state: "open" }] } as unknown as T;
    const all = [parent(), withPr, closed(3)];
    expect(waitingOn(all[0]!, kidsOf(2, 3), all)).toEqual({ kind: "merging" });
  });

  it("子任務都關了，PR 已合併或是別的分支：free", () => {
    const merged = { ...closed(2), pulls: [{ branch: "task/2", state: "merged" }] } as unknown as T;
    const other = { ...closed(3), pulls: [{ branch: "spec/3", state: "open" }] } as unknown as T;
    const all = [parent(), merged, other];
    expect(waitingOn(all[0]!, kidsOf(2, 3), all)).toEqual({ kind: "free" });
  });

  it("還有開著的子任務時，未合併的 PR 不算 merging", () => {
    const withPr = { ...closed(2), pulls: [{ branch: "task/2", state: "open" }] } as unknown as T;
    const all = [parent(), withPr, kid(3)];
    expect(waitingOn(all[0]!, kidsOf(2, 3), all).kind).toBe("children");
  });

  it("補開優先於等合併", () => {
    const withPr = { ...closed(2), pulls: [{ branch: "task/2", state: "open" }] } as unknown as T;
    const all = [parent({ spec_blocks: 4 }), withPr];
    expect(waitingOn(all[0]!, kidsOf(2), all).kind).toBe("spawning");
  });

  it("關係還在讀：pending", () => {
    const all = [parent()];
    expect(waitingOn(all[0]!, { phase: "loading" }, all)).toEqual({ kind: "pending" });
  });

  it("關係整份失敗、沒有憑證、這一筆讀不到：unknown 帶原因，不畫成沒在等", () => {
    const all = [parent(), kid(2)];
    expect(waitingOn(all[0]!, { phase: "failed", reason: "502" }, all)).toEqual({ kind: "unknown", reason: "502" });
    expect(waitingOn(all[0]!, { phase: "loaded", status: "no-credential", relations: {} }, all).kind).toBe("unknown");
    expect(waitingOn(all[0]!, loaded({ 1: rel({ status: "unreadable", reason: "GitHub 說不行" }) }), all)).toEqual({ kind: "unknown", reason: "GitHub 說不行" });
    expect(waitingOn(all[0]!, { phase: "loaded", status: "ok", relations: {}, refreshFailed: true }, all).kind).toBe("unknown");
  });

  it("不是排隊中的母任務：free（進行中的在跑）", () => {
    const all = [parent({ state: "running" }), kid(2)];
    expect(waitingOn(all[0]!, kidsOf(2), all)).toEqual({ kind: "free" });
  });

  it("awaiting_children 缺（舊快取）：照舊走 blocker 那條", () => {
    const old = open(1, { box: "規格", blocker_station: false });
    delete (old.place as Partial<Place>).awaiting_children;
    expect(waitingOn(old, kidsOf(2), [old, kid(2)])).toEqual({ kind: "free" });
  });

  it("母任務自己的 blocked-by 不改變母任務這一條的結果", () => {
    const all = [parent(), kid(2), kid(8)];
    const r = loaded({ 1: rel({ children: [2], blocked_by: [8] }), 2: rel({ parent: 1 }), 8: rel() });
    expect(waitingOn(all[0]!, r, all).kind).toBe("children");
  });

  it("三種新種類在 QUEUED_STATE 都是 holding", () => {
    expect([QUEUED_STATE.children, QUEUED_STATE.spawning, QUEUED_STATE.merging]).toEqual(["holding", "holding", "holding"]);
  });

  it("子任務本身也是母任務在等：只算一層，不無限遞迴", () => {
    const all = [parent(), kid(2, { box: "規格", awaiting_children: true }), kid(3)];
    const r = loaded({ 1: rel({ children: [2] }), 2: rel({ parent: 1, children: [3] }), 3: rel({ parent: 2 }) });
    const v = waitingOn(all[0]!, r, all);
    expect(v.kind === "children" && v.open[0]).toMatchObject({ number: 2, state: "holding", waitingFor: [3] });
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
