import { describe, expect, it } from "vitest";
import type { GateSettings, Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { verifySteps } from "./verifySteps.ts";

const ev = (commit: string, at: string) => ({ body: `證據 ${commit}`, at, commit });
const round = (commit: string, at: string | null) => ({
  commit,
  risk_note: null,
  evidence: at === null ? null : ev(commit, at),
  evidence_valid: at !== null,
});
const pull = (number: number, rounds: ReturnType<typeof round>[], head = rounds[0]?.commit ?? "", state = "open") => ({
  number,
  state,
  head_sha: head,
  rounds,
  risk_note: null,
  evidence: rounds[0]?.evidence ?? null,
  evidence_valid: false,
});
const row = (n: number, started_at: string, result: RunRow["result"] = "success"): RunRow => ({
  n,
  station: "驗證",
  started_at,
  result,
  log: "saved",
  duration_ms: null,
  tokens: null,
  tokens_high: false,
  duration_high: false,
  repeated_failure: false,
});
const decision = (at: string, who: string, result: string) => ({ station: "verify", at, what: "", result, who });

function task(over: { pulls?: unknown[]; box?: string; state?: string; decisions?: unknown[]; note?: unknown }): Task {
  return {
    number: 2470,
    status_labels: ["fac-evidence"],
    gate_labels: [],
    place: { box: over.box ?? "上線", state: over.state ?? "queued", since: null },
    waiting_note: over.note,
    pulls: over.pulls ?? [],
    decisions: over.decisions ?? [],
  } as unknown as Task;
}

const titles = (r: ReturnType<typeof verifySteps>, i: number) => r.rounds[i]?.steps.map((s) => s.title);

const T1 = "2026-12-01T01:00:00Z";
const T2 = "2026-12-02T01:00:00Z";
const twoRounds = () => pull(1, [round("23feac9aaaa", T2), round("4ff73a2bbbb", T1)]);

describe("verifySteps", () => {
  it("#2470 形狀：兩份證據有第 1 輪與第 2 輪，各自帶自己的 commit", () => {
    const rows = [row(1, "2026-12-01T00:30:00Z"), row(2, "2026-12-02T00:30:00Z")];
    const r = verifySteps(task({ pulls: [twoRounds()] }), rows);
    expect(r.rounds.map((x) => x.n)).toEqual([1, 2]);
    expect(titles(r, 0)).toEqual(["執行紀錄", "證據"]);
    expect(titles(r, 1)).toEqual(["執行紀錄", "證據"]);
    expect(r.rounds[0]?.steps[1]?.round?.commit.slice(0, 7)).toBe("4ff73a2");
    expect(r.rounds[1]?.steps[1]?.round?.commit.slice(0, 7)).toBe("23feac9");
    expect(r.rounds[1]?.steps[0]?.runN).toBe(2);
    // 第 1 輪讀不到開頭沒有 waited；第 2 輪等了 23 小時以上有 waited；步驟裡沒有做完的待派工。
    expect(r.rounds[0]?.steps[0]?.time).not.toHaveProperty("waited");
    expect(r.rounds[1]?.steps[0]?.time.waited).toBe(Date.parse("2026-12-02T00:30:00Z") - Date.parse(T1));
    expect(r.rounds.flatMap((x) => x.steps).some((s) => s.title === "待派工")).toBe(false);
    expect(r.rounds.flatMap((x) => x.steps).every((s) => s.state === "done")).toBe(true);
  });

  it("只有一份證據只有第 1 輪", () => {
    const r = verifySteps(task({ pulls: [pull(1, [round("4ff73a2bbbb", T1)])] }), []);
    expect(r.rounds).toHaveLength(1);
    expect(titles(r, 0)).toEqual(["證據"]);
  });

  it("最後一輪還沒有證據：多一輪，待派工是 current，沒有證據", () => {
    const t = task({ pulls: [pull(1, [round("4ff73a2bbbb", T1)], "9999999cccc")], box: "驗證" });
    const r = verifySteps(t, [row(1, "2026-12-01T00:30:00Z")]);
    expect(r.rounds).toHaveLength(2);
    expect(titles(r, 1)).toEqual(["待派工"]);
    expect(r.rounds[1]?.steps[0]?.state).toBe("current");
    expect(titles(r, 1)).not.toContain("證據");
  });

  it("正在跑：最後一步是 current 的執行紀錄", () => {
    const t = task({ pulls: [pull(1, [round("4ff73a2bbbb", T1)], "9999999cccc")], box: "驗證", state: "running" });
    const r = verifySteps(t, [row(2, "2026-12-03T00:00:00Z")]);
    const last = r.rounds.at(-1)?.steps.at(-1);
    expect(last?.title).toBe("執行紀錄");
    expect(last?.state).toBe("current");
    expect(last?.runN).toBe(2);
  });

  it("停在驗證關卡：沒有決定那一步，證據那一步標等廠主、帶「等你」", () => {
    const r = verifySteps(task({ pulls: [twoRounds()], box: "驗證關卡" }), []);
    expect(titles(r, 0)).toEqual(["證據"]);
    expect(titles(r, 1)).toEqual(["證據"]);
    const ev = r.rounds[1]?.steps[0];
    expect(ev?.awaiting).toBe(true);
    expect(r.rounds[0]?.steps[0]?.awaiting).toBeUndefined();
    expect(ev?.time.note).toEqual({ prefix: "等你", since: Date.parse(T2) });
    expect(ev?.time.at).toBe(Date.parse(T2));
    expect(r.rounds[1]?.time.running).toBe(true);
  });

  it("驗證那一格是自動過而沒有決定紀錄：決定那一步寫自動核准", () => {
    const settings = { status: "ok", cells: { verify: "auto" }, presets: [] } as unknown as GateSettings;
    const r = verifySteps(task({ pulls: [twoRounds()], box: "驗證關卡" }), [], settings);
    expect(titles(r, 1)).toEqual(["證據", "決定"]);
    expect(r.rounds[1]?.steps[0]?.awaiting).toBeUndefined();
    expect(r.rounds[1]?.steps[1]?.auto).toBe(true);
    expect(r.rounds[1]?.steps[1]?.state).toBe("done");
  });

  it.each(["loading", "failed"] as const)("主任務是 %s：決定那一步帶 unknown，沒有 auto、沒有 awaiting", (gate) => {
    const settings = { status: "ok", cells: { verify: "auto" }, presets: [] } as unknown as GateSettings;
    const r = verifySteps(task({ pulls: [twoRounds()], box: "驗證關卡" }), [], settings, null, gate);
    expect(titles(r, 1)).toEqual(["證據", "決定"]);
    expect(r.rounds[1]?.steps[0]?.awaiting).toBeUndefined();
    const d = r.rounds[1]?.steps[1];
    expect(d?.unknown).toBe(gate);
    expect(d?.auto).toBeUndefined();
    expect(d?.state).toBe("current");
    expect(d?.key).toBe("2-決定");
  });

  it("主任務不是已知而關卡設定是停：不給 awaiting，決定那一步帶 unknown", () => {
    const settings = { status: "ok", cells: { verify: "stop" }, presets: [] } as unknown as GateSettings;
    const r = verifySteps(task({ pulls: [twoRounds()], box: "驗證關卡" }), [], settings, null, "loading");
    expect(r.rounds[1]?.steps[0]?.awaiting).toBeUndefined();
    expect(r.rounds[1]?.steps[1]?.unknown).toBe("loading");
  });

  it("主任務不是已知而已有決定紀錄：照舊寫決定", () => {
    const settings = { status: "ok", cells: { verify: "auto" }, presets: [] } as unknown as GateSettings;
    const decisions = [decision("2026-12-02T02:00:00Z", "owner", "合併")];
    const r = verifySteps(task({ pulls: [twoRounds()], box: "驗證關卡", decisions }), [], settings, null, "failed");
    const d = r.rounds[1]?.steps[1];
    expect(d?.decision).toBeDefined();
    expect(d?.unknown).toBeUndefined();
  });

  it("主任務不是已知而 settings 讀不到：照舊", () => {
    const r = verifySteps(task({ pulls: [twoRounds()], box: "驗證關卡" }), [], null, null, "loading");
    expect(r.rounds[1]?.steps[0]?.awaiting).toBe(true);
    expect(titles(r, 1)).toEqual(["證據"]);
  });

  it("主任務是已知：與不帶第五個參數相同", () => {
    const settings = { status: "ok", cells: { verify: "auto" }, presets: [] } as unknown as GateSettings;
    const t = task({ pulls: [twoRounds()], box: "驗證關卡" });
    expect(verifySteps(t, [], settings, null, "known")).toEqual(verifySteps(t, [], settings, null));
  });

  it("時間：決定帶時間與等了多久；輪的時間行從開始到決定；讀不到的空著", () => {
    const decisions = [decision("2026-12-01T02:00:00Z", "owner", "合併")];
    const r = verifySteps(task({ pulls: [pull(1, [round("4ff73a2bbbb", T1)])], decisions }), [row(1, "2026-12-01T00:30:00Z")]);
    const steps = r.rounds[0]!.steps;
    expect(steps.map((s) => s.title)).toEqual(["執行紀錄", "證據", "決定"]);
    expect(steps[0]?.time).toEqual({ at: Date.parse("2026-12-01T00:30:00Z"), note: null });
    expect(steps[2]?.time).toEqual({
      at: Date.parse("2026-12-01T02:00:00Z"),
      note: { prefix: "等了", ms: 3600000 },
    });
    expect(r.rounds[0]?.time).toEqual({
      from: Date.parse("2026-12-01T00:30:00Z"),
      to: Date.parse("2026-12-01T02:00:00Z"),
      running: false,
    });
  });

  it("有決定紀錄：各輪的決定各自對到自己的輪，是 done", () => {
    const decisions = [
      decision("2026-12-02T02:00:00Z", "autopilot", "排進合併佇列"),
      decision("2026-12-01T02:00:00Z", "dispatch", "退回"),
    ];
    const rows = [row(1, "2026-12-01T00:30:00Z"), row(2, "2026-12-02T00:30:00Z")];
    const r = verifySteps(task({ pulls: [twoRounds()], decisions }), rows);
    expect(titles(r, 0)).toEqual(["執行紀錄", "證據", "決定"]);
    expect(titles(r, 1)).toEqual(["執行紀錄", "證據", "決定"]);
    expect(r.rounds[0]?.steps.at(-1)?.state).toBe("done");
    expect(r.rounds[0]?.steps.at(-1)?.decision?.who).toBe("dispatch");
    expect(r.rounds[1]?.steps.at(-1)?.decision?.who).toBe("autopilot");
  });

  it("兩個 PR 的輪合在一起照 evidence.at 排", () => {
    const a = pull(1, [round("aaaaaaa1", "2026-12-03T00:00:00Z"), round("aaaaaaa0", "2026-12-01T00:00:00Z")]);
    const b = pull(2, [round("bbbbbbb0", "2026-12-02T00:00:00Z")]);
    const r = verifySteps(task({ pulls: [a, b] }), []);
    expect(r.rounds.map((x) => x.steps[0]?.pull?.number)).toEqual([1, 2, 1]);
  });

  it("沒有任何輪也沒有輪列：rounds 是空陣列", () => {
    expect(verifySteps(task({}), []).rounds).toEqual([]);
    expect(verifySteps(task({ pulls: [pull(1, [])], box: "上線" }), []).rounds).toEqual([]);
    expect(verifySteps({ number: 1 } as unknown as Task, []).rounds).toEqual([]);
  });
});
