// 待決定的處理方式：代處理（auto）或要介入（owner）。前後端同一份，純函式。
// 判法見 specs/decide-auto-mark/design.md 6.1。
import { effective, REQUIREMENTS_GATE, VERIFY_GATE } from "./effective.ts";
import type { GateSettings, Task, WaitingItem, WaitingNote } from "./model.ts";
import { compareSeverity } from "./severity.ts";

export type Handling = "auto" | "owner" | "parked";

// 先放著：廠主在對話裡開的任務，內文第一行寫這一句。判法見 specs/decide-three-groups/design.md 6.1。
export const PARKED_LINE = "先放著，等廠主說開始。";

// 取內文第一個換行之前，不跳過空行。body 缺欄位或不是字串一律 false。
export function isParked(task: Task): boolean {
  if (!task.status_labels.includes("fac-needs-decision")) return false;
  const body: unknown = task.body;
  if (typeof body !== "string") return false;
  const first = body.split("\n", 1)[0] ?? "";
  return first.replace(/\r/g, "").trim() === PARKED_LINE;
}

// 合併佇列還沒讀到：不知道這一筆是不是已經在排隊。讀失敗不算，照原本的判法。
export function isQueueChecking(task: Pick<Task, "queue_check">): boolean {
  return task.queue_check?.status === "pending";
}

// 判斷要用的兩樣東西：設定（null 是還沒讀到）與主任務。
export interface HandlingCtx {
  settings: GateSettings | null;
  parent: (task: Task) => Pick<Task, "gate_labels"> | null;
}

const ALWAYS_OWNER = ["fac-needs-info", "fac-needs-decision", "fac-wont-do"];

// 子任務沿用主任務的模式停在「看證據後合併」，而關卡上沒有東西可看：派工替廠主過。
// 派工看的是驗證那一格從哪裡來：任務自己設的不適用，關卡標籤讀不懂的也不適用。
// 見 specs/no-screen-auto-mark/design.md B3。
function passesNoScreen(task: Task, settings: GateSettings | null, parent: Pick<Task, "gate_labels"> | null): boolean {
  if (task.nothing_to_see !== true || settings === null || settings.status !== "ok") return false;
  const gates = effective(task, settings, parent);
  return gates.unread === null && gates.from[VERIFY_GATE] === "parent" && gates.cells[VERIFY_GATE] === "stop";
}

// 過時的等待紀錄：派工記成要人看，其實不用叫廠主。開頭這兩句抄自 dispatch.py。
// 第一句是在等 CI 全綠，下一輪會自己合併。第二句是內文沒有那一行；
// 它只在 nothing_to_see 成立時略過（下面跟 passesNoScreen 一起判），那表示內文現在有那一行了。
const OUTDATED_REASONS = [
  "不派工。沒有可操作的畫面，等 CI 全綠。",
  "不派工。驗證站說沒有可操作的畫面，但規格沒說這一筆沒有畫面。",
];

function isOutdatedWait(note: WaitingNote): boolean {
  return note.code === "evidence" && OUTDATED_REASONS.some((r) => note.reason.startsWith(r));
}

// item 沒給 cell 就是不認得，回 owner，不猜。
export function handlingOf(
  task: Task,
  settings: GateSettings | null,
  parent: Pick<Task, "gate_labels"> | null,
  item: Pick<WaitingItem, "cell" | "hold" | "has_ui">,
): Handling {
  if (settings === null || settings.status !== "ok") return "owner";
  if (task.status_labels.some((l) => ALWAYS_OWNER.includes(l))) return "owner";
  if (task.place?.box === "異常") return "owner";
  if (task.severity.level === "major") return "owner";
  if (item.hold === true) return "owner";
  if (item.cell === undefined) return "owner";
  const value = effective(task, settings, parent).cells[item.cell];
  if (value === "auto") return "auto";
  if (value === "stop" && item.cell === VERIFY_GATE && passesNoScreen(task, settings, parent)) return "auto";
  // stop-if-ui 只在需求那一格有意思：有畫面才親自，沒有就代處理。別格出現它保底親自。
  if (value === "stop-if-ui" && item.cell === REQUIREMENTS_GATE) return item.has_ui === true ? "owner" : "auto";
  return "owner";
}

// 一筆任務可能有幾條在等：只要有一條是 owner 整筆就是 owner。
// 沒有等待項目（只靠審查那一格加進來的）用 cell: "review"。
export function taskHandling(task: Task, ctx: HandlingCtx): Handling {
  // 外迴圈要廠主決定的事一律親自決定，不看設定。
  if (task.outer !== undefined) return "owner";
  if (isParked(task)) return "parked";
  // 派工停手：不論設定都是親自決定。判法見 specs/dispatch-stopped-owner/design.md 6.2。
  // 停手之後 PR 已合併（有 merged_at）的不算，往下照原本判斷。見 specs/dispatch-stopped-merged/design.md 6.2。
  if (task.dispatch_stopped !== undefined && !task.dispatch_stopped.merged_at) return "owner";
  // 派工等待檔的理由改判親自決定。判法見 specs/waiting-reason-line/design.md 6.2。
  const note = task.waiting_note;
  if (note !== undefined) {
    if (note.human === true && !(isOutdatedWait(note) && passesNoScreen(task, ctx.settings, ctx.parent(task)))) return "owner";
    if (note.code === "worker-failed" || note.code === "worker-stopped" || note.code === "advanced-stuck") return "owner";
    if (task.status_labels.includes("fac-needs-spec") && note.code === "held" && note.cause === "spec-hold") return "owner";
    if (task.status_labels.includes("fac-evidence") && (note.code === "pr-missing" || note.code === "held")) return "owner";
  }
  // 舊資料可能沒有 waiting_items，當作沒有。
  const own = task.line?.waiting_items ?? [];
  const items: Pick<WaitingItem, "cell" | "hold" | "has_ui">[] = own.length > 0 ? own : [{ cell: "review" }];
  const parent = ctx.parent(task);
  for (const item of items) {
    if (handlingOf(task, ctx.settings, parent, item) === "owner") return "owner";
  }
  return "auto";
}

const sinceOf = (t: Task): number => {
  const s = t.place?.since;
  if (s === null || s === undefined) return Number.POSITIVE_INFINITY;
  const n = Date.parse(s);
  return Number.isNaN(n) ? Number.POSITIVE_INFINITY : n;
};

const RANK: Record<Handling, number> = { owner: 0, parked: 1, auto: 2 };

// 要介入、先放著、代處理三段；段內合併佇列還沒定的排最後，再等級高的在前，再等最久的在前（沒有 since 的最後），最後編號小的在前。
export function compareWaiting(ctx: HandlingCtx): (a: Task, b: Task) => number {
  const cache = new Map<number, Handling>();
  const of = (t: Task): Handling => {
    let h = cache.get(t.number);
    if (h === undefined) {
      h = taskHandling(t, ctx);
      cache.set(t.number, h);
    }
    return h;
  };
  return (a, b) => {
    const ha = of(a);
    const hb = of(b);
    if (ha !== hb) return RANK[ha] - RANK[hb];
    if (isQueueChecking(a) !== isQueueChecking(b)) return isQueueChecking(a) ? 1 : -1;
    const sev = compareSeverity(a.severity, b.severity);
    if (sev !== 0) return sev;
    const ta = sinceOf(a);
    const tb = sinceOf(b);
    if (ta !== tb) return ta < tb ? -1 : 1;
    return a.number - b.number;
  };
}

// 合併佇列還沒定的不算：它可能已經在合併。
export function countByHandling(tasks: Task[], ctx: HandlingCtx): { owner: number; parked: number; auto: number } {
  const out = { owner: 0, parked: 0, auto: 0 };
  for (const t of tasks) if (!isQueueChecking(t)) out[taskHandling(t, ctx)] += 1;
  return out;
}

// 沒有設定可用：全部當 owner。
export const NO_HANDLING_CTX: HandlingCtx = { settings: null, parent: () => null };
