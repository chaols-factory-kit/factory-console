import { describe, expect, it } from "vitest";
import type { Decision, Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { noteText, roundTimeText, type RoundTime, type TimeNote } from "../stepper/stepTime.ts";
import { specSteps, type SpecVersionLike } from "./specSteps.ts";

const ev = (label: string, action: "labeled" | "unlabeled", at: string) => ({ label, action, at, actor: "u" });
const row = (n: number, started_at: string, result: RunRow["result"] = "success"): RunRow => ({
  n,
  station: "規格",
  started_at,
  result,
  log: "saved",
  duration_ms: null,
  tokens: null,
  tokens_high: false,
  duration_high: false,
  repeated_failure: false,
});

type G = [generated: boolean, approved: boolean];
// 一版 spec.json：三道各自的 generated 與 approved。
const ver = (at: string, r: G, d: G = [false, false], t: G = [false, false], extra: Record<string, unknown> = {}): SpecVersionLike => ({
  at,
  sha: `sha-${at}`,
  content: JSON.stringify({
    approvals: {
      requirements: { generated: r[0], approved: r[1] },
      design: { generated: d[0], approved: d[1] },
      tasks: { generated: t[0], approved: t[1] },
    },
    ...extra,
  }),
});

function task(over: { events?: unknown[]; box?: string; state?: string; decisions?: Decision[]; noStation?: boolean }): Task {
  return {
    number: 1,
    status_labels: ["fac-needs-spec"],
    place: { box: over.box ?? "規格", state: over.state ?? "queued", since: null },
    decisions: over.decisions ?? [],
    line: {
      stations: over.noStation
        ? []
        : [{ station: "規格", visited: true, current: true, skill: "", label_events: over.events ?? [ev("fac-needs-spec", "labeled", "2026-12-01T00:00:00Z")], comments: [], dispatch: null, trace: null }],
    },
  } as unknown as Task;
}

const titles = (r: ReturnType<typeof specSteps>, i: number) => r.rounds[i]?.steps.map((s) => s.title);

// #2468 形狀：第 1 輪被退回，第 2 輪等核准。
const RETURNED_ONCE = [
  ver("2026-12-01T01:00:00Z", [true, false]),
  ver("2026-12-01T05:00:00Z", [false, false]),
  ver("2026-12-02T01:00:00Z", [true, false]),
];
const ROWS = [row(1, "2026-12-01T00:10:00Z"), row(2, "2026-12-01T06:00:00Z")];

describe("specSteps", () => {
  it("需求被退回一次：第 1 輪四步、決定是退回；第 2 輪四步、決定是等核准", () => {
    const r = specSteps(task({}), "requirements", ROWS, RETURNED_ONCE);
    expect(r.rounds.map((x) => x.n)).toEqual([1, 2]);
    expect(titles(r, 0)).toEqual(["執行紀錄", "需求", "決定"]);
    // 還在等的輪沒有「決定」。
    expect(titles(r, 1)).toEqual(["執行紀錄", "需求"]);
    expect(r.rounds[0]?.steps.at(-1)).toMatchObject({ title: "決定", state: "done", outcome: "returned" });
    expect(r.rounds[0]?.steps.find((s) => s.title === "需求")).toMatchObject({ state: "done", versionIndex: 0 });
    expect(r.rounds[1]?.steps.find((s) => s.title === "需求")).toMatchObject({ state: "done", versionIndex: 2 });
    expect(r.rounds[0]?.steps.find((s) => s.title === "執行紀錄")?.runN).toBe(1);
    expect(r.rounds[1]?.steps.find((s) => s.title === "執行紀錄")?.runN).toBe(2);
  });

  it("畫面與需求共用同樣的輪，產出那一步叫畫面", () => {
    const r = specSteps(task({}), "screen", ROWS, RETURNED_ONCE);
    expect(r.rounds.map((x) => x.n)).toEqual([1, 2]);
    expect(titles(r, 0)).toEqual(["執行紀錄", "畫面", "決定"]);
    expect(titles(r, 1)).toEqual(["執行紀錄", "畫面"]);
  });

  it("廠主核准：決定是做完的核准", () => {
    const vs = [ver("2026-12-01T01:00:00Z", [true, false]), ver("2026-12-01T03:00:00Z", [true, true])];
    const r = specSteps(task({ box: "實作" }), "requirements", [row(1, "2026-12-01T00:10:00Z")], vs);
    expect(r.rounds[0]?.steps.at(-1)).toMatchObject({ title: "決定", state: "done", outcome: "approved" });
  });

  it("預先核准或自動過的那一道也有決定，帶 auto", () => {
    // 同一版 generated 與 approved 一起變 true，spec.json 帶 preapproved。
    const pre = [ver("2026-12-01T01:00:00Z", [true, true], [false, false], [false, false], { preapproved: true })];
    const a = specSteps(task({ box: "實作" }), "requirements", [row(1, "2026-12-01T00:10:00Z")], pre);
    expect(titles(a, 0)).toEqual(["執行紀錄", "需求", "決定"]);
    expect(a.rounds[0]?.steps.at(-1)).toMatchObject({ outcome: "approved", auto: true });
    // 先 generated 再 approved，而任務上有一筆派工自動核准的決定。
    const auto: Decision = { station: "spec", at: "2026-12-01T01:30:00Z", what: "核准", result: "核准（依關卡設定）：requirements", who: "auto" };
    const vs = [ver("2026-12-01T01:00:00Z", [true, false]), ver("2026-12-01T01:30:00Z", [true, true])];
    const b = specSteps(task({ box: "實作", decisions: [auto] }), "requirements", [row(1, "2026-12-01T00:10:00Z")], vs);
    expect(titles(b, 0)).toEqual(["執行紀錄", "需求", "決定"]);
    expect(b.rounds[0]?.steps.at(-1)).toMatchObject({ outcome: "approved", auto: true });
  });

  it("自動核准比的是那一道：別道的不算，沒有道的算全部", () => {
    const vs = [ver("2026-12-01T01:00:00Z", [true, false]), ver("2026-12-01T01:30:00Z", [true, true])];
    const run = (gate?: "design" | "requirements") => {
      // 結論是空字串：不能靠字認道。
      const auto: Decision = { station: "spec", at: "2026-12-01T01:30:00Z", what: "核准", result: "", who: "auto", ...(gate === undefined ? {} : { gate }) };
      return specSteps(task({ box: "實作", decisions: [auto] }), "requirements", [row(1, "2026-12-01T00:10:00Z")], vs).rounds[0]?.steps.at(-1);
    };
    expect(run("design")).toMatchObject({ outcome: "approved", auto: false });
    expect(run("requirements")).toMatchObject({ outcome: "approved", auto: true });
    expect(run()).toMatchObject({ outcome: "approved", auto: true });
  });

  it("設計與拆單各自只排自己的輪", () => {
    const vs = [
      ver("2026-12-01T01:00:00Z", [true, false]),
      ver("2026-12-01T02:00:00Z", [true, true]),
      ver("2026-12-01T04:00:00Z", [true, true], [true, false]),
      ver("2026-12-01T05:00:00Z", [true, true], [true, true]),
      ver("2026-12-01T07:00:00Z", [true, true], [true, true], [true, false]),
    ];
    const rows = [row(1, "2026-12-01T00:10:00Z"), row(2, "2026-12-01T02:30:00Z"), row(3, "2026-12-01T05:30:00Z")];
    const t = task({ box: "規格" });
    const d = specSteps(t, "design", rows, vs);
    expect(d.rounds).toHaveLength(1);
    expect(titles(d, 0)).toEqual(["執行紀錄", "設計", "決定"]);
    expect(d.rounds[0]?.steps.at(-1)).toMatchObject({ outcome: "approved", auto: false });
    expect(d.rounds[0]?.steps.find((s) => s.title === "執行紀錄")?.runN).toBe(2);
    expect(d.rounds[0]?.steps.at(-1)).toMatchObject({ outcome: "approved" });
    const k = specSteps(t, "tasks", rows, vs);
    expect(k.rounds).toHaveLength(1);
    expect(titles(k, 0)).toEqual(["執行紀錄", "拆單"]);
    expect(k.rounds[0]?.steps.find((s) => s.title === "執行紀錄")?.runN).toBe(3);
    expect(k.rounds[0]?.steps.at(-1)).toMatchObject({ title: "拆單", time: { note: { prefix: "等你" } } });
  });

  it("#2468 的例子逐數字對：待派工 18 秒不畫也沒有 waited、執行紀錄 1 分 7 秒、決定等了 23 分 4 秒、共 24 分 24 秒", () => {
    const rows = [{ ...row(1, "2026-12-01T00:00:18Z"), duration_ms: 67_000 }];
    const vs = [ver("2026-12-01T00:01:20Z", [true, false]), ver("2026-12-01T00:24:24Z", [true, true])];
    const r = specSteps(task({ box: "實作" }), "requirements", rows, vs);
    const t0 = Date.parse("2026-12-01T00:00:00Z");
    const step = (title: string) => r.rounds[0]?.steps.find((s) => s.title === title);
    expect(step("待派工")).toBeUndefined();
    expect(step("執行紀錄")?.time).toEqual({ at: t0 + 18_000, note: { prefix: "", ms: 67_000 } });
    expect(step("需求")?.time).toEqual({ at: t0 + 80_000, note: null });
    expect(step("決定")?.time).toEqual({ at: t0 + 1_464_000, note: { prefix: "等了", ms: 1_384_000 } });
    expect(noteText(step("決定")?.time?.note as TimeNote, 0)).toBe("等了 23 分 4 秒");
    expect(noteText(step("執行紀錄")?.time?.note as TimeNote, 0)).toBe("1 分 7 秒");
    expect(r.rounds[0]?.time).toEqual({ from: t0, to: t0 + 1_464_000, running: false });
    expect(roundTimeText(r.rounds[0]?.time as RoundTime, 0)?.total).toBe("共 24 分 24 秒");
  });

  it("讀不到的時間空著：沒有輪列時沒有執行紀錄，輪列沒有 duration_ms 時 note 是 null", () => {
    const vs = [ver("2026-12-01T01:00:00Z", [true, false])];
    const r = specSteps(task({ events: [] }), "requirements", [row(1, "2026-12-01T00:10:00Z")], vs);
    const run = r.rounds[0]?.steps.find((s) => s.title === "執行紀錄");
    expect(run?.time?.note).toBeNull();
    expect(r.rounds[0]?.time?.from).toBeNull();
  });

  it("沒有任何規格站資料：空的輪", () => {
    expect(specSteps(task({ noStation: true, box: "實作" }), "requirements", [], []).rounds).toEqual([]);
    expect(specSteps(task({ noStation: true, box: "實作" }), "design", [], []).rounds).toEqual([]);
  });

  it("第 3 輪排在第 2 輪後面", () => {
    const vs = [
      ver("2026-12-01T01:00:00Z", [true, false]),
      ver("2026-12-01T02:00:00Z", [false, false]),
      ver("2026-12-01T04:00:00Z", [true, false]),
      ver("2026-12-01T05:00:00Z", [false, false]),
      ver("2026-12-01T07:00:00Z", [true, false]),
    ];
    const rows = [row(1, "2026-12-01T00:10:00Z"), row(2, "2026-12-01T03:00:00Z"), row(3, "2026-12-01T06:00:00Z")];
    const r = specSteps(task({}), "requirements", rows, vs);
    expect(r.rounds.map((x) => x.n)).toEqual([1, 2, 3]);
    expect(r.rounds.map((x) => x.steps.at(-1)?.outcome)).toEqual(["returned", "returned", undefined]);
    expect(new Set(r.rounds.flatMap((x) => x.steps.map((s) => s.key))).size).toBe(8);
  });

  it("等了多久：10 分鐘整有 waited，9 分 59 秒沒有，讀不到開頭沒有", () => {
    const vs = [ver("2026-12-01T01:00:00Z", [true, false])];
    const run = (rowAt: string, events?: unknown[]) =>
      specSteps(task(events === undefined ? {} : { events }), "requirements", [row(1, rowAt)], vs).rounds[0]?.steps.find((s) => s.title === "執行紀錄");
    expect(run("2026-12-01T00:10:00Z")?.time?.waited).toBe(600_000);
    expect(run("2026-12-01T00:09:59Z")?.time).not.toHaveProperty("waited");
    expect(run("2026-12-01T00:10:00Z", [])?.time).not.toHaveProperty("waited");
  });

  it("退回之後規格站正在重寫：最後一輪是待派工或執行紀錄，沒有文件那一步", () => {
    const vs = [ver("2026-12-01T01:00:00Z", [true, false]), ver("2026-12-01T02:00:00Z", [false, false])];
    const rows = [row(1, "2026-12-01T00:10:00Z")];
    const waiting = specSteps(task({}), "requirements", rows, vs);
    expect(waiting.rounds).toHaveLength(2);
    expect(waiting.rounds[1]?.steps).toMatchObject([{ title: "待派工", state: "current" }]);
    const running = specSteps(task({ state: "running" }), "requirements", [...rows, row(2, "2026-12-01T03:00:00Z", null)], vs);
    expect(running.rounds[1]?.steps).toMatchObject([{ title: "執行紀錄", state: "current", runN: 2 }]);
  });

  it("還沒有任何版本、規格站正要寫第一份：只有待派工", () => {
    const r = specSteps(task({}), "requirements", [], []);
    expect(r.rounds).toMatchObject([{ n: 1, steps: [{ title: "待派工", state: "current" }] }]);
    // 設計還輪不到：需求沒核准。
    expect(specSteps(task({}), "design", [], []).rounds).toEqual([]);
  });
});
