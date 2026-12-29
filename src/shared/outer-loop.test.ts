import { describe, expect, it } from "vitest";
import { buildOuterView, OUTER_STATIONS, outerWaiting, parseOuterState, type OuterTaskRef, type OuterView } from "./outer-loop.ts";

const open = (number: number, labels: string[] = [], created_at = "2026-12-28T01:00:00Z"): OuterTaskRef => ({
  number,
  labels: ["fac-outer", ...labels],
  created_at,
});

const suggestion = (over: Record<string, unknown> = {}) => ({
  title: "把秒數調到 40",
  files: [".factory/contract.json"],
  before: "等 30 秒",
  after: "等 40 秒",
  problem: 0,
  unsure_scaffold: false,
  version: "abcd1234",
  decision: null,
  ...over,
});

const state = (stage: string, over: Record<string, unknown> = {}) => ({
  issue: 90,
  stage,
  since: "2026-12-21",
  next_due: "2027-01-04",
  started: "2026-12-28T02:00:00Z",
  ...over,
});

function view(openTasks: OuterTaskRef[], states: { issue: number; raw: unknown }[]): OuterView {
  const r = buildOuterView({ open: openTasks, states });
  if (!r.ok) throw new Error(r.reason);
  return r.view;
}
const one = (stage: string, over: Record<string, unknown> = {}, task: OuterTaskRef[] = [open(90)]) =>
  view(task, [{ issue: 90, raw: state(stage, over) }]);
const upTo = (name: (typeof OUTER_STATIONS)[number]) => OUTER_STATIONS.slice(0, OUTER_STATIONS.indexOf(name) + 1);

describe("phase、停在哪一站、能不能再啟動", () => {
  it("never：沒有任務、沒有狀態檔", () => {
    const v = view([], []);
    expect(v).toMatchObject({ phase: "never", station: null, reached: [], can_start: true, issue: null, last_started: null, count: 0 });
  });

  it("waiting：任務開著、沒有狀態檔", () => {
    const v = view([open(91, [], "2026-12-29T03:00:00Z")], []);
    expect(v).toMatchObject({
      phase: "waiting",
      station: null,
      reached: [],
      can_start: false,
      issue: 91,
      opened_at: "2026-12-29T03:00:00Z",
      last_started: "2026-12-29T03:00:00Z",
    });
  });

  it("finding：前三站一起走到", () => {
    const v = one("find");
    expect(v).toMatchObject({ phase: "finding", station: "找問題", reached: upTo("分層級"), can_start: false });
  });

  it("deciding：decide", () => {
    expect(one("decide")).toMatchObject({ phase: "deciding", station: "決定", reached: upTo("決定"), can_start: false });
  });

  it("deciding：find 帶 rewrite", () => {
    expect(one("find", { rewrite: 2 })).toMatchObject({ phase: "deciding", station: "決定", rewrite: 2 });
  });

  it.each([
    ["apply", "applying"],
    ["different", "different"],
    ["merging", "merging"],
  ])("%s：停在進行", (stage, phase) => {
    expect(one(stage)).toMatchObject({ phase, station: "進行", reached: [...OUTER_STATIONS], can_start: false });
  });

  it("merging：任務已經關掉（PR 合併時關的）照樣是 merging，可以再啟動", () => {
    expect(one("merging", {}, [])).toMatchObject({ phase: "merging", can_start: true });
  });

  it.each(["done", "dropped"])("%s：六站都走完", (stage) => {
    expect(one(stage, {}, [])).toMatchObject({ phase: "done", station: null, reached: [...OUTER_STATIONS], can_start: true });
  });

  it("nothing：停在開任務", () => {
    expect(one("nothing", {}, [])).toMatchObject({ phase: "nothing", station: "開任務", reached: upTo("開任務"), can_start: true });
  });

  it("failed：停在 stopped_at", () => {
    const v = one("failed", { stopped_at: "找問題", reason: "工人失敗了" }, []);
    expect(v).toMatchObject({ phase: "failed", station: "找問題", reached: ["找問題"], reason: "工人失敗了", can_start: true });
  });

  it("failed：stopped_at 認不得，不猜是哪一站", () => {
    expect(one("failed", { stopped_at: "別的" }, [])).toMatchObject({ phase: "failed", station: null, reached: [] });
  });

  it.each([
    ["find", {}, "找問題"],
    ["find", { rewrite: 1 }, "決定"],
    ["decide", {}, "決定"],
    ["apply", {}, "進行"],
    ["different", {}, "進行"],
  ])("closed：任務關了而 stage 是 %s %o，停在原處", (stage, over, station) => {
    expect(one(stage as string, over as Record<string, unknown>, [])).toMatchObject({ phase: "closed", station, can_start: true, count: 0 });
  });
});

describe("哪一次算最近一次", () => {
  it("開著的任務裡編號最大的那一筆", () => {
    const v = view(
      [open(90), open(95)],
      [
        { issue: 90, raw: state("decide") },
        { issue: 95, raw: state("apply") },
        { issue: 99, raw: state("done", { started: "2026-12-29T00:00:00Z" }) },
      ],
    );
    expect(v).toMatchObject({ issue: 95, phase: "applying", last_started: "2026-12-29T00:00:00Z" });
  });

  it("沒有開著的：started 最晚的那一份", () => {
    const v = view(
      [],
      [
        { issue: 99, raw: state("nothing", { started: "2026-12-01T00:00:00Z" }) },
        { issue: 90, raw: state("done", { started: "2026-12-20T00:00:00Z" }) },
      ],
    );
    expect(v).toMatchObject({ issue: 90, phase: "done", opened_at: null, last_started: "2026-12-20T00:00:00Z" });
  });

  it("開著的任務沒有狀態檔：不拿舊的那一份頂替", () => {
    const v = view([open(100)], [{ issue: 90, raw: state("done") }]);
    expect(v).toMatchObject({ issue: 100, phase: "waiting", suggestions: [], find: null });
  });
});

describe("壞掉的資料", () => {
  it("stage 認不得回 ok: false", () => {
    const r = buildOuterView({ open: [], states: [{ issue: 90, raw: state("???") }] });
    expect(r).toEqual({ ok: false, reason: "狀態檔 90.json 的 stage 認不得" });
  });

  it("不是物件回 ok: false", () => {
    expect(buildOuterView({ open: [], states: [{ issue: 90, raw: [1] }] }).ok).toBe(false);
  });

  it("欄位缺了或型別不對，那一格是 null 或空的", () => {
    const v = view(
      [open(90)],
      [
        {
          issue: 90,
          raw: {
            stage: "decide",
            since: 5,
            find: { problems: [{ title: 3, kind: "別的", count: "六", sources: "沒有", level: "x" }, null] },
            suggestions: [{ files: [1, "a.md"], problem: "0" }, "壞的"],
            apply: "壞的",
          },
        },
      ],
    );
    expect(v.since).toBeNull();
    expect(v.started).toBeNull();
    expect(v.apply).toBeNull();
    // 位置要留著：problem 與建議的編號照順序指。
    expect(v.find!.problems).toHaveLength(2);
    expect(v.find!.problems[0]).toEqual({
      title: null,
      station: null,
      kind: null,
      count: null,
      investigate: null,
      sources: [],
      cause: null,
      level: null,
    });
    expect(v.suggestions).toHaveLength(2);
    expect(v.suggestions[0]).toMatchObject({ title: null, files: ["a.md"], problem: null, unsure_scaffold: false, version: null });
  });

  it("派工內部用的欄位不帶出去", () => {
    const v = one("decide", { suggestions: [suggestion({ key: "站|題" })], dropped: ["x"], reported: { a: "b" } });
    expect(v.suggestions[0]).not.toHaveProperty("key");
    expect(v).not.toHaveProperty("dropped");
    expect(v).not.toHaveProperty("reported");
  });

  it("parseOuterState 用檔名的編號", () => {
    expect(parseOuterState(7, state("find"))!.issue).toBe(7);
  });
});

describe("要不要決定", () => {
  const two = { suggestions: [suggestion(), suggestion({ title: "第二個" })] };
  const parsed = (stage: string, over: Record<string, unknown> = {}) => parseOuterState(90, state(stage, over))!;

  it("兩個都沒決定：count 2", () => {
    expect(outerWaiting(parsed("decide", two), [])).toEqual({ waiting: "decide", count: 2 });
  });

  it("有 decision 的不算", () => {
    const s = parsed("decide", { suggestions: [suggestion({ decision: "approved" }), suggestion()] });
    expect(outerWaiting(s, [])).toEqual({ waiting: "decide", count: 1 });
  });

  it.each(["approve", "decline", "return"])("任務上有 fac-outer-%s-1-<版本> 的不算", (word) => {
    expect(outerWaiting(parsed("decide", two), [`fac-outer-${word}-1-abcd1234`])).toEqual({ waiting: "decide", count: 1 });
  });

  it("舊版本或沒帶版本的標籤派工不認，照算", () => {
    const labels = ["fac-outer-approve-1", "fac-outer-approve-2-00000000"];
    expect(outerWaiting(parsed("decide", two), labels)).toEqual({ waiting: "decide", count: 2 });
  });

  it("正在重寫的那一個不算", () => {
    expect(outerWaiting(parsed("find", { ...two, rewrite: 1 }), [])).toEqual({ waiting: "decide", count: 1 });
  });

  it("都送出了就不用", () => {
    const labels = ["fac-outer-approve-1-abcd1234", "fac-outer-decline-2-abcd1234"];
    expect(outerWaiting(parsed("decide", two), labels)).toEqual({ waiting: null, count: 0 });
  });

  it("different：沒有選擇標籤就要決定", () => {
    expect(outerWaiting(parsed("different"), [])).toEqual({ waiting: "different", count: 0 });
  });

  it.each(["fac-outer-keep-approved", "fac-outer-keep-all", "fac-outer-drop"])("different：貼了 %s 就不用", (label) => {
    expect(outerWaiting(parsed("different"), [label])).toEqual({ waiting: null, count: 0 });
  });

  it.each(["find", "apply", "merging", "done", "nothing", "dropped", "failed"])("%s：不用", (stage) => {
    expect(outerWaiting(parsed(stage, two), [])).toEqual({ waiting: null, count: 0 });
  });

  it("沒有狀態檔：不用", () => {
    expect(outerWaiting(null, [])).toEqual({ waiting: null, count: 0 });
  });

  it("畫面資料的 count 跟著任務上的標籤", () => {
    expect(one("decide", two, [open(90, ["fac-outer-approve-1-abcd1234"])]).count).toBe(1);
  });
});

describe("送出了、派工還沒處理：從標籤看得出來", () => {
  const two = { suggestions: [suggestion(), suggestion()] };

  it("決定的標籤變成那一個建議的 decision", () => {
    const v = one("decide", two, [open(90, ["fac-outer-decline-1-abcd1234", "fac-outer-return-2-abcd1234"])]);
    expect(v.suggestions.map((s) => s.decision)).toEqual(["declined", "returned"]);
  });

  it("兩個決定都貼上時，核准優先（跟派工一樣）", () => {
    const v = one("decide", two, [open(90, ["fac-outer-decline-1-abcd1234", "fac-outer-approve-1-abcd1234"])]);
    expect(v.suggestions[0]!.decision).toBe("approved");
  });

  it("狀態檔已經有決定的照狀態檔", () => {
    const s = { suggestions: [suggestion({ decision: "declined" })] };
    expect(one("decide", s, [open(90, ["fac-outer-approve-1-abcd1234"])]).suggestions[0]!.decision).toBe("declined");
  });

  it("三個選擇的標籤變成 choice", () => {
    expect(one("different", {}, [open(90, ["fac-outer-keep-all"])]).choice).toBe("keep-all");
    expect(one("different").choice).toBeNull();
  });
});
