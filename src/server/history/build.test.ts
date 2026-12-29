import { describe, expect, it } from "vitest";
import { HISTORY_SOURCES } from "../../shared/history.ts";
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
    expect(r.entries.map((e) => e.text.slice(0, 2))).toEqual(["重開", "關掉", "連到", "留言", "貼上"]);
    const comment = r.entries.find((e) => e.text.startsWith("留言"));
    expect([...(comment?.text ?? "")].length).toBeLessThanOrEqual(90);
    expect(comment?.text).not.toContain("\n");
    expect(comment?.text).toContain("…");
    expect(JSON.stringify(comment?.parts)).not.toContain("第二行");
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
    // 同一秒、同一起因併成一行：第一眼是「換到 實作」，三筆原始紀錄都在底下。
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]?.text).toBe("換到 實作");
    expect(r.entries[0]?.parts.map((p) => p.text)).toEqual(["換到 實作", "貼上 fac-kind-bug"]);
  });

  it("併行：同一秒的標籤與派工留言併成一行，不同秒不併", () => {
    const t = task({ label_events: [{ label: "fac-ready", action: "labeled", at: "2026-12-01T00:00:05.100Z", actor: "u" }] });
    const same: TimelineEvent[] = [{ type: "commented", body: "派工：要等 #3", at: "2026-12-01T00:00:05.900Z", actor: "bot", id: 77 }];
    const merged = buildHistory(input({ task: t, timeline: same }, {}));
    expect(merged.entries).toHaveLength(1);
    expect(merged.entries[0]?.parts).toHaveLength(2);
    const other: TimelineEvent[] = [{ type: "commented", body: "派工：要等 #3", at: "2026-12-01T00:00:06Z", actor: "bot" }];
    expect(buildHistory(input({ task: t, timeline: other })).entries).toHaveLength(2);
    // 不是派工帳號的留言，同一秒也不併。
    const human: TimelineEvent[] = [{ type: "commented", body: "我說的", at: "2026-12-01T00:00:05Z", actor: "someone" }];
    expect(buildHistory(input({ task: t, timeline: human })).entries).toHaveLength(2);
  });

  it("出處：留言有 id 就指到那一則；沒有 repo 就是 none", () => {
    const timeline: TimelineEvent[] = [{ type: "commented", body: "hi", at: "2026-12-01T00:00:00Z", actor: "u", id: 55 }];
    const withRepo = buildHistory(input({ timeline }, { repo: "a/b" }));
    expect(withRepo.entries[0]?.parts[0]?.ref).toEqual({ kind: "github", href: "https://github.com/a/b/issues/7#issuecomment-55" });
    expect(buildHistory(input({ timeline })).entries[0]?.parts[0]?.ref).toEqual({ kind: "none" });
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

  it("停手留言不重複：只有一行，白話是停手的理由", () => {
    const timeline: TimelineEvent[] = [{ type: "commented", body: `${HEADLINE}\n理由：差異圖`, at: "2026-12-01T05:00:00Z", actor: "bot" }];
    const t = task({ dispatch_stopped: { at: "2026-12-01T05:00:00Z", reason: "差異圖" } });
    const r = buildHistory(input({ task: t, timeline }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]?.source).toBe("status");
    expect(r.entries[0]?.text).toContain("差異圖");
  });

  it("派工推算的等待併進它根據的標籤那一行，不單獨成一行；找不到標籤就不列", () => {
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
    const hit = buildHistory(input({ task: labeled })).entries.find((e) => e.at === "2026-12-01T02:00:00Z");
    expect(hit?.text).toBe("貼上 fac-ready");
    expect(hit?.parts.map((p) => p.text).join("")).toContain("等廠主");
    const none = buildHistory(input({ task: task({ status_labels: ["fac-ready"], waiting_note: wait }) }));
    expect(none.entries.flatMap((e) => e.parts).filter((p) => p.text.includes("等廠主"))).toEqual([]);
  });

  it("decision：非規格的決定一則一行", () => {
    const t = task({ decisions: [{ station: "verify", at: "2026-12-01T00:00:00Z", what: "q", result: "r", who: "auto" }] });
    const r = buildHistory(input({ task: t }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ source: "decision" });
  });

  it("spec：三道核准各一行，帶誰核准與原話；不重複算進 decision", () => {
    const t = task({
      decisions: [
        { station: "spec", at: "2026-12-01T00:00:00Z", what: "w", result: "r", who: "owner", gate: "requirements", quote: "好" },
        { station: "spec", at: "2026-12-01T01:00:00Z", what: "w", result: "r", who: "auto", gate: "design" },
      ],
    });
    const r = buildHistory(input({ task: t }));
    expect(r.entries.map((e) => e.source)).toEqual(["spec", "spec"]);
    expect(r.entries[1]?.text).toBe("規格需求這一道核准：廠主");
    expect(r.entries[1]?.parts.map((p) => p.text)).toEqual(["規格需求這一道核准：廠主", "原話：好"]);
    expect(r.entries[0]?.text).toBe("規格設計這一道核准：自動");
  });

  it("ship：狀態檔寫明帶了這一筆才列；沒寫就不猜", () => {
    const deploy = (issues?: number[]): HistoryInput["deploy"] => ({ ok: true, value: { commit: "986835cb".padEnd(40, "0"), at: "2026-12-04T00:00:00Z", result: "ok", ...(issues ? { issues } : {}) } });
    const hit = buildHistory(input({}, { deploy: deploy([7]), number: 7 }));
    expect(hit.entries).toHaveLength(1);
    expect(hit.entries[0]).toMatchObject({ source: "ship", text: "上線 986835c，結果：ok" });
    expect(buildHistory(input({}, { deploy: deploy([8]), number: 7 })).entries).toEqual([]);
    expect(buildHistory(input({}, { deploy: deploy(), number: 7 })).entries).toEqual([]);
    expect(buildHistory(input({}, { deploy: { ok: true, value: null }, number: 7 })).entries).toEqual([]);
  });

  it("ci：一次 run 一行，底下每個 job 一筆；紅的寫紅在哪一步；連結指到 run 與 job", () => {
    const runs = [
      {
        id: 1,
        workflow: "CI",
        status: "completed" as const,
        conclusion: "failure",
        at: "2026-12-02T00:00:00Z",
        url: "https://github.com/a/b/actions/runs/1",
        head_sha: "abc",
        jobs: [
          { id: 10, name: "test", status: "completed", conclusion: "failure", started_at: "2026-12-02T00:00:03Z", url: "https://github.com/a/b/actions/runs/1/job/10", failed_step: "npm test" },
          { id: 11, name: "lint", status: "completed", conclusion: "success", url: "https://github.com/a/b/actions/runs/1/job/11" },
        ],
      },
    ];
    const r = buildHistory(input({}, { ci: { ok: true, value: [{ pull: 5, runs }] } }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ source: "ci", text: "PR #5 CI CI：失敗" });
    expect(r.entries[0]?.parts.map((p) => p.text)).toEqual(["PR #5 CI CI：失敗", "test：失敗，紅在「npm test」", "lint：成功"]);
    expect(r.entries[0]?.parts[1]?.ref).toEqual({ kind: "github", href: "https://github.com/a/b/actions/runs/1/job/10" });
  });

  it("pr：同一個 PR 同一秒的 commit 併成一行，不同秒不併", () => {
    const commits = [
      { sha: "aaaaaaaa1", message: "一\n詳細", at: "2026-12-02T00:00:00Z", url: "u1" },
      { sha: "bbbbbbbb2", message: "二", at: "2026-12-02T00:00:00Z", url: "u2" },
      { sha: "cccccccc3", message: "三", at: "2026-12-02T00:00:09Z", url: "u3" },
    ];
    const r = buildHistory(input({}, { commits: { ok: true, value: [{ pull: 5, commits }] } }));
    expect(r.entries).toHaveLength(2);
    expect(r.entries[1]?.parts).toHaveLength(2);
    expect(r.entries[1]?.text).toBe("PR #5 commit aaaaaaa：一");
  });

  it("七種來源各有一行；一個來源丟錯，只有它進 failed，其他照出", () => {
    const ok = buildHistory(
      input(
        {
          task: task({
            label_events: [{ label: "fac-kind-bug", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" }],
            decisions: [
              { station: "verify", at: "2026-12-01T01:00:00Z", what: "", result: "", who: "auto" },
              { station: "spec", at: "2026-12-01T02:00:00Z", what: "", result: "", who: "owner", gate: "tasks" },
            ],
            pulls: [{ number: 5, rounds: [{ commit: "abc", risk_note: { body: "b", at: "2026-12-02T00:00:00Z", commit: "abc" }, evidence: null, evidence_valid: false }] }] as unknown as Task["pulls"],
          }),
        },
        {
          runs: { ok: true, value: { status: "ok", more: false, runs: [{ n: 1, station: "實作", started_at: "2026-12-03T00:00:00Z", result: "success", log: "none" }] } },
          ci: { ok: true, value: [{ pull: 5, runs: [{ id: 1, workflow: "CI", status: "completed", conclusion: "success", at: "2026-12-02T01:00:00Z", url: "", head_sha: "a", jobs: [] }] }] },
          deploy: { ok: true, value: { commit: "986835cb".padEnd(40, "0"), at: "2026-12-04T00:00:00Z", result: "ok", issues: [7] } },
          number: 7,
        },
      ),
    );
    expect([...new Set(ok.entries.map((e) => e.source))].sort()).toEqual([...HISTORY_SOURCES].sort());
    expect(ok.failed).toEqual([]);
    const bad = buildHistory(
      input({ task: task({ decisions: [{ station: "verify", at: "2026-12-01T01:00:00Z", what: "", result: "", who: "auto" }] }) }, { ci: { ok: false, reason: "CI 讀不到" } }),
    );
    expect(bad.failed).toEqual([{ source: "ci", reason: "CI 讀不到" }]);
    expect(bad.entries).toHaveLength(1);
    const deployBad = buildHistory(input({}, { deploy: { ok: false, reason: "狀態檔壞" } }));
    expect(deployBad.failed).toEqual([{ source: "ship", reason: "狀態檔壞" }]);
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
    expect(r.failed.map((f) => f.source).sort()).toEqual(["decision", "pr", "spec", "status"]);
    expect(r.entries.map((e) => e.source)).toEqual(["run"]);
  });

  it("entries 新到舊；同一個 at 保持來源順序", () => {
    const t = task({
      decisions: [{ station: "verify", at: "2026-12-01T00:00:00Z", what: "", result: "", who: "auto" }],
      label_events: [{ label: "fac-kind-bug", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" }],
    });
    const runs: RunsResult = { status: "ok", more: false, runs: [{ n: 1, station: "實作", started_at: "2026-12-05T00:00:00Z", result: null, log: "none" }] };
    const r = buildHistory(input({ task: t }, { runs: { ok: true, value: runs } }));
    expect(r.entries.map((e) => e.source)).toEqual(["run", "status", "decision"]);
  });
});
