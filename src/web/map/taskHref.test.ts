import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { waitingTasks } from "./PipelineMap.tsx";
import { isWaitingTask, taskHref } from "./taskHref.ts";

function mk(
  number: number,
  state: "open" | "closed",
  place: { box: string; state: "running" | "waiting" | "queued"; since: string | null } | null,
): Task {
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state,
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place,
    pulls: [],
  } as unknown as Task;
}

const waiting = mk(1, "open", { box: "審查關卡", state: "waiting", since: "2026-12-01T00:00:00Z" });
const abnormal = mk(2, "open", { box: "異常", state: "waiting", since: "2026-11-30T00:00:00Z" });
const closed = mk(3, "closed", null);
const wontDo = mk(4, "open", { box: "不處理", state: "queued", since: null });
const holding = mk(5, "open", { box: "實作", state: "queued", since: null });
const running = mk(6, "open", { box: "實作", state: "running", since: null });

describe("taskHref", () => {
  it("待決定的去任務頁，不帶站名", () => {
    expect(isWaitingTask(waiting)).toBe(true);
    expect(taskHref(waiting)).toBe("#/task/1");
  });
  it("異常框待決定也去任務頁", () => {
    expect(taskHref(abnormal)).toBe("#/task/2");
  });
  it("關掉的去任務頁", () => {
    expect(isWaitingTask(closed)).toBe(false);
    expect(taskHref(closed)).toBe("#/task/3");
  });
  it("「不處理」框去任務頁", () => {
    expect(taskHref(wontDo)).toBe("#/task/4");
  });
  it("等待中（排隊）與進行中去任務頁", () => {
    expect(taskHref(holding)).toBe("#/task/5");
    expect(taskHref(running)).toBe("#/task/6");
  });
  it("開著才算：關掉但 place 還在 waiting 也不是待決定", () => {
    const t = mk(7, "closed", { box: "審查關卡", state: "waiting", since: null });
    expect(taskHref(t)).toBe("#/task/7");
  });
  it("waitingTasks 與 isWaitingTask 是同一批，順序是等最久的在前", () => {
    const all = [running, holding, waiting, closed, abnormal, wontDo];
    expect(waitingTasks(all).map((t) => t.number)).toEqual([2, 1]);
    expect(new Set(waitingTasks(all))).toEqual(new Set(all.filter(isWaitingTask)));
  });
});
