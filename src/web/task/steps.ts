import type { SpecFeature, Task } from "../../shared/model.ts";
import { keyOfStation, stationStates, type StationKey, type StationState } from "../../shared/task-stations.ts";
import { roundsOf } from "../../shared/rounds.ts";
import { shipText } from "../../shared/ship.ts";
import { stoppedKind } from "../../shared/stoppedKind.ts";
import { stoppedKindName } from "../../shared/stoppedText.ts";
import { gateStates } from "../specs/ApprovalBar.tsx";
import { specStationActive } from "./specStep.ts";
import { taskKind, type TaskKind } from "./taskKind.ts";

// 任務頁左欄的步驟。純函式，沒有副作用（specs/task-three-columns/design.md 6.1）。

export type StepKey = "body" | StationKey | "subtasks" | "spec-requirements" | "spec-ui" | "spec-design" | "spec-tasks";
export type StepStatus = "walked" | "running" | "queued" | "waiting" | "failed" | "skipped" | "ahead";

export interface Step {
  key: StepKey;
  status: StepStatus;
  // 左欄格子裡的狀態文字。
  note: string;
  selectable: boolean;
  // 走過第幾輪。只有第二輪以上才有，其餘是 null。
  round: number | null;
  // 退回之後還要再走。
  redo: boolean;
}

// 規格讀到了、還在讀（"loading"）、讀不到（null）。讀不到與還在讀時，畫面那一步先當能點。
// "none" 是列表裡找不到這一筆的規格。
export type SpecState = (Pick<SpecFeature, "files"> & { spec_json?: SpecFeature["spec_json"] }) | "loading" | "none" | null;

// 能點的站：走過、現在、等你決定。還沒走到與不用走的不能點。
// 例外：主任務的實作、審查、驗證要看子任務清單，跳過了也能點。
export function clickable(s: StationState): boolean {
  return s.byChildren || s.status === "walked" || s.status === "current" || s.status === "waiting";
}

const SPEC_DOCS = [
  ["spec-requirements", "requirements"],
  ["spec-ui", "ui"],
  ["spec-design", "design"],
  ["spec-tasks", "tasks"],
] as const;

const DOC_STATE_NOTE = { approved: "已核准", waiting: "等你核准", unwritten: "還沒寫" } as const;

// 讀 spec.json 的三道。沒有 spec_json（只讀到檔案）或讀不懂就是 null。
function specGates(spec: Pick<SpecFeature, "files"> & { spec_json?: SpecFeature["spec_json"] }): ReturnType<typeof gateStates> {
  return spec.spec_json === undefined ? null : gateStates({ spec_json: spec.spec_json });
}

function hasUi(spec: SpecState): boolean | null {
  if (spec === null || spec === "loading" || spec === "none") return null;
  return Object.keys(spec.files).some((f) => /^ui\/.+\.html$/.test(f));
}

function elapsed(since: string | null, now: string): string {
  if (since === null) return "";
  const ms = Date.parse(now) - Date.parse(since);
  if (!Number.isFinite(ms) || ms < 0) return "";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "剛開始";
  if (min < 60) return `跑了 ${min} 分鐘`;
  const m = min % 60;
  return `跑了 ${Math.floor(min / 60)} 小時${m > 0 ? ` ${m} 分鐘` : ""}`;
}

// 工人失敗：現在的站，最近一輪的結果是失敗，而且現在沒在跑。
// 資料來源是 task.line.stations[].trace.rounds（沒有專門的失敗欄位）。
function workerFailed(task: Task, key: StationKey): boolean {
  const view = task.line?.stations.find((s) => keyOfStation(s.station) === key);
  const rounds = view?.trace?.rounds ?? [];
  if (rounds.length === 0) return false;
  const latest = rounds.reduce((a, b) => (Date.parse(b.started_at) > Date.parse(a.started_at) ? b : a));
  return latest.result === "failure";
}

// 任務曾經有證據，而現在狀態標籤回到 fac-ready：證據被退回了。
function evidenceWithdrawn(task: Task): boolean {
  if (!(task.status_labels ?? []).includes("fac-ready")) return false;
  return (task.pulls ?? []).some((p) => roundsOf(p).some((r) => r.evidence != null));
}

const BY_CHILDREN: readonly StationKey[] = ["implement", "review", "verify"];
const CHILD_SKIPS: readonly StationKey[] = ["triage", "spec"];

// 這一種任務本來沒有的步驟。一律不列，不看走過、現在在、等你決定。
// 主任務的實作、審查、驗證由「子任務」那一格代表。
function leftOut(kind: TaskKind, key: StationKey): boolean {
  if (kind === "parent") return BY_CHILDREN.includes(key);
  if (kind === "child") return CHILD_SKIPS.includes(key);
  return false;
}

const DOC_GATES = ["requirements", "design", "tasks"] as const;

function docStep(key: StepKey, status: StepStatus, note: string, selectable: boolean): Step {
  return { key, status, note, selectable, round: null, redo: false };
}

// 任務頁左欄四份規格的狀態（specs/task-spec-steps-live/design.md 6.1）。
// 讀不到（null、none、loading、沒有 spec.json）不會產生走過的格。
function specDocSteps(task: Task, spec: SpecState, now: string): Step[] {
  const active = specStationActive(task);
  const queued = task.place?.state === "queued";
  const writingStatus = (): { status: StepStatus; note: string; selectable: boolean } =>
    active && queued
      ? { status: "queued", note: "待派工", selectable: true }
      : active
        ? { status: "running", note: elapsed(task.place?.since ?? null, now), selectable: true }
        : { status: "ahead", note: DOC_STATE_NOTE.unwritten, selectable: false };
  const gates = spec === null || spec === "loading" || spec === "none" ? null : specGates(spec);

  if (gates === null || spec === null || spec === "loading" || spec === "none") {
    const unreadable = spec === null || spec === "none" || (spec !== "loading" && gates === null);
    return SPEC_DOCS.map(([key, doc]) => {
      if (doc === "requirements" && active) {
        const w = writingStatus();
        return docStep(key, w.status, w.note, w.selectable);
      }
      if (active) return docStep(key, "ahead", DOC_STATE_NOTE.unwritten, false);
      return docStep(key, "ahead", unreadable ? "讀不到" : "", false);
    });
  }

  const ui = hasUi(spec);
  const firstUnwritten = DOC_GATES.find((g) => !gates[g].generated);
  return SPEC_DOCS.map(([key, doc]) => {
    const gate = doc === "ui" ? "requirements" : doc;
    const st = gates[gate];
    if (doc === "ui" && ui === false) {
      if (!gates.requirements.generated) return docStep(key, "ahead", DOC_STATE_NOTE.unwritten, false);
      return docStep(key, "skipped", "跳過", false);
    }
    if (st.approved) return docStep(key, "walked", DOC_STATE_NOTE.approved, true);
    if (st.generated) return docStep(key, "waiting", DOC_STATE_NOTE.waiting, true);
    if (gate === firstUnwritten) {
      const w = writingStatus();
      return docStep(key, w.status, w.note, w.selectable);
    }
    return docStep(key, "ahead", DOC_STATE_NOTE.unwritten, false);
  });
}

// 「子任務」那一格的狀態（specs/left-column-by-kind/design.md 6.1）。
// 順位：待決定、工人失敗、進行中、完成、待派工。子任務是空的時不寫狀態、不算完成。
function subtasksStep(kids: Task[]): Step {
  const base = { key: "subtasks", selectable: true, round: null, redo: false } as const;
  if (kids.length === 0) return { ...base, status: "ahead", note: "" };
  const open = kids.filter((k) => k.state !== "closed");
  const done = kids.length - open.length;
  const waiting = open.some((k) => stationStates(k, null, []).stations.some((s) => s.status === "waiting"));
  const failed = open.some((k) => k.place?.state !== "running" && workerFailed(k, stationStates(k, null, []).current));
  const running = open.some((k) => k.place?.state === "running");
  let status: StepStatus;
  let head: string;
  if (waiting) [status, head] = ["waiting", "待決定"];
  else if (failed) [status, head] = ["failed", "工人失敗"];
  else if (running) [status, head] = ["running", "進行中"];
  else if (open.length === 0) [status, head] = ["walked", "完成"];
  else [status, head] = ["queued", "待派工"];
  return { ...base, status, note: `${head}，${done}／${kids.length}` };
}

// 現在的站對到左欄的哪一步。主任務沒有實作、審查、驗證，這三站由「子任務」代表。
export function stepOfStation(kind: TaskKind, key: StationKey | "subtasks"): StationKey | "subtasks" {
  return kind === "parent" && key !== "subtasks" && BY_CHILDREN.includes(key) ? "subtasks" : key;
}

// 主任務拆完在等子任務：現在的站還是規格，但進任務頁要開「子任務」。
// 派工正在跑它、或它在等廠主（state 不是 queued）的照舊開那一站。
// 工人失敗或停下來的 state 照樣是 queued，但也是在等廠主，照舊開那一站。
export function awaitingSubtasks(task: Task, kind: TaskKind): boolean {
  return kind === "parent" && task.place?.awaiting_children === true && task.place.state === "queued" && stoppedKind(task) === null;
}

export function taskSteps(
  task: Task,
  parent: Task | null,
  kids: Task[],
  spec: SpecState,
  now: string,
  kind: TaskKind = taskKind(task, parent, kids),
  opts: { specTitle?: boolean } = {},
): Step[] {
  const out: Step[] = [{ key: "body", status: "walked", note: "", selectable: true, round: null, redo: false }];
  const stopped = stoppedKind(task);
  let subtasksAdded = false;
  for (const s of stationStates(task, parent, kids).stations) {
    if (kind === "parent" && !subtasksAdded && s.key === "ship") {
      out.push(subtasksStep(kids));
      subtasksAdded = true;
    }
    if (leftOut(kind, s.key)) continue;
    let status: StepStatus;
    // 合併過、還沒關的：上線那一步寫上線到哪，不寫待派工、跑了多久、工人失敗。
    const ship = s.key === "ship" ? shipText(task.place) : null;
    if (s.status === "current") {
      if (task.place?.state === "running") status = "running";
      // 等上線是 server 判的：合併前那一輪失敗的紀錄不算。
      else if (ship === null && workerFailed(task, s.key)) status = "failed";
      else status = "queued";
    } else status = s.status;
    const selectable = clickable(s);
    const round = s.count > 1 ? s.count : null;
    const parts: string[] = [];
    if (round !== null) parts.push(`第 ${round} 輪`);
    if (s.redo) parts.push("退回，重走");
    // 停下來那四種：現在的站照種類名寫，不寫「待派工」（stopped-label-unchanged 需求 2.1）。
    const stopName = stopped !== null && (s.status === "current" || s.status === "waiting") ? stoppedKindName(stopped) : null;
    if (ship !== null) parts.push(ship);
    else if (stopName !== null) parts.push(stopName);
    else if (status === "running") {
      const t = elapsed(task.place?.since ?? null, now);
      if (t !== "") parts.push(t);
    } else if (status === "queued") parts.push("待派工");
    else if (status === "waiting") parts.push("待決定");
    else if (status === "failed") parts.push("工人失敗");
    else if (s.reason !== null && (status === "walked" || status === "skipped" || status === "ahead")) parts.push(s.reason);
    // 驗證曾經有證據，現在標籤回 fac-ready（證據被退回）：寫「證據已收回」，不寫「待派工」。
    if (s.key === "verify" && evidenceWithdrawn(task)) {
      const i = parts.indexOf("待派工");
      if (i >= 0) parts.splice(i, 1);
      parts.push("證據已收回");
    }
    // 任務頁：規格有四份可點時，「規格」自己是標題，不能點。
    const asTitle = opts.specTitle === true && s.key === "spec" && selectable;
    out.push({ key: s.key, status, note: parts.join("，"), selectable: asTitle ? false : selectable, round, redo: s.redo });
    if (s.key === "spec" && selectable && opts.specTitle === true) {
      out.push(...specDocSteps(task, spec, now));
    } else if (s.key === "spec" && selectable) {
      const ui = hasUi(spec);
      // 手機版（沒有 specTitle）照舊：四份都能點。
      for (const [key, doc] of SPEC_DOCS) {
        if (doc === "ui" && ui === false) {
          out.push({ key, status: "skipped", note: "跳過", selectable: false, round: null, redo: false });
        } else {
          out.push({ key, status: "walked", note: "", selectable: true, round: null, redo: false });
        }
      }
    }
  }
  return out;
}
