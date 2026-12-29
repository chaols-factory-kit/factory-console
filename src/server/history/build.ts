import { decisionText } from "../../shared/decision-text.ts";
import type { HistoryEntry, HistoryFailure, HistoryResponse, HistorySource } from "../../shared/history.ts";
import type { LabelEvent, PullRound, Task } from "../../shared/model.ts";
import type { QueueTrail } from "../../shared/queue.ts";
import type { RunsResult } from "../../shared/run-log.ts";
import { HEADLINE } from "../line/stopped.ts";
import type { DispatchTable } from "../line/table.ts";
import type { PullCommit, PullInfo, TimelineEvent } from "../source/types.ts";
import type { CiRunWithJobs } from "./cache.ts";
import { ciRows } from "./ci.ts";
import { githubRef, type RawRecord } from "./raw.ts";
import { shipRows, specRows, type DeployStatus } from "./specs.ts";

// 一個來源讀成功或讀不到。讀不到只影響用它的那幾個來源。
export type Part<T> = { ok: true; value: T } | { ok: false; reason: string };

export interface HistoryInput {
  // status、pr、decision、spec 都從同一次 toTask 來，一起成敗。
  core: Part<{ task: Task; timeline: TimelineEvent[]; pulls: PullInfo[] }>;
  // 每個 PR 的合併佇列經過。讀不到只讓 pr 進 failed。
  queues: Part<{ pull: number; trail: QueueTrail }[]>;
  runs: Part<RunsResult>;
  // 每個 PR 的 CI。沒給就當沒有 CI 來源。讀不到只讓 ci 進 failed。
  ci?: Part<{ pull: number; runs: CiRunWithJobs[] }[]>;
  // 每個 PR 的 commit。沒給就當沒有。讀不到只讓 pr 進 failed。
  commits?: Part<{ pull: number; commits: PullCommit[] }[]>;
  // 上線狀態檔。沒給或沒有檔就沒有上線列。讀不到只讓 ship 進 failed。
  deploy?: Part<DeployStatus | null>;
  // 這一筆任務的編號。上線列用它對 status.json 的 issues。沒給就沒有上線列。
  number?: number;
  // owner/repo。連結用。沒給就不產連結（ref 是 none）。
  repo?: string | null;
  account: string | null;
  table: DispatchTable;
}

const COMMENT_MAX = 80;
const CORE_SOURCES: HistorySource[] = ["status", "pr", "decision", "spec"];
const RESULT_TEXT = { success: "成功", failure: "失敗", other: "其他" } as const;

function oneLine(s: string, max: number): string {
  const flat = s.replace(/\s+/g, " ").trim();
  const chars = [...flat];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : flat;
}

function secondOf(at: string): string {
  return at.slice(0, 19);
}

interface Links {
  issue: string | null;
  comment: (id: number | undefined) => string | null;
  pull: (n: number) => string | null;
}

function linksOf(repo: string | null | undefined, number: number): Links {
  if (!repo) return { issue: null, comment: () => null, pull: () => null };
  const issue = `https://github.com/${repo}/issues/${number}`;
  return {
    issue,
    comment: (id) => (id === undefined ? issue : `${issue}#issuecomment-${id}`),
    pull: (n) => `https://github.com/${repo}/pull/${n}`,
  };
}

// 換標籤與派工留言同一秒、同一起因併成一行：它們的 cause 都是這一秒的 status。
const statusCause = (at: string): string => `status:${secondOf(at)}`;

function statusRows(task: Task, timeline: TimelineEvent[], account: string | null, table: DispatchTable, links: Links): RawRecord[] {
  const rows: RawRecord[] = [];
  const isStatus = (label: string): boolean => table.statusLabels.has(label) || label === "fac-evidence";
  const bySecond = new Map<string, LabelEvent[]>();
  for (const e of task.label_events) {
    const k = secondOf(e.at);
    bySecond.set(k, [...(bySecond.get(k) ?? []), e]);
  }
  const ref = githubRef(links.issue);
  for (const group of bySecond.values()) {
    const added = group.filter((e) => e.action === "labeled" && isStatus(e.label));
    const removed = group.filter((e) => e.action === "unlabeled" && isStatus(e.label));
    const merged = added.length > 0 && removed.length > 0;
    for (const e of group) {
      if (merged && isStatus(e.label)) {
        if (e !== added.at(-1)) continue;
        const node = table.nodeOf(e.label);
        const name = node.kind === "station" ? node.station : e.label;
        rows.push({ at: e.at, source: "status", text: `換到 ${name}`, ref, cause: statusCause(e.at) });
        continue;
      }
      rows.push({ at: e.at, source: "status", text: `${e.action === "labeled" ? "貼上" : "撕掉"} ${e.label}`, ref, cause: statusCause(e.at) });
    }
  }
  timeline.forEach((e, i) => {
    if (e.type === "commented") {
      if (account !== null && e.actor === account && (e.body.split("\n", 1)[0] ?? "").trimEnd() === HEADLINE) return;
      // 派工（設定帳號）貼的留言與同一秒的換標籤併；別人的留言各自一行。
      const cause = account !== null && e.actor === account ? statusCause(e.at) : `comment:${e.at}:${i}`;
      rows.push({ at: e.at, source: "status", text: `留言：${oneLine(e.body, COMMENT_MAX)}`, ref: githubRef(links.comment(e.id)), cause });
    } else if (e.type === "cross-referenced") {
      rows.push({ at: e.at, source: "status", text: `連到 PR #${e.pull_number}`, ref, cause: `xref:${e.at}:${i}` });
    } else if (e.type === "closed") {
      rows.push({ at: e.at, source: "status", text: "關掉這一筆任務", ref, cause: `closed:${e.at}:${i}` });
    } else if (e.type === "reopened") {
      rows.push({ at: e.at, source: "status", text: "重開這一筆任務", ref, cause: `reopened:${e.at}:${i}` });
    }
  });
  return rows;
}

function roundsOf(p: Task["pulls"][number]): PullRound[] {
  return p.rounds ?? [{ commit: p.head_sha, risk_note: p.risk_note, evidence: p.evidence, evidence_valid: p.evidence_valid }];
}

function pullRows(
  task: Task,
  pulls: PullInfo[],
  queues: { pull: number; trail: QueueTrail }[],
  commits: { pull: number; commits: PullCommit[] }[],
  links: Links,
): RawRecord[] {
  const rows: RawRecord[] = [];
  let n = 0;
  const one = (at: string, text: string, href: string | null): void => {
    rows.push({ at, source: "pr", text, ref: githubRef(href), cause: `pr:${at}:${n++}` });
  };
  for (const p of task.pulls) {
    for (const r of roundsOf(p)) {
      const sha = (r.commit ?? "").slice(0, 7);
      if (r.risk_note) one(r.risk_note.at, `PR #${p.number} 程式檢查結果${sha ? `（${sha}）` : ""}`, links.pull(p.number));
      if (r.evidence) one(r.evidence.at, `PR #${p.number} 證據${sha ? `（${sha}）` : ""}`, links.pull(p.number));
    }
  }
  for (const p of pulls) {
    if (p.state === "merged" && p.merged_at) one(p.merged_at, `PR #${p.number} 合併`, links.pull(p.number));
  }
  for (const q of queues) {
    if (q.trail.status !== "ok") continue;
    for (const e of q.trail.events) {
      const text = e.kind === "enqueued" ? `PR #${q.pull} 排進合併佇列` : `PR #${q.pull} 被移出合併佇列${e.reason ? `：${oneLine(e.reason, COMMENT_MAX)}` : ""}`;
      one(e.at, text, e.ci_url ?? links.pull(q.pull));
    }
  }
  // 同一個 PR 同一秒的 push 與 commit 併成一行。
  for (const { pull, commits: list } of commits) {
    for (const c of list) {
      rows.push({
        at: c.at,
        source: "pr",
        text: `PR #${pull} commit ${c.sha.slice(0, 7)}：${oneLine(c.message.split("\n", 1)[0] ?? "", COMMENT_MAX)}`,
        ref: githubRef(c.url || null),
        cause: `push:${pull}:${secondOf(c.at)}`,
      });
    }
  }
  return rows;
}

// 派工推算出來的（等待、停手）不單獨成一行：併進它根據的那一筆。
// 等待根據現在狀態標籤最後一次貼上；停手根據那一秒的停手留言。
function dispatchRows(task: Task, links: Links): RawRecord[] {
  const rows: RawRecord[] = [];
  const ref = githubRef(links.issue);
  if (task.waiting_note && task.status_labels.length === 1) {
    const current = task.status_labels[0];
    const last = task.label_events.filter((e) => e.action === "labeled" && e.label === current).at(-1);
    if (last) {
      rows.push({ at: last.at, source: "status", text: `等待：${oneLine(task.waiting_note.reason, COMMENT_MAX)}`, ref, cause: statusCause(last.at) });
    }
  }
  if (task.dispatch_stopped) {
    const reason = task.dispatch_stopped.reason;
    rows.push({
      at: task.dispatch_stopped.at,
      source: "status",
      text: `派工停手：${reason ?? "autopilot 沒有合併這一筆"}`,
      ref,
      cause: statusCause(task.dispatch_stopped.at),
    });
  }
  return rows;
}

function runRows(runs: RunsResult): { rows: RawRecord[]; failure: string | null } {
  if (runs.status !== "ok") return { rows: [], failure: runs.reason };
  const rows: RawRecord[] = [];
  const missing: number[] = [];
  for (const r of runs.runs) {
    if (r.started_at === null) {
      missing.push(r.n);
      continue;
    }
    const result = r.result === null ? "沒有結果" : RESULT_TEXT[r.result];
    rows.push({ at: r.started_at, source: "run", text: `${r.station}站第 ${r.n} 輪開始，結果：${result}`, ref: { kind: "none" }, cause: `run:${r.n}`, run: r.n });
  }
  const failure = missing.length > 0 ? `第 ${[...missing].sort((a, b) => a - b).join("、")} 輪沒有開始時間` : null;
  return { rows, failure };
}

// 同一個來源、同一個起因的併成一行。每一組第一筆決定這一行的時間與第一眼那一句，每一筆都留在 parts。
function merge(records: RawRecord[]): HistoryEntry[] {
  const groups = new Map<string, RawRecord[]>();
  for (const r of records) {
    if (Number.isNaN(Date.parse(r.at))) continue; // 排不進時間，丟掉。
    const key = `${r.source}|${r.cause}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].map((group) => {
    const first = group[0] as RawRecord;
    const run = group.find((g) => g.run !== undefined)?.run;
    return {
      at: first.at,
      source: first.source,
      text: first.text,
      parts: group.map((g) => ({ at: g.at, text: g.text, ref: g.ref })),
      ...(run !== undefined ? { run } : {}),
    };
  });
}

// 七種來源合成一份清單。來源各自成敗；一個來源丟錯，只有它進 failed。
export function buildHistory(input: HistoryInput): HistoryResponse {
  const failed: HistoryFailure[] = [];
  const records: RawRecord[] = [];
  const fail = (source: HistorySource, reason: string): void => {
    if (!failed.some((f) => f.source === source && f.reason === reason)) failed.push({ source, reason });
  };
  if (input.core.ok) {
    const { task, timeline, pulls } = input.core.value;
    const links = linksOf(input.repo, task.number);
    records.push(...statusRows(task, timeline, input.account, input.table, links));
    const queues = input.queues.ok ? input.queues.value : [];
    const commits = input.commits?.ok ? input.commits.value : [];
    records.push(...pullRows(task, pulls, queues, commits, links));
    if (!input.queues.ok) fail("pr", input.queues.reason);
    else {
      const bad = input.queues.value.find((q) => q.trail.status === "unreadable");
      if (bad && bad.trail.status === "unreadable") fail("pr", bad.trail.reason);
    }
    if (input.commits && !input.commits.ok) fail("pr", input.commits.reason);
    const decisions = task.decisions ?? [];
    decisions.forEach((d, i) => {
      if (d.station === "spec") return;
      records.push({ at: d.at, source: "decision", text: decisionText(d), ref: githubRef(links.issue), cause: `decision:${d.at}:${i}` });
    });
    records.push(...specRows(decisions, links.issue));
    records.push(...dispatchRows(task, links));
  } else {
    for (const source of CORE_SOURCES) fail(source, input.core.reason);
  }
  // 上線不靠任務那一組：狀態檔自己成敗。
  if (input.deploy?.ok && input.number !== undefined) records.push(...shipRows(input.deploy.value, input.number));
  if (input.deploy && !input.deploy.ok) fail("ship", input.deploy.reason);
  if (input.ci) {
    if (input.ci.ok) records.push(...ciRows(input.ci.value));
    else fail("ci", input.ci.reason);
  }
  const run = input.runs.ok ? runRows(input.runs.value) : { rows: [], failure: input.runs.reason };
  records.push(...run.rows);
  if (run.failure !== null) fail("run", run.failure);

  // 穩定排序：同一個 at 保持來源順序。
  const entries = merge(records).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { entries, failed };
}
