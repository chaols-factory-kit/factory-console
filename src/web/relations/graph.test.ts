import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { openBlockers } from "./graph.ts";

const task = (number: number, state: "open" | "closed" = "open"): Pick<Task, "number" | "title" | "state"> => ({
  number,
  title: `範例：${number}`,
  state,
});

describe("openBlockers", () => {
  it("只列在清單裡而且還開著的，照編號由小到大", () => {
    const tasks = [task(1), task(2, "closed"), task(3), task(4)];
    expect(openBlockers([3, 2, 1, 99], tasks)).toEqual([1, 3]);
  });
  it("全部已關掉就是空的", () => {
    expect(openBlockers([2], [task(2, "closed")])).toEqual([]);
  });
});
