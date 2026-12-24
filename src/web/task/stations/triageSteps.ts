import type { Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { classifyComment } from "../../actions/decision.ts";
import type { RoundTime, StepTime } from "../stepper/stepTime.ts";
import { known, roundTime, runEnd, runTime, sinceTime, spanTime, waitedTime } from "./stepClock.ts";

// 分辨站的輪與步驟。純函式，不碰網路。（specs/middle-stepper/design.md 6.2）

export type TriageStepTitle = "待開工" | "待派工" | "執行紀錄" | "問題" | "路線說明";

export interface TriageStep {
  // 輪號加步驟名。資料更新之間要穩定。
  key: string;
  title: TriageStepTitle;
  state: "done" | "current";
  // 這一輪的時間範圍（毫秒，含開頭、不含結尾）。第 1 輪讀不到開頭是 -Infinity，最後一輪結尾是 Infinity。
  // 畫面用它挑這一輪的留言與廠主的回答。
  from: number;
  to: number;
  // 執行紀錄那一步才有：這一輪最後一次起工人的輪號。這一輪沒有輪列（正在跑、輪列還沒讀到）是 null。
  runN?: number | null;
  // 開始時間與經過多久。讀不到的格是 null。
  time: StepTime;
}

export interface TriageRound {
  n: number;
  steps: TriageStep[];
  time: RoundTime;
}

export interface TriageSteps {
  rounds: TriageRound[];
  // 任務身上的狀態標籤不是剛好一個時的說明。stepper 照常排。
  note: string | null;
}

const TRIAGE = "fac-triage";
const ASK = ["fac-needs-info", "fac-needs-decision"];

function ms(iso: string | null): number | null {
  if (iso === null) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

interface Ev {
  label: string;
  action: "labeled" | "unlabeled";
  t: number;
}

export function triageSteps(task: Task, rows: RunRow[]): TriageSteps {
  const station = task.line?.stations.find((s) => s.station === "分辨");
  const labels = task.status_labels ?? [];
  const note = labels.length === 1 ? null : `任務身上的狀態標籤不是剛好一個（現在有 ${labels.length} 個），下面照歷史排。`;
  if (station === undefined) return { rounds: [], note };

  const events: Ev[] = [];
  for (const e of station.label_events ?? []) {
    const t = ms(e.at);
    if (t !== null) events.push({ label: e.label, action: e.action, t });
  }
  events.sort((a, b) => a.t - b.t);

  const mine: { t: number; row: RunRow }[] = [];
  for (const r of rows) {
    if (r.station !== "分辨") continue;
    const t = ms(r.started_at);
    if (t !== null) mine.push({ t, row: r });
  }
  mine.sort((a, b) => a.t - b.t);

  const comments = (station.comments ?? [])
    .filter((c) => !c.impersonated)
    .map((c) => ({ t: ms(c.at), body: c.body }))
    .filter((c): c is { t: number; body: string } => c.t !== null);

  const here = task.place?.box === "分辨";
  const running = here && task.place?.state === "running";

  // 輪的開頭：任務貼上 fac-triage。
  const starts = events.filter((e) => e.action === "labeled" && e.label === TRIAGE).map((e) => e.t);

  // 先放著：第一個標籤事件是 fac-needs-decision，而它之前沒有任何一輪。
  const first = events[0];
  const parkedAt =
    first !== undefined &&
    first.action === "labeled" &&
    first.label === "fac-needs-decision" &&
    !mine.some((m) => m.t < first.t) &&
    !starts.some((s) => s < first.t)
      ? first.t
      : null;

  // 一開始就直接跑、而標籤事件讀不到開頭的，補一個最早的開頭。
  if (starts.length === 0 && parkedAt === null && (mine.length > 0 || here || comments.length > 0 || events.length > 0)) {
    starts.push(Number.NEGATIVE_INFINITY);
  }

  if (starts.length === 0 && parkedAt === null) return { rounds: [], note };

  const rounds: TriageRound[] = [];

  // 還停在先放著，而且還沒有任何一輪。
  if (starts.length === 0 && parkedAt !== null) {
    const parkedStep: TriageStep = {
      key: "1-待開工",
      title: "待開工",
      state: "current",
      from: parkedAt,
      to: Number.POSITIVE_INFINITY,
      time: sinceTime(parkedAt, "已放著"),
    };
    return { rounds: [{ n: 1, steps: [parkedStep], time: roundTime(parkedAt, [], true) }], note };
  }

  starts.forEach((start, i) => {
    const n = i + 1;
    const next = starts[i + 1] ?? Number.POSITIVE_INFINITY;
    const isLast = i === starts.length - 1;
    const inRound = events.filter((e) => e.t >= start && e.t < next && !(e.t === start && e.label === TRIAGE && e.action === "labeled"));
    const asked = inRound.some((e) => e.action === "labeled" && ASK.includes(e.label));
    const unlabeled = inRound.some((e) => e.action === "unlabeled" && e.label === TRIAGE);
    // 離開分辨站：沒有問題，而且撕掉了 fac-triage、或下一輪已經開始、或現在已經不在分辨站。
    const left = !asked && (unlabeled || !isLast || !here);
    const roundRows = mine.filter((m) => m.t >= start && m.t < next).map((m) => m.row);
    const steps: TriageStep[] = [];
    const push = (
      title: TriageStepTitle,
      state: "done" | "current",
      time: StepTime,
      extra: { runN?: number | null; keySuffix?: string } = {},
    ): void => {
      const parked = title === "待開工" && parkedAt !== null;
      const { keySuffix = "", ...rest } = extra;
      steps.push({ key: `${n}-${title}${keySuffix}`, title, state, from: parked ? parkedAt : start, to: parked ? start : next, time, ...rest });
    };

    if (n === 1 && parkedAt !== null) {
      push("待開工", "done", spanTime(parkedAt, known(start)));
    }

    // 待派工：這一輪沒有起過工人（目前在等），或貼上之後到第一次起工人之間有時間差。
    const firstRun = mine.find((m) => m.t >= start && m.t < next);
    const gap = firstRun !== undefined && Number.isFinite(start) && firstRun.t > start;
    const latest = roundRows.at(-1);
    const failed =
      isLast && here && !running && !asked && (task.waiting_note?.code === "worker-failed" || latest?.result === "failure");
    // 現在在分辨站、沒在跑、也沒失敗：一定有目前這一步「待派工」。
    const waitingNow = isLast && here && !running && !asked && !left && !failed;
    if (waitingNow && roundRows.length === 0) push("待派工", "current", sinceTime(known(start), "已等"));

    // 執行紀錄：這一輪有輪列，或現在正在跑。做完的「待派工」不畫，等了多久放在它的時間上。
    if (roundRows.length > 0 || (isLast && (running || failed))) {
      push(
        "執行紀錄",
        isLast && (running || failed) ? "current" : "done",
        gap ? waitedTime(known(start), firstRun?.t ?? null, runTime(latest, isLast && running)) : runTime(latest, isLast && running),
        { runN: latest?.n ?? null },
      );
    }
    // 跑過了、現在又在等派工（例如退回再來）：待派工排在執行紀錄後面。
    if (waitingNow && roundRows.length > 0) push("待派工", "current", sinceTime(runEnd(latest), "已等"), { keySuffix: gap ? "-再等" : "" });

    const inRoundComments = comments.filter((c) => c.t >= start && c.t < next);
    if (asked) {
      const stillAsking = isLast && ASK.some((l) => labels.includes(l));
      const askedAt = inRoundComments.filter((c) => classifyComment(c.body) === "question").at(-1)?.t ?? null;
      push("問題", stillAsking ? "current" : "done", stillAsking ? sinceTime(askedAt, "等你") : { at: askedAt, note: null });
    } else if (left) {
      const routeAt = inRoundComments.filter((c) => classifyComment(c.body) === "route").at(-1)?.t ?? null;
      if (routeAt !== null) push("路線說明", "done", { at: routeAt, note: null });
    }

    const stamps = [
      Number.isFinite(next) ? next : null,
      ...roundRows.map((r) => runEnd(r)),
      ...inRoundComments.map((c) => c.t),
      ...inRound.map((e) => e.t),
    ];
    rounds.push({ n, steps, time: roundTime(start, stamps, steps.some((s) => s.state === "current")) });
  });

  return { rounds, note };
}
