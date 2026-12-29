import { describe, expect, it } from "vitest";
import { UPDATE_LOG_LOAD_KEYS, neededKeys } from "./pageNeeds.ts";

describe("neededKeys", () => {
  it("首頁：空", () => {
    expect(neededKeys({ page: "home" })).toEqual([]);
  });
  it("更新日誌與內頁：specs", () => {
    expect(neededKeys({ page: "update-log" })).toEqual(["specs"]);
    expect(neededKeys({ page: "update-log-item", number: 1, raw: "1" })).toEqual(["specs"]);
  });
  it("更新日誌自己的讀取畫面列任務、PR、規格檔案", () => {
    expect(UPDATE_LOG_LOAD_KEYS).toEqual(["tasks", "pulls", "specs"]);
  });
  it("規格頁：specs", () => {
    expect(neededKeys({ page: "spec", name: "console" })).toEqual(["specs"]);
  });
  it("任務頁：specs、traces、relations", () => {
    expect(neededKeys({ page: "task", number: 1, raw: "1", station: null })).toEqual(["specs", "traces", "relations"]);
    expect(neededKeys({ page: "task", number: 1, raw: "1", station: "spec" })).toEqual(["specs", "traces", "relations"]);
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
    expect(neededKeys({ page: "m-new-task" })).toEqual([]);
    expect(neededKeys({ page: "m-dispatch" })).toEqual([]);
    expect(neededKeys({ page: "m-page-opens" })).toEqual([]);
    expect(neededKeys({ page: "m-task", number: 5, raw: "5" })).toEqual([]);
    expect(neededKeys({ page: "m-review", number: 5, raw: "5" })).toEqual([]);
    expect(neededKeys({ page: "m-verify", number: 5, raw: "5" })).toEqual([]);
  });
  it("外迴圈紀錄自己讀帳本：空", () => {
    expect(neededKeys({ page: "factory-log" })).toEqual([]);
    expect(neededKeys({ page: "m-factory-log" })).toEqual([]);
  });
  it("工廠外迴圈自己讀資料：空", () => {
    expect(neededKeys({ page: "outer-loop" })).toEqual([]);
    expect(neededKeys({ page: "m-outer-loop" })).toEqual([]);
  });
  it("同輸入同輸出", () => {
    const r = { page: "task", number: null, raw: "x", station: null } as const;
    expect(neededKeys(r)).toEqual(neededKeys(r));
  });
});
