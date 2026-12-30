// 讀齊一筆任務的關卡事實（specs/task-decide-mode/design.md 第 6 節「路由回傳」）。只讀。
// 讀取的路由與儲存的路由共用這一支，判法在 shared/gate-change.ts。
import type { GateChild, GateFacts, GateSpecFacts, GateStateResponse } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { nothingToSee } from "../line/no-screen.ts";
import { matchPulls, queueOf } from "../line/pull.ts";
import { readQueueInput, withMerged } from "../line/queue.ts";
import { readRuns } from "../local/runs.ts";
import { toTask, type LineContext } from "../routes/read.ts";
import { readSettings } from "../settings/read.ts";
import type { IssueRef, RawRelations, ReadSource, SpecFile } from "../source/types.ts";

export interface GateStateDeps {
  reader: ReadSource;
  line: LineContext;
  // 派工在跑清單的路徑。沒給就是讀不到。
  runningFile?: string | undefined;
}

export interface GateStateOptions {
  // 只有 seed 來源看：選哪一種 factory.json。
  variant?: string | undefined;
  // 關係一定重讀。改回快取的當作讀不到。
  fresh?: boolean;
}

const WAITS_FOR_OWNER = ["fac-needs-info", "fac-needs-decision"];
const SPEC_GATES = ["requirements", "design", "tasks"] as const;

const gateLabelsOf = (issue: IssueRef): string[] => issue.labels.filter((l) => l.startsWith("fac-gate-"));

// issue 是這一筆的 spec.json。讀不懂的 JSON 認不出是誰的，跳過（同 line/waiting.ts）。
function specFacts(specs: SpecFile[] | null, number: number): GateFacts["spec"] {
  if (specs === null) return "unreadable";
  for (const f of specs) {
    if (!/^specs\/[^/]+\/spec\.json$/.test(f.path)) continue;
    let json: { issue?: unknown; approvals?: unknown; preapproved?: unknown; hold?: unknown } | null;
    try {
      json = JSON.parse(f.content) as typeof json;
    } catch {
      continue;
    }
    if (json?.issue !== number) continue;
    if (typeof json.approvals !== "object" || json.approvals === null) return "unreadable";
    const raw = json.approvals as Record<string, { generated?: unknown; approved?: unknown } | undefined>;
    const approvals: GateSpecFacts["approvals"] = {};
    for (const gate of SPEC_GATES) approvals[gate] = { generated: raw[gate]?.generated === true, approved: raw[gate]?.approved === true };
    const ui = f.path.replace(/spec\.json$/, "ui/");
    return {
      approvals,
      preapproved: Boolean(json.preapproved),
      hold: typeof json.hold === "string" && json.hold !== "",
      has_ui: specs.some((s) => s.path.startsWith(ui)),
    };
  }
  return "none";
}

async function load(deps: GateStateDeps, number: number, opts: GateStateOptions): Promise<GateStateResponse> {
  const { reader, line } = deps;

  const relations = async (): Promise<RawRelations | null> => {
    let stale = false;
    try {
      const raw = await reader.getRelations(number, opts.fresh ? { fresh: true, onStale: () => (stale = true) } : undefined);
      return stale ? null : raw;
    } catch {
      return null;
    }
  };
  const [issues, pulls, specs, settings, rel] = await Promise.all([
    reader.listTasks(),
    reader.listPulls(),
    reader.listSpecFiles().catch(() => null),
    readSettings(reader, opts.variant),
    relations(),
  ]);
  const issue = issues.find((i) => i.number === number);
  if (!issue) return { ok: false, reason: `找不到任務 #${number}` };

  const queue = await readQueueInput(reader, [issue], pulls);
  const task = toTask(issue, await reader.getTimeline(number), pulls, specs ?? [], line, line.traces(), queue);

  const runs = deps.runningFile === undefined ? undefined : readRuns(deps.runningFile);
  const runningOf = (n: number): GateFacts["running"] => {
    if (!runs?.ok) return "unreadable";
    const run = runs.runs.find((r) => r.task === n);
    return run ? { station: run.station } : false;
  };
  const reviewed = line.reviewPassed?.() ?? {};

  const statusOf = (i: IssueRef): string[] => i.labels.filter((l) => line.table.statusLabels.has(l));
  const factsOf = (i: IssueRef, status: string | null): GateFacts => {
    const matched = withMerged(matchPulls(i.number, pulls), queue);
    const open = matched.filter((p) => p.state === "open");
    const running = runningOf(i.number);
    const labels = statusOf(i);
    const passed = reviewed[i.number];
    return {
      number: i.number,
      state: i.state,
      status,
      gate_labels: gateLabelsOf(i),
      major: deriveSeverity(i.labels).level === "major",
      running,
      queue:
        queue?.state.status === "unreadable" ? "unreadable" : open.some((p) => queueOf(p, queue?.state)) ? "queued" : "no",
      pull: open.length > 0 ? "open" : matched.some((p) => p.state === "merged") ? "merged" : "none",
      spec: specFacts(specs, i.number),
      review_passed:
        i.labels.includes(settings.reviewed_label) ||
        status === "fac-evidence" ||
        (running !== false && running !== "unreadable" && running.station === "驗證") ||
        (passed !== undefined && open.some((p) => p.head_sha === passed)),
      nothing_to_see:
        i.state === "open" && labels.length === 1 && labels[0] === "fac-evidence" && nothingToSee(matched, line.account, i.body),
    };
  };
  const only = (labels: string[]): string | null => (labels.length === 1 ? (labels[0] as string) : null);

  const current = only(statusOf(issue));
  const status = current !== null && WAITS_FOR_OWNER.includes(current) ? task.line.previous_state : current;

  let parent: Extract<GateStateResponse, { ok: true }>["parent"] = "unreadable";
  let children: GateChild[] | "unreadable" = "unreadable";
  if (rel !== null) {
    const find = (n: number) => issues.find((i) => i.number === n);
    if (rel.parent === undefined) parent = null;
    else {
      const found = find(rel.parent);
      if (found) parent = { number: found.number, gate_labels: gateLabelsOf(found) };
    }
    const subs = rel.sub_issues.filter((n) => n !== number).map(find);
    if (subs.every((s): s is IssueRef => s !== undefined)) {
      children = subs
        .filter((s) => s.state === "open")
        .map((s) => ({ ...factsOf(s, only(statusOf(s))), title: s.title }))
        .filter((c) => c.pull !== "merged");
    }
  }

  return { ok: true, settings, task: factsOf(issue, status), parent, children };
}

// 任務、PR、時間線任一讀不到就整份回 ok: false；其他各項讀不到標在各自的欄位上。
export async function loadGateState(deps: GateStateDeps, number: number, opts: GateStateOptions = {}): Promise<GateStateResponse> {
  try {
    return await load(deps, number, opts);
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}
