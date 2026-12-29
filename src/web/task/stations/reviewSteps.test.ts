import { describe, expect, it } from "vitest";
import type { GateSettings, Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { reviewSteps } from "./reviewSteps.ts";

const note = (commit: string, at: string) => ({ body: `風險 ${commit}`, at, commit });
const round = (commit: string, at: string | null) => ({
  commit,
  risk_note: at === null ? null : note(commit, at),
  evidence: null,
  evidence_valid: false,
});
const pull = (number: number, rounds: ReturnType<typeof round>[], head = rounds[0]?.commit ?? "", state = "open") => ({
  number,
  state,
  head_sha: head,
  rounds,
  risk_note: rounds[0]?.risk_note ?? null,
  evidence: null,
  evidence_valid: false,
});
const row = (n: number, started_at: string, result: RunRow["result"] = "success"): RunRow => ({
  n,
  station: "審查",
  started_at,
  result,
  log: "saved",
  duration_ms: null,
  tokens: null,
  tokens_high: false,
  duration_high: false,
  repeated_failure: false,
});

function task(over: { pulls?: unknown[]; box?: string; state?: string; decisions?: unknown[]; note?: unknown }): Task {
  return {
    number: 2470,
    status_labels: ["fac-review-clean"],
    gate_labels: [],
    place: { box: over.box ?? "驗證", state: over.state ?? "queued", since: null },
    waiting_note: over.note,
    pulls: over.pulls ?? [],
    decisions: over.decisions ?? [],
  } as unknown as Task;
}

const titles = (r: ReturnType<typeof reviewSteps>, i: number) => r.rounds[i]?.steps.map((s) => s.title);

const T1 = "2026-12-01T01:00:00Z";
const T2 = "2026-12-02T01:00:00Z";
const twoRounds = () => pull(1, [round("23feac9aaaa", T2), round("4ff73a2bbbb", T1)]);

describe("reviewSteps", () => {
  it("#2470 形狀：兩份風險說明有第 1 輪與第 2 輪，各自執行紀錄、風險說明", () => {
    const rows = [row(1, "2026-12-01T00:30:00Z"), row(2, "2026-12-02T00:30:00Z")];
    const r = reviewSteps(task({ pulls: [twoRounds()] }), rows);
    expect(r.rounds.map((x) => x.n)).toEqual([1, 2]);
    expect(titles(r, 0)).toEqual(["執行紀錄", "程式檢查結果"]);
    expect(titles(r, 1)).toEqual(["執行紀錄", "程式檢查結果"]);
    expect(r.rounds[0]?.steps[1]?.round?.commit.slice(0, 7)).toBe("4ff73a2");
    expect(r.rounds[1]?.steps[1]?.round?.commit.slice(0, 7)).toBe("23feac9");
    expect(r.rounds[1]?.steps[0]?.runN).toBe(2);
    expect(r.rounds.flatMap((x) => x.steps).every((s) => s.state === "done")).toBe(true);
  });

  it("只有一份風險說明只有第 1 輪", () => {
    const r = reviewSteps(task({ pulls: [pull(1, [round("4ff73a2bbbb", T1)])] }), []);
    expect(r.rounds).toHaveLength(1);
    expect(titles(r, 0)).toEqual(["程式檢查結果"]);
  });

  it("新 head 推了而還沒有風險說明：最後多一輪，沒有風險說明，待派工是 current", () => {
    const t = task({ pulls: [pull(1, [round("4ff73a2bbbb", T1)], "9999999cccc")], box: "審查" });
    const r = reviewSteps(t, [row(1, "2026-12-01T00:30:00Z")]);
    expect(r.rounds).toHaveLength(2);
    expect(titles(r, 1)).toEqual(["待派工"]);
    expect(r.rounds[1]?.steps[0]?.state).toBe("current");
    expect(titles(r, 1)).not.toContain("程式檢查結果");
  });

  it("正在跑：最後一步是 current 的執行紀錄", () => {
    const t = task({ pulls: [pull(1, [round("4ff73a2bbbb", T1)], "9999999cccc")], box: "審查", state: "running" });
    const r = reviewSteps(t, [row(2, "2026-12-03T00:00:00Z")]);
    const last = r.rounds.at(-1)?.steps.at(-1);
    expect(last?.title).toBe("執行紀錄");
    expect(last?.state).toBe("current");
    expect(last?.runN).toBe(2);
  });

  it("停在審查關卡等廠主：沒有決定那一步，風險說明標 waiting，等你帶 since", () => {
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "審查關卡" }), []);
    expect(titles(r, 0)).toEqual(["程式檢查結果"]);
    expect(titles(r, 1)).toEqual(["程式檢查結果"]);
    const s =r.rounds[1]?.steps[0];
    expect(s?.waiting).toBe(true);
    expect(s?.time).toEqual({ at: Date.parse(T2), note: { prefix: "等你", since: Date.parse(T2) } });
    expect(r.rounds[1]?.time?.running).toBe(true);
  });

  it("審查那一格是自動過：內容出來之後決定寫自動核准", () => {
    const settings = { status: "ok", cells: { review: "auto" }, presets: [] } as unknown as GateSettings;
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "審查關卡" }), [], settings);
    expect(titles(r, 1)).toEqual(["程式檢查結果", "決定"]);
    expect(r.rounds[1]?.steps[1]?.auto).toBe(true);
    expect(r.rounds[1]?.steps[0]?.waiting).toBe(false);
  });

  it("審查那一格是停：等廠主時沒有決定那一步", () => {
    const settings = { status: "ok", cells: { review: "stop" }, presets: [] } as unknown as GateSettings;
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "審查關卡" }), [], settings);
    expect(titles(r, 1)).toEqual(["程式檢查結果"]);
  });

  it.each(["loading", "failed"] as const)("主任務是 %s：決定那一步帶 unknown，沒有 auto、沒有 waiting", (gate) => {
    const settings = { status: "ok", cells: { review: "auto" }, presets: [] } as unknown as GateSettings;
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "審查關卡" }), [], settings, null, gate);
    expect(titles(r, 1)).toEqual(["程式檢查結果", "決定"]);
    expect(r.rounds[1]?.steps[0]?.waiting).toBe(false);
    const d =r.rounds[1]?.steps[1];
    expect(d?.unknown).toBe(gate);
    expect(d?.auto).toBeUndefined();
    expect(d?.state).toBe("current");
    expect(d?.key).toBe("2-決定");
  });

  it("主任務不是已知而關卡設定是停：不給 waiting，決定那一步帶 unknown", () => {
    const settings = { status: "ok", cells: { review: "stop" }, presets: [] } as unknown as GateSettings;
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "審查關卡" }), [], settings, null, "loading");
    expect(r.rounds[1]?.steps[0]?.waiting).toBe(false);
    expect(r.rounds[1]?.steps[1]?.unknown).toBe("loading");
  });

  it("主任務不是已知而已有決定紀錄：照舊寫決定", () => {
    const settings = { status: "ok", cells: { review: "auto" }, presets: [] } as unknown as GateSettings;
    const decisions = [{ station: "review", at: "2026-12-02T01:23:04Z", what: "", result: "看過了", who: "owner" }];
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "審查關卡", decisions }), [], settings, null, "failed");
    const d = r.rounds[1]?.steps[1];
    expect(d?.decision).toBeDefined();
    expect(d?.unknown).toBeUndefined();
  });

  it("主任務不是已知而 settings 讀不到：照舊", () => {
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "審查關卡" }), [], null, null, "loading");
    expect(r.rounds[1]?.steps[0]?.waiting).toBe(true);
    expect(titles(r, 1)).toEqual(["程式檢查結果"]);
  });

  it("主任務是已知：與不帶第五個參數相同", () => {
    const settings = { status: "ok", cells: { review: "auto" }, presets: [] } as unknown as GateSettings;
    const t = task({ pulls: [twoRounds()], box: "審查關卡" });
    expect(reviewSteps(t, [], settings, null, "known")).toEqual(reviewSteps(t, [], settings, null));
  });

  it("已經決定過：決定是 done，等了多久從風險說明算", () => {
    const decisions = [{ station: "review", at: "2026-12-02T01:23:04Z", what: "", result: "看過了", who: "owner" }];
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "驗證關卡", decisions }), []);
    expect(titles(r, 1)).toEqual(["程式檢查結果", "決定"]);
    expect(r.rounds[1]?.steps[1]?.state).toBe("done");
    expect(r.rounds[1]?.steps[1]?.time?.note).toEqual({ prefix: "等了", ms: 23 * 60000 + 4000 });
    expect(r.rounds[1]?.steps[0]?.waiting).toBe(false);
  });

  it.each([
    ["關卡設定是停", { status: "ok", cells: { review: "stop" }, presets: [] } as unknown as GateSettings],
    ["關卡設定讀不到", null],
  ])("還停在審查關卡、說明之後有一則決定、%s：照樣等廠主，不畫決定那一步", (_name, settings) => {
    const decisions = [{ station: "review", at: "2026-12-02T01:23:04Z", what: "", result: "先不往下走", who: "owner" }];
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "審查關卡", decisions }), [], settings);
    expect(titles(r, 1)).toEqual(["程式檢查結果"]);
    const s = r.rounds[1]?.steps[0];
    expect(s?.waiting).toBe(true);
    expect(s?.time).toEqual({ at: Date.parse(T2), note: { prefix: "等你", since: Date.parse(T2) } });
    expect(r.rounds[1]?.time?.running).toBe(true);
  });

  it("離開審查關卡之後，那一則決定照舊畫決定那一步，沒有按鈕", () => {
    const decisions = [{ station: "review", at: "2026-12-02T01:23:04Z", what: "", result: "先不往下走", who: "owner" }];
    const settings = { status: "ok", cells: { review: "stop" }, presets: [] } as unknown as GateSettings;
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "驗證", decisions }), [], settings);
    expect(titles(r, 1)).toEqual(["程式檢查結果", "決定"]);
    expect(r.rounds[1]?.steps[0]?.waiting).toBe(false);
    expect(r.rounds[1]?.steps[1]?.decision?.result).toBe("先不往下走");
  });

  it("沒有 Decision 紀錄而且關卡不是自動：不出現決定那一步", () => {
    const r = reviewSteps(task({ pulls: [twoRounds()], box: "驗證關卡" }), []);
    expect(titles(r, 1)).toEqual(["程式檢查結果"]);
  });

  it("待派工與執行紀錄帶時間，讀不到的空著", () => {
    const rows = [{ ...row(1, "2026-12-01T00:30:00Z"), duration_ms: 67000 }, row(2, "2026-12-02T00:30:00Z")];
    const r = reviewSteps(task({ pulls: [twoRounds()] }), rows);
    // 第 1 輪讀不到開頭：沒有 waited。第 2 輪等了很久：有 waited，待派工那一步不畫。
    const run1 = r.rounds[0]?.steps[0];
    expect(run1?.time).toEqual({ at: Date.parse("2026-12-01T00:30:00Z"), note: { prefix: "", ms: 67000 } });
    expect(r.rounds[1]?.steps[0]?.time?.note).toBeNull();
    expect(r.rounds[1]?.steps[0]?.time?.waited).toBe(Date.parse("2026-12-02T00:30:00Z") - Date.parse(T1));
    expect(r.rounds.flatMap((x) => x.steps).some((s) => s.title === "待派工")).toBe(false);
    expect(r.rounds[1]?.time?.from).toBe(Date.parse(T1));
  });

  it("兩個 PR 的輪合在一起照時間排", () => {
    const a = pull(1, [round("aaaaaaa1", "2026-12-03T00:00:00Z"), round("aaaaaaa0", "2026-12-01T00:00:00Z")]);
    const b = pull(2, [round("bbbbbbb0", "2026-12-02T00:00:00Z")]);
    const r = reviewSteps(task({ pulls: [a, b] }), []);
    expect(r.rounds.map((x) => x.steps[0]?.pull?.number)).toEqual([1, 2, 1]);
  });

  it("沒有任何輪也沒有輪列：回空的輪", () => {
    expect(reviewSteps(task({}), []).rounds).toEqual([]);
    expect(reviewSteps(task({ pulls: [pull(1, [])], box: "驗證" }), []).rounds).toEqual([]);
    expect(reviewSteps({ number: 1 } as unknown as Task, []).rounds).toEqual([]);
  });
});
