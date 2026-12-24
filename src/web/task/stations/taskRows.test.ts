import { describe, expect, it } from "vitest";
import type { Task } from "../../../shared/model.ts";
import { blockOf, childOfRow } from "./taskRows.ts";

const task = (number: number, title: string): Task => ({ number, title }) as unknown as Task;

describe("blockOf", () => {
  it.each([
    ["foo 子任務 3：畫面", 3],
    ["foo 子任務 3: 畫面", 3],
    ["foo 第 4 塊：畫面", 4],
    ["foo 第 4 塊: 畫面", 4],
    ["範例：parent-demo 第 4 塊：已關", 4],
    ["範例：demo 子任務 5：已關", 5],
    ["隨便一個標題", null],
    ["foo 子任務 X：畫面", null],
  ])("%s", (title, expected) => {
    expect(blockOf(title)).toBe(expected);
  });
});

describe("childOfRow", () => {
  const kids = [task(10, "foo 子任務 1：甲"), task(11, "foo 第 2 塊：乙"), task(12, "沒有 K")];
  it("新舊混在同一個主任務底下，各對到自己的項目", () => {
    expect(childOfRow({ n: 1 } as never, kids)?.number).toBe(10);
    expect(childOfRow({ n: 2 } as never, kids)?.number).toBe(11);
  });
  it("兩種都不是的對不到任何項目", () => {
    expect(childOfRow({ n: 3 } as never, kids)).toBeUndefined();
  });
});
