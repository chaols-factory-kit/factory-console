import { describe, expect, it } from "vitest";
import type { Place, Relations, Task } from "../../shared/model.ts";
import { subtaskView, titleIndex } from "../../shared/subtask.ts";
import { type BlockView, type RelationsInput, waitingOn } from "../../shared/waiting-on.ts";
import { cardFacts, NOTE_LABEL, NOTE_ORDER } from "./cardFacts.ts";

const SINCE = "2026-01-01T00:00:00Z";

const task = (n: number, over: Partial<Task> = {}, place: Partial<Place> = {}): Task =>
  ({
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [] },
    label_events: [],
    place: { box: "實作", state: "queued", since: null, blocker_station: true, stopped_from: null, ...place },
    pulls: [],
    severity: { level: "normal", labels: [], conflict: false },
    ...over,
  }) as unknown as Task;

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

// 照產線圖與抽屜的叫法組 ctx：view 由 waitingOn 分類（只有排隊的任務有），sub 由 subtaskView。
function facts(t: Task, relations: RelationsInput = loaded({ [t.number]: rel() }), all: Task[] = [t], auto = false) {
  const view: BlockView | undefined = t.place?.state === "queued" ? waitingOn(t, relations, all) : undefined;
  const titles = titleIndex(all);
  return cardFacts(t, { view, relations, auto, sub: subtaskView(t, titles, relations), titles, machines: null });
}

describe("第一行與外框", () => {
  it("編號、等級、狀態；還沒分級寫還沒分級", () => {
    const f = facts(task(7, { severity: { level: "important", labels: [], conflict: false } }));
    expect(f.number).toBe(7);
    expect(f.severity).toEqual({ level: "important", name: "重要" });
    expect(f.state).toEqual({ icon: "queued", place: "queued" });
    expect(facts(task(7, { severity: { level: null, labels: [], conflict: false } })).severity).toEqual({ level: null, name: "還沒分級" });
    expect(facts(task(7, {}, { state: "running" })).state).toEqual({ icon: "running", place: "running" });
  });

  it("等多久：待決定而且不在異常框才有，帶 since；異常框的另外標", () => {
    const waiting = facts(task(1, {}, { box: "審查關卡", state: "waiting", since: SINCE }));
    expect(waiting.age).toEqual({ since: SINCE });
    expect(waiting.anomaly).toBe(false);
    const odd = facts(task(1, {}, { box: "異常", state: "waiting", since: SINCE }));
    expect(odd.age).toBeNull();
    expect(odd.anomaly).toBe(true);
    const running = facts(task(1, {}, { state: "running", since: SINCE }));
    expect(running.age).toBeNull();
    expect(running.anomaly).toBe(false);
  });

  it("自動照外面給的", () => {
    const t = task(1, {}, { state: "waiting" });
    expect(facts(t, undefined, [t], true).auto).toBe(true);
    expect(facts(t).auto).toBe(false);
  });

  it("標題：子任務拿掉開頭，full 是原標題", () => {
    const parent = task(100, { title: "主任務的全名" });
    const child = task(101, { title: "demo-x 子任務 2：清單" });
    const f = facts(child, loaded({ 101: rel({ parent: 100 }), 100: rel() }), [parent, child]);
    expect(f.title).toEqual({ shown: "清單", full: "demo-x 子任務 2：清單", of: { number: 100, title: "主任務的全名" } });
  });

  it("合併中與確認是否在合併中", () => {
    const merging = task(1, { pulls: [{ number: 2, state: "open", queue: { position: 1, state: "QUEUED" } }] as never }, { box: "驗證關卡" });
    expect(facts(merging).merging).toBe(true);
    expect(facts(merging).checking).toBe(false);
    const checking = task(1, { queue_check: { status: "pending" } as never }, { box: "驗證關卡", state: "waiting" });
    expect(facts(checking).checking).toBe(true);
    expect(facts(checking).merging).toBe(false);
  });
});

describe("原因", () => {
  const busy = (): Task =>
    task(
      1,
      { status_labels: ["fac-review-flagged"], waiting_note: { code: "slots-full", reason: "並行的位子滿了，下一輪再派。", human: false } as never },
      { box: "審查關卡", state: "waiting" },
    );

  it("第三行的字加完整理由；照自動或親自判", () => {
    const t = busy();
    expect(facts(t, undefined, [t], true).reason).toEqual({ text: "工人忙線", hint: "並行的位子滿了，下一輪再派。", onState: false });
    expect(facts(t).reason).toBeNull();
  });

  it("合併佇列還沒定的沒有原因", () => {
    const t = busy();
    t.queue_check = { status: "pending" } as never;
    expect(facts(t, undefined, [t], true).reason).toBeNull();
  });

  it("等上線、上線中：原因是上線的字，第一行右邊已經寫了（onState）", () => {
    for (const [ship, text, state] of [
      ["waiting", "等上線", "queued"],
      ["running", "上線中", "running"],
    ] as const) {
      const f = facts(task(1, {}, { box: "上線", state, ship }));
      expect(f.ship).toBe(text);
      expect(f.reason).toEqual({ text, hint: undefined, onState: true });
    }
  });

  it("上線沒成功是待決定，第一行右邊寫等多久，原因另寫", () => {
    const f = facts(task(1, {}, { box: "上線", state: "waiting", ship: "failed" }));
    expect(f.reason).toEqual({ text: "上線沒成功，看留言", hint: undefined, onState: false });
  });
});

describe("規格與來源", () => {
  it("規格：只在規格框，寫 spec_stage 原字", () => {
    for (const stage of ["需求", "設計", "拆任務"] as const) expect(facts(task(1, {}, { box: "規格", spec_stage: stage })).stage).toBe(stage);
    expect(facts(task(1, {}, { box: "規格關卡", state: "waiting", spec_stage: "設計" })).stage).toBeNull();
    expect(facts(task(1, {}, { box: "規格" })).stage).toBeNull();
  });

  it("來源：產線圖整句與抽屜的內容出自同一筆；只在待裁決框", () => {
    const stopped = (from: Place["stopped_from"], body = ""): Task =>
      task(1, { status_labels: ["fac-needs-decision"], body }, { box: "待裁決", state: "waiting", stopped_from: from });
    expect(facts(stopped("分辨")).source).toEqual({ line: "來源：分辨站", detail: "分辨站" });
    expect(facts(stopped("分辨", "先放著，等廠主說開始。")).source).toEqual({ line: "待開工", detail: "待開工" });
    expect(facts(stopped("來源不明")).source).toEqual({ line: "來源不明", detail: "不明" });
    expect(facts(task(1, {}, { stopped_from: "分辨" })).source).toBeNull();
  });
});

describe("等待", () => {
  it("補開與等合併", () => {
    const parent = task(1, {}, { box: "規格", blocker_station: false, awaiting_children: true, spec_blocks: 5 });
    const spawning = facts(parent, loaded({ 1: rel({ children: [2, 3] }), 2: rel(), 3: rel() }), [parent, task(2), task(3)]);
    expect(spawning.progress).toEqual({ line: "等待規格站補開子任務 2/5", detail: "規格站補開子任務 2/5" });

    const done = task(2, { state: "closed", place: null, pulls: [{ number: 9, state: "open", branch: "task/2" }] as never });
    const p = task(1, {}, { box: "規格", blocker_station: false, awaiting_children: true, spec_blocks: 1 });
    const merging = facts(p, loaded({ 1: rel({ children: [2] }) }), [p, done]);
    expect(merging.progress).toEqual({ line: "子任務都關了，等合併", detail: "子任務都關了，等合併" });
  });

  it("擋住者全部列出，主任務掛的另外說", () => {
    const all = [task(7), task(1), task(2), task(3), task(4), task(5, {}, { state: "running" })];
    const f = facts(all[0]!, loaded({ 7: rel({ parent: 1, blocked_by: [2, 3, 4] }), 1: rel({ blocked_by: [5] }), 2: rel(), 3: rel(), 4: rel(), 5: rel() }), all);
    expect(f.blockers).toEqual([
      { number: 2, state: "queued", title: "#2" },
      { number: 3, state: "queued", title: "#3" },
      { number: 4, state: "queued", title: "#4" },
      { number: 5, state: "running", title: "#5（主任務掛的）" },
    ]);
  });

  it("超過三筆子任務：all 全列，shown 是前三筆加 more", () => {
    const parent = task(1, {}, { box: "規格", blocker_station: false, awaiting_children: true });
    const kids = [2, 3, 4, 5].map((n) => task(n, {}, { state: "running", blocker_station: false }));
    const f = facts(parent, loaded({ 1: rel({ children: [2, 3, 4, 5] }), 2: rel(), 3: rel(), 4: rel(), 5: rel() }), [parent, ...kids]);
    expect(f.children?.all.map((c) => c.number)).toEqual([2, 3, 4, 5]);
    expect(f.children?.shown.map((c) => c.number)).toEqual([2, 3, 4]);
    expect(f.children?.more).toBe(1);
    expect(f.children?.all[0]).toEqual({ number: 2, state: "running", title: "#2 進行中" });
    expect(f.subtasks).toBe("4 筆");
  });
});

describe("關聯、主任務與子任務", () => {
  it("關聯讀不到：排隊的產線圖也寫（onMap），其他的只有抽屜寫", () => {
    const failed: RelationsInput = { phase: "failed", reason: "502" };
    const queued = facts(task(1), failed);
    expect(queued.relations).toEqual({ state: "failed", line: "關聯讀取失敗", detail: "讀取失敗", onMap: true });
    expect(queued.parent).toBeNull();
    expect(queued.subtasks).toBeNull();
    expect(facts(task(1, {}, { state: "running" }), failed).relations).toEqual({ state: "failed", line: "關聯讀取失敗", detail: "讀取失敗", onMap: false });
  });

  it("關聯還沒讀到：pending", () => {
    expect(facts(task(1), { phase: "loading" }).relations).toEqual({ state: "pending", onMap: true });
    expect(facts(task(1, {}, { state: "waiting" }), { phase: "loading" }).relations).toEqual({ state: "pending", onMap: false });
    expect(facts(task(1)).relations).toBeNull();
  });

  it("主任務帶標題；主任務不在清單只有編號；子任務筆數含已關掉的", () => {
    const parent = task(100, { title: "主任務的全名" }, { state: "running" });
    const child = task(101, {}, { state: "running" });
    expect(facts(child, loaded({ 101: rel({ parent: 100 }) }), [parent, child]).parent).toEqual({ number: 100, title: "主任務的全名" });
    expect(facts(child, loaded({ 101: rel({ parent: 100 }) }), [child]).parent).toEqual({ number: 100, title: null });
    const closed = task(3, { state: "closed", place: null });
    expect(facts(parent, loaded({ 100: rel({ children: [3, 101] }) }), [parent, child, closed]).subtasks).toBe("2 筆");
    expect(facts(parent).subtasks).toBeNull();
  });

  it("欄位名與順序", () => {
    expect(NOTE_ORDER.map((k) => NOTE_LABEL[k])).toEqual(["原因", "規格", "來源", "等待", "等待", "等待子任務", "關聯", "主任務", "子任務"]);
    expect(new Set(NOTE_ORDER).size).toBe(Object.keys(NOTE_LABEL).length);
  });
});
