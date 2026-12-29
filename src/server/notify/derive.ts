// 把任務算成通知。純函式：不讀時鐘、不碰網路、不改輸入。
// 規則見 specs/bell-notifications/design.md 6.1。
import { taskHandling, type HandlingCtx } from "../../shared/handling.ts";
import type { Box, LabelEvent, Task } from "../../shared/model.ts";
import { NOTIFY_WINDOW_DAYS, type NotificationItem, type NotifyKind, type Where } from "../../shared/notify.ts";
import { labelStation, type DispatchTable } from "../line/table.ts";

export interface DeriveInput {
  tasks: readonly Task[];
  now: string;
  table: DispatchTable;
  parentOf: (n: number) => number | null | "unknown";
  handling: HandlingCtx;
}

type Key = "spec" | "review" | "verify" | "decide" | "info" | "problem" | "done" | "wontdo";

const STOP_BOX: Record<string, Box> = {
  "fac-needs-info": "待補充",
  "fac-needs-decision": "待裁決",
  "fac-wont-do": "不處理",
};
const REVIEW_LABELS = ["fac-review-clean", "fac-review-flagged"];
const IN_PR = "fac-in-pr";
const DAY_MS = 86_400_000;

const box = (b: Box): Where => ({ type: "box", box: b });
const ENTRY: Where = box("分辨");

// 狀態標籤對框：站由派工表決定，三個停靠點照名字，表外的對不到。
function boxOfLabel(table: DispatchTable, label: string): Box | null {
  if (!table.statusLabels.has(label)) return null;
  const stop = STOP_BOX[label];
  if (stop !== undefined) return stop;
  return labelStation(table, label);
}

const iso = (ms: number): string => new Date(ms).toISOString();

interface Gate {
  key: Key;
  kind: NotifyKind;
  to: Box;
  gated: boolean; // 三個關卡可能被自動通過；待裁決與待補充不會
}

// 外迴圈任務只通知等廠主決定的那一件，位置一律是「工廠外迴圈」：它不走產品產線。
const OUTER_GATE: Gate = { key: "decide", kind: "decision", to: "工廠外迴圈", gated: false };

function gateOf(label: string, before: readonly string[]): Gate | null {
  if (label === "fac-needs-spec") return { key: "spec", kind: "decision", to: "規格關卡", gated: true };
  if (REVIEW_LABELS.includes(label) && before.includes(IN_PR)) {
    return { key: "review", kind: "decision", to: "審查關卡", gated: true };
  }
  if (label === "fac-evidence") return { key: "verify", kind: "decision", to: "驗證關卡", gated: true };
  if (label === "fac-needs-decision") return { key: "decide", kind: "decision", to: "待裁決", gated: false };
  if (label === "fac-needs-info") return { key: "info", kind: "info", to: "待補充", gated: false };
  if (label === "fac-wont-do") return { key: "wontdo", kind: "info", to: "不處理", gated: false };
  return null;
}

export function deriveNotifications(input: DeriveInput): NotificationItem[] {
  const { table, handling } = input;
  const nowMs = Date.parse(input.now);
  const floor = nowMs - NOTIFY_WINDOW_DAYS * DAY_MS;
  const out: NotificationItem[] = [];

  for (const task of input.tasks) {
    const events: LabelEvent[] = (task.label_events ?? [])
      .map((e, i) => ({ e, i, t: Date.parse(e.at) }))
      .filter((x) => !Number.isNaN(x.t))
      .sort((a, b) => a.t - b.t || a.i - b.i)
      .map((x) => x.e);

    // 目前在身上的狀態標籤，依貼上的先後；history 是貼過的全部。
    const present: string[] = [];
    const history: string[] = [];
    const lastBox = (labels: readonly string[]): Where => {
      for (let k = labels.length - 1; k >= 0; k -= 1) {
        const b = boxOfLabel(table, labels[k]);
        if (b !== null) return box(b);
      }
      return ENTRY;
    };
    const boxAfter = (idx: number): Where | null => {
      for (let k = idx + 1; k < events.length; k += 1) {
        if (events[k].action !== "labeled") continue;
        const b = boxOfLabel(table, events[k].label);
        if (b !== null) return box(b);
      }
      return null;
    };

    // 合併過、等上線或上線中：驗證關卡那一則留著，標成處理過。
    const ship = task.place?.ship;
    const shipping = ship === "waiting" || ship === "running";
    let owner: boolean | null = null;
    const needsOwner = (): boolean => {
      // 這種任務沒有等廠主的項目。照合併前的驗證那一格判，那一則才不會跟著消失。
      const judged: Task = shipping
        ? { ...task, line: { ...task.line, waiting_items: [{ kind: "other", text: "", cell: "verify" }] } }
        : task;
      if (owner === null) owner = taskHandling(judged, handling) !== "auto";
      return owner;
    };
    const level = task.severity?.level ?? null;
    const title = task.title;
    const outer = task.outer;
    const taken = new Set<string>();

    events.forEach((ev, idx) => {
      const before = [...present];
      if (ev.action === "labeled") {
        const gate = outer === undefined ? gateOf(ev.label, before) : ev.label === "fac-needs-decision" ? OUTER_GATE : null;
        const at = Date.parse(ev.at);
        if (gate !== null && at >= floor && (!gate.gated || needsOwner())) {
          const id = `${task.number}.${gate.key}.${Math.floor(at / 1000)}`;
          if (!taken.has(id)) {
            taken.add(id);
            let handled: NotificationItem["handled"] = null;
            if (gate.kind === "decision" || gate.kind === "info") {
              for (let k = idx + 1; k < events.length; k += 1) {
                const nx = events[k];
                if (nx.label !== ev.label) continue;
                if (nx.action === "labeled") break;
                const after = outer === undefined ? boxAfter(k) : null;
                const to = after ?? (task.state === "closed" ? ({ type: "closed" } as Where) : outer === undefined ? ENTRY : box(OUTER_GATE.to));
                handled = { to, at: iso(Date.parse(nx.at)) };
                break;
              }
            }
            // 標籤還在，但 PR 已經合併。沒有合併時間時 since 是貼標籤的時間。
            if (handled === null && shipping && gate.key === "verify") {
              handled = { to: box("上線"), at: iso(Date.parse(task.place?.since ?? ev.at)) };
            }
            // 外迴圈：標籤還在但不用廠主做事（剛送出、派工還沒撕），那一則不發。
            const idle = outer !== undefined && handled === null && outer.waiting === null;
            if (!idle) {
              out.push({
                id,
                number: task.number,
                title,
                kind: gate.kind,
                level,
                from: outer === undefined ? lastBox(before) : box(OUTER_GATE.to),
                to: box(gate.to),
                reason: null,
                at: iso(at),
                handled,
              });
            }
          }
        }
        const p = present.indexOf(ev.label);
        if (p >= 0) present.splice(p, 1);
        if (table.statusLabels.has(ev.label)) {
          present.push(ev.label);
          history.push(ev.label);
        }
      } else {
        const p = present.indexOf(ev.label);
        if (p >= 0) present.splice(p, 1);
      }
    });

    const lastLabels = present.length > 0 ? present : history;

    if (task.state === "open" && task.place?.box === "異常") {
      const lastAt = events.length > 0 ? Date.parse(events[events.length - 1].at) : nowMs;
      if (lastAt >= floor) {
        out.push({
          id: `${task.number}.problem.${Math.floor(lastAt / 1000)}`,
          number: task.number,
          title,
          kind: "problem",
          level,
          from: lastBox(lastLabels),
          to: box("異常"),
          reason: task.line?.anomaly_reasons?.[0] ?? null,
          at: iso(lastAt),
          handled: null,
        });
      }
    }

    if (outer === undefined && task.state === "closed" && task.closed_at !== undefined) {
      const at = Date.parse(task.closed_at);
      if (!Number.isNaN(at) && at >= floor && input.parentOf(task.number) === null) {
        out.push({
          id: `${task.number}.done.${Math.floor(at / 1000)}`,
          number: task.number,
          title,
          kind: "done",
          level,
          from: lastBox(lastLabels),
          to: { type: "closed" },
          reason: null,
          at: iso(at),
          handled: null,
        });
      }
    }
  }

  return out.sort((a, b) => {
    const ta = Date.parse(a.at);
    const tb = Date.parse(b.at);
    if (ta !== tb) return tb - ta;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}
