import { describe, expect, it } from "vitest";
import type { Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { triageSteps } from "./triageSteps.ts";

const ev = (label: string, action: "labeled" | "unlabeled", at: string) => ({ label, action, at, actor: "u" });
const comment = (body: string, at: string, extra: Record<string, unknown> = {}) => ({
  body,
  at,
  station: "分辨",
  presumed: false,
  impersonated: false,
  ...extra,
});
const row = (n: number, started_at: string, result: RunRow["result"] = "success"): RunRow => ({
  n,
  station: "分辨",
  started_at,
  result,
  log: "saved",
  duration_ms: null,
  tokens: null,
  tokens_high: false,
  duration_high: false,
  repeated_failure: false,
});

const ROUTE = "路線：簡單\n理由";
const QUESTION = "### 問題 1：要不要\n\n| 選項 | 做法 | 影響 |\n|---|---|---|\n| A | a | x |\n\n建議：A。";

function task(over: {
  events?: unknown[];
  comments?: unknown[];
  labels?: string[];
  place?: unknown;
  note?: unknown;
  noStation?: boolean;
}): Task {
  return {
    number: 1,
    status_labels: over.labels ?? ["fac-ready"],
    place: over.place ?? { box: "實作", state: "queued", since: null },
    waiting_note: over.note,
    line: {
      stations: over.noStation
        ? []
        : [{ station: "分辨", visited: true, current: false, skill: "", label_events: over.events ?? [], comments: over.comments ?? [], dispatch: null, trace: null }],
    },
  } as unknown as Task;
}

const titles = (t: ReturnType<typeof triageSteps>, i: number) => t.rounds[i]?.steps.map((s) => s.title);

describe("triageSteps", () => {
  it("先放著之後開始：第 1 輪是待開工、待派工、執行紀錄、路線說明", () => {
    const t = task({
      events: [
        ev("fac-needs-decision", "labeled", "2026-12-01T00:00:00Z"),
        ev("fac-needs-decision", "unlabeled", "2026-12-02T00:00:00Z"),
        ev("fac-triage", "labeled", "2026-12-02T00:00:00Z"),
        ev("fac-triage", "unlabeled", "2026-12-02T01:00:00Z"),
      ],
      comments: [comment(ROUTE, "2026-12-02T01:00:00Z")],
    });
    const r = triageSteps(t, [row(1, "2026-12-02T00:10:00Z")]);
    expect(r.rounds).toHaveLength(1);
    expect(titles(r, 0)).toEqual(["待開工", "執行紀錄", "路線說明"]);
    expect(r.rounds[0]?.steps.every((s) => s.state === "done")).toBe(true);
    expect(r.note).toBeNull();
  });

  it("問過廠主又回來：第 1 輪以問題收尾，第 2 輪是待派工、執行紀錄、路線說明", () => {
    for (const ask of ["fac-needs-info", "fac-needs-decision"]) {
      const t = task({
        events: [
          ev("fac-triage", "labeled", "2026-12-01T00:00:00Z"),
          ev("fac-triage", "unlabeled", "2026-12-01T01:00:00Z"),
          ev(ask, "labeled", "2026-12-01T01:00:00Z"),
          ev(ask, "unlabeled", "2026-12-03T00:00:00Z"),
          ev("fac-triage", "labeled", "2026-12-03T00:00:00Z"),
          ev("fac-triage", "unlabeled", "2026-12-03T02:00:00Z"),
        ],
        comments: [comment(QUESTION, "2026-12-01T01:00:00Z"), comment(ROUTE, "2026-12-03T02:00:00Z")],
      });
      const r = triageSteps(t, [row(1, "2026-12-01T00:10:00Z"), row(2, "2026-12-03T00:10:00Z")]);
      expect(r.rounds.map((x) => x.n)).toEqual([1, 2]);
      expect(titles(r, 0)).toEqual(["執行紀錄", "問題"]);
      expect(titles(r, 1)).toEqual(["執行紀錄", "路線說明"]);
      expect(r.rounds[0]?.steps.at(-1)?.state).toBe("done");
    }
  });

  it("一開始就直接跑：沒有待開工", () => {
    const t = task({
      events: [ev("fac-triage", "labeled", "2026-12-01T00:00:00Z"), ev("fac-triage", "unlabeled", "2026-12-01T01:00:00Z")],
      comments: [comment(ROUTE, "2026-12-01T01:00:00Z")],
    });
    expect(titles(triageSteps(t, [row(1, "2026-12-01T00:10:00Z")]), 0)).toEqual(["執行紀錄", "路線說明"]);
  });

  it("還停在先放著：只有待開工，而且是目前這一步", () => {
    const t = task({
      labels: ["fac-needs-decision"],
      place: { box: "待裁決", state: "waiting", since: null },
      events: [ev("fac-needs-decision", "labeled", "2026-12-01T00:00:00Z")],
    });
    const r = triageSteps(t, []);
    expect(r.rounds).toMatchObject([{ n: 1, steps: [{ key: "1-待開工", title: "待開工", state: "current" }] }]);
  });

  it("跑過了、現在在分辨站沒在跑也沒失敗：待派工是目前這一步，排在執行紀錄後面", () => {
    const t = task({
      labels: ["fac-triage"],
      place: { box: "分辨", state: "queued", since: null },
      events: [ev("fac-triage", "labeled", "2026-12-01T00:00:00Z")],
    });
    const r = triageSteps(t, [row(1, "2026-12-01T00:10:00Z", "success")]);
    expect(r.rounds[0]?.steps.map((s) => [s.title, s.state])).toEqual([
      ["執行紀錄", "done"],
      ["待派工", "current"],
    ]);
    expect(new Set(r.rounds[0]?.steps.map((s) => s.key)).size).toBe(2);
  });

  it("執行紀錄那一步帶這一輪最後一次的輪號", () => {
    const t = task({
      events: [ev("fac-triage", "labeled", "2026-12-01T00:00:00Z"), ev("fac-triage", "unlabeled", "2026-12-01T01:00:00Z")],
      comments: [comment(ROUTE, "2026-12-01T01:00:00Z")],
    });
    const r = triageSteps(t, [row(3, "2026-12-01T00:10:00Z")]);
    expect(r.rounds[0]?.steps.find((s) => s.title === "執行紀錄")?.runN).toBe(3);
  });

  it("沒有站名註記的留言不出現：沒有路線說明那一步", () => {
    const t = task({
      events: [ev("fac-triage", "labeled", "2026-12-01T00:00:00Z"), ev("fac-triage", "unlabeled", "2026-12-01T01:00:00Z")],
      comments: [comment(ROUTE, "2026-12-01T01:00:00Z", { impersonated: true })],
    });
    expect(titles(triageSteps(t, [row(1, "2026-12-01T00:10:00Z")]), 0)).toEqual(["執行紀錄"]);
  });

  it("標籤不是剛好一個：回傳說明，步驟照常", () => {
    const t = task({
      labels: ["fac-ready", "fac-needs-spec"],
      events: [ev("fac-triage", "labeled", "2026-12-01T00:00:00Z"), ev("fac-triage", "unlabeled", "2026-12-01T01:00:00Z")],
      comments: [comment(ROUTE, "2026-12-01T01:00:00Z")],
    });
    const r = triageSteps(t, [row(1, "2026-12-01T00:10:00Z")]);
    expect(r.note).not.toBeNull();
    expect(titles(r, 0)).toEqual(["執行紀錄", "路線說明"]);
  });

  it("現在在分辨站、沒在跑：待派工是目前這一步", () => {
    const t = task({
      labels: ["fac-triage"],
      place: { box: "分辨", state: "queued", since: null },
      events: [ev("fac-triage", "labeled", "2026-12-01T00:00:00Z")],
    });
    const r = triageSteps(t, []);
    const at = Date.parse("2026-12-01T00:00:00Z");
    expect(r.rounds[0]?.steps).toEqual([
      {
        key: "1-待派工",
        title: "待派工",
        state: "current",
        from: at,
        to: Number.POSITIVE_INFINITY,
        time: { at, note: { prefix: "已等", since: at } },
      },
    ]);
  });

  it("正在跑：執行紀錄是目前這一步；失敗也是", () => {
    const ev1 = [ev("fac-triage", "labeled", "2026-12-01T00:00:00Z")];
    const running = task({ labels: ["fac-triage"], place: { box: "分辨", state: "running", since: null }, events: ev1 });
    const a = triageSteps(running, [row(1, "2026-12-01T00:10:00Z", null)]);
    expect(a.rounds[0]?.steps.find((s) => s.title === "執行紀錄")?.state).toBe("current");
    const failed = task({ labels: ["fac-triage"], place: { box: "分辨", state: "queued", since: null }, events: ev1 });
    const b = triageSteps(failed, [row(1, "2026-12-01T00:10:00Z", "failure")]);
    expect(b.rounds[0]?.steps.find((s) => s.title === "執行紀錄")?.state).toBe("current");
  });

  it("問題還沒有答案：是目前這一步", () => {
    const t = task({
      labels: ["fac-needs-info"],
      place: { box: "待補充", state: "waiting", since: null },
      events: [
        ev("fac-triage", "labeled", "2026-12-01T00:00:00Z"),
        ev("fac-triage", "unlabeled", "2026-12-01T01:00:00Z"),
        ev("fac-needs-info", "labeled", "2026-12-01T01:00:00Z"),
      ],
      comments: [comment(QUESTION, "2026-12-01T01:00:00Z")],
    });
    expect(triageSteps(t, [row(1, "2026-12-01T00:10:00Z")]).rounds[0]?.steps.at(-1)).toMatchObject({ key: "1-問題", title: "問題", state: "current" });
  });

  it("時間：有的步驟有開始時間與經過多久，輪的時間行從開頭到最後", () => {
    const t = task({
      events: [ev("fac-triage", "labeled", "2026-12-01T00:00:00Z"), ev("fac-triage", "unlabeled", "2026-12-01T01:00:00Z")],
      comments: [comment(ROUTE, "2026-12-01T01:00:00Z")],
    });
    const r = triageSteps(t, [{ ...row(1, "2026-12-01T00:10:00Z"), duration_ms: 67_000 }]);
    const [run, route] = r.rounds[0]?.steps ?? [];
    const at0 = Date.parse("2026-12-01T00:00:00Z");
    const at1 = Date.parse("2026-12-01T00:10:00Z");
    // 等了 10 分鐘整：做完的待派工不畫，waited 放在執行紀錄上。
    expect(run?.time).toEqual({ at: at1, note: { prefix: "", ms: 67_000 }, waited: 600_000 });
    expect(route?.time).toEqual({ at: Date.parse("2026-12-01T01:00:00Z"), note: null });
    expect(r.rounds[0]?.time).toEqual({ from: at0, to: Date.parse("2026-12-01T01:00:00Z"), running: false });
  });

  it("等了多久：9 分 59 秒沒有 waited，第 1 輪讀不到開頭沒有 waited，步驟裡沒有做完的待派工", () => {
    const mk = (labeledAt: string) =>
      task({
        events: [ev("fac-triage", "labeled", labeledAt), ev("fac-triage", "unlabeled", "2026-12-01T01:00:00Z")],
        comments: [comment(ROUTE, "2026-12-01T01:00:00Z")],
      });
    const short = triageSteps(mk("2026-12-01T00:00:01Z"), [row(1, "2026-12-01T00:10:00Z")]);
    expect(short.rounds[0]?.steps.find((s) => s.title === "執行紀錄")?.time).not.toHaveProperty("waited");
    expect(short.rounds[0]?.steps.some((s) => s.title === "待派工")).toBe(false);
    const noStart = triageSteps(task({ events: [], comments: [comment(ROUTE, "2026-12-01T01:00:00Z")] }), [row(1, "2026-12-01T00:10:00Z")]);
    expect(noStart.rounds[0]?.steps.find((s) => s.title === "執行紀錄")?.time).not.toHaveProperty("waited");
  });

  it("時間：正在跑的執行紀錄隨時鐘走，輪還沒結束", () => {
    const t = task({
      labels: ["fac-triage"],
      place: { box: "分辨", state: "running", since: null },
      events: [ev("fac-triage", "labeled", "2026-12-01T00:00:00Z")],
    });
    const r = triageSteps(t, [row(1, "2026-12-01T00:10:00Z", null)]);
    const at1 = Date.parse("2026-12-01T00:10:00Z");
    expect(r.rounds[0]?.steps.find((s) => s.title === "執行紀錄")?.time).toEqual({ at: at1, note: { prefix: "已經", since: at1 }, waited: 600_000 });
    expect(r.rounds[0]?.time.running).toBe(true);
  });

  it("時間：讀不到的時間空著。失敗又沒有 duration_ms 的輪列只有開始時間；第 1 輪讀不到開頭，輪的時間行空著", () => {
    const t = task({
      labels: ["fac-triage"],
      place: { box: "分辨", state: "queued", since: null },
      events: [],
      comments: [comment("隨便", "2026-12-01T00:20:00Z")],
    });
    const r = triageSteps(t, [row(1, "2026-12-01T00:10:00Z", "failure")]);
    const run = r.rounds[0]?.steps.find((s) => s.title === "執行紀錄");
    expect(run?.time).toEqual({ at: Date.parse("2026-12-01T00:10:00Z"), note: null });
    const wait = r.rounds[0]?.steps.find((s) => s.title === "待派工");
    expect(wait).toBeUndefined();
    expect(r.rounds[0]?.time.from).toBeNull();
  });

  it("沒有分辨站資料：空的輪", () => {
    expect(triageSteps(task({ noStation: true }), []).rounds).toEqual([]);
    expect(triageSteps(task({}), []).rounds).toEqual([]);
  });
});
