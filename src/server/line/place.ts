import type { Box, Line, Place, ShipState, Station, TaskState } from "../../shared/model.ts";
import type { IssueRef, SpecFile, TimelineEvent } from "../source/types.ts";
import type { Ship } from "./ship.ts";
import type { DispatchTable } from "./table.ts";

export interface PlaceInput {
  task: IssueRef;
  statusLabels: string[];
  line: Line;
  timeline: TimelineEvent[];
  specs: SpecFile[];
  table: DispatchTable;
  // 這筆任務在 dispatch-running.json 裡（有工人正在跑）。
  running: boolean;
  // 正在跑的是哪一站（dispatch-running.json 的 skill 對到的站）。沒給或讀不出來就是不知道。
  runningStation?: Station;
  // 這筆任務開著的 PR 排在合併佇列裡（isQueued）。沒給當 false。
  queued?: boolean;
  // 合併過、還沒關的任務上線到哪（ship.ts）。不是這種任務沒給。
  ship?: Ship;
}

const SHIP_STATE: Record<ShipState, TaskState> = { waiting: "queued", running: "running", failed: "waiting" };

const GATES = ["requirements", "design", "tasks"] as const;

interface SpecJson {
  issue?: unknown;
  phase?: unknown;
  preapproved?: unknown;
  updated_at?: unknown;
  approvals?: Record<string, { generated?: unknown; approved?: unknown } | undefined>;
}

// 這筆任務的 spec.json，用裡面的 issue 欄位對（照 dispatch.py 的 spec_for）。壞掉的當成沒有。
function specFor(number: number, specs: SpecFile[]): SpecJson | undefined {
  const files = specs.filter((f) => /^specs\/[^/]+\/spec\.json$/.test(f.path)).sort((a, b) => a.path.localeCompare(b.path));
  for (const f of files) {
    let json: unknown;
    try {
      json = JSON.parse(f.content);
    } catch {
      continue;
    }
    if (typeof json === "object" && json !== null && (json as SpecJson).issue === number) return json as SpecJson;
  }
  return undefined;
}

function hasOpenGate(spec: SpecJson | undefined): boolean {
  const approvals = spec?.approvals;
  if (typeof approvals !== "object" || approvals === null) return false;
  return GATES.some((g) => approvals[g]?.generated === true && approvals[g]?.approved !== true);
}

function boxOf(i: PlaceInput, label: string | undefined, spec: SpecJson | undefined): Box {
  if (i.line.anomaly) return "異常";
  if (i.ship !== undefined) return "上線";
  if (label === undefined) return "分辨";
  if (label === "fac-needs-spec" && hasOpenGate(spec)) return "規格關卡";
  // 驗證站正在跑：卡片在驗證框。沒有人在跑（真的停下來等廠主）才留在審查關卡。
  if (label === "fac-review-flagged") return i.running && i.runningStation === "驗證" ? "驗證" : "審查關卡";
  if (label === "fac-evidence") return "驗證關卡";
  if (label === "fac-needs-info") return "待補充";
  if (label === "fac-needs-decision") return "待裁決";
  if (label === "fac-wont-do") return "不處理";
  const node = i.table.nodeOf(label);
  // 表外的標籤歸不到站：沒有地方放，當成異常。
  return node.kind === "station" ? node.station : "異常";
}

function lastLabeled(timeline: TimelineEvent[], label: string): string | null {
  let best: string | null = null;
  for (const e of timeline) {
    if (e.type !== "labeled" || e.label !== label) continue;
    if (best === null || Date.parse(e.at) >= Date.parse(best)) best = e.at;
  }
  return best;
}

function later(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

function sinceOf(i: PlaceInput, box: Box, label: string | undefined, state: TaskState, spec: SpecJson | undefined): string | null {
  if (box === "異常") return null;
  const base = label !== undefined ? lastLabeled(i.timeline, label) : null;
  if (state === "waiting" && box === "規格關卡") {
    const updated = typeof spec?.updated_at === "string" && !Number.isNaN(Date.parse(spec.updated_at)) ? spec.updated_at : null;
    return later(base, updated);
  }
  return base;
}

const GATE_BOXES: Box[] = ["規格關卡", "審查關卡", "驗證關卡"];

// 以下三個常數與 specReadsCode 對照 .factory/dispatch.py 的 WAIT_FOR_BLOCKERS 與 spec_reads_code。
// src/shared/waiting-on.dispatch.test.ts 會讀 dispatch.py 比對，改一邊要改另一邊。
export const WAIT_FOR_BLOCKERS = ["fac-implement", "fac-spec"] as const;
export const SPEC_NO_READ_PHASES = ["implementing", "done"] as const;
export const SPEC_PREAPPROVED_PHASES = ["", "initialized"] as const;

// 規格站這一次會不會寫到 design。照 spec_reads_code。
export function specReadsCode(spec: { phase?: unknown; preapproved?: unknown } | undefined): boolean {
  if (!spec) return false;
  const phase = typeof spec.phase === "string" ? spec.phase : "";
  if ((SPEC_NO_READ_PHASES as readonly string[]).includes(phase)) return false;
  if ((SPEC_PREAPPROVED_PHASES as readonly string[]).includes(phase)) return Boolean(spec.preapproved);
  return true;
}

// 這一站派工會不會因擋住者而不派。只看實作與規格站，閘門與其他框一律假。
function blockerStation(i: PlaceInput, box: Box, label: string | undefined, spec: SpecJson | undefined): boolean {
  if (box !== "實作" && box !== "規格") return false;
  const skill = label === undefined ? undefined : i.table.entries[label]?.[0];
  if (!skill || !(WAIT_FOR_BLOCKERS as readonly string[]).includes(skill)) return false;
  return skill !== "fac-spec" || specReadsCode(spec);
}

// 母任務在等子任務的 phase。照 dispatch.py 的 spec.get("phase") == "implementing"。
export const AWAITING_CHILDREN_PHASE = "implementing";

// 照 dispatch.py 的 BLOCK_RE。src/shared/waiting-on.dispatch.test.ts 會讀 dispatch.py 比對。
export const BLOCK_RE = /^- \[[ xX]\] (\d+)\. /gm;

// 這筆任務的 spec.json 所在目錄裡的 tasks.md，數不重複的塊號。讀不到是 null，不是 0。
function specBlocks(number: number, specs: SpecFile[]): number | null {
  const files = specs.filter((f) => /^specs\/[^/]+\/spec\.json$/.test(f.path)).sort((a, b) => a.path.localeCompare(b.path));
  for (const f of files) {
    let json: unknown;
    try {
      json = JSON.parse(f.content);
    } catch {
      continue;
    }
    if (typeof json !== "object" || json === null || (json as SpecJson).issue !== number) continue;
    const tasks = specs.find((s) => s.path === f.path.replace(/spec\.json$/, "tasks.md"));
    if (!tasks) return null;
    return new Set([...tasks.content.matchAll(BLOCK_RE)].map((m) => m[1])).size;
  }
  return null;
}

// specs/spec-stage-label design 6.1：規格框的任務現在在哪一道。只讀 spec.json，不讀 tasks.md。
// 「規格」框裡 generated 為真的道一定已核准（否則 boxOf 已放進規格關卡），所以不看 approved。
function specStageOf(box: Box, spec: SpecJson | undefined): Place["spec_stage"] {
  if (box !== "規格") return null;
  if (spec?.phase === "implementing" || spec?.phase === "done") return null;
  if (!spec) return "需求";
  const approvals = spec.approvals;
  if (typeof approvals !== "object" || approvals === null) return "需求";
  if (approvals.requirements?.generated !== true) return "需求";
  if (approvals.design?.generated !== true) return "設計";
  return "拆任務";
}

// design B1：任務在圖上的位置。關掉的任務是 null。
export function derivePlace(i: PlaceInput): Place | null {
  if (i.task.state !== "open") return null;
  const label = i.statusLabels.length === 1 ? i.statusLabels[0] : undefined;
  const spec = specFor(i.task.number, i.specs);
  const box = boxOf(i, label, spec);

  // design 6.1：異常框先判待決定；進行中只看這筆任務在不在 dispatch-running.json。
  let state: TaskState;
  if (box === "異常") state = "waiting";
  // 合併過的看上線到哪，不看在跑紀錄：在跑的是別的站時不算進行中。
  else if (i.ship !== undefined) state = SHIP_STATE[i.ship.state];
  else if (i.running) state = "running";
  // PR 排在合併佇列裡：不是在等廠主，關卡框也不算待決定。不用 running：進行中只看 dispatch-running.json。
  else if (i.queued === true) state = "queued";
  else if (i.line.waiting.length > 0 || GATE_BOXES.includes(box)) state = "waiting";
  else state = "queued";

  const skill = label === undefined ? undefined : i.table.entries[label]?.[0];
  const awaitingChildren = box === "規格" && skill === "fac-spec" && spec?.phase === AWAITING_CHILDREN_PHASE;

  return {
    box,
    state,
    // 合併過的從 PR 合併的時間起算；沒有合併時間照原本的算法。
    since: i.ship?.merged_at ?? sinceOf(i, box, label, state, spec),
    blocker_station: blockerStation(i, box, label, spec),
    stopped_from: stoppedFrom(i, box),
    awaiting_children: awaitingChildren,
    spec_blocks: awaitingChildren ? specBlocks(i.task.number, i.specs) : null,
    spec_stage: specStageOf(box, spec),
    ...(i.ship !== undefined ? { ship: i.ship.state } : {}),
  };
}

// design 6.2：待裁決的來源。只回固定站名或「來源不明」，不引用標題、內文、留言。
function stoppedFrom(i: PlaceInput, box: Box): Station | "來源不明" | null {
  if (box !== "待裁決") return null;
  // 上線站走過要排在前面：上線站停下時，上一個標籤是 fac-evidence 或 fac-review-clean，會被誤認成驗證或審查。
  if (i.line.stations.some((s) => s.station === "上線" && s.visited)) return "上線";
  const prev = i.line.previous_state;
  if (prev === null) return "來源不明";
  const node = i.table.nodeOf(prev);
  // 停靠點（如待補充）不屬任何站，不用 labelStation 把它歸到分辨。
  return node.kind === "station" ? node.station : "來源不明";
}
