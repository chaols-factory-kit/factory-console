import { describe, expect, it } from "vitest";
import type { Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { implementSteps } from "./implementSteps.ts";

const ev = (label: string, action: "labeled" | "unlabeled", at: string) => ({ label, action, at, actor: "u" });
const comment = (body: string, at: string, extra: Record<string, unknown> = {}) => ({
  body,
  at,
  station: "實作",
  presumed: false,
  impersonated: false,
  ...extra,
});
const row = (n: number, started_at: string, result: RunRow["result"] = "success"): RunRow => ({
  n,
  station: "實作",
  started_at,
  result,
  log: "saved",
  duration_ms: null,
  tokens: null,
  tokens_high: false,
  duration_high: false,
  repeated_failure: false,
});

const RETURNED = "派工退回實作：預覽是好的，產品走不到任務寫的畫面\n\n細節";

function task(over: { events?: unknown[]; comments?: unknown[]; pulls?: number[]; place?: unknown; noStation?: boolean }): Task {
  return {
    number: 2470,
    status_labels: ["fac-in-pr"],
    place: over.place ?? { box: "審查", state: "queued", since: null },
    pulls: (over.pulls ?? []).map((number) => ({ number })),
    line: {
      stations: over.noStation
        ? []
        : [{ station: "實作", visited: true, current: false, skill: "", label_events: over.events ?? [], comments: over.comments ?? [], dispatch: null, trace: null }],
    },
  } as unknown as Task;
}

const titles = (t: ReturnType<typeof implementSteps>, i: number) => t.rounds[i]?.steps.map((s) => s.title);

const TWO_ROUNDS = [
  ev("fac-ready", "labeled", "2026-12-01T00:00:00Z"),
  ev("fac-ready", "unlabeled", "2026-12-01T01:00:00Z"),
  ev("fac-in-pr", "labeled", "2026-12-01T01:00:00Z"),
  ev("fac-in-pr", "unlabeled", "2026-12-02T00:00:00Z"),
  ev("fac-ready", "labeled", "2026-12-02T00:00:00Z"),
  ev("fac-ready", "unlabeled", "2026-12-02T02:00:00Z"),
  ev("fac-in-pr", "labeled", "2026-12-02T02:00:00Z"),
];
const TWO_ROWS = [row(1, "2026-12-01T00:10:00Z"), row(2, "2026-12-02T00:10:00Z")];

describe("implementSteps", () => {
  it("時間：待派工、執行紀錄、PR、退回原因各有開始時間；第 2 輪的輪時間從它的開頭起", () => {
    const t = task({ events: TWO_ROUNDS, comments: [comment(RETURNED, "2026-12-01T23:59:00Z")], pulls: [10] });
    const r = implementSteps(t, [{ ...row(1, "2026-12-01T00:10:00Z"), duration_ms: 90_000 }, row(2, "2026-12-02T00:10:00Z")]);
    const [run, pr] = r.rounds[0]?.steps ?? [];
    // 等了 10 分鐘整：做完的待派工不畫，waited 放在執行紀錄上。
    expect(run?.time).toEqual({ at: Date.parse("2026-12-01T00:10:00Z"), note: { prefix: "", ms: 90_000 }, waited: 600_000 });
    expect(pr?.time).toEqual({ at: Date.parse("2026-12-01T01:00:00Z"), note: null });
    expect(r.rounds[1]?.steps[0]?.time).toEqual({ at: Date.parse("2026-12-01T23:59:00Z"), note: null });
    expect(r.rounds[1]?.time.from).toBe(Date.parse("2026-12-02T00:00:00Z"));
    expect(r.rounds[0]?.time).toMatchObject({ from: Date.parse("2026-12-01T00:00:00Z"), running: false });
  });

  it("等了多久：9 分 59 秒沒有 waited，第 1 輪讀不到開頭沒有 waited，步驟裡沒有做完的待派工", () => {
    const t = task({ events: [ev("fac-ready", "labeled", "2026-12-01T00:00:01Z")], place: { box: "實作", state: "running", since: null } });
    const r = implementSteps(t, [row(1, "2026-12-01T00:10:00Z", null)]);
    expect(r.rounds[0]?.steps.map((s) => s.title)).toEqual(["執行紀錄"]);
    expect(r.rounds[0]?.steps[0]?.time).not.toHaveProperty("waited");
    const noStart = implementSteps(task({ place: { box: "實作", state: "queued", since: null } }), [row(1, "2026-12-01T00:10:00Z")]);
    expect(noStart.rounds[0]?.steps.find((s) => s.title === "執行紀錄")?.time).not.toHaveProperty("waited");
  });

  it("跑過又在等：最後一步仍是目前這一步的待派工", () => {
    const t = task({ events: [ev("fac-ready", "labeled", "2026-12-01T00:00:00Z")], place: { box: "實作", state: "queued", since: null } });
    const r = implementSteps(t, [row(1, "2026-12-01T00:10:00Z")]);
    expect(r.rounds[0]?.steps.map((s) => [s.title, s.state])).toEqual([
      ["執行紀錄", "done"],
      ["待派工", "current"],
    ]);
  });

  it("時間：沒有任何標籤事件時，開始時間與經過多久都空著，輪的時間行也空著", () => {
    const t = task({ place: { box: "實作", state: "queued", since: null } });
    const r = implementSteps(t, [row(1, "2026-12-01T00:10:00Z", "failure")]);
    const run = r.rounds[0]?.steps.find((s) => s.title === "執行紀錄");
    expect(run?.time).toEqual({ at: Date.parse("2026-12-01T00:10:00Z"), note: null });
    expect(r.rounds[0]?.time.from).toBeNull();
  });

  it("#2470：第 1 輪是執行紀錄、PR，第 2 輪是退回原因、執行紀錄、PR", () => {
    const t = task({ events: TWO_ROUNDS, comments: [comment(RETURNED, "2026-12-01T23:59:00Z")], pulls: [10] });
    const r = implementSteps(t, TWO_ROWS);
    expect(r.rounds.map((x) => x.n)).toEqual([1, 2]);
    expect(titles(r, 0)).toEqual(["執行紀錄", "PR"]);
    expect(titles(r, 1)).toEqual(["退回原因", "執行紀錄", "PR"]);
    expect(r.rounds[1]?.steps[0]?.body).toBe(RETURNED);
    expect(r.rounds[1]?.steps.at(-1)).toMatchObject({ state: "current", pull: 10 });
  });

  it("autopilot 退回實作也算", () => {
    const t = task({ events: TWO_ROUNDS, comments: [comment("autopilot 退回實作：缺測試", "2026-12-01T23:59:00Z")], pulls: [10] });
    expect(titles(implementSteps(t, TWO_ROWS), 1)?.[0]).toBe("退回原因");
  });

  it("退回那一則第一行是站名註記也算", () => {
    const t = task({ events: TWO_ROUNDS, comments: [comment(`<!-- fac-station: dispatch -->\n${RETURNED}`, "2026-12-01T23:59:00Z")], pulls: [10] });
    expect(titles(implementSteps(t, TWO_ROWS), 1)?.[0]).toBe("退回原因");
  });

  it("沒有退回的任務沒有退回原因", () => {
    const t = task({
      events: TWO_ROUNDS.slice(0, 3),
      pulls: [10],
    });
    const r = implementSteps(t, [row(1, "2026-12-01T00:10:00Z")]);
    expect(r.rounds).toHaveLength(1);
    expect(titles(r, 0)).not.toContain("退回原因");
  });

  it("找不到退回那一則時不畫該步", () => {
    const t = task({ events: TWO_ROUNDS, comments: [comment("別的留言", "2026-12-01T23:59:00Z")], pulls: [10] });
    expect(titles(implementSteps(t, TWO_ROWS), 1)).toEqual(["執行紀錄", "PR"]);
  });

  it("沒有站名註記的留言不進來", () => {
    const t = task({ events: TWO_ROUNDS, comments: [comment(RETURNED, "2026-12-01T23:59:00Z", { impersonated: true })], pulls: [10] });
    expect(titles(implementSteps(t, TWO_ROWS), 1)).not.toContain("退回原因");
  });

  it("證據留言（就算被歸到實作）不出現在實作那一步", () => {
    const evidence = comment("<!-- fac-station: fac-verify -->\n## 證據 — abc\n\n全文", "2026-12-01T23:59:00Z");
    const t = task({ events: TWO_ROUNDS, comments: [evidence], pulls: [10] });
    const r = implementSteps(t, TWO_ROWS);
    expect(r.rounds[1]?.steps.map((s) => s.body ?? "").join("")).not.toContain("證據");
  });

  it("沒有 PR 不畫 PR 步驟", () => {
    const t = task({ events: TWO_ROUNDS.slice(0, 2), pulls: [], place: { box: "實作", state: "running", since: null } });
    const r = implementSteps(t, [row(1, "2026-12-01T00:10:00Z", null)]);
    expect(titles(r, 0)).toEqual(["執行紀錄"]);
    expect(r.rounds[0]?.steps.at(-1)?.state).toBe("current");
  });

  it("沒有任何輪時回空清單", () => {
    expect(implementSteps(task({ noStation: true }), []).rounds).toEqual([]);
    expect(implementSteps(task({}), []).rounds).toEqual([]);
  });

  it("現在在實作站、沒在跑、還沒有 PR：待派工是目前這一步", () => {
    const t = task({ events: [ev("fac-ready", "labeled", "2026-12-01T00:00:00Z")], place: { box: "實作", state: "queued", since: null } });
    expect(implementSteps(t, []).rounds[0]?.steps).toMatchObject([{ key: "1-待派工", title: "待派工", state: "current" }]);
  });
});
