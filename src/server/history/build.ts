import { decisionText } from "../../shared/decision-text.ts";
import type { HistoryEntry, HistoryFailure, HistoryResponse, HistorySource } from "../../shared/history.ts";
import type { LabelEvent, PullRound, Task } from "../../shared/model.ts";
import type { QueueTrail } from "../../shared/queue.ts";
import type { RunsResult } from "../../shared/run-log.ts";
import { HEADLINE } from "../line/stopped.ts";
import type { DispatchTable } from "../line/table.ts";
import type { PullInfo, TimelineEvent } from "../source/types.ts";

// 一個來源讀成功或讀不到。讀不到只影響用它的那幾個來源。
export type Part<T> = { ok: true; value: T } | { ok: false; reason: string };

export interface HistoryInput {
  // status、pr、decision、dispatch 都從同一次 toTask 來，一起成敗。
  core: Part<{ task: Task; timeline: TimelineEvent[]; pulls: PullInfo[] }>;
  // 每個 PR 的合併佇列經過。讀不到只讓 pr 進 failed。
  queues: Part<{ pull: number; trail: QueueTrail }[]>;
  runs: Part<RunsResult>;
  account: string | null;
  table: DispatchTable;
}

const COMMENT_MAX = 80;
const CORE_SOURCES: HistorySource[] = ["status", "pr", "decision", "dispatch"];
const RESULT_TEXT = { success: "成功", failure: "失敗", other: "其他" } as const;

function oneLine(s: string, max: number): string {
  const flat = s.replace(/\s+/g, " ").trim();
  const chars = [...flat];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : flat;
}

function secondOf(at: string): string {
  return at.slice(0, 19);
}

function statusRows(task: Task, timeline: TimelineEvent[], account: string | null, table: DispatchTable): HistoryEntry[] {
  const rows: HistoryEntry[] = [];
  const isStatus = (label: string): boolean => table.statusLabels.has(label) || label === "fac-evidence";
  const bySecond = new Map<string, LabelEvent[]>();
  for (const e of task.label_events) {
    const k = secondOf(e.at);
    bySecond.set(k, [...(bySecond.get(k) ?? []), e]);
  }
  for (const group of bySecond.values()) {
    const added = group.filter((e) => e.action === "labeled" && isStatus(e.label));
    const removed = group.filter((e) => e.action === "unlabeled" && isStatus(e.label));
    const merged = added.length > 0 && removed.length > 0;
    for (const e of group) {
      if (merged && isStatus(e.label)) {
        if (e !== added.at(-1)) continue;
        const node = table.nodeOf(e.label);
        const name = node.kind === "station" ? node.station : e.label;
        rows.push({ at: e.at, source: "status", text: `換到 ${name}`, raw: { event: "labeled", label: e.label, actor: e.actor } });
        continue;
      }
      rows.push({
        at: e.at,
        source: "status",
        text: `${e.action === "labeled" ? "貼上" : "撕掉"} ${e.label}`,
        raw: { event: e.action, label: e.label, actor: e.actor },
      });
    }
  }
  for (const e of timeline) {
    if (e.type === "commented") {
      if (account !== null && e.actor === account && (e.body.split("\n", 1)[0] ?? "").trimEnd() === HEADLINE) continue;
      rows.push({ at: e.at, source: "status", text: `留言：${oneLine(e.body, COMMENT_MAX)}`, raw: { event: "commented", actor: e.actor } });
    } else if (e.type === "cross-referenced") {
      rows.push({ at: e.at, source: "status", text: `連到 PR #${e.pull_number}`, raw: { event: "cross-referenced" } });
    } else if (e.type === "closed") {
      rows.push({ at: e.at, source: "status", text: "關掉這一筆任務", raw: { event: "closed", actor: e.actor } });
    } else if (e.type === "reopened") {
      rows.push({ at: e.at, source: "status", text: "重開這一筆任務", raw: { event: "reopened", actor: e.actor } });
    }
  }
  return rows;
}

function roundsOf(p: Task["pulls"][number]): PullRound[] {
  return p.rounds ?? [{ commit: p.head_sha, risk_note: p.risk_note, evidence: p.evidence, evidence_valid: p.evidence_valid }];
}

function pullRows(task: Task, pulls: PullInfo[], queues: { pull: number; trail: QueueTrail }[]): HistoryEntry[] {
  const rows: HistoryEntry[] = [];
  for (const p of task.pulls) {
    for (const r of roundsOf(p)) {
      const sha = (r.commit ?? "").slice(0, 7);
      if (r.risk_note) rows.push({ at: r.risk_note.at, source: "pr", text: `PR #${p.number} 風險說明${sha ? `（${sha}）` : ""}`, raw: { event: "risk_note" } });
      if (r.evidence) rows.push({ at: r.evidence.at, source: "pr", text: `PR #${p.number} 證據${sha ? `（${sha}）` : ""}`, raw: { event: "evidence" } });
    }
  }
  for (const p of pulls) {
    if (p.state === "merged" && p.merged_at) rows.push({ at: p.merged_at, source: "pr", text: `PR #${p.number} 合併`, raw: { event: "merged" } });
  }
  for (const q of queues) {
    if (q.trail.status !== "ok") continue;
    for (const e of q.trail.events) {
      const text = e.kind === "enqueued" ? `PR #${q.pull} 排進合併佇列` : `PR #${q.pull} 被移出合併佇列${e.reason ? `：${oneLine(e.reason, COMMENT_MAX)}` : ""}`;
      rows.push({ at: e.at, source: "pr", text, raw: { event: e.kind } });
    }
  }
  return rows;
}

function dispatchRows(task: Task): HistoryEntry[] {
  const rows: HistoryEntry[] = [];
  if (task.waiting_note && task.status_labels.length === 1) {
    const current = task.status_labels[0];
    const last = task.label_events.filter((e) => e.action === "labeled" && e.label === current).at(-1);
    if (last) {
      rows.push({ at: last.at, source: "dispatch", text: `等待：${oneLine(task.waiting_note.reason, COMMENT_MAX)}`, raw: { event: "waiting", label: current as string } });
    }
  }
  if (task.dispatch_stopped) {
    const reason = task.dispatch_stopped.reason;
    rows.push({ at: task.dispatch_stopped.at, source: "dispatch", text: `派工停手：${reason ?? "autopilot 沒有合併這一筆"}`, raw: { event: "dispatch_stopped" } });
  }
  return rows;
}

function runRows(runs: RunsResult): { rows: HistoryEntry[]; failure: string | null } {
  if (runs.status !== "ok") return { rows: [], failure: runs.reason };
  const rows: HistoryEntry[] = [];
  const missing: number[] = [];
  for (const r of runs.runs) {
    if (r.started_at === null) {
      missing.push(r.n);
      continue;
    }
    const result = r.result === null ? "沒有結果" : RESULT_TEXT[r.result];
    rows.push({ at: r.started_at, source: "run", text: `${r.station}站第 ${r.n} 輪開始，結果：${result}`, raw: { event: "run" }, run: r.n });
  }
  const failure = missing.length > 0 ? `第 ${[...missing].sort((a, b) => a - b).join("、")} 輪沒有開始時間` : null;
  return { rows, failure };
}

// 五種來源合成一份清單。來源各自成敗；一個來源丟錯，只有它進 failed。
export function buildHistory(input: HistoryInput): HistoryResponse {
  const failed: HistoryFailure[] = [];
  const rows: HistoryEntry[] = [];
  if (input.core.ok) {
    const { task, timeline, pulls } = input.core.value;
    rows.push(...statusRows(task, timeline, input.account, input.table));
    rows.push(...pullRows(task, pulls, input.queues.ok ? input.queues.value : []));
    if (!input.queues.ok) failed.push({ source: "pr", reason: input.queues.reason });
    else {
      const bad = input.queues.value.find((q) => q.trail.status === "unreadable");
      if (bad && bad.trail.status === "unreadable") failed.push({ source: "pr", reason: bad.trail.reason });
    }
    for (const d of task.decisions ?? []) rows.push({ at: d.at, source: "decision", text: decisionText(d), raw: { event: "decision" } });
    rows.push(...dispatchRows(task));
  } else {
    for (const source of CORE_SOURCES) failed.push({ source, reason: input.core.reason });
  }
  const run = input.runs.ok ? runRows(input.runs.value) : { rows: [], failure: input.runs.reason };
  rows.push(...run.rows);
  if (run.failure !== null) failed.push({ source: "run", reason: run.failure });

  // 穩定排序：同一個 at 保持來源順序。at 解不出來的列排不進時間，丟掉。
  const entries = rows
    .filter((e) => !Number.isNaN(Date.parse(e.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { entries, failed };
}
