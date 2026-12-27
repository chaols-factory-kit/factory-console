// 任務頁一排七站的狀態。純函式，沒有副作用，畫面與網址都讀它（specs/task-line-tabs/design.md 6.1、6.2）。

import type { PullNote, PullRequest, Station, Task } from "./model.ts";

export const STATION_KEYS = ["triage", "spec", "implement", "review", "verify", "ship"] as const;
export type StationKey = (typeof STATION_KEYS)[number];

export interface StationMeta {
  key: StationKey;
  station: Station;
  // 網址片段。
  segment: string;
  // 畫面名。
  label: string;
}

const NAMES: Record<StationKey, Station> = {
  triage: "分辨",
  spec: "規格",
  implement: "實作",
  review: "審查",
  verify: "驗證",
  ship: "上線",
};

export const STATION_META: Record<StationKey, StationMeta> = Object.fromEntries(
  STATION_KEYS.map((key) => [key, { key, station: NAMES[key], segment: key, label: NAMES[key] }]),
) as Record<StationKey, StationMeta>;

export function stationOfKey(key: StationKey): Station {
  return NAMES[key];
}

// 監控沒有分頁，回 null。
export function keyOfStation(station: Station): StationKey | null {
  return STATION_KEYS.find((k) => NAMES[k] === station) ?? null;
}

// 網址片段轉站。認不得回 null。
export function keyOfSegment(segment: string): StationKey | null {
  // 舊網址 /intake：那一站已經拿掉，落在分辨。
  if (segment === "intake") return "triage";
  return STATION_KEYS.find((k) => STATION_META[k].segment === segment) ?? null;
}

// 一輪：一個 PR 上一則風險說明或證據，加它的 commit。
export interface Round {
  commit: string;
  risk_note: PullNote | null;
  evidence: PullNote | null;
  evidence_valid: boolean;
}

export type StationStatus = "walked" | "current" | "waiting" | "skipped" | "ahead";

export interface StationState {
  key: StationKey;
  status: StationStatus;
  // 走過幾次。讀不到（精簡版沒有 edges）是 0。
  count: number;
  // 退回之後還要再走。
  redo: boolean;
  // skipped 與 ahead 的原因。
  reason: string | null;
  // 主任務的實作、審查、驗證：這一站由子任務在做，中間放子任務清單。
  byChildren: boolean;
  // 新的在前。
  rounds: Round[];
}

export interface StationStates {
  stations: StationState[];
  current: StationKey;
}

const idx = (k: StationKey): number => STATION_KEYS.indexOf(k);

function lastWalked(task: Task): StationKey {
  const stations = task.line?.stations ?? [];
  let last: StationKey = "triage";
  for (const s of stations) {
    const k = keyOfStation(s.station);
    if (k && s.visited && idx(k) >= idx(last)) last = k;
  }
  return last;
}

function currentKey(task: Task): StationKey {
  const cur = task.line?.current;
  if (cur) {
    const k = keyOfStation(cur as Station);
    if (k) return k;
  }
  return lastWalked(task);
}

// 等你決定掛在哪一站。不在等你是 null。
function waitingKey(task: Task): StationKey | null {
  const place = task.place;
  if (!place) return null;
  const labels = task.status_labels ?? [];
  const asStation = (s: string | null | undefined): StationKey | null => {
    const k = s ? keyOfStation(s as Station) : null;
    return k ?? lastWalked(task);
  };
  // 合併過、上線沒成功：框是上線，要廠主動手的就是上線站。
  if (place.ship === "failed") return "ship";
  switch (place.box) {
    case "規格關卡":
      return "spec";
    case "審查關卡":
      return "review";
    case "驗證關卡":
      return "verify";
    default:
  }
  if (labels.includes("fac-review-flagged") && place.state === "waiting") return "review";
  if (place.box === "待補充" || place.box === "待裁決") {
    const from = place.stopped_from;
    if (from === "來源不明") return place.box === "待裁決" ? lastWalked(task) : null;
    // 落在監控：沒有分頁，掛最後走過的那一站。
    if (from) return asStation(from);
    return null;
  }
  if (place.box === "異常") return lastWalked(task);
  return null;
}

function roundsOf(task: Task, key: StationKey): Round[] {
  if (key !== "review" && key !== "verify") return [];
  const groups: Array<{ rounds: Round[]; at: string }> = [];
  for (const pr of task.pulls ?? []) {
    const withRounds = pr as PullRequest & { rounds?: Round[] };
    let rounds: Round[] = [];
    if (withRounds.rounds && withRounds.rounds.length > 0) rounds = withRounds.rounds;
    else if (pr.risk_note || pr.evidence) {
      rounds = [
        {
          commit: pr.risk_note?.commit ?? pr.evidence?.commit ?? pr.head_sha,
          risk_note: pr.risk_note,
          evidence: pr.evidence,
          evidence_valid: pr.evidence_valid,
        },
      ];
    }
    if (rounds.length === 0) continue;
    const first = rounds[0];
    groups.push({ rounds, at: first?.evidence?.at ?? first?.risk_note?.at ?? "" });
  }
  // 同一個 PR 的 rounds 已經新到舊，不動。只排 PR 之間，新的在前。
  groups.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return groups.flatMap((g) => g.rounds);
}

// 主任務的實作、審查、驗證由子任務在做。children 是已經讀到的子任務（沒有就不傳）。
function childrenProgress(children: Task[]): { done: number; total: number; running: number } {
  const done = children.filter((c) => c.state === "closed").length;
  const running = children.filter((c) => c.state !== "closed" && c.place?.state === "running").length;
  return { done, total: children.length, running };
}

export function stationStates(task: Task, parent: Task | null, children: Task[] = []): StationStates {
  const stations = task.line?.stations ?? [];
  const edges = task.line?.edges ?? [];
  const closed = task.place === null;
  const visited = new Set<StationKey>();
  for (const s of stations) {
    const k = keyOfStation(s.station);
    if (k && s.visited) visited.add(k);
  }
  const current = visited.size === 0 && !task.line?.current ? "triage" : currentKey(task);
  const waiting = waitingKey(task);
  const maxVisited = Math.max(-1, ...[...visited].map(idx));
  const reach = Math.max(maxVisited, idx(current));
  // 任務關掉之後 place 是 null，所以也看讀到的子任務。
  const parentOfOthers = task.place?.awaiting_children === true || children.length > 0;
  const kids = childrenProgress(children);

  const count = (k: StationKey): number =>
    edges.filter((e) => e.to === NAMES[k]).reduce((n, e) => n + e.count, 0);

  const all: StationState[] = STATION_KEYS.map((key) => {
    let status: StationStatus;
    let reason: string | null = null;
    const byKids = parentOfOthers && kids.total > 0 && (key === "implement" || key === "review" || key === "verify");
    if (waiting === key) status = "waiting";
    else if (byKids && kids.done === kids.total) {
      status = "walked";
      reason = `子任務 ${kids.done}／${kids.total}`;
    } else if (byKids && !visited.has(key) && current !== key) {
      status = "skipped";
      reason = `子任務 ${kids.done}／${kids.total}${kids.running > 0 ? `，${kids.running} 個在跑` : ""}`;
    } else if (current === key) status = closed ? "walked" : "current";
    else if (visited.has(key)) status = "walked";
    else if (key === "spec" && reach > idx("spec")) {
      status = "skipped";
      reason = "直接實作，跳過";
    } else if (parentOfOthers && (key === "implement" || key === "review" || key === "verify")) {
      status = "skipped";
      reason = "子任務在做，跳過";
    } else {
      status = "ahead";
      reason = "還沒走到";
    }
    const redo = !closed && visited.has(key) && idx(current) < idx(key) && idx(key) <= maxVisited && current !== key;
    return { key, status, count: count(key), redo, reason, byChildren: parentOfOthers && (key === "implement" || key === "review" || key === "verify"), rounds: roundsOf(task, key) };
  });

  // 子任務：前面沒走過的不畫。一站都沒走過就整排留著。
  if (parent !== null && visited.size > 0) {
    const first = Math.min(...[...visited].map(idx));
    return { stations: all.filter((s) => idx(s.key) >= first), current };
  }
  return { stations: all, current };
}
