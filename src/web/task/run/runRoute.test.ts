import { describe, expect, it } from "vitest";
import { parseRoute } from "../../route.ts";
import { runHref, runOfSegments } from "../stepHref.ts";

describe("run 網址", () => {
  it("run 是最新一輪", () => {
    expect(parseRoute("#/task/12/run")).toEqual({ page: "task", number: 12, raw: "12", station: null, run: "latest" });
    expect(parseRoute("#/task/12/run/")).toEqual({ page: "task", number: 12, raw: "12", station: null, run: "latest" });
  });
  it("run/3 是第 3 輪", () => {
    expect(parseRoute("#/task/12/run/3")).toEqual({ page: "task", number: 12, raw: "12", station: null, run: 3 });
  });
  it("run/0、run/abc、run/-1、run/1.5 當成認不得，沒有 run 欄位", () => {
    for (const k of ["0", "abc", "-1", "1.5", "03"]) {
      const r = parseRoute(`#/task/12/run/${k}`);
      expect(r).toEqual({ page: "task", number: 12, raw: "12", station: "unknown" });
      expect(r).not.toHaveProperty("run");
    }
  });
  it("舊網址的解析結果不變，而且沒有 run 欄位", () => {
    for (const p of ["", "/body", "/review", "/spec/design", "/trace"]) {
      expect(parseRoute(`#/task/12${p}`)).not.toHaveProperty("run");
    }
    expect(parseRoute("#/task/12/review")).toEqual({ page: "task", number: 12, raw: "12", station: "review" });
    expect(parseRoute("#/task/12/trace")).toEqual({ page: "task", number: 12, raw: "12", station: "unknown" });
  });
  it("壞的任務編號照舊帶 null", () => {
    expect(parseRoute("#/task/abc/run/2")).toEqual({ page: "task", number: null, raw: "abc", station: null, run: 2 });
  });
  it("runHref", () => {
    expect(runHref(12)).toBe("#/task/12/run");
    expect(runHref(12, 3)).toBe("#/task/12/run/3");
    expect(parseRoute(runHref(12, 3))).toMatchObject({ run: 3 });
  });
  it("runOfSegments：不是 run 段回 null", () => {
    expect(runOfSegments("review")).toBeNull();
    expect(runOfSegments("run")).toBe("latest");
    expect(runOfSegments("run", "7")).toBe(7);
    expect(runOfSegments("run", "x")).toBe("unknown");
  });
});
