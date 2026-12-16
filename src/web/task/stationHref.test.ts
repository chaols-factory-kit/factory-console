import { describe, expect, it } from "vitest";
import { taskStationHref } from "./stationHref.ts";

describe("taskStationHref", () => {
  it("不帶站名", () => {
    expect(taskStationHref(12)).toBe("#/task/12");
  });
  it("帶站名", () => {
    expect(taskStationHref(12, "verify")).toBe("#/task/12/verify");
  });
});
