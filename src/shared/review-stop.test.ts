import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { interpretSettings } from "../server/settings/gates.ts";
import { REVIEW_GATE } from "./effective.ts";
import type { GateSettings, Task } from "./model.ts";
import { applyReviewStop, isReviewStopping } from "./review-stop.ts";

const dir = new URL("../../seed/factory/", import.meta.url);
const base: GateSettings = interpretSettings(
  { ok: true, content: readFileSync(new URL("gates.json", dir), "utf8"), sha: "g" },
  { ok: true, content: readFileSync(new URL("factory-preset.json", dir), "utf8"), sha: "f" },
);
const REVIEWED = base.reviewed_label;
const withReview = (v: "stop" | "auto"): GateSettings => ({ ...base, task_default: { ...base.task_default, [REVIEW_GATE]: v } });
// 模式標籤：審查那一格是停的與是自動的各挑一個。
const presetWith = (v: "stop" | "auto") => base.presets.find((p) => p.gates[REVIEW_GATE] === v)?.label;
const STOP_LABEL = presetWith("stop") as string;
const AUTO_LABEL = presetWith("auto") as string;

function task(number: number, over: Partial<Task> = {}): Task {
  return {
    number,
    title: `t${number}`,
    body: "",
    state: "open",
    status_labels: ["fac-review-clean"],
    kind_labels: [],
    gate_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box: "驗證", state: "queued", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
    ...over,
  } as unknown as Task;
}
const parentStop = { gate_labels: [STOP_LABEL] };
const stop = withReview("stop");

describe("isReviewStopping", () => {
  it("有模式標籤的主任務讓審查那一格停：#2565 的形狀", () => {
    expect(isReviewStopping(task(1), withReview("auto"), parentStop)).toBe(true);
  });
  it("子任務自己的模式標籤蓋過主任務", () => {
    expect(isReviewStopping(task(1, { gate_labels: [AUTO_LABEL] }), stop, parentStop)).toBe(false);
  });
  it("貼了看過了就不是", () => {
    expect(isReviewStopping(task(1, { gate_labels: [REVIEWED] }), stop)).toBe(false);
  });
  it("審查那一格是自動：沒標籤照預設", () => {
    expect(isReviewStopping(task(1), withReview("auto"))).toBe(false);
    expect(isReviewStopping(task(1), stop)).toBe(true);
  });
  it("fac-review-flagged 不算", () => {
    expect(isReviewStopping(task(1, { status_labels: ["fac-review-flagged"] }), stop)).toBe(false);
  });
  it("已關掉的不算", () => {
    expect(isReviewStopping(task(1, { state: "closed" }), stop)).toBe(false);
  });
  it("設定讀不出來", () => {
    expect(isReviewStopping(task(1), { ...stop, status: "unreadable" })).toBe(false);
    expect(isReviewStopping(task(1), null)).toBe(false);
  });
  it("沒有 reviewed_label", () => {
    expect(isReviewStopping(task(1), { ...stop, reviewed_label: "" })).toBe(false);
  });
});

describe("applyReviewStop", () => {
  const none = () => null;
  it("符合的改放審查關卡、待決定", () => {
    const [out] = applyReviewStop([task(1)], stop, none);
    expect(out?.place?.box).toBe("審查關卡");
    expect(out?.place?.state).toBe("waiting");
  });
  it("不符合的回傳原物件", () => {
    const ts = [task(1, { gate_labels: [REVIEWED] }), task(2, { status_labels: ["fac-review-flagged"] })];
    const out = applyReviewStop(ts, stop, none);
    expect(out[0]).toBe(ts[0]);
    expect(out[1]).toBe(ts[1]);
  });
  it("running 不改", () => {
    const t = task(1, { place: { box: "驗證", state: "running", since: null } as Task["place"] });
    expect(applyReviewStop([t], stop, none)[0]).toBe(t);
  });
  it("place 是 null 不改", () => {
    const t = task(1, { place: null });
    expect(applyReviewStop([t], stop, none)[0]).toBe(t);
  });
  it("設定讀不出來：原物件", () => {
    const t = task(1);
    expect(applyReviewStop([t], { ...stop, status: "unreadable" }, none)[0]).toBe(t);
  });
  it("空清單回空清單", () => {
    const empty: Task[] = [];
    expect(applyReviewStop(empty, stop, none)).toEqual([]);
  });
});
