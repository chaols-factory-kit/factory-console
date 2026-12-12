import { describe, expect, it } from "vitest";
import type { Line, Task } from "../../shared/model.ts";
import { mergePoll, openNumbers } from "./mergePoll.ts";

const line = (tag: string): Line => ({ stations: [{ station: "入口", tag }], edges: [], waiting: [] }) as unknown as Line;
const task = (n: number, over: Partial<Task> = {}): Task =>
  ({
    number: n,
    title: `t${n}`,
    body: `body-${n}`,
    state: "open",
    status_labels: [],
    line: line(`full-${n}`),
    label_events: [{ label: `ev-${n}` }],
    place: null,
    pulls: [],
    ...over,
  }) as unknown as Task;
const slim = (n: number, over: Partial<Task> = {}): Task =>
  task(n, { state: "closed", slim: true, line: { stations: [], edges: [], waiting: [] } as unknown as Line, body: "", label_events: [], ...over });
const mapOf = (...ts: Task[]) => new Map(ts.map((t) => [t.number, t]));
const nums = (ts: Task[]) => ts.map((t) => t.number).sort((a, b) => a - b);

describe("mergePoll", () => {
  it("已關的留著", () => {
    const known = mapOf(task(1, { state: "closed" }), task(2));
    const out = mergePoll({ tasks: [task(2)], gone: [] }, known);
    expect(nums(out)).toEqual([1, 2]);
    expect(known.get(1)!.state).toBe("closed");
  });

  it("開著的蓋掉舊的", () => {
    const known = mapOf(task(2, { title: "舊" }));
    const out = mergePoll({ tasks: [task(2, { title: "新" })], gone: [] }, known);
    expect(out.find((t) => t.number === 2)!.title).toBe("新");
    expect(known.get(2)!.title).toBe("新");
  });

  it("重新打開蓋掉已關", () => {
    const known = mapOf(task(3, { state: "closed" }));
    const out = mergePoll({ tasks: [task(3)], gone: [] }, known);
    expect(out[0]!.state).toBe("open");
  });

  it("手上算開著、這一輪沒出現也不在 gone：留著", () => {
    const known = mapOf(task(4));
    const out = mergePoll({ tasks: [], gone: [] }, known);
    expect(nums(out)).toEqual([4]);
    expect(out[0]!.state).toBe("open");
  });

  it("gone 的 closed：換回舊版的 line、body、label_events，狀態是已關", () => {
    const old = task(5);
    const known = mapOf(old);
    const out = mergePoll({ tasks: [], gone: [{ number: 5, result: "closed", task: slim(5, { title: "新標題" }) }] }, known);
    const t = out[0]!;
    expect(t.state).toBe("closed");
    expect(t.title).toBe("新標題");
    expect(t.line).toBe(old.line);
    expect(t.body).toBe(old.body);
    expect(t.label_events).toBe(old.label_events);
    expect(t.slim).toBeUndefined();
  });

  it("deleted 與 moved 從手上拿掉", () => {
    const known = mapOf(task(6), task(7), task(8));
    const out = mergePoll(
      {
        tasks: [task(8)],
        gone: [
          { number: 6, result: "deleted" },
          { number: 7, result: "moved" },
        ],
      },
      known,
    );
    expect(nums(out)).toEqual([8]);
    expect([...known.keys()]).toEqual([8]);
  });

  it("手上沒有的編號出現在 gone 的 closed：照瘦的加入", () => {
    const s = slim(9);
    const out = mergePoll({ tasks: [], gone: [{ number: 9, result: "closed", task: s }] }, new Map());
    expect(out).toEqual([s]);
  });

  it("沒有 gone（舊的回應）當成空的", () => {
    const out = mergePoll({ tasks: [task(1)] }, mapOf(task(2, { state: "closed" })));
    expect(nums(out)).toEqual([1, 2]);
  });

  it("openNumbers 只取開著的", () => {
    expect(openNumbers(mapOf(task(1), task(2, { state: "closed" }), task(3)))).toEqual([1, 3]);
  });
});
