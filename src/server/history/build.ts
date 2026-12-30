import { decisionText } from "../../shared/decision-text.ts";
import type { HistoryEntry, HistoryFailure, HistoryResponse, HistorySource } from "../../shared/history.ts";
import type { Decision, LabelEvent, PullRound, Task } from "../../shared/model.ts";
import type { QueueTrail } from "../../shared/queue.ts";
import type { RunsResult } from "../../shared/run-log.ts";
import { contentFirstLine, type RawComment } from "../line/comments.ts";
import { groupDecisions } from "../line/decider.ts";
import { decisionComments, stateChain } from "../line/derive.ts";
import { HEADLINE } from "../line/stopped.ts";
import type { DispatchTable } from "../line/table.ts";
import type { PullCommit, PullInfo, TimelineEvent } from "../source/types.ts";
import type { CiRunWithJobs } from "./cache.ts";
import { ciRows } from "./ci.ts";
import { plainComment } from "./comment.ts";
import { labelName, replaceCodes } from "./names.ts";
import { githubRef, type RawRecord } from "./raw.ts";
import { commentSentence, flat, oneLine } from "./sentence.ts";
import { shipRows, type DeployStatus } from "./specs.ts";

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

const CORE_SOURCES: HistorySource[] = ["status", "pr", "decision", "spec"];
const RESULT_TEXT = { success: "成功", failure: "失敗", other: "沒有回報結果" } as const;
const GATE_NAME = { requirements: "需求", design: "設計", tasks: "拆單" } as const;
// 這幾個狀態標籤有自己的句子；其他屬於某一站的寫「進到<站>站」。
const LABEL_SENTENCE: Record<string, string> = {
  "fac-ready": "排進實作站",
  "fac-evidence": "證據產出了，等看證據",
  "fac-needs-info": "停在待補充",
  "fac-needs-decision": "停在待裁決",
  "fac-review-flagged": "審查標出了要看的地方",
  "fac-wont-do": "判斷不做",
};
// 撕狀態標籤與貼狀態標籤相差這麼久以內算換一站，只列貼的那一列。
const SWITCH_WINDOW_MS = 10_000;
// 撕掉 fac-needs-spec 之後這麼久以內任務關掉，是規格做完的收尾。
const SPEC_CLOSE_MS = 60_000;
// 派工寫的被擋次數（.factory/dispatch.py）。平常不列。
const BLOCKED = /^派工：.*工人做完了，過程中被擋了 \d+ 次/;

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

const commentKey = (at: string, body: string): string => `${at}\n${body}`;

function labelSentence(e: LabelEvent, table: DispatchTable, isStatus: boolean): string {
  if (e.action === "unlabeled") return `${isStatus ? "不再是" : "拿掉"}「${labelName(e.label)}」`;
  const fixed = LABEL_SENTENCE[e.label];
  if (fixed !== undefined) return fixed;
  const node = table.nodeOf(e.label);
  return node.kind === "station" ? `進到${node.station}站` : `貼上「${labelName(e.label)}」`;
}

// 這一筆沒有沒合併就關掉的 PR 裡，編號最大的那一個在 at 之前合併了。
function mergedBy(pulls: PullInfo[], at: string): boolean {
  const last = pulls.filter((p) => p.state !== "closed").sort((a, b) => b.number - a.number)[0];
  return last?.state === "merged" && !!last.merged_at && Date.parse(last.merged_at) <= Date.parse(at);
}

// 撕狀態標籤而沒換上別的：兩種收尾有自己的句子，平常不列。
function wrapUpOf(e: LabelEvent, timeline: TimelineEvent[], pulls: PullInfo[]): string | null {
  if (e.label === "fac-evidence") return mergedBy(pulls, e.at) ? "收尾：不用再看證據了" : null;
  if (e.label !== "fac-needs-spec") return null;
  const off = Date.parse(e.at);
  const closed = timeline.some((t) => t.type === "closed" && Date.parse(t.at) >= off && Date.parse(t.at) - off <= SPEC_CLOSE_MS);
  return closed ? "收尾：規格做完了" : null;
}

// decided：併進決定列的那幾則任務留言，不另成留言列。
function statusRows(
  task: Task,
  timeline: TimelineEvent[],
  pulls: PullInfo[],
  account: string | null,
  table: DispatchTable,
  links: Links,
  decided: Set<string>,
): RawRecord[] {
  const rows: RawRecord[] = [];
  const isStatus = (label: string): boolean => table.statusLabels.has(label) || label === "fac-evidence";
  const isAdd = (e: LabelEvent): boolean => e.action === "labeled" && isStatus(e.label);
  const addedAt = task.label_events.filter(isAdd).map((e) => Date.parse(e.at));
  const switched = (e: LabelEvent): boolean =>
    e.action === "unlabeled" && isStatus(e.label) && addedAt.some((t) => Math.abs(t - Date.parse(e.at)) <= SWITCH_WINDOW_MS);
  const bySecond = new Map<string, LabelEvent[]>();
  for (const e of task.label_events) {
    const k = secondOf(e.at);
    bySecond.set(k, [...(bySecond.get(k) ?? []), e]);
  }
  const ref = githubRef(links.issue);
  for (const group of bySecond.values()) {
    // 貼上的排最前面，那一行的句子才是「進到某某站」。同一秒貼兩個，寫後貼的那一個。
    const ordered = [...group.filter(isAdd).reverse(), ...group.filter((e) => !isAdd(e) && !switched(e))];
    for (const e of ordered) {
      const status = isStatus(e.label);
      const done = e.action === "unlabeled" && status ? wrapUpOf(e, timeline, pulls) : null;
      // 收尾自己一列：跟同一秒的別的事併在一起，勾開關也看不到這一句。
      rows.push(
        done === null
          ? { at: e.at, source: "status", text: labelSentence(e, table, status), ref, cause: statusCause(e.at) }
          : { at: e.at, source: "status", text: done, ref, cause: `wrap-up:${e.label}:${e.at}`, extra: true },
      );
    }
  }
  timeline.forEach((e, i) => {
    if (e.type === "commented") {
      if (decided.has(commentKey(e.at, e.body))) return;
      const first = contentFirstLine(e.body).trimEnd();
      const mine = account !== null && e.actor === account;
      // 現在這一次停手的留言由 dispatchRows 那一列代表。
      if (mine && first === HEADLINE && e.at === task.dispatch_stopped?.at) return;
      // 派工（設定帳號）貼的留言與同一秒的換標籤併；別人的留言各自一行。
      const cause = mine ? statusCause(e.at) : `comment:${e.at}:${i}`;
      rows.push({
        at: e.at,
        source: "status",
        text: commentSentence(e.body),
        ref: githubRef(links.comment(e.id)),
        cause,
        body: plainComment(e.body),
        ...(mine && BLOCKED.test(first) ? { extra: true as const } : {}),
      });
    } else if (e.type === "cross-referenced") {
      rows.push({ at: e.at, source: "pr", text: `連到 PR #${e.pull_number}`, ref: githubRef(links.pull(e.pull_number)), cause: `xref:${e.at}:${i}` });
    } else if (e.type === "closed") {
      rows.push({ at: e.at, source: "status", text: "任務關掉", ref, cause: `closed:${e.at}:${i}` });
    } else if (e.type === "reopened") {
      rows.push({ at: e.at, source: "status", text: "任務重開", ref, cause: `reopened:${e.at}:${i}` });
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
      const tail = sha ? `（${sha}）` : "";
      if (r.risk_note) one(r.risk_note.at, `程式檢查結果寫好了${tail}`, links.pull(p.number));
      if (r.evidence) one(r.evidence.at, `證據貼上了${tail}`, links.pull(p.number));
    }
  }
  const merged = new Set<number>();
  for (const p of pulls) {
    if (p.state !== "merged" || !p.merged_at) continue;
    merged.add(p.number);
    one(p.merged_at, "合併進預設分支", links.pull(p.number));
  }
  for (const q of queues) {
    if (q.trail.status !== "ok") continue;
    for (const e of q.trail.events) {
      // 因為合併完成而移出的，合併那一列已經說了。
      if (e.kind === "removed" && e.reason?.toLowerCase() === "merged" && merged.has(q.pull)) continue;
      const text = e.kind === "enqueued" ? "排進合併佇列" : `移出合併佇列${e.reason ? `：${oneLine(e.reason)}` : ""}`;
      one(e.at, text, e.ci_url ?? links.pull(q.pull));
    }
  }
  // 同一個 PR 同一秒的 push 與 commit 併成一行。
  for (const { pull, commits: list } of commits) {
    for (const c of list) {
      rows.push({
        at: c.at,
        source: "pr",
        text: `推上 ${c.sha.slice(0, 7)}：${oneLine(c.message.split("\n", 1)[0] ?? "")}`,
        ref: githubRef(c.url || null),
        cause: `push:${pull}:${secondOf(c.at)}`,
      });
    }
  }
  return rows;
}

// 一個決定一行：併進來的每一則留言各是一筆，第一筆帶那一行的句子。
function decisionRows(groups: { decision: Decision; comments: RawComment[] }[], pulls: PullInfo[], links: Links): RawRecord[] {
  // PR 的留言沒有 id，出處指到那個 PR。
  const hrefOf = (c: RawComment): string | null => {
    if (c.source === "issue") return links.comment(c.id);
    const pull = pulls.find((p) => p.comments.some((x) => x.at === c.at && x.body === c.body));
    return pull ? links.pull(pull.number) : links.issue;
  };
  return groups.flatMap(({ decision: d, comments }, i) => {
    const gate = d.gate ? GATE_NAME[d.gate] : "";
    // 自動決定的結論是程式寫的；廠主與 Claude 寫的照原字。
    const tail = d.headline ? `，${d.who === "auto" ? replaceCodes(d.result) : d.result}` : "";
    return comments.map((c, j): RawRecord => {
      return {
        at: c.at,
        entryAt: d.at,
        source: "decision",
        text: j === 0 ? `${decisionText(d)}${gate}${tail}` : commentSentence(c.body),
        ref: githubRef(hrefOf(c)),
        cause: `decision:${i}`,
        body: plainComment(c.body),
        // 「規格」篩得到併進決定的那幾列。
        ...(d.station === "spec" ? { also: ["spec" as const] } : {}),
        ...(d.who === "owner" ? { answered: true as const } : {}),
      };
    });
  });
}

// 派工推算出來的（等待、停手）不單獨成一行：併進它根據的那一筆。
// 等待根據現在狀態標籤最後一次貼上；停手根據那一秒的停手留言。
function dispatchRows(task: Task, timeline: TimelineEvent[], account: string | null, links: Links): RawRecord[] {
  const rows: RawRecord[] = [];
  const ref = githubRef(links.issue);
  if (task.waiting_note && task.status_labels.length === 1) {
    const current = task.status_labels[0];
    const last = task.label_events.filter((e) => e.action === "labeled" && e.label === current).at(-1);
    if (last) {
      rows.push({ at: last.at, source: "status", text: `等待：${oneLine(replaceCodes(task.waiting_note.reason))}`, ref, cause: statusCause(last.at) });
    }
  }
  if (task.dispatch_stopped) {
    const { at, reason } = task.dispatch_stopped;
    const stop = timeline.find(
      (e): e is Extract<TimelineEvent, { type: "commented" }> =>
        e.type === "commented" && e.at === at && e.actor === account && contentFirstLine(e.body).trimEnd() === HEADLINE,
    );
    rows.push({
      at,
      source: "status",
      text: `派工停手：${replaceCodes(reason ?? "autopilot 沒有合併這一筆")}`,
      ref: stop ? githubRef(links.comment(stop.id)) : ref,
      cause: statusCause(at),
      ...(stop ? { body: plainComment(stop.body) } : {}),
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
    rows.push({ at: r.started_at, source: "run", text: `${r.station}站第 ${r.n} 輪，${result}`, ref: { kind: "none" }, cause: `run:${r.n}`, run: r.n });
  }
  const failure = missing.length > 0 ? `第 ${[...missing].sort((a, b) => a - b).join("、")} 輪沒有開始時間` : null;
  return { rows, failure };
}

// 出處取留言那一個：有留言的排前面，省略的留言排在其他留言後面。
const partRank = (r: RawRecord): number => (r.body === undefined ? 2 : r.extra ? 1 : 0);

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
    const also = [...new Set(group.flatMap((g) => g.also ?? []))];
    return {
      at: first.entryAt ?? first.at,
      source: first.source,
      text: first.text,
      parts: [...group]
        .sort((a, b) => partRank(a) - partRank(b))
        // 全文跟那一行的句子一樣就沒有更多可以看的。
        .map((g) => ({ at: g.at, text: g.text, ref: g.ref, ...(g.body !== undefined && flat(g.body) !== first.text ? { body: g.body } : {}) })),
      ...(run !== undefined ? { run } : {}),
      // 一行裡有一筆不是省略的，整行就不是。
      ...(group.every((g) => g.extra) ? { extra: true as const } : {}),
      ...(also.length > 0 ? { also } : {}),
      ...(group.some((g) => g.answered) ? { answered: true as const } : {}),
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
    const groups = groupDecisions(decisionComments(timeline, pulls), stateChain(timeline, input.table), input.table);
    const decided = new Set(groups.flatMap((g) => g.comments.filter((c) => c.source === "issue").map((c) => commentKey(c.at, c.body))));
    records.push(...statusRows(task, timeline, pulls, input.account, input.table, links, decided));
    const queues = input.queues.ok ? input.queues.value : [];
    const commits = input.commits?.ok ? input.commits.value : [];
    records.push(...pullRows(task, pulls, queues, commits, links));
    if (!input.queues.ok) fail("pr", input.queues.reason);
    else {
      const bad = input.queues.value.find((q) => q.trail.status === "unreadable");
      if (bad && bad.trail.status === "unreadable") fail("pr", bad.trail.reason);
    }
    if (input.commits && !input.commits.ok) fail("pr", input.commits.reason);
    records.push(...decisionRows(groups, pulls, links));
    records.push(...dispatchRows(task, timeline, input.account, links));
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
