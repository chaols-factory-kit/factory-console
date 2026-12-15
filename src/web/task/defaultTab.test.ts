import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { defaultTab } from "./defaultTab.ts";

const task = (number: number, state: "open" | "closed" = "open"): Task => ({ number, state }) as Task;

describe("defaultTab", () => {
  it("路由是 decide：一律決定，不論在不在待決定清單", () => {
    expect(defaultTab(task(1), [], true)).toBe("decide");
    expect(defaultTab(task(1), [task(1)], true)).toBe("decide");
  });

  it("不是 decide，任務在待決定清單裡：決定", () => {
    expect(defaultTab(task(1), [task(2), task(1)], false)).toBe("decide");
  });

  it("不是 decide，沒在等：經過", () => {
    expect(defaultTab(task(1), [task(2)], false)).toBe("trace");
  });

  it("已關的任務：經過", () => {
    expect(defaultTab(task(1, "closed"), [], false)).toBe("trace");
  });
});
