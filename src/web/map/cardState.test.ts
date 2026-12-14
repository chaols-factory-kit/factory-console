import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import type { BlockView } from "../../shared/waiting-on.ts";
import { shownState } from "./cardState.ts";

const task = (state: "queued" | "running" | "waiting" | null): Task =>
  ({ number: 1, state: "open", place: state === null ? null : { box: "實作", state } }) as unknown as Task;

const waiting: BlockView = { kind: "waiting", blockers: [] };

describe("shownState", () => {
  it("place 是 null 回 null", () => {
    expect(shownState(task(null), waiting)).toBeNull();
  });
  it("queued 而且 view 是 waiting 回 holding", () => {
    expect(shownState(task("queued"), waiting)).toBe("holding");
  });
  it("queued 而且 view 是 unknown、pending、free、undefined 都回 queued", () => {
    for (const view of [{ kind: "unknown", reason: "x" }, { kind: "pending" }, { kind: "free" }, undefined] as (BlockView | undefined)[]) {
      expect(shownState(task("queued"), view)).toBe("queued");
    }
  });
  it("running 與 waiting 照 place.state，不看 view", () => {
    expect(shownState(task("running"), waiting)).toBe("running");
    expect(shownState(task("waiting"), waiting)).toBe("waiting");
  });
});
