import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import type { RunsResult } from "../../shared/run-log.ts";
import { HEADLINE } from "../line/stopped.ts";
import { tableFromEntries } from "../line/table.ts";
import type { PullInfo, TimelineEvent } from "../source/types.ts";
import { buildHistory, type HistoryInput } from "./build.ts";

const table = tableFromEntries({
  "fac-triage": ["fac-triage", ""],
  "fac-ready": ["fac-implement", ""],
  "fac-in-pr": ["fac-review", ""],
});

function task(over: Partial<Task> = {}): Task {
  return { number: 7, status_labels: [], label_events: [], pulls: [], decisions: [], ...over } as unknown as Task;
}

function input(over: Partial<{ task: Task; timeline: TimelineEvent[]; pulls: PullInfo[] }> = {}, rest: Partial<HistoryInput> = {}): HistoryInput {
  return {
    core: { ok: true, value: { task: task(), timeline: [], pulls: [], ...over } },
    queues: { ok: true, value: [] },
    runs: { ok: true, value: { status: "ok", runs: [], more: false } },
    account: "bot",
    table,
    ...rest,
  };
}

describe("buildHistory", () => {
  it("沒有事件：entries 與 failed 都是空陣列", () => {
    expect(buildHistory(input())).toEqual({ entries: [], failed: [] });
  });

  it("status：標籤、留言一行摘要、連到 PR、關掉、重開各一列", () => {
    const timeline: TimelineEvent[] = [
      { type: "commented", body: `${"長".repeat(100)}\n第二行`, at: "2026-12-01T01:00:00Z", actor: "u" },
      { type: "cross-referenced", pull_number: 9, at: "2026-12-01T02:00:00Z" },
      { type: "closed", at: "2026-12-01T03:00:00Z", actor: "u" },
      { type: "reopened", at: "2026-12-01T04:00:00Z", actor: "u" },
    ];
    const t = task({ label_events: [{ label: "fac-kind-bug", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" }] });
    const r = buildHistory(input({ task: t, timeline }));
    expect(r.entries.map((e) => e.source)).toEqual(["status", "status", "status", "status", "status"]);
    expect(r.entries.map((e) => e.raw.event)).toEqual(["reopened", "closed", "cross-referenced", "commented", "labeled"]);
    const comment = r.entries.find((e) => e.raw.event === "commented");
    expect([...(comment?.text ?? "")].length).toBeLessThanOrEqual(90);
    expect(comment?.text).not.toContain("\n");
    expect(comment?.text).toContain("…");
    expect(comment?.raw).not.toHaveProperty("body");
    expect(r.entries.at(-1)?.text).toBe("貼上 fac-kind-bug");
  });

  it("同一個 at（到秒）的貼與撕合成一列「換到 <站>」", () => {
    const t = task({
      label_events: [
        { label: "fac-triage", action: "unlabeled", at: "2026-12-01T00:00:05.100Z", actor: "u" },
        { label: "fac-ready", action: "labeled", at: "2026-12-01T00:00:05.900Z", actor: "u" },
        { label: "fac-kind-bug", action: "labeled", at: "2026-12-01T00:00:05.900Z", actor: "u" },
      ],
    });
    const r = buildHistory(input({ task: t }));
    expect(r.entries.map((e) => e.text).sort()).toEqual(["換到 實作", "貼上 fac-kind-bug"].sort());
  });

  it("單獨貼上或撕掉不合成", () => {
    const t = task({
      label_events: [
        { label: "fac-ready", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" },
        { label: "fac-ready", action: "unlabeled", at: "2026-12-01T00:10:00Z", actor: "u" },
      ],
    });
    expect(buildHistory(input({ task: t })).entries.map((e) => e.text)).toEqual(["撕掉 fac-ready", "貼上 fac-ready"]);
  });

  it("停手留言不在 status 重複，只進 dispatch", () => {
    const timeline: TimelineEvent[] = [{ type: "commented", body: `${HEADLINE}\n理由：差異圖`, at: "2026-12-01T05:00:00Z", actor: "bot" }];
    const t = task({ dispatch_stopped: { at: "2026-12-01T05:00:00Z", reason: "差異圖" } });
    const r = buildHistory(input({ task: t, timeline }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]?.source).toBe("dispatch");
    expect(r.entries[0]?.text).toContain("差異圖");
  });

  it("dispatch：等待的理由用現在狀態標籤最後一次貼上的時間；找不到就不列", () => {
    const wait = { code: "x", human: true, reason: "等廠主" };
    const labeled = task({
      status_labels: ["fac-ready"],
      waiting_note: wait,
      label_events: [
        { label: "fac-ready", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" },
        { label: "fac-ready", action: "unlabeled", at: "2026-12-01T01:00:00Z", actor: "u" },
        { label: "fac-ready", action: "labeled", at: "2026-12-01T02:00:00Z", actor: "u" },
      ],
    });
    const hit = buildHistory(input({ task: labeled })).entries.find((e) => e.source === "dispatch");
    expect(hit?.at).toBe("2026-12-01T02:00:00Z");
    expect(hit?.text).toContain("等廠主");
    const none = buildHistory(input({ task: task({ status_labels: ["fac-ready"], waiting_note: wait }) }));
    expect(none.entries.filter((e) => e.source === "dispatch")).toEqual([]);
  });

  it("decision：一則一列", () => {
    const t = task({ decisions: [{ station: "spec", at: "2026-12-01T00:00:00Z", what: "q", result: "r", who: "auto" }] });
    const r = buildHistory(input({ task: t }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ source: "decision", text: "規格：自動核准" });
  });

  it("pr：風險說明、證據、合併、佇列各一列", () => {
    const t = task({
      pulls: [
        {
          number: 11,
          rounds: [
            {
              commit: "abcdef1234",
              risk_note: { body: "b", at: "2026-12-02T00:00:00Z", commit: "abcdef1" },
              evidence: { body: "b", at: "2026-12-02T01:00:00Z", commit: "abcdef1" },
              evidence_valid: true,
            },
          ],
        },
      ] as unknown as Task["pulls"],
    });
    const r = buildHistory(
      input(
        { task: t, pulls: [{ number: 11, state: "merged", merged_at: "2026-12-02T03:00:00Z" } as PullInfo] },
        { queues: { ok: true, value: [{ pull: 11, trail: { status: "ok", enqueued: 1, removed: 0, events: [{ at: "2026-12-02T02:00:00Z", kind: "enqueued", reason: null, ci_url: null }] } }] } },
      ),
    );
    expect(r.entries.every((e) => e.source === "pr")).toBe(true);
    expect(r.entries).toHaveLength(4);
    expect(r.entries[0]?.at).toBe("2026-12-02T03:00:00Z");
  });

  it("佇列讀不到只讓 pr 進 failed，其他 pr 列照放", () => {
    const t = task({
      pulls: [{ number: 11, rounds: [{ commit: "abc", risk_note: { body: "b", at: "2026-12-02T00:00:00Z", commit: "abc" }, evidence: null, evidence_valid: false }] }] as unknown as Task["pulls"],
    });
    const r = buildHistory(input({ task: t }, { queues: { ok: false, reason: "佇列壞了" } }));
    expect(r.failed).toEqual([{ source: "pr", reason: "佇列壞了" }]);
    expect(r.entries).toHaveLength(1);
  });

  it("run：每一輪一列；started_at 為 null 的輪不列，failed 寫出輪數", () => {
    const runs: RunsResult = {
      status: "ok",
      more: false,
      runs: [
        { n: 3, station: "審查", started_at: null, result: null, log: "none" },
        { n: 2, station: "實作", started_at: "2026-12-03T00:00:00Z", result: "failure", log: "saved" },
        { n: 1, station: "分辨", started_at: "2026-12-02T00:00:00Z", result: "success", log: "saved" },
      ],
    };
    const r = buildHistory(input({}, { runs: { ok: true, value: runs } }));
    expect(r.entries.map((e) => e.run)).toEqual([2, 1]);
    expect(r.entries[0]?.text).toContain("失敗");
    expect(r.entries[1]?.text).toContain("成功");
    expect(r.failed).toHaveLength(1);
    expect(r.failed[0]?.source).toBe("run");
    expect(r.failed[0]?.reason).toContain("3");
  });

  it("run 讀不到只讓 run 進 failed", () => {
    const r = buildHistory(input({ task: task({ decisions: [{ station: "spec", at: "2026-12-01T00:00:00Z", what: "", result: "", who: "owner" }] }) }, { runs: { ok: false, reason: "目錄壞了" } }));
    expect(r.failed).toEqual([{ source: "run", reason: "目錄壞了" }]);
    expect(r.entries).toHaveLength(1);
  });

  it("task 那一組讀不到：status、pr、decision、dispatch 一起進 failed，run 的列還在", () => {
    const runs: RunsResult = { status: "ok", more: false, runs: [{ n: 1, station: "實作", started_at: "2026-12-03T00:00:00Z", result: null, log: "none" }] };
    const r = buildHistory({ ...input({}, { runs: { ok: true, value: runs } }), core: { ok: false, reason: "壞了" } });
    expect(r.failed.map((f) => f.source).sort()).toEqual(["decision", "dispatch", "pr", "status"]);
    expect(r.entries.map((e) => e.source)).toEqual(["run"]);
  });

  it("entries 新到舊；同一個 at 保持來源順序", () => {
    const t = task({
      decisions: [{ station: "spec", at: "2026-12-01T00:00:00Z", what: "", result: "", who: "auto" }],
      label_events: [{ label: "fac-kind-bug", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" }],
    });
    const runs: RunsResult = { status: "ok", more: false, runs: [{ n: 1, station: "實作", started_at: "2026-12-05T00:00:00Z", result: null, log: "none" }] };
    const r = buildHistory(input({ task: t }, { runs: { ok: true, value: runs } }));
    expect(r.entries.map((e) => e.source)).toEqual(["run", "status", "decision"]);
  });
});
