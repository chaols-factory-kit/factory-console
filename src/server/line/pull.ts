import type { ImpersonatedNote, PullNote, PullRequest, PullRound } from "../../shared/model.ts";
import type { PullInfo } from "../source/types.ts";
import { contentFirstLine, EVIDENCE_TITLE, isNoteTitle, RISK_NOTE_HEAD } from "./comments.ts";
import type { QueueInput } from "./queue.ts";

const CLOSING_RE = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)(?!\d)/gi;

// 先查分支 task/<編號>，對不到再查關閉語法。對到幾個就回幾個。
export function matchPulls(taskNumber: number, pulls: PullInfo[]): PullInfo[] {
  const byBranch = pulls.filter((p) => p.branch === `task/${taskNumber}`);
  if (byBranch.length > 0) return byBranch;
  return pulls.filter((p) => {
    for (const m of p.body.matchAll(CLOSING_RE)) {
      if (Number(m[1]) === taskNumber) return true;
    }
    return false;
  });
}

// 只認設定帳號寫的留言。認不出設定帳號（null）就沒有人算數。
export function notesOf(pull: PullInfo, title: string, account: string | null): PullNote[] {
  const re = new RegExp(`^${title} — ([0-9a-f]{7,40})(?![0-9a-f])`, "i");
  const out: { note: PullNote; time: number; index: number }[] = [];
  pull.comments.forEach((c, index) => {
    if (account === null || c.actor !== account) return;
    const first = contentFirstLine(c.body);
    const m = re.exec(first);
    if (m) out.push({ note: { body: c.body, at: c.at, commit: m[1] as string }, time: Date.parse(c.at), index });
  });
  // 時間晚的在後面；時間一樣就照原本的順序。
  out.sort((a, b) => a.time - b.time || a.index - b.index);
  return out.map((x) => x.note);
}

export function matchesHead(note: PullNote, head: string): boolean {
  return head.toLowerCase().startsWith(note.commit.toLowerCase());
}

// 標題對、但不是設定帳號寫的：標出來，不算數。
function impersonatedOf(pull: PullInfo, account: string | null): ImpersonatedNote[] {
  const out: ImpersonatedNote[] = [];
  for (const c of pull.comments) {
    if (account !== null && c.actor === account) continue;
    const first = contentFirstLine(c.body);
    const kind = first.startsWith(EVIDENCE_TITLE) ? "證據" : isNoteTitle(first) ? "程式檢查結果" : null;
    if (kind) out.push({ kind, actor: c.actor, at: c.at, body: c.body });
  }
  return out;
}

// 開著的 PR 排在佇列裡才有值。佇列沒開、還沒讀到、讀不到、PR 已合併或關閉都是 undefined（不帶欄位）。
export function queueOf(pull: Pick<PullInfo, "number" | "state">, queue: QueueInput["state"] | undefined): PullRequest["queue"] {
  if (pull.state !== "open" || queue?.status !== "ok") return undefined;
  const entry = queue.entries.find((e) => e.pull === pull.number);
  if (!entry) return undefined;
  return {
    position: entry.position,
    state: entry.state,
    ...(entry.enqueued_at ? { enqueued_at: entry.enqueued_at } : {}),
    ...(queue.typical ? { typical: queue.typical } : {}),
  };
}

function sameCommit(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x.startsWith(y) || y.startsWith(x);
}

// 一輪是一個 commit 上的風險說明與證據。同一個 commit 同一種留言，後來的取代前面的。
// 輸入由舊到新；輸出新到舊，順序看那一輪最晚的一則留言。
export function roundsOfNotes(riskNotes: PullNote[], evidenceNotes: PullNote[], head: string): PullRound[] {
  type Group = { commit: string; risk: PullNote | null; evidence: PullNote | null; last: number };
  const groups: Group[] = [];
  const all = [
    ...riskNotes.map((note) => ({ kind: "risk" as const, note })),
    ...evidenceNotes.map((note) => ({ kind: "evidence" as const, note })),
  ].sort((a, b) => Date.parse(a.note.at) - Date.parse(b.note.at));
  all.forEach(({ kind, note }, i) => {
    let g = groups.find((x) => sameCommit(x.commit, note.commit));
    if (!g) {
      g = { commit: note.commit, risk: null, evidence: null, last: i };
      groups.push(g);
    }
    if (kind === "risk") g.risk = note;
    else g.evidence = note;
    g.last = i;
  });
  return groups
    .sort((a, b) => b.last - a.last)
    .map((g) => ({
      commit: g.commit,
      risk_note: g.risk,
      evidence: g.evidence,
      evidence_valid: g.evidence !== null && matchesHead(g.evidence, head),
    }));
}

export function toPullRequest(pull: PullInfo, account: string | null, queue?: QueueInput["state"]): PullRequest {
  const inQueue = queueOf(pull, queue);
  const evidenceNotes = notesOf(pull, "## 證據", account);
  const riskNotes = notesOf(pull, RISK_NOTE_HEAD, account);
  // 有對得上 head 的就用它，不然給最新的一則，讓畫面標舊的。
  const valid = evidenceNotes.filter((n) => matchesHead(n, pull.head_sha));
  const evidence = valid.at(-1) ?? evidenceNotes.at(-1) ?? null;
  return {
    number: pull.number,
    branch: pull.branch,
    state: pull.state,
    ci: pull.ci,
    head_sha: pull.head_sha,
    risk_note: riskNotes.at(-1) ?? null,
    evidence,
    evidence_valid: valid.length > 0,
    rounds: roundsOfNotes(riskNotes, evidenceNotes, pull.head_sha),
    impersonated_notes: impersonatedOf(pull, account),
    ...(inQueue ? { queue: inQueue } : {}),
  };
}
