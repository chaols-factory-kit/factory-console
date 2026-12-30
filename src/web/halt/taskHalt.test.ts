import { describe, expect, it } from "vitest";
import type { DispatchHalt } from "../../shared/dispatch-halt.ts";
import type { Task } from "../../shared/model.ts";
import type { BlockView } from "../../shared/waiting-on.ts";
import type { Step } from "../task/steps.ts";
import { haltSteps, taskHalt } from "./taskHalt.ts";

// 哪一筆要改字、改哪裡（specs/dispatch-paused design 6 的 B3）。

const task = (patch: Partial<Task> = {}, place: Record<string, unknown> = {}): Task =>
  ({
    number: 7,
    state: "open",
    status_labels: ["fac-ready"],
    line: { stations: [] },
    place: { box: "實作", state: "queued", since: null, ...place },
    ...patch,
  }) as unknown as Task;

const step = (patch: Partial<Step> = {}): Step => ({ key: "implement", status: "queued", note: "待派工", selectable: true, round: null, redo: false, ...patch });

const halted: DispatchHalt = { kind: "halted", code: "usage-limit", reason: "派工寫的那一句", since: null, running: [] };
const free: BlockView = { kind: "free" };

const run = (patch: Partial<Parameters<typeof taskHalt>[0]> = {}): ReturnType<typeof taskHalt> =>
  taskHalt({ task: task(), view: free, step: step(), halt: halted, ...patch });

describe("taskHalt：哪一筆要改字", () => {
  it("待派工、沒被擋、沒停下來：寫任務頁那一段，小字也改", () => {
    expect(run()).toEqual({ relabel: true, body: ["撞到用量上限，正在冷卻。恢復後會接著排這一筆。"] });
  });

  it("沒有回報與讀不懂：只寫中間那一段，小字照舊", () => {
    expect(run({ halt: { kind: "silent", last_at: "2026-01-01T00:00:00Z" } })).toEqual({
      relabel: false,
      body: ["派工超過 5 分鐘沒有回報，不知道什麼時候會排這一筆。"],
    });
    expect(run({ halt: { kind: "unreadable" } })).toEqual({ relabel: false, body: ["派工的紀錄讀不到，不知道什麼時候會排這一筆。"] });
  });

  it("等上線的任務算待派工", () => {
    expect(run({ task: task({ status_labels: ["fac-evidence"] }, { box: "上線", ship: "waiting" }), step: step({ key: "ship", note: "等上線" }) })).not.toBeNull();
  });

  it("沒有暫停：不適用", () => {
    expect(run({ halt: null })).toBeNull();
  });

  it("進行中、等廠主、已關掉：不適用", () => {
    expect(run({ task: task({}, { state: "running" }) })).toBeNull();
    expect(run({ task: task({}, { state: "waiting" }) })).toBeNull();
    expect(run({ task: task({ state: "closed" }) })).toBeNull();
    expect(run({ task: task({ place: null }) })).toBeNull();
  });

  it("等別的任務、主任務等子任務、關係還沒讀到或讀不到：不適用", () => {
    const views: (BlockView | null)[] = [
      { kind: "waiting", blockers: [] },
      { kind: "children", open: [], more: 0 },
      { kind: "spawning", got: 1, blocks: 2 },
      { kind: "merging" },
      { kind: "pending" },
      { kind: "unknown", reason: "讀不到" },
      null,
    ];
    for (const view of views) expect(run({ view }), JSON.stringify(view)).toBeNull();
  });

  it("工人失敗那幾種：不適用", () => {
    for (const code of ["worker-failed", "worker-stopped", "advanced-stuck"]) {
      expect(run({ task: task({ waiting_note: { code, at: null, reason: "" } as unknown as Task["waiting_note"] }) }), code).toBeNull();
    }
  });

  // stoppedKind 不算分辨站，這三種要另外排掉：派工恢復之後也不會再派。
  it.each(["worker-failed", "worker-stopped", "advanced-stuck"])("停在分辨站而 %s：不適用", (code) => {
    const stuck = task({ status_labels: ["fac-triage"], waiting_note: { code, at: null, reason: "" } as unknown as Task["waiting_note"] }, { box: "分辨" });
    expect(run({ task: stuck, step: step({ key: "triage" }) })).toBeNull();
  });

  it("停在分辨站而只是在排隊：照樣改字", () => {
    const queued = task({ status_labels: ["fac-triage"], waiting_note: { code: "slots-full", at: null, reason: "" } as unknown as Task["waiting_note"] }, { box: "分辨" });
    expect(run({ task: queued, step: step({ key: "triage" }) })).not.toBeNull();
  });

  it("目前那一步不是待派工：不適用", () => {
    expect(run({ step: step({ status: "failed", note: "工人失敗" }) })).toBeNull();
    expect(run({ step: undefined })).toBeNull();
  });
});

describe("haltSteps：左欄與手機步驟列的小字", () => {
  const notes = (steps: Step[]): string[] => haltSteps(steps).map((s) => s.note);

  it("待派工與等上線換成派工暫停中，同一行其他截不動", () => {
    expect(notes([step(), step({ note: "第 2 輪，待派工" }), step({ note: "退回，重走，待派工" }), step({ key: "ship", note: "等上線" })])).toEqual([
      "派工暫停中",
      "第 2 輪，派工暫停中",
      "退回，重走，派工暫停中",
      "派工暫停中",
    ]);
  });

  it("規格那一份的小字也換", () => {
    expect(notes([step({ key: "spec-design", note: "待派工" })])).toEqual(["派工暫停中"]);
  });

  it("子任務那一格、不是待派工的步驟、沒有那幾個字的小字：照舊", () => {
    const steps = [
      step({ key: "subtasks", note: "待派工，1／3" }),
      step({ key: "review", status: "running", note: "跑了 3 分鐘" }),
      step({ key: "verify", note: "證據已收回" }),
    ];
    expect(haltSteps(steps)).toEqual(steps);
  });

  it("回一份新的清單，原本那一份不動", () => {
    const steps = [step()];
    expect(haltSteps(steps)).not.toBe(steps);
    expect(steps[0]!.note).toBe("待派工");
  });
});
