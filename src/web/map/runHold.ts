import { STATIONS, type Box, type Station, type Task, type TaskState } from "../../shared/model.ts";

// 補顯示判斷。純函式：不碰 React、計時器、瀏覽器。

// 補顯示多久。hook 的計時器用這個值。
export const HOLD_MS = 1000;

export interface Hold {
  box: Station;
  since: string | null;
}

export type Snapshot = Map<
  number,
  {
    box: Box;
    state: TaskState;
    since: string | null;
    shownRunning: boolean;
    rounds: Partial<Record<Station, number>>;
  }
>;

function roundsOf(t: Task): Partial<Record<Station, number>> {
  const out: Partial<Record<Station, number>> = {};
  for (const s of t.line?.stations ?? []) {
    if (s.trace !== null && s.trace !== undefined) out[s.station] = s.trace.rounds.length;
  }
  return out;
}

export function snapshotOf(display: Task[], visible: Set<number>): Snapshot {
  const out: Snapshot = new Map();
  for (const t of display) {
    if (t.state !== "open" || t.place === null) continue;
    out.set(t.number, {
      box: t.place.box,
      state: t.place.state,
      since: t.place.since,
      shownRunning: t.place.state === "running" && visible.has(t.number),
      rounds: roundsOf(t),
    });
  }
  return out;
}

function isStation(box: Box): box is Station {
  return (STATIONS as readonly string[]).includes(box);
}

// 證據：prev 那一站有一輪的開始時間不早於 prev 的 since，而且輪數比 prev 記的多。
function hasEvidence(t: Task, station: Station, since: string | null, before: number | undefined): boolean {
  if (since === null) return false;
  const sinceMs = Date.parse(since);
  if (Number.isNaN(sinceMs)) return false;
  const trace = t.line?.stations?.find((s) => s.station === station)?.trace;
  if (trace === null || trace === undefined) return false;
  if (trace.rounds.length <= (before ?? 0)) return false;
  return trace.rounds.some((r) => {
    const ms = Date.parse(r.started_at);
    return !Number.isNaN(ms) && ms >= sinceMs;
  });
}

// 回傳這一次新開的補顯示（不含 active 已有的）。
// visible 是這一份真實 tasks 畫得出的集合。
export function startHolds(
  prev: Snapshot | null,
  tasks: Task[],
  visible: Set<number>,
  active: ReadonlyMap<number, Hold>,
): Map<number, Hold> {
  const out = new Map<number, Hold>();
  if (prev === null) return out; // 1
  for (const t of tasks) {
    const before = prev.get(t.number);
    if (before === undefined) continue; // 2
    if (t.state !== "open" || t.place === null) continue; // 2
    if (t.place.box === before.box) continue; // 2
    if (!isStation(before.box)) continue; // 3
    if (t.place.box === "待裁決" || t.place.box === "待補充") continue; // 4
    if (before.shownRunning) continue; // 5
    if (!hasEvidence(t, before.box, before.since, before.rounds[before.box])) continue; // 6
    if (!visible.has(t.number)) continue; // 7
    if (active.has(t.number)) continue; // 8
    out.set(t.number, { box: before.box, since: before.since });
  }
  return out;
}

// 顯示清單。有補顯示且任務還開著的，place 換成原站、進行中；其餘同一個物件。
export function applyHolds(tasks: Task[], holds: ReadonlyMap<number, Hold>): Task[] {
  if (holds.size === 0) return tasks;
  return tasks.map((t) => {
    const hold = holds.get(t.number);
    if (hold === undefined || t.state !== "open" || t.place === null) return t;
    return { ...t, place: { ...t.place, box: hold.box, state: "running", since: hold.since } };
  });
}
