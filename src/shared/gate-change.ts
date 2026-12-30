// 能不能存、提示、要不要提醒。判法見 specs/task-decide-mode/design.md 第 6 節。
// 前後端同一份，純函式：畫面照它畫，儲存的路由重讀後再跑一次。
import { effective, isLoosening, releasedGates, REQUIREMENTS_GATE, REVIEW_GATE, VERIFY_GATE } from "./effective.ts";
import { gateSettingLabels, isValue, targetLabels } from "./gate-labels.ts";
import { gateStates, SPEC_GATE_IDS } from "./gate-states.ts";
import type { AffectedChild, GateCell, GateChild, GateFacts, GateJudgement, GateState, GateStateResponse } from "./model.ts";

export const CLOSED_TIP = "任務已經關掉，不能改。";
export const NO_SETTINGS_TIP = "讀不到這座工廠的設定，不知道這一筆會停在哪幾關。";
export const NO_TEMPLATE_TIP = "這座工廠的設定不支援一關一關設。";
export const RUNNING_TIP = "工人正在跑，現在不能改鬆。等這一輪跑完再改。";
export const ALL_DONE_TIP = "每一關都過了，改了沒有效果。要重做請用「退回」。";
export const MAJOR_TIP = "這一筆難撤銷又大範圍，看證據這一關照樣停。";
export const HOLD_TIP = "規格站要你親自答，這一道照樣停。";

// 子任務只看這兩關：它的規格三道由主任務過了。
const CHILD_GATES = [REVIEW_GATE, VERIFY_GATE];

const blocked = (dirty: boolean, tip: string | null, warn = true): GateJudgement => ({ dirty, canSave: false, tip, warn, confirm: null });

const usable = (id: string, state: GateState | undefined): boolean =>
  state === "open" || state === "waiting" || (id === REVIEW_GATE && state === "round-passed");

// 讀不到哪幾項。有改鬆才用得到。
function unreadableItems(task: GateFacts, children: GateChild[] | "unreadable", blind: boolean): string[] {
  const out: string[] = [];
  if (task.running === "unreadable") out.push("工人有沒有在跑");
  if (task.queue === "unreadable") out.push("合併佇列");
  if (task.spec === "unreadable") out.push("規格核准");
  if (blind) out.push("主任務");
  if (children === "unreadable") out.push("子任務");
  else if (children.some((c) => c.running === "unreadable")) out.push("子任務的工人有沒有在跑");
  return out;
}

// draft：null 是照預設（撕掉所有關卡設定標籤），不然是畫面上的五格。
export function judge(response: GateStateResponse, draft: Record<string, GateCell> | null): GateJudgement {
  if (!response.ok) return blocked(false, response.reason);
  const { settings, task, children } = response;
  if (task.state !== "open") return blocked(false, CLOSED_TIP, false);
  if (settings.status !== "ok") return blocked(false, NO_SETTINGS_TIP);

  const ids = settings.gates.map((g) => g.id);
  const parent = response.parent === "unreadable" ? null : response.parent;
  const own = gateSettingLabels(task.gate_labels, settings);
  // 讀不到主任務、而這一筆自己沒把五格定完：不知道改之前是什麼。派工這時五格都停，這裡照它。
  const alone = effective(task, settings);
  const blind = response.parent === "unreadable" && alone.unread === null && ids.some((id) => alone.from[id] !== "own");
  const current = effective(task, settings, parent);
  const before = blind ? { ...current, cells: Object.fromEntries(ids.map((id) => [id, "stop" as GateCell])) } : current;

  const dirty = draft === null ? own.length > 0 : own.length === 0 || ids.some((id) => draft[id] !== before.cells[id]);
  if (!dirty) return blocked(false, null, false);

  const target = targetLabels(draft, settings);
  if (target === null) {
    const valid = draft !== null && ids.every((id) => isValue(id, draft[id]));
    return blocked(true, valid ? NO_TEMPLATE_TIP : NO_SETTINGS_TIP);
  }

  const after = effective({ gate_labels: target }, settings, parent);
  const changed = ids.filter((id) => before.cells[id] !== after.cells[id]);
  const looser = releasedGates(before.cells, after.cells);
  const tighter = releasedGates(after.cells, before.cells);
  const subtask = parent !== null;
  const states = gateStates(task, before, subtask);

  // 子任務：用主任務的新舊標籤各算一次。
  const affected: { child: GateChild; released: string[]; waiting: string[] }[] = [];
  for (const child of children === "unreadable" ? [] : children) {
    const was = effective(child, settings, { gate_labels: task.gate_labels });
    const will = effective(child, settings, { gate_labels: target });
    if (CHILD_GATES.every((id) => was.cells[id] === will.cells[id])) continue;
    const released = releasedGates(was.cells, will.cells).filter((id) => CHILD_GATES.includes(id));
    const childStates = gateStates(child, was, true);
    affected.push({ child, released, waiting: released.filter((id) => childStates[id] === "waiting") });
  }
  const loosened = affected.filter((a) => a.released.length > 0).sort((a, b) => a.child.number - b.child.number);

  // 讀不到主任務而要改回沿用它：改完停在哪看它，上面的 after 只是拿預設頂著，不能當真。
  const unknownAfter = draft === null && response.parent === "unreadable";

  const loosens =
    isLoosening(before.cells, after.cells) ||
    loosened.length > 0 ||
    unknownAfter ||
    (blind && draft !== null && ids.some((id) => draft[id] !== "stop"));

  if (loosens) {
    const missing = unreadableItems(task, children, blind || unknownAfter);
    if (missing.length > 0) return blocked(true, `讀不到${missing.join("、")}，現在不能改鬆。`);
    if (task.running !== false) return blocked(true, RUNNING_TIP);
  }

  const names = (list: string[]): string => list.map((id) => settings.gates.find((g) => g.id === id)?.name ?? id).join("、");
  if (affected.length === 0) {
    const done = states[VERIFY_GATE] === "queued" || states[VERIFY_GATE] === "passed";
    if (done || ids.every((id) => !usable(id, states[id]))) return blocked(true, ALL_DONE_TIP);
    const onlyVerify = changed.length === 1 && changed[0] === VERIFY_GATE && after.cells[VERIFY_GATE] === "auto";
    if (task.major && states[VERIFY_GATE] === "waiting" && onlyVerify) return blocked(true, MAJOR_TIP);
    if (changed.length > 0 && changed.every((id) => !usable(id, states[id]))) {
      return blocked(true, `${names(changed)}已經過了，改了沒有效果。要重做請用「退回」。`);
    }
  }

  const spec = typeof task.spec === "string" ? null : task.spec;
  const held = (id: string): boolean => spec?.hold === true && (SPEC_GATE_IDS as readonly string[]).includes(id);
  // 改成「有畫面才停」而這一筆有畫面：照樣停。
  const stillStops = (id: string): boolean => id === REQUIREMENTS_GATE && after.cells[id] === "stop-if-ui" && spec?.has_ui === true;

  const tips: string[] = [];
  const open = (id: string): boolean => states[id] === "open" || states[id] === "waiting";
  const late = tighter.filter((id) => !open(id));
  if (late.length > 0) {
    const will = tighter.filter(open);
    tips.push(`${will.length > 0 ? `${names(will)}會停。` : ""}${names(late)}已經過了，這次不會停。`);
  }
  if (looser.some((id) => held(id) && states[id] === "waiting")) tips.push(HOLD_TIP);

  const mine = looser.filter((id) => usable(id, states[id]));
  const released = ids.filter((id) => mine.includes(id) || loosened.some((a) => a.released.includes(id)));
  const waiting = mine.filter((id) => states[id] === "waiting");
  const merge =
    (waiting.includes(VERIFY_GATE) && !task.major) || loosened.some((a) => a.waiting.includes(VERIFY_GATE) && !a.child.major);
  const proceed =
    waiting.some((id) => id !== VERIFY_GATE && !held(id) && !stillStops(id)) ||
    loosened.some((a) => a.waiting.some((id) => id !== VERIFY_GATE));
  const list: AffectedChild[] = loosened.map((a) => ({
    number: a.child.number,
    title: a.child.title,
    running: a.child.running !== false && a.child.running !== "unreadable",
    waiting: a.waiting.length > 0,
  }));

  return {
    dirty: true,
    canSave: true,
    tip: tips.length > 0 ? tips.join("") : null,
    warn: tips.length > 0,
    confirm:
      released.length > 0 ? { released, merge, proceed, children: list, ack: JSON.stringify([released, merge, proceed, list]) } : null,
  };
}
