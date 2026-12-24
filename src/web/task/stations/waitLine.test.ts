import { describe, expect, it } from "vitest";
import type { BlockView, Blocker } from "../../../shared/waiting-on.ts";
import type { Task } from "../../../shared/model.ts";
import { waitLine } from "./waitLine.ts";

function task(code?: string): Task {
  return { number: 1, waiting_note: code === undefined ? undefined : { code, human: false, reason: "x" } } as unknown as Task;
}

function blocker(number: number): Blocker {
  return { number, via: "self", box: null, state: "running", waitingFor: [] };
}

describe("waitLine", () => {
  it("waiting，擋住者 1 筆：等待中、numbers=[2602]、more=0", () => {
    const view: BlockView = { kind: "waiting", blockers: [blocker(2602)] };
    expect(waitLine(task(), view)).toEqual({ title: "等待中", numbers: [2602], more: 0, text: null });
  });

  it("waiting，擋住者 5 筆：前 3 筆、more=2", () => {
    const view: BlockView = { kind: "waiting", blockers: [1, 2, 3, 4, 5].map(blocker) };
    expect(waitLine(task(), view)).toEqual({ title: "等待中", numbers: [1, 2, 3], more: 2, text: null });
  });

  it("children：待派工，numbers 是還開著的子任務，more 照 view", () => {
    const view: BlockView = {
      kind: "children",
      open: [
        { number: 2646, state: "running", waitingFor: [] },
        { number: 2647, state: "queued", waitingFor: [] },
      ],
      more: 4,
    };
    expect(waitLine(task("slots-full"), view)).toEqual({ title: "待派工", numbers: [2646, 2647], more: 4, text: null });
  });

  const others: [string, BlockView | null][] = [
    ["spawning", { kind: "spawning", got: 1, blocks: 3 }],
    ["merging", { kind: "merging" }],
    ["unknown", { kind: "unknown", reason: "x" }],
    ["pending", { kind: "pending" }],
    ["free", { kind: "free" }],
    ["null", null],
  ];
  for (const [name, view] of others) {
    it(`${name}：待派工，沒有編號，text 是 waitReason`, () => {
      expect(waitLine(task("slots-full"), view)).toEqual({ title: "待派工", numbers: [], more: 0, text: "並行的位子滿了" });
    });
  }

  it("代號不認得：text 是 null", () => {
    expect(waitLine(task("no-such-code"), null).text).toBeNull();
  });

  it("沒有 waiting_note：text 是 null", () => {
    expect(waitLine(task(), { kind: "free" }).text).toBeNull();
  });
});
