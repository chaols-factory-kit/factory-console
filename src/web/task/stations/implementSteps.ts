import type { Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import type { RoundTime, StepTime } from "../stepper/stepTime.ts";
import { known, roundTime, runEnd, runTime, sinceTime, waitedTime } from "./stepClock.ts";

// 實作站的輪與步驟。純函式，不碰網路。（specs/task-stepper-implement/design.md 6.2）

export type ImplementStepTitle = "退回原因" | "待派工" | "執行紀錄" | "PR";

export interface ImplementStep {
  // 輪號加步驟名。資料更新之間要穩定。
  key: string;
  title: ImplementStepTitle;
  state: "done" | "current";
  // 這一輪的時間範圍（毫秒，含開頭、不含結尾）。第 1 輪讀不到開頭是 -Infinity，最後一輪結尾是 Infinity。
  from: number;
  to: number;
  // 執行紀錄那一步才有：這一輪最後一次起工人的輪號。這一輪沒有輪列是 null。
  runN?: number | null;
  // 退回原因那一步才有：退回那一則的全文。
  body?: string;
  // PR 那一步才有：這一輪看的 PR 編號（任務身上編號最大的）。
  pull?: number;
  // 開始時間與經過多久。讀不到的格是 null。
  time: StepTime;
}

export interface ImplementRound {
  n: number;
  steps: ImplementStep[];
  time: RoundTime;
}

export interface ImplementSteps {
  rounds: ImplementRound[];
}

const READY = "fac-ready";
const IN_PR = "fac-in-pr";
const RETURN_TITLES = ["派工退回實作", "autopilot 退回實作"];

function ms(iso: string | null): number | null {
  if (iso === null) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

function isReturn(body: string): boolean {
  // 第一行可能是看不到的站名註記，跳過它（派工貼的留言都有）。
  const first = body.split("\n").find((l) => l.trim() !== "" && !/^<!--.*-->$/.test(l.trim())) ?? "";
  const title = first.replace(/^\s*#*\s*/, "").trim();
  return RETURN_TITLES.some((t) => title.startsWith(t));
}

export function implementSteps(task: Task, rows: RunRow[]): ImplementSteps {
  const station = task.line?.stations.find((s) => s.station === "實作");
  if (station === undefined) return { rounds: [] };

  const events: { label: string; action: "labeled" | "unlabeled"; t: number }[] = [];
  for (const e of station.label_events ?? []) {
    const t = ms(e.at);
    if (t !== null) events.push({ label: e.label, action: e.action, t });
  }
  events.sort((a, b) => a.t - b.t);

  const mine: { t: number; row: RunRow }[] = [];
  for (const r of rows) {
    if (r.station !== "實作") continue;
    const t = ms(r.started_at);
    if (t !== null) mine.push({ t, row: r });
  }
  mine.sort((a, b) => a.t - b.t);

  const comments = (station.comments ?? [])
    .filter((c) => !c.impersonated)
    .map((c) => ({ t: ms(c.at), body: c.body }))
    .filter((c): c is { t: number; body: string } => c.t !== null)
    .sort((a, b) => a.t - b.t);

  const here = task.place?.box === "實作";
  const running = here && task.place?.state === "running";

  const starts = events.filter((e) => e.action === "labeled" && e.label === READY).map((e) => e.t);
  if (starts.length === 0 && (mine.length > 0 || here || events.length > 0)) starts.push(Number.NEGATIVE_INFINITY);
  if (starts.length === 0) return { rounds: [] };

  const pulls = task.pulls ?? [];
  const pull = pulls.length === 0 ? null : Math.max(...pulls.map((p) => p.number));
  // 沒有任何 fac-in-pr 事件可對時間（標籤事件缺）：有 PR 的任務，每一輪都當成有。
  const hasPrEvents = events.some((e) => e.action === "labeled" && e.label === IN_PR);

  const rounds: ImplementRound[] = [];
  starts.forEach((start, i) => {
    const n = i + 1;
    const next = starts[i + 1] ?? Number.POSITIVE_INFINITY;
    const isLast = i === starts.length - 1;
    const roundRows = mine.filter((m) => m.t >= start && m.t < next).map((m) => m.row);
    const steps: ImplementStep[] = [];
    const push = (title: ImplementStepTitle, state: "done" | "current", time: StepTime, extra: Partial<ImplementStep> = {}): void => {
      steps.push({ key: `${n}-${title}`, title, state, from: start, to: next, time, ...extra });
    };

    if (n >= 2) {
      const returned = comments.filter((c) => c.t < start && isReturn(c.body)).at(-1);
      if (returned !== undefined) push("退回原因", "done", { at: returned.t, note: null }, { body: returned.body });
    }

    const firstRun = mine.find((m) => m.t >= start && m.t < next);
    const gap = firstRun !== undefined && Number.isFinite(start) && firstRun.t > start;
    const latest = roundRows.at(-1);
    const hasPr =
      pull !== null &&
      (hasPrEvents
        ? events.some((e) => e.action === "labeled" && e.label === IN_PR && e.t >= start && e.t < next)
        : true);
    const failed = isLast && here && !running && (task.waiting_note?.code === "worker-failed" || latest?.result === "failure");
    const waitingNow = isLast && here && !running && !failed && !hasPr;
    if (waitingNow && roundRows.length === 0) push("待派工", "current", sinceTime(known(start), "已等"));

    // 做完的「待派工」不畫，等了多久放在執行紀錄的時間上。
    if (roundRows.length > 0 || (isLast && (running || failed))) {
      const run = runTime(latest, isLast && running);
      push(
        "執行紀錄",
        isLast && (running || failed) ? "current" : "done",
        gap ? waitedTime(known(start), firstRun?.t ?? null, run) : run,
        { runN: latest?.n ?? null },
      );
    }
    if (waitingNow && roundRows.length > 0) {
      steps.push({
        key: `${n}-待派工${gap ? "-再等" : ""}`,
        title: "待派工",
        state: "current",
        from: start,
        to: next,
        time: sinceTime(runEnd(latest), "已等"),
      });
    }

    // PR：這一輪貼上 fac-in-pr 的時間。標籤事件缺的就讀不到。
    const prAt = events.find((e) => e.action === "labeled" && e.label === IN_PR && e.t >= start && e.t < next)?.t ?? null;
    if (hasPr && pull !== null) push("PR", isLast && !running && !failed ? "current" : "done", { at: prAt, note: null }, { pull });

    const stamps = [
      Number.isFinite(next) ? next : null,
      ...roundRows.map((r) => runEnd(r)),
      prAt,
    ];
    rounds.push({ n, steps, time: roundTime(start, stamps, steps.some((s) => s.state === "current")) });
  });

  return { rounds };
}
