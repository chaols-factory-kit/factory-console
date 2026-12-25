import { effective, VERIFY_GATE } from "../../../shared/effective.ts";
import type { GateSettings, PullRequest, PullRound, Decision, Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import { roundsOf } from "../../../shared/rounds.ts";
import type { RoundTime, StepTime } from "../stepper/stepTime.ts";
import { decisionsFor } from "./rounds.ts";
import { waitedTime } from "./stepClock.ts";

// 驗證站的輪與步驟。純函式，不碰網路。（specs/task-verify-stepper/design.md 6.1）

export type VerifyStepTitle = "待派工" | "執行紀錄" | "證據" | "決定";

export interface VerifyStep {
  // 輪號加步驟名。資料更新之間要穩定。
  key: string;
  title: VerifyStepTitle;
  state: "done" | "current";
  // 這一輪的時間範圍（毫秒，含開頭、不含結尾）。第 1 輪開頭是 -Infinity，沒有證據的最後一輪結尾是 Infinity。
  from: number;
  to: number;
  // 執行紀錄那一步才有：這一輪最後一次起工人的輪號。沒有輪列是 null。
  runN?: number | null;
  // 證據那一步才有。
  pull?: PullRequest;
  round?: PullRound;
  // 決定那一步已決定時才有。
  decision?: Decision;
  // 決定那一步：關卡設定不是停、沒有決定紀錄，寫「自動核准」。
  auto?: boolean;
  // 決定那一步：主任務還沒讀到（loading）或讀不到（failed），關卡設定算不出來。不寫自動核准、不畫按鈕。
  unknown?: "loading" | "failed";
  // 證據那一步：停在關卡等廠主，按鈕畫在這一步底部。
  awaiting?: boolean;
  // 時間。讀不到的 at 是 null、note 是 null。
  time: StepTime;
}

export interface VerifyRound {
  n: number;
  steps: VerifyStep[];
  time: RoundTime;
}

export interface VerifySteps {
  rounds: VerifyRound[];
}

function ms(iso: string | null | undefined): number | null {
  if (iso === null || iso === undefined) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

interface Ev {
  t: number;
  pull: PullRequest;
  round: PullRound;
}

function sameCommit(a: string, b: string): boolean {
  if (a === "" || b === "") return false;
  return a.startsWith(b) || b.startsWith(a);
}

// settings 可省略（讀不到就當關卡是停的）。給了而且驗證那一格不是 stop，停在關卡也沒有「決定」。
export function verifySteps(
  task: Task,
  rows: RunRow[],
  settings: GateSettings | null = null,
  parent: Pick<Task, "gate_labels"> | null = null,
  parentGate: "known" | "loading" | "failed" = "known",
): VerifySteps {
  const pulls = task.pulls ?? [];

  const evs: Ev[] = [];
  for (const pull of pulls) {
    for (const round of roundsOf(pull)) {
      const t = ms(round.evidence?.at);
      if (t !== null) evs.push({ t, pull, round });
    }
  }
  evs.sort((a, b) => a.t - b.t);

  const mine: { t: number; row: RunRow }[] = [];
  for (const r of rows) {
    if (r.station !== "驗證") continue;
    const t = ms(r.started_at);
    if (t !== null) mine.push({ t, row: r });
  }
  mine.sort((a, b) => a.t - b.t);

  const here = task.place?.box === "驗證";
  const running = here && task.place?.state === "running";
  const lastEv = evs.at(-1);

  // 新的一輪：還沒有證據。開著的 PR 的 head 不是最新一輪驗過的，或有輪列晚於最新的證據，或正在跑。
  const newHead = pulls.some((p) => {
    if (p.state !== "open") return false;
    const newest = evs.filter((e) => e.pull === p).at(-1);
    return newest === undefined ? p.head_sha !== "" : !sameCommit(p.head_sha, newest.round.commit);
  });
  const laterRow = mine.some((m) => lastEv === undefined || m.t > lastEv.t);
  const pending = here && (running || newHead || laterRow);

  if (evs.length === 0 && !pending) return { rounds: [] };

  const spans: { from: number; to: number; ev: Ev | null }[] = [];
  evs.forEach((ev, i) => {
    spans.push({ from: i === 0 ? Number.NEGATIVE_INFINITY : (evs[i - 1] as Ev).t, to: ev.t, ev });
  });
  if (pending) spans.push({ from: lastEv?.t ?? Number.NEGATIVE_INFINITY, to: Number.POSITIVE_INFINITY, ev: null });

  const decisions = decisionsFor(task, "verify");
  // 主任務還不知道：關卡設定算不出來，不算自動核准、不給等你決定。settings 讀不到照舊。
  const unknownGate: "loading" | "failed" | null =
    parentGate !== "known" && settings !== null && settings.status === "ok" ? parentGate : null;
  const gateAuto =
    unknownGate === null &&
    settings !== null &&
    settings.status === "ok" &&
    effective(task, settings, parent).cells[VERIFY_GATE] !== "stop";

  const rounds: VerifyRound[] = spans.map((span, i) => {
    const n = i + 1;
    const isLast = i === spans.length - 1;
    const roundRows = mine.filter((m) => m.t >= span.from && m.t < span.to).map((m) => m.row);
    const latest = roundRows.at(-1);
    const steps: VerifyStep[] = [];
    const base = { from: span.from, to: span.to };
    const noTime: StepTime = { at: null, note: null };
    const push = (title: VerifyStepTitle, state: "done" | "current", extra: Partial<VerifyStep> = {}): void => {
      const { key: suffix = "", ...rest } = extra;
      steps.push({ key: `${n}-${title}${suffix}`, title, state, ...base, time: noTime, ...rest });
    };
    const finite = (t: number): number | null => (Number.isFinite(t) ? t : null);

    const live = isLast && here && span.ev === null;
    const failed = live && !running && (task.waiting_note?.code === "worker-failed" || latest?.result === "failure");
    const waitingNow = live && !running && !failed;

    const firstRow = mine.find((m) => m.t >= span.from && m.t < span.to);
    // 第 1 輪讀不到開頭（負無限大）：起了工人就表示之前等過派工。
    const gap = firstRow !== undefined && (!Number.isFinite(span.from) || firstRow.t > span.from);

    const startAt = finite(span.from);
    const lastRow = mine.filter((m) => m.t >= span.from && m.t < span.to).at(-1);
    const lastEnd = lastRow !== undefined && lastRow.row.duration_ms !== null ? lastRow.t + lastRow.row.duration_ms : null;

    if (waitingNow && roundRows.length === 0) {
      push("待派工", "current", {
        time: { at: startAt, note: startAt === null ? null : { prefix: "已經", since: startAt } },
      });
    }

    // 做完的「待派工」不畫，等了多久放在執行紀錄的時間上。
    if (roundRows.length > 0 || running || failed) {
      const live2 = running && lastRow !== undefined;
      const run: StepTime = {
        at: lastRow?.t ?? null,
        note: live2
          ? { prefix: "已經", since: lastRow.t }
          : lastRow !== undefined && lastRow.row.duration_ms !== null
            ? { prefix: "", ms: lastRow.row.duration_ms }
            : null,
      };
      push("執行紀錄", running || failed ? "current" : "done", {
        runN: latest?.n ?? null,
        time: gap ? waitedTime(startAt, firstRow?.t ?? null, run) : run,
      });
    }
    // 跑過了、現在又在等派工：排在執行紀錄後面。
    if (waitingNow && roundRows.length > 0) {
      push("待派工", "current", {
        key: gap ? "-再等" : "",
        time: { at: lastEnd, note: lastEnd === null ? null : { prefix: "已經", since: lastEnd } },
      });
    }

    let decidedAt: number | null = null;
    let awaitingNow = false;
    if (span.ev !== null) {
      // 決定：落在這一輪結尾與下一輪開頭（下一輪第一個輪列、沒有輪列就是下一輪結尾）之間，取最晚的一則。
      const next = spans[i + 1];
      const nextRow = next === undefined ? undefined : mine.find((m) => m.t >= next.from && m.t < next.to);
      const end = next === undefined ? Number.POSITIVE_INFINITY : Math.min(nextRow?.t ?? next.to, next.to);
      const decided = decisions.find((d) => {
        const t = ms(d.at);
        return t !== null && t >= span.to && t < end;
      });
      awaitingNow = isLast && task.place?.box === "驗證關卡" && !gateAuto && unknownGate === null;
      decidedAt = decided === undefined ? null : ms(decided.at);

      push("證據", "done", {
        pull: span.ev.pull,
        round: span.ev.round,
        ...(awaitingNow ? { awaiting: true } : {}),
        time: { at: span.ev.t, note: awaitingNow ? { prefix: "等你", since: span.ev.t } : null },
      });

      // 「決定」只在決定之後。自動核准：關卡設定不是停，內容出來之後就是。
      if (!awaitingNow) {
        if (decided !== undefined) {
          push("決定", "done", {
            decision: decided,
            time: { at: decidedAt, note: decidedAt === null ? null : { prefix: "等了", ms: decidedAt - span.ev.t } },
          });
        } else if (gateAuto) {
          push("決定", "done", { auto: true });
        } else if (isLast && unknownGate !== null) {
          push("決定", "current", { unknown: unknownGate });
        }
      }
    }

    const roundStart = startAt ?? mine.find((m) => m.t >= span.from && m.t < span.to)?.t ?? null;
    const pendingRound = span.ev === null || awaitingNow;
    const roundEnd = decidedAt ?? (pendingRound ? null : span.ev === null ? null : span.ev.t);
    return { n, steps, time: { from: roundStart, to: roundEnd, running: pendingRound } };
  });

  return { rounds };
}
