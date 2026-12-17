import { describe, expect, it } from "vitest";
import type { Task } from "../shared/model.ts";
import { closedToRead } from "./App.tsx";

const mk = (number: number, state: "open" | "closed"): Task => ({ number, state }) as unknown as Task;
const tasks = [mk(5, "closed"), mk(6, "open")];

describe("closedToRead：手機任務頁", () => {
  it("已關的任務：讀那一筆，key 是 task:<n>", () => {
    expect(closedToRead({ page: "m-task", number: 5, raw: "5" }, tasks)).toEqual({ numbers: [5], key: "task:5" });
  });
  it("開著的任務：不讀", () => {
    expect(closedToRead({ page: "m-task", number: 6, raw: "6" }, tasks)).toEqual({ numbers: [], key: null });
  });
  it("找不到、壞編號、tasks 還沒讀完：不讀", () => {
    expect(closedToRead({ page: "m-task", number: 99, raw: "99" }, tasks)).toEqual({ numbers: [], key: null });
    expect(closedToRead({ page: "m-task", number: null, raw: "abc" }, tasks)).toEqual({ numbers: [], key: null });
    expect(closedToRead({ page: "m-task", number: 5, raw: "5" }, null)).toEqual({ numbers: [], key: null });
  });
});
