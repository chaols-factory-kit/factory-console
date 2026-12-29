import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkLine, LOAD_TIMING_PATH, monitorLogPath, OTHER_PATH, RETENTION_DAYS } from "./record.ts";

const good = { t: "2026-12-08T01:02:03.000Z", path: "/api/health", status: 200, kind: "" };

describe("checkLine", () => {
  it("合格的行判合格", () => {
    expect(checkLine(good)).toEqual(good);
    expect(checkLine({ ...good, status: 500, kind: "TypeError" })).not.toBeUndefined();
  });

  it("多出欄位、缺欄位都不合格", () => {
    expect(checkLine({ ...good, extra: 1 })).toBeUndefined();
    const { kind: _k, ...missing } = good;
    expect(checkLine(missing)).toBeUndefined();
  });

  it("型別不對不合格", () => {
    expect(checkLine({ ...good, path: 1 })).toBeUndefined();
    expect(checkLine({ ...good, kind: null })).toBeUndefined();
    expect(checkLine({ ...good, status: "200" })).toBeUndefined();
    expect(checkLine({ ...good, t: 5 })).toBeUndefined();
    expect(checkLine(null)).toBeUndefined();
    expect(checkLine([])).toBeUndefined();
    expect(checkLine("x")).toBeUndefined();
  });

  it("status 不在 100–599 或不是整數不合格", () => {
    for (const status of [99, 600, 200.5, Number.NaN]) {
      expect(checkLine({ ...good, status })).toBeUndefined();
    }
    expect(checkLine({ ...good, status: 100 })).not.toBeUndefined();
    expect(checkLine({ ...good, status: 599 })).not.toBeUndefined();
  });

  it("t 解析不出時間不合格", () => {
    expect(checkLine({ ...good, t: "昨天" })).toBeUndefined();
  });

  it("帶 ms 的五個欄位合格，0 也算", () => {
    expect(checkLine({ ...good, ms: 12 })).toEqual({ ...good, ms: 12 });
    expect(checkLine({ ...good, ms: 0 })).toEqual({ ...good, ms: 0 });
  });

  it("ms 是負數、小數、字串的不合格", () => {
    for (const ms of [-1, 1.5, "5", null, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
      expect(checkLine({ ...good, ms })).toBeUndefined();
    }
  });

  it("ms 之外再多欄位、少一個必要欄位換成 ms 都不合格", () => {
    expect(checkLine({ ...good, ms: 1, extra: 1 })).toBeUndefined();
    const { kind: _k, ...missing } = good;
    expect(checkLine({ ...missing, ms: 1 })).toBeUndefined();
  });
});

describe("checkLine：用時行", () => {
  const timing = { t: "2026-12-08T01:02:03.000Z", path: LOAD_TIMING_PATH, status: 200, kind: "", queue_ms: 120, assemble_ms: 30 };

  it("用時行不帶 ms；一般行不認用時行的欄位", () => {
    expect(checkLine({ ...timing, ms: 5 })).toBeUndefined();
    expect(checkLine(good)).toEqual(good);
    expect(checkLine({ ...good, queue_ms: 1 })).toBeUndefined();
    expect(checkLine({ ...good, queue_ms: 1, assemble_ms: 2 })).toBeUndefined();
  });

  it("合格的用時行通過，0 也算", () => {
    expect(checkLine(timing)).toEqual(timing);
    expect(checkLine({ ...timing, queue_ms: 0, assemble_ms: 0 })).not.toBeUndefined();
  });

  it("多欄位、缺欄位不合格", () => {
    expect(checkLine({ ...timing, extra: 1 })).toBeUndefined();
    const { assemble_ms: _a, ...missing } = timing;
    expect(checkLine(missing)).toBeUndefined();
  });

  it("負數、非整數、非數字不合格", () => {
    for (const v of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "5", null]) {
      expect(checkLine({ ...timing, queue_ms: v })).toBeUndefined();
      expect(checkLine({ ...timing, assemble_ms: v })).toBeUndefined();
    }
  });

  it("path 不是那個常數不合格", () => {
    expect(checkLine({ ...timing, path: "/api/load" })).toBeUndefined();
    expect(checkLine({ ...timing, path: "/api/load#用時 " })).toBeUndefined();
    expect(checkLine({ ...timing, path: "/api/other#用時" })).toBeUndefined();
  });

  it("t、status 的規則與一般行相同", () => {
    expect(checkLine({ ...timing, t: "昨天" })).toBeUndefined();
    expect(checkLine({ ...timing, status: 99 })).toBeUndefined();
  });
});

describe("常數", () => {
  it("日誌路徑", () => {
    expect(monitorLogPath("/x/y")).toBe(join("/x/y", ".factory", "monitor", "console.jsonl"));
  });
  it("保留天數與其他", () => {
    expect(RETENTION_DAYS).toBe(30);
    expect(OTHER_PATH).toBe("(其他)");
  });
});
