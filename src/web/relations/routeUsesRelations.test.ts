import { describe, expect, it } from "vitest";
import type { Route } from "../route.ts";
import { computeRelationsNotice, routeUsesRelations } from "./routeUsesRelations.ts";
import type { RelationsState } from "./useRelations.ts";

const task: Route = { page: "task", number: 1, raw: "1", station: null };
const USES: Route[] = [
  { page: "home" },
  task,
  { page: "done" },
  { page: "m-home" },
  { page: "m-line" },
  { page: "m-task", number: 1, raw: "1" },
  { page: "m-answer", number: 1, raw: "1" },
  { page: "m-done" },
  { page: "m-spec", name: "x" },
];
const NOT: Route[] = [
  { page: "usage" },
  { page: "update-log" },
  { page: "learn", lesson: null },
  { page: "m-more" },
  { page: "m-specs" },
  { page: "m-new-task" },
  { page: "m-dispatch" },
];

const loaded = (extra: object = {}): RelationsState => ({ phase: "loaded", status: "ok", relations: {}, ...extra });

describe("routeUsesRelations", () => {
  it("六頁（桌機與手機）回 true", () => {
    for (const r of USES) expect(routeUsesRelations(r), r.page).toBe(true);
  });
  it("其他頁回 false", () => {
    for (const r of NOT) expect(routeUsesRelations(r), r.page).toBe(false);
  });
});

describe("computeRelationsNotice", () => {
  it("讀取中是 loading，讀不到是 failed，讀好是 null", () => {
    expect(computeRelationsNotice(task, { phase: "loading" }, false)).toBe("loading");
    expect(computeRelationsNotice(task, { phase: "failed", reason: "x" }, false)).toBe("failed");
    expect(computeRelationsNotice(task, loaded({ refreshFailed: true }), false)).toBe("failed");
    expect(computeRelationsNotice(task, loaded(), true)).toBe("failed");
    expect(computeRelationsNotice(task, loaded(), false)).toBeNull();
  });
  it("不用關係的頁是 null", () => {
    expect(computeRelationsNotice({ page: "usage" }, { phase: "failed", reason: "x" }, true)).toBeNull();
  });
  it("no-credential 是 null", () => {
    expect(computeRelationsNotice(task, { phase: "loaded", status: "no-credential", relations: {} }, true)).toBeNull();
  });
});
