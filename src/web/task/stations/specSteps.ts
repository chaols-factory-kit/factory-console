import type { Task } from "../../../shared/model.ts";
import type { RunRow } from "../../../shared/run-rows.ts";
import type { RoundTime, StepTime } from "../stepper/stepTime.ts";

// 規格站每一份文件的輪與步驟。純函式，不碰網路。（specs/task-stepper-spec/design.md 6.1）

export type SpecDoc = "requirements" | "screen" | "design" | "tasks";
export type SpecStepTitle = "待派工" | "執行紀錄" | "需求" | "畫面" | "設計" | "拆單" | "決定";

// spec.json 的一個歷史版本。形狀同 `SpecVersion`（第 2 塊加進 model.ts），這裡只取用到的欄位。
export interface SpecVersionLike {
  at: string;
  sha: string;
  content: string;
}

export interface SpecStep {
  // 輪號加步驟名。資料更新之間要穩定。
  key: string;
  title: SpecStepTitle;
  state: "done" | "current";
  // 文件那一步才有：這一輪產出的那一版，是 versions 的第幾個。
  versionIndex?: number;
  // 執行紀錄那一步才有：這一輪最後一次起工人的輪號。這一輪沒有輪列是 null。
  runN?: number | null;
  // 決定那一步才有：null 是還在等核准。
  outcome?: "approved" | "returned" | null;
  // 決定那一步才有：自動核准（派工或關卡設定替廠主過的）。
  auto?: boolean;
  // 這一步的開始時間與經過多久。讀不到的欄位空著。
  time?: StepTime;
}

export interface SpecRound {
  n: number;
  steps: SpecStep[];
  time?: RoundTime;
}

export interface SpecSteps {
  rounds: SpecRound[];
}

type Gate = "requirements" | "design" | "tasks";
const GATES: Gate[] = ["requirements", "design", "tasks"];
const DOC_TITLE: Record<SpecDoc, SpecStepTitle> = { requirements: "需求", screen: "畫面", design: "設計", tasks: "拆單" };

interface GateState {
  generated: boolean;
  approved: boolean;
  preapproved: boolean;
}

function ms(iso: string | null | undefined): number | null {
  if (iso === null || iso === undefined) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

// 一版 spec.json 裡每一道的狀態。讀不出來是 null。
function parseVersion(v: SpecVersionLike): { t: number; gates: Record<Gate, GateState> } | null {
  const t = ms(v.at);
  if (t === null) return null;
  try {
    const j = JSON.parse(v.content) as { approvals?: Record<string, { generated?: unknown; approved?: unknown }>; preapproved?: unknown };
    const a = j.approvals;
    if (a === undefined || a === null) return null;
    const pre = j.preapproved !== undefined && j.preapproved !== null && j.preapproved !== false;
    const gates = {} as Record<Gate, GateState>;
    for (const g of GATES) {
      const s = a[g];
      gates[g] = { generated: s?.generated === true, approved: s?.approved === true, preapproved: pre };
    }
    return { t, gates };
  } catch {
    return null;
  }
}

interface RawRound {
  startAt: number;
  produceIdx: number;
  produceAt: number;
  endAt: number | null;
  outcome: "approved" | "returned" | null;
  auto: boolean;
}

export function specSteps(task: Task, doc: SpecDoc, rows: RunRow[], versions: SpecVersionLike[]): SpecSteps {
  const gate: Gate = doc === "screen" ? "requirements" : doc;
  const gateIdx = GATES.indexOf(gate);
  const station = task.line?.stations.find((s) => s.station === "規格");
  const here = task.place?.box === "規格";
  const running = here && task.place?.state === "running";

  const parsed = versions.map((v, i) => ({ i, p: parseVersion(v) })).filter((x): x is { i: number; p: NonNullable<ReturnType<typeof parseVersion>> } => x.p !== null);

  // 規格站開工的時間：第一次貼上 fac-needs-spec。讀不到是 -Infinity。
  const labelStart = (station?.label_events ?? [])
    .filter((e) => e.action === "labeled" && e.label === "fac-needs-spec")
    .map((e) => ms(e.at))
    .filter((t): t is number => t !== null)
    .sort((a, b) => a - b)[0];

  // 前一道核准的時間：這一份第一次可以開始寫的時間。
  let firstStart = labelStart ?? Number.NEGATIVE_INFINITY;
  let prevApproved = gateIdx === 0;
  if (gateIdx > 0) {
    const prev = GATES[gateIdx - 1] as Gate;
    const hit = parsed.find((x) => x.p.gates[prev].approved);
    if (hit !== undefined) {
      firstStart = hit.p.t;
      prevApproved = true;
    }
  }

  // 由舊到新走一遍歷史版本，切出每一輪。
  const raw: RawRound[] = [];
  let prev: GateState = { generated: false, approved: false, preapproved: false };
  let open: RawRound | null = null;
  for (const { i, p } of parsed) {
    const cur = p.gates[gate];
    if (!prev.generated && cur.generated) {
      const startAt = raw.length === 0 ? firstStart : (raw[raw.length - 1] as RawRound).endAt ?? p.t;
      open = { startAt, produceIdx: i, produceAt: p.t, endAt: null, outcome: null, auto: false };
      raw.push(open);
    } else if (prev.generated && !cur.generated && open !== null) {
      open.endAt = p.t;
      open.outcome = "returned";
      open = null;
    }
    if (!prev.approved && cur.approved && open !== null) {
      open.endAt = p.t;
      open.outcome = "approved";
      open.auto = cur.preapproved;
      open = null;
    }
    prev = cur;
  }

  // 派工自動核准的決定：落在這一輪的時間範圍、而且沒指到別道的，這一輪沒有決定。
  const autos = (task.decisions ?? []).filter((d) => d.station === "spec" && d.who === "auto");
  const mentions = (text: string, g: Gate): boolean => text.includes(g);
  for (const [k, r] of raw.entries()) {
    if (r.outcome !== "approved" || r.auto) continue;
    const next = raw[k + 1]?.startAt ?? Number.POSITIVE_INFINITY;
    const lo = r.produceAt;
    const hi = Math.max(r.endAt ?? lo, Number.isFinite(next) ? next : r.endAt ?? lo);
    r.auto = autos.some((d) => {
      const t = ms(d.at);
      if (t === null || t < lo || t > hi) return false;
      const others = GATES.filter((g) => g !== gate && mentions(d.result, g));
      return mentions(d.result, gate) || others.length === 0;
    });
  }

  const specRows = rows
    .filter((r) => r.station === "規格")
    .map((r) => ({ t: ms(r.started_at), row: r }))
    .filter((x): x is { t: number; row: RunRow } => x.t !== null)
    .sort((a, b) => a.t - b.t);

  const rounds: SpecRound[] = [];
  const stepsFor = (n: number, startAt: number, endAt: number, trailing: boolean, r: RawRound | null): SpecStep[] => {
    const mine = specRows.filter((x) => x.t >= startAt && x.t < endAt).map((x) => x.row);
    const latest = mine.at(-1);
    const first = specRows.find((x) => x.t >= startAt && x.t < endAt);
    const gap = first !== undefined && Number.isFinite(startAt) && first.t > startAt;
    const steps: SpecStep[] = [];
    const push = (title: SpecStepTitle, state: "done" | "current", extra: Partial<SpecStep> = {}, suffix = ""): void => {
      steps.push({ key: `${n}-${title}${suffix}`, title, state, ...extra });
    };
    const startKnown = Number.isFinite(startAt) ? startAt : null;
    // 執行紀錄的時間：開始取那一輪最後一次起工人，經過多久取輪列的 duration_ms。
    const runTime = (): StepTime => ({
      at: latest === undefined ? null : ms(latest.started_at),
      note: latest === undefined || latest.duration_ms === null ? null : { prefix: "", ms: latest.duration_ms },
    });
    if (trailing) {
      // 還在寫：沒有文件那一步。
      const failed = !running && latest?.result === "failure";
      const waitingNow = !running && !failed;
      if (waitingNow && mine.length === 0) {
        push("待派工", "current", { time: { at: startKnown, note: null } });
      } else {
        if (gap) push("待派工", "done", { time: { at: startKnown, note: { prefix: "", ms: (first as { t: number }).t - startAt } } });
        if (mine.length > 0 || running) push("執行紀錄", running || failed ? "current" : "done", { runN: latest?.n ?? null, time: runTime() });
        if (waitingNow && mine.length > 0) push("待派工", "current", { time: { at: null, note: null } }, "-再等");
      }
      return steps;
    }
    const done = r as RawRound;
    if (gap) push("待派工", "done", { time: { at: startKnown, note: { prefix: "", ms: (first as { t: number }).t - startAt } } });
    if (mine.length > 0) push("執行紀錄", "done", { runN: latest?.n ?? null, time: runTime() });
    push(DOC_TITLE[doc], "done", {
      versionIndex: done.produceIdx,
      // 還在等這一道的核准：從寫好算起，隨時鐘走。
      time: { at: done.produceAt, note: done.outcome === null ? { prefix: "等你", since: done.produceAt } : null },
    });
    if (done.outcome !== null) {
      push("決定", "done", {
        outcome: done.outcome,
        auto: done.auto,
        time: {
          at: done.endAt,
          note: done.auto || done.endAt === null ? null : { prefix: "等了", ms: done.endAt - done.produceAt },
        },
      });
    }
    return steps;
  };

  raw.forEach((r, k) => {
    const next = raw[k + 1]?.startAt ?? Number.POSITIVE_INFINITY;
    // 這一輪的工人在產出那一版之前起的。
    const endAt = Number.isFinite(r.produceAt) ? Math.min(r.produceAt, next) : next;
    rounds.push({
      n: k + 1,
      steps: stepsFor(k + 1, r.startAt, endAt, false, r),
      time: { from: Number.isFinite(r.startAt) ? r.startAt : null, to: r.endAt, running: r.outcome === null },
    });
  });

  // 還在寫的那一輪：現在在規格站，這一份還沒寫好，而且輪到它了。
  const last = raw[raw.length - 1];
  const writingNow = here && prevApproved && (last === undefined || last.outcome === "returned") && (parsed.length > 0 || station !== undefined);
  if (writingNow) {
    const startAt = last === undefined ? firstStart : (last.endAt as number);
    rounds.push({
      n: raw.length + 1,
      steps: stepsFor(raw.length + 1, startAt, Number.POSITIVE_INFINITY, true, null),
      time: { from: Number.isFinite(startAt) ? startAt : null, to: null, running: true },
    });
  }

  return { rounds };
}
