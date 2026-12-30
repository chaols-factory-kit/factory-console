import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { pendingGates } from "../../shared/gate-notify.ts";
import type { LabelEvent, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { loadDispatchTable } from "../line/table.ts";
import type { IssueRef, PullInfo } from "../source/types.ts";
import { composeUpdateLog } from "../update-log/update-log.ts";
import { deriveNotifications } from "./derive.ts";

// 外迴圈任務的通知與更新日誌。specs/outer-loop-page 子任務 3。
const table = loadDispatchTable(resolve(import.meta.dirname, "..", "..", ".."));
const NOW = "2026-12-29T12:00:00Z";
const ASKED = "2026-12-29T10:00:00Z";

const event = (action: LabelEvent["action"], at: string): LabelEvent => ({ label: "fac-needs-decision", action, at, actor: "owner" });

function outer(waiting: "decide" | null, over: Partial<Task> = {}): Task {
  return {
    number: 90,
    title: "外迴圈 2026-12-29",
    body: "",
    state: "open",
    status_labels: ["fac-needs-decision"],
    kind_labels: [],
    severity: deriveSeverity([]),
    line: { waiting: [], waiting_items: [], stations: [], edges: [] },
    label_events: [event("labeled", ASKED)],
    place: waiting === null ? null : { box: "工廠外迴圈", state: "waiting", since: ASKED },
    pulls: [],
    outer: { waiting, count: waiting === null ? 0 : 2 },
    ...over,
  } as unknown as Task;
}

const notes = (task: Task) =>
  deriveNotifications({ tasks: [task], now: NOW, table, parentOf: () => null, handling: { settings: null, parent: () => null } });

describe("通知只通知等你決定的", () => {
  it("等廠主時一則，從哪裡到哪裡都是「工廠外迴圈」", () => {
    expect(notes(outer("decide"))).toMatchObject([
      { number: 90, kind: "decision", from: { type: "box", box: "工廠外迴圈" }, to: { type: "box", box: "工廠外迴圈" }, handled: null },
    ]);
  });

  it("標籤還在但不用廠主做事：沒有通知", () => {
    expect(notes(outer(null))).toEqual([]);
  });

  it("撕掉標籤之後那一則算處理過，不寫去了分辨", () => {
    const task = outer(null, { status_labels: [], label_events: [event("labeled", ASKED), event("unlabeled", "2026-12-29T11:00:00Z")] });
    expect(notes(task)).toMatchObject([{ handled: { to: { type: "box", box: "工廠外迴圈" } } }]);
  });

  it("做完關掉不發「做完了」", () => {
    const task = outer(null, { state: "closed", closed_at: "2026-12-29T11:00:00Z", label_events: [], status_labels: [] });
    expect(notes(task)).toEqual([]);
  });

  it("新到提醒：等廠主才有一格「工廠外迴圈」，一律親自決定", () => {
    expect(pendingGates([outer("decide")])).toMatchObject([{ number: 90, gate: "工廠外迴圈", handling: "owner" }]);
    expect(pendingGates([outer("decide", { status_labels: [] })])).toHaveLength(1);
    expect(pendingGates([outer(null)])).toEqual([]);
  });
});

describe("更新日誌", () => {
  it("外迴圈任務關掉了也不列", () => {
    const issue = (number: number, labels: string[]): IssueRef => ({
      number,
      title: `任務 ${number}`,
      body: "",
      state: "closed",
      labels,
      created_at: ASKED,
      closed_at: NOW,
    });
    const pull = (number: number): PullInfo =>
      ({ number: 100 + number, title: "", body: "", branch: `task/${number}`, state: "merged", head_sha: "abc", ci: "success", reviews: [], comments: [] }) as PullInfo;
    const items = composeUpdateLog([issue(1, ["fac-kind-feature"]), issue(2, ["fac-kind-feature", "fac-outer"])], [pull(1), pull(2)], []);
    expect(items.map((i) => i.issue)).toEqual([1]);
  });
});
