import { describe, expect, it } from "vitest";
import { parseRoute, routeForViewport } from "../../route.ts";

const KEY = "20261204-090000-fac-verify";

describe("帶位置的網址", () => {
  it("電腦版三種位置都解得開", () => {
    const want = (pos: unknown) => ({ page: "task", number: 12, raw: "12", station: null, at: { key: KEY, pos } });
    expect(parseRoute(`#/task/12/at/${KEY}/a52`)).toEqual(want({ kind: "action", index: 52 }));
    expect(parseRoute(`#/task/12/at/${KEY}/s-2245158e`)).toEqual(want({ kind: "said", id: "2245158e" }));
    expect(parseRoute(`#/task/12/at/${KEY}/total`)).toEqual(want({ kind: "total" }));
    expect(parseRoute(`#/task/12/at/${KEY}/total/`)).toEqual(want({ kind: "total" }));
    expect(parseRoute(`#/task/12/at/${KEY}/total?focus=x`)).toEqual(want({ kind: "total" }));
  });

  it("手機版解得開", () => {
    expect(parseRoute(`#/m/task/12/at/${KEY}/a3`)).toEqual({ page: "m-task", number: 12, raw: "12", at: { key: KEY, pos: { kind: "action", index: 3 } } });
    expect(parseRoute(`#/m/task/12/at/${KEY}/total/`)).toEqual({ page: "m-task", number: 12, raw: "12", at: { key: KEY, pos: { kind: "total" } } });
  });

  const BAD = ["at", "at/", `at/${KEY}`, `at/${KEY}/a0`, `at/${KEY}/s-xyz`, `at/${KEY}/nope`, "at/badkey/total", `at/${KEY}/total/extra`];

  it("認不得的 at 段：電腦版是認不得的站（照現在換成任務頁）", () => {
    for (const seg of BAD) {
      expect(parseRoute(`#/task/12/${seg}`), seg).toEqual({ page: "task", number: 12, raw: "12", station: "unknown" });
    }
  });

  it("認不得的 at 段：手機版回首頁", () => {
    for (const seg of BAD) expect(parseRoute(`#/m/task/12/${seg}`), seg).toEqual({ page: "m-home" });
  });

  it("沒有 at 段的網址解析結果不變，沒有 at 欄位", () => {
    for (const h of ["#/task/12", "#/task/12/verify", "#/task/12/spec/design", "#/task/12/run/3", "#/task/12/history", "#/m/task/12", "#/m/task/12/history"]) {
      expect(parseRoute(h), h).not.toHaveProperty("at");
    }
    expect(parseRoute("#/task/12/verify")).toEqual({ page: "task", number: 12, raw: "12", station: "verify" });
    expect(parseRoute("#/m/task/12")).toEqual({ page: "m-task", number: 12, raw: "12" });
  });
});

describe("帶位置的網址照螢幕寬度換版", () => {
  const at = { key: KEY, pos: { kind: "action" as const, index: 52 } };

  it("電腦版網址在手機停在同一個位置", () => {
    expect(routeForViewport(parseRoute(`#/task/12/at/${KEY}/a52`), true)).toEqual({ page: "m-task", number: 12, raw: "12", at });
  });

  it("手機版網址在電腦停在同一個位置", () => {
    expect(routeForViewport(parseRoute(`#/m/task/12/at/${KEY}/a52`), false)).toEqual({ page: "task", number: 12, raw: "12", station: null, at });
  });

  it("寬度相符、或不帶位置的路由原封不動", () => {
    for (const [hash, mobile] of [
      [`#/task/12/at/${KEY}/a52`, false],
      [`#/m/task/12/at/${KEY}/a52`, true],
      ["#/task/12", true],
      ["#/m/task/12", false],
    ] as const) {
      const route = parseRoute(hash);
      expect(routeForViewport(route, mobile), hash).toBe(route);
    }
  });
});
