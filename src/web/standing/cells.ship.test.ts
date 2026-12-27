// 合併過、還沒關的任務算在哪一個筆數（specs/merged-awaiting-ship/ 需求 2.4、2.5、4.1）。
import { describe, expect, it } from "vitest";
import type { StandingRuns, Task } from "../../shared/model.ts";
import { decisionQueue } from "../decide/queue.ts";
import { computeCards } from "./cells.ts";

const NOW = "2026-12-04T12:00:00Z";

function shipped(number: number, ship: "waiting" | "running" | "failed"): Task {
  const state = ship === "waiting" ? "queued" : ship === "running" ? "running" : "waiting";
  const item = { kind: "other", text: "上線沒成功，看留言", hold: true };
  return {
    number,
    title: `範例：${number}`,
    body: "",
    state: "open",
    status_labels: ["fac-evidence"],
    gate_labels: [],
    severity: { level: "normal", labels: [], conflict: false },
    line: { waiting: ship === "failed" ? [item.text] : [], waiting_items: ship === "failed" ? [item] : [] },
    place: { box: "上線", state, since: "2026-12-04T11:00:00Z", ship, blocker_station: false, stopped_from: null },
    pulls: [],
  } as unknown as Task;
}

describe("合併之後的筆數", () => {
  const tasks = [shipped(1, "waiting"), shipped(2, "running"), shipped(3, "failed")];
  // 進行中的清單要有那一輪的起始時間，而且晚於這一站的起算時間（合併時間）。
  const runs = { ok: true, typical: {}, runs: [{ task: 2, station: "上線", started_at: "2026-12-04T11:30:00Z" }] } as unknown as StandingRuns;
  const cards = computeCards(tasks, NOW, runs, { phase: "loaded", status: "ok", relations: {} });
  const numbers = (key: string) => cards.find((c) => c.key === key)?.items.map((i) => i.number);

  it("待決定只有上線沒成功的那一筆，算親自決定", () => {
    const waiting = cards.find((c) => c.key === "waiting");
    expect(waiting?.count).toBe(1);
    expect(waiting?.handling).toMatchObject({ owner: 1, auto: 0 });
    expect(numbers("waiting")).toEqual([3]);
  });

  it("等上線算待派工，上線中算進行中", () => {
    expect(numbers("queued")).toEqual([1]);
    expect(numbers("running")).toEqual([2]);
  });

  it("手機的數字與決定頁走同一份清單", () => {
    expect(decisionQueue(tasks).map((t) => t.number)).toEqual([3]);
  });
});
