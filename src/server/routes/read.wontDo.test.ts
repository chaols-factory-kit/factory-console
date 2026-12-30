import { describe, expect, it } from "vitest";
import { join, resolve } from "node:path";
import type { Task } from "../../shared/model.ts";
import { loadDispatchTable } from "../line/table.ts";
import { slimClosed } from "../poll/slim.ts";
import type { IssueRef } from "../source/types.ts";
import { toTask } from "./read.ts";

// done-page Requirement 3.6、3.7：「不做」只看已關的任務。
const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const table = loadDispatchTable(join(ROOT));

const base: IssueRef = { number: 1, title: "任務", body: "", state: "closed", labels: [], created_at: "2026-01-01T00:00:00Z", closed_at: "2026-01-05T08:30:00Z" };

const build = (over: Partial<IssueRef>): Task =>
  toTask({ ...base, ...over }, [], [], [], { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) }, { get: () => [] });

describe("toTask 的 wont_do", () => {
  it("已關而且帶 fac-wont-do：有", () => {
    expect(build({ labels: ["fac-wont-do"] }).wont_do).toBe(true);
  });
  it("已關而且 state_reason 是 not_planned：有", () => {
    expect(build({ state_reason: "not_planned" }).wont_do).toBe(true);
  });
  it("已關而且是 duplicate：沒有", () => {
    expect(build({ state_reason: "duplicate" })).not.toHaveProperty("wont_do");
  });
  it("做完的（completed）：沒有", () => {
    expect(build({ state_reason: "completed" })).not.toHaveProperty("wont_do");
  });
  it("開著而且帶 fac-wont-do：沒有", () => {
    const { closed_at: _closed, ...open } = base;
    const t = toTask({ ...open, state: "open", labels: ["fac-wont-do"] }, [], [], [], { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) }, { get: () => [] });
    expect(t).not.toHaveProperty("wont_do");
  });
  it("瘦版任務保留這個欄位", () => {
    const [slim] = slimClosed([build({ labels: ["fac-wont-do"] })]);
    expect(slim?.slim).toBe(true);
    expect(slim?.wont_do).toBe(true);
  });
});
