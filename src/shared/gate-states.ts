// 五關各是什麼狀態。判法見 specs/task-decide-mode/design.md 第 6 節，每一關由上到下取第一個符合的。
// 前後端同一份，純函式。
import { REQUIREMENTS_GATE, REVIEW_GATE, VERIFY_GATE } from "./effective.ts";
import type { EffectiveGates, GateFacts, GateState } from "./model.ts";

export const SPEC_GATE_IDS = [REQUIREMENTS_GATE, "design", "tasks"] as const;
type SpecGateId = "requirements" | "design" | "tasks";

const REVIEW_STATUSES = ["fac-review-clean", "fac-review-flagged"];
// 走到這些狀態而沒有規格，就是不寫規格的任務。
const PAST_SPEC = ["fac-ready", "fac-in-pr", "fac-evidence", ...REVIEW_STATUSES];

function specState(task: GateFacts, gates: EffectiveGates, subtask: boolean, id: SpecGateId): GateState {
  if (subtask) return "passed";
  const spec = typeof task.spec === "string" ? null : task.spec;
  const one = spec?.approvals[id];
  if (one?.generated === true && one.approved !== true) return "waiting";
  if (spec?.preapproved && !(id === REQUIREMENTS_GATE && gates.cells[id] === "stop-if-ui" && one?.approved !== true)) return "preapproved";
  if (one?.approved === true) return "passed";
  if (task.spec === "none" && (task.pull !== "none" || (task.status !== null && PAST_SPEC.includes(task.status)))) return "no-spec";
  return "open";
}

function reviewState(task: GateFacts, gates: EffectiveGates): GateState {
  if (task.pull === "merged") return "passed";
  if (task.queue === "queued" || task.review_passed) return "round-passed";
  const stopped = task.status !== null && REVIEW_STATUSES.includes(task.status) && gates.cells[REVIEW_GATE] === "stop";
  return stopped && task.running === false ? "waiting" : "open";
}

function verifyState(task: GateFacts, gates: EffectiveGates): GateState {
  if (task.pull === "merged") return "passed";
  if (task.queue === "queued") return "queued";
  if (task.status !== "fac-evidence" || gates.cells[VERIFY_GATE] !== "stop" || task.running !== false) return "open";
  // 沒有畫面放行：派工會替廠主過，不是在等他。條件同 shared/handling.ts。
  const passes = task.nothing_to_see && gates.unread === null && gates.from[VERIFY_GATE] === "parent";
  return passes ? "open" : "waiting";
}

// subtask：這一筆有沒有主任務。GateFacts 不帶它，呼叫端照路由的 parent 給。
export function gateStates(task: GateFacts, gates: EffectiveGates, subtask: boolean): Record<string, GateState> {
  return {
    ...Object.fromEntries(SPEC_GATE_IDS.map((id) => [id, specState(task, gates, subtask, id)])),
    [REVIEW_GATE]: reviewState(task, gates),
    [VERIFY_GATE]: verifyState(task, gates),
  };
}
