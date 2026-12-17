import { describe, expect, it } from "vitest";
import { timelineUrl } from "./timeline/api.ts";
import { whereUrl } from "./where/api.ts";

describe("前端網址：slow 放行", () => {
  it("seed-where=slow 放行，不在名單的值丟掉", () => {
    expect(whereUrl("?seed-where=slow", "7d")).toBe("/api/usage/where?range=7d&seed-where=slow");
    expect(whereUrl("?seed-where=slow,bogus", "7d")).toBe("/api/usage/where?range=7d&seed-where=slow");
    expect(whereUrl("?seed-where=bogus", "7d")).toBe("/api/usage/where?range=7d");
  });
  it("seed-timeline=slow 放行，不在名單的值丟掉", () => {
    expect(timelineUrl("?seed-timeline=slow", "7d")).toBe("/api/usage/timeline?range=7d&seed-timeline=slow");
    expect(timelineUrl("?seed-timeline=slow,bogus", "7d")).toBe("/api/usage/timeline?range=7d&seed-timeline=slow");
    expect(timelineUrl("?seed-timeline=bogus", "7d")).toBe("/api/usage/timeline?range=7d");
  });
});
