import { describe, expect, it } from "vitest";
import { parseRoute } from "../../route.ts";
import { historyHref, historyOfSegments } from "../stepHref.ts";

describe("歷史頁網址", () => {
  it("#/task/12/history 解析成 history: true，站是 null", () => {
    expect(parseRoute("#/task/12/history")).toEqual({ page: "task", number: 12, raw: "12", station: null, history: true });
    expect(parseRoute("#/task/12/history/")).toEqual({ page: "task", number: 12, raw: "12", station: null, history: true });
  });
  it("#/task/12/history/3 認不得，沒有 history 欄位", () => {
    expect(parseRoute("#/task/12/history/3")).not.toHaveProperty("history");
  });
  it("舊網址的解析結果不變，沒有 history 欄位", () => {
    for (const p of ["", "/body", "/review", "/spec/design", "/trace", "/run", "/run/3"]) {
      expect(parseRoute(`#/task/12${p}`)).not.toHaveProperty("history");
    }
    expect(parseRoute("#/task/12/review")).toEqual({ page: "task", number: 12, raw: "12", station: "review" });
    expect(parseRoute("#/task/12/run/3")).toEqual({ page: "task", number: 12, raw: "12", station: null, run: 3 });
  });
  it("壞的任務編號照舊帶 null", () => {
    expect(parseRoute("#/task/abc/history")).toEqual({ page: "task", number: null, raw: "abc", station: null, history: true });
  });
  it("historyHref 與 historyOfSegments", () => {
    expect(historyHref(12)).toBe("#/task/12/history");
    expect(parseRoute(historyHref(12))).toMatchObject({ history: true });
    expect(historyOfSegments("history")).toBe(true);
    expect(historyOfSegments("history", "3")).toBe(false);
    expect(historyOfSegments("review")).toBe(false);
  });
});
