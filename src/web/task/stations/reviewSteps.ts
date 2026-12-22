import { effective, REVIEW_GATE } from "../../../shared/effective.ts";
import type { GateSettings, PullRequest, PullRound, Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { roundsOf } from "../../../shared/rounds.ts";
import { decisionsFor } from "./rounds.ts";

// 審查站的輪與步驟。純函式，不碰網路。（specs/task-stepper-review/design.md 6.1）

export type ReviewStepTitle = "待派工" | "執行紀錄" | "風險說明" | "決定";

export interface ReviewStep {
  // 輪號加步驟名。資料更新之間要穩定。
  key: string;
  title: ReviewStepTitle;
  state: "done" | "current";
  // 這一輪的時間範圍（毫秒，含開頭、不含結尾）。第 1 輪開頭是 -Infinity，沒有風險說明的最後一輪結尾是 Infinity。
  from: number;
  to: number;
  // 執行紀錄那一步才有：這一輪最後一次起工人的輪號。沒有輪列是 null。
  runN?: number | null;
  // 風險說明那一步才有。
  pull?: PullRequest;
  round?: PullRound;
}

export interface ReviewRound {
  n: number;
  steps: ReviewStep[];
}

export interface ReviewSteps {
  rounds: ReviewRound[];
}

function ms(iso: string | null | undefined): number | null {
  if (iso === null || iso === undefined) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

interface Note {
  t: number;
  pull: PullRequest;
  round: PullRound;
}

function sameCommit(a: string, b: string): boolean {
  if (a === "" || b === "") return false;
  return a.startsWith(b) || b.startsWith(a);
}

// settings 可省略（讀不到就當關卡是停的）。給了而且審查那一格不是 stop，就沒有「決定」。
export function reviewSteps(
  task: Task,
  rows: RunRow[],
  settings: GateSettings | null = null,
  parent: Pick<Task, "gate_labels"> | null = null,
): ReviewSteps {
  const pulls = task.pulls ?? [];

  const notes: Note[] = [];
  for (const pull of pulls) {
    for (const round of roundsOf(pull)) {
      const t = ms(round.risk_note?.at);
      if (t !== null) notes.push({ t, pull, round });
    }
  }
  notes.sort((a, b) => a.t - b.t);

  const mine: { t: number; row: RunRow }[] = [];
  for (const r of rows) {
    if (r.station !== "審查") continue;
    const t = ms(r.started_at);
    if (t !== null) mine.push({ t, row: r });
  }
  mine.sort((a, b) => a.t - b.t);

  const here = task.place?.box === "審查";
  const running = here && task.place?.state === "running";
  const lastNote = notes.at(-1);

  // 新的一輪：還沒有風險說明。開著的 PR 的 head 不是最新一輪審過的，或有輪列晚於最新的風險說明，或正在跑。
  const newHead = pulls.some((p) => {
    if (p.state !== "open") return false;
    const newest = notes.filter((n) => n.pull === p).at(-1);
    return newest === undefined ? p.head_sha !== "" : !sameCommit(p.head_sha, newest.round.commit);
  });
  const laterRow = mine.some((m) => lastNote === undefined || m.t > lastNote.t);
  const pending = here && (running || newHead || laterRow);

  if (notes.length === 0 && !pending) return { rounds: [] };

  // 每一輪：開頭、結尾、風險說明。
  const spans: { from: number; to: number; note: Note | null }[] = [];
  notes.forEach((note, i) => {
    spans.push({ from: i === 0 ? Number.NEGATIVE_INFINITY : (notes[i - 1] as Note).t, to: note.t, note });
  });
  if (pending) spans.push({ from: lastNote?.t ?? Number.NEGATIVE_INFINITY, to: Number.POSITIVE_INFINITY, note: null });

  const decisions = decisionsFor(task, "review");
  const gateAuto =
    settings !== null && settings.status === "ok" && effective(task, settings, parent).cells[REVIEW_GATE] !== "stop";

  const rounds: ReviewRound[] = spans.map((span, i) => {
    const n = i + 1;
    const isLast = i === spans.length - 1;
    const roundRows = mine.filter((m) => m.t >= span.from && m.t < span.to).map((m) => m.row);
    const latest = roundRows.at(-1);
    const steps: ReviewStep[] = [];
    const base = { from: span.from, to: span.to };
    const push = (title: ReviewStepTitle, state: "done" | "current", extra: Partial<ReviewStep> = {}): void => {
      const { key: suffix = "", ...rest } = extra;
      steps.push({ key: `${n}-${title}${suffix}`, title, state, ...base, ...rest });
    };

    const live = isLast && here && span.note === null;
    const failed = live && !running && (task.waiting_note?.code === "worker-failed" || latest?.result === "failure");
    const waitingNow = live && !running && !failed;

    const firstRow = mine.find((m) => m.t >= span.from && m.t < span.to);
    // 第 1 輪讀不到開頭（負無限大）：起了工人就表示之前等過派工。
    const gap = firstRow !== undefined && (!Number.isFinite(span.from) || firstRow.t > span.from);

    if (waitingNow && roundRows.length === 0) push("待派工", "current");
    else if (gap) push("待派工", "done");

    if (roundRows.length > 0 || running || failed) {
      push("執行紀錄", running || failed ? "current" : "done", { runN: latest?.n ?? null });
    }
    // 跑過了、現在又在等派工：排在執行紀錄後面。
    if (waitingNow && roundRows.length > 0) push("待派工", "current", { key: gap ? "-再等" : "" });

    if (span.note !== null) {
      push("風險說明", "done", { pull: span.note.pull, round: span.note.round });
    }

    // 決定：只有最後一輪，而且這一輪有風險說明。
    if (isLast && span.note !== null) {
      if (task.place?.box === "審查關卡" && !gateAuto) push("決定", "current");
      else if (decisions.length > 0) push("決定", "done");
    }

    return { n, steps };
  });

  return { rounds };
}
