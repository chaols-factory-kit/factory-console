import { describe, expect, it } from "vitest";
import { neededKeys } from "./pageNeeds.ts";

describe("neededKeys", () => {
  it("首頁：空", () => {
    expect(neededKeys({ page: "home" })).toEqual([]);
  });
  it("更新日誌與內頁：specs", () => {
    expect(neededKeys({ page: "update-log" })).toEqual(["specs"]);
    expect(neededKeys({ page: "update-log-item", number: 1, raw: "1" })).toEqual(["specs"]);
  });
  it("規格頁：specs", () => {
    expect(neededKeys({ page: "spec", name: "console" })).toEqual(["specs"]);
  });
  it("任務頁：specs、traces、relations", () => {
    expect(neededKeys({ page: "task", number: 1, raw: "1" })).toEqual(["specs", "traces", "relations"]);
  });
  it("決定頁：specs、traces、relations", () => {
    expect(neededKeys({ page: "decide", number: 1, raw: "1" })).toEqual(["specs", "traces", "relations"]);
  });
  it("已完成頁：relations", () => {
    expect(neededKeys({ page: "done" })).toEqual(["relations"]);
  });
  it("手機新頁：空", () => {
    expect(neededKeys({ page: "m-line" })).toEqual([]);
    expect(neededKeys({ page: "m-done" })).toEqual([]);
    expect(neededKeys({ page: "m-specs" })).toEqual([]);
    expect(neededKeys({ page: "m-spec-view", name: "x" })).toEqual([]);
    expect(neededKeys({ page: "m-more" })).toEqual([]);
  });
  it("同輸入同輸出", () => {
    const r = { page: "task", number: null, raw: "x" } as const;
    expect(neededKeys(r)).toEqual(neededKeys(r));
  });
});
