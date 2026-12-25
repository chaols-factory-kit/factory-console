import { describe, expect, it } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { parentGateOf } from "./parentGate.ts";

function rel(over: Partial<Relations> = {}): Relations {
  return { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...over };
}
const task = (n: number): Task => ({ number: n }) as unknown as Task;
const loaded = (relations: Record<number, Relations> = {}, status: "ok" | "no-credential" = "ok"): RelationsState => ({
  phase: "loaded",
  status,
  relations,
});

describe("parentGateOf", () => {
  it("relations 是 failed：failed", () => {
    expect(parentGateOf(5, { phase: "failed", reason: "x" }, rel(), [task(5)])).toEqual({ state: "failed" });
  });
  it("relations 是 loaded 而 status 不是 ok：failed", () => {
    expect(parentGateOf(5, loaded({}, "no-credential"), rel(), [task(5)])).toEqual({ state: "failed" });
  });
  it("relations 沒給：loading", () => {
    expect(parentGateOf(5, undefined, rel(), [task(5)])).toEqual({ state: "loading" });
  });
  it("relations 是 loading：loading", () => {
    expect(parentGateOf(5, { phase: "loading" }, rel(), [task(5)])).toEqual({ state: "loading" });
  });
  it("這一筆的 relation 是 loading：loading", () => {
    const v: RelationView = { status: "loading" };
    expect(parentGateOf(5, loaded({ 5: rel() }), v, [task(5)])).toEqual({ state: "loading" });
  });
  it("這一筆的 relation 沒有：loading", () => {
    expect(parentGateOf(5, loaded({ 5: rel() }), undefined, [task(5)])).toEqual({ state: "loading" });
  });
  it("這一筆在 relations 裡還沒有項目（分批讀）：loading", () => {
    expect(parentGateOf(5, loaded({ 6: rel() }), rel(), [task(5)])).toEqual({ state: "loading" });
  });
  it("這一筆的 relation.status 不是 ok：failed", () => {
    expect(parentGateOf(5, loaded({ 5: rel({ status: "unreadable" }) }), rel({ status: "unreadable" }), [task(5)])).toEqual({
      state: "failed",
    });
  });
  it("讀到了，沒有主任務：known，parent 是 null", () => {
    expect(parentGateOf(5, loaded({ 5: rel() }), rel(), [task(5)])).toEqual({ state: "known", parent: null });
  });
  it("主任務在 tasks 裡但只有卡片（直接開子任務網址，沒有 gate_labels）：loading", () => {
    const stub = task(4);
    expect(parentGateOf(5, loaded({ 5: rel({ parent: 4 }) }), rel({ parent: 4 }), [task(5), stub])).toEqual({ state: "loading" });
  });
  it("讀到了，主任務在 tasks 裡：known，parent 是那一筆", () => {
    const p = { ...task(4), gate_labels: [] } as Task;
    expect(parentGateOf(5, loaded({ 5: rel({ parent: 4 }) }), rel({ parent: 4 }), [task(5), p])).toEqual({ state: "known", parent: p });
  });
  it("讀到了，主任務不在 tasks 裡：loading", () => {
    expect(parentGateOf(5, loaded({ 5: rel({ parent: 4 }) }), rel({ parent: 4 }), [task(5)])).toEqual({ state: "loading" });
  });
});
