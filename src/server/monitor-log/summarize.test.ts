import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkLine, LOAD_TIMING_PATH, type RequestLogLine } from "./record.ts";
import { errorsReport, summarize, trafficReport } from "./summarize.ts";

const SINCE = Date.parse("2026-12-07T00:00:00.000Z");
const UNTIL = Date.parse("2026-12-08T00:00:00.000Z");
const win = { since: SINCE, until: UNTIL };

function row(t: string, path: string, status: number, kind = ""): RequestLogLine {
  return { t, path, status, kind };
}

function tmpFile(lines: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "msum-"));
  const file = join(dir, "console.jsonl");
  writeFileSync(file, lines.map((l) => `${l}\n`).join(""));
  return file;
}

const j = (l: unknown) => JSON.stringify(l);
const IN = "2026-12-07T12:00:00.000Z";

describe("summarize", () => {
  it("同一份假資料：合格的行 checkLine 也判合格", () => {
    const good = row(IN, "/api/health", 200);
    expect(checkLine(good)).toEqual(good);
    const s = summarize(tmpFile([j(good)]), win);
    expect(s.lines).toEqual([good]);
    expect(s.skipped).toBe(0);
  });

  it("用時行放進 timings，不進 lines，流量與錯誤統計不多算", () => {
    const timing = { t: IN, path: LOAD_TIMING_PATH, status: 200, kind: "", queue_ms: 80, assemble_ms: 20 };
    const file = tmpFile([j(row(IN, "/api/load", 200)), j(timing), j(row(IN, "/a", 500, "TypeError"))]);
    const s = summarize(file, win);
    expect(s.lines).toEqual([row(IN, "/api/load", 200), row(IN, "/a", 500, "TypeError")]);
    expect(s.timings).toEqual([timing]);
    expect(s.skipped).toBe(0);
    expect(trafficReport(s, win).by_route).toEqual({ "/api/load": 1, "/a": 1 });
    const e = errorsReport(s, win);
    expect(e.server_errors).toBe(1);
    expect(e.exceptions).toBe(1);
  });

  it("用時行也看窗：窗外的不進 timings", () => {
    const out = { t: "2026-01-01T00:00:00.000Z", path: LOAD_TIMING_PATH, status: 200, kind: "", queue_ms: 1, assemble_ms: 1 };
    expect(summarize(tmpFile([j(out)]), win).timings).toEqual([]);
  });

  it("日誌不存在時 timings 是空的", () => {
    expect(summarize(join(mkdtempSync(join(tmpdir(), "msum-")), "nope.jsonl"), win).timings).toEqual([]);
  });

  it("5xx 算進 server_errors；沒有例外時 exceptions 是 0", () => {
    const file = tmpFile([j(row(IN, "/a", 500)), j(row(IN, "/a", 501)), j(row(IN, "/a", 404)), j(row(IN, "/a", 200))]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.server_errors).toBe(2);
    expect(r.exceptions).toBe(0);
    expect(r.by_kind).toEqual({});
  });

  it("kind 非空算進 exceptions 與 by_kind", () => {
    const file = tmpFile([j(row(IN, "/a", 200, "TypeError")), j(row(IN, "/a", 200, "TypeError")), j(row(IN, "/a", 200, "RangeError"))]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.exceptions).toBe(3);
    expect(r.by_kind).toEqual({ TypeError: 2, RangeError: 1 });
    expect(r.server_errors).toBe(0);
  });

  it("5xx 且有例外時兩邊各加一", () => {
    const file = tmpFile([j(row(IN, "/a", 500, "TypeError"))]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.server_errors).toBe(1);
    expect(r.exceptions).toBe(1);
    expect(r.by_kind).toEqual({ TypeError: 1 });
  });

  it("讀取失敗依路徑與種類列進 read_failures；例外只算例外；舊的空白種類 502 只進 server_errors", () => {
    const file = tmpFile([
      j(row(IN, "/api/specs", 502, "GitHub 伺服器出錯")),
      j(row(IN, "/api/specs", 502, "GitHub 伺服器出錯")),
      j(row(IN, "/api/specs", 502, "其他")),
      j(row(IN, "/api/notifications", 502, "連不上或逾時")),
      j(row(IN, "/a", 500, "TypeError")),
      j(row(IN, "/old", 502)),
    ]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.read_failures).toEqual({
      "/api/specs": { "GitHub 伺服器出錯": 2, "其他": 1 },
      "/api/notifications": { "連不上或逾時": 1 },
    });
    expect(r.exceptions).toBe(1);
    expect(r.by_kind).toEqual({ TypeError: 1 });
    expect(r.server_errors).toBe(6);
    expect(r.by_route).toEqual({ "/api/specs": 3, "/api/notifications": 1, "/a": 1, "/old": 1 });
    expect(r.by_status).toEqual({ "502": 5, "500": 1 });
  });

  it("read_failures 只收 5xx；沒有任何讀取失敗時是空物件", () => {
    const none = errorsReport(summarize(tmpFile([j(row(IN, "/a", 502)), j(row(IN, "/a", 404, "其他"))]), win), win);
    expect(none.read_failures).toEqual({});
    expect(none.exceptions).toBe(0);
    const missing = errorsReport(summarize(join(mkdtempSync(join(tmpdir(), "msum-")), "nope.jsonl"), win), win);
    expect(missing.read_failures).toEqual({});
  });

  it("by_route 與 by_status 只含 5xx，總和等於 server_errors", () => {
    const file = tmpFile([
      j(row(IN, "/a", 500)),
      j(row(IN, "/a", 502)),
      j(row(IN, "/b", 500)),
      j(row(IN, "/a", 404)),
      j(row(IN, "/b", 200)),
    ]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.by_route).toEqual({ "/a": 2, "/b": 1 });
    expect(r.by_status).toEqual({ "500": 2, "502": 1 });
    const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
    expect(sum(r.by_route)).toBe(r.server_errors);
    expect(sum(r.by_status)).toBe(r.server_errors);
  });

  it("5xx 沒有 kind 照樣進兩格，by_kind 仍是空的", () => {
    const file = tmpFile([j(row(IN, "/a", 500)), j(row(IN, "/a", 500))]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.by_route).toEqual({ "/a": 2 });
    expect(r.by_status).toEqual({ "500": 2 });
    expect(r.by_kind).toEqual({});
  });

  it("有 kind 但狀態碼是 4xx 的行不進兩格", () => {
    const file = tmpFile([j(row(IN, "/a", 404, "TypeError"))]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.exceptions).toBe(1);
    expect(r.by_kind).toEqual({ TypeError: 1 });
    expect(r.by_route).toEqual({});
    expect(r.by_status).toEqual({});
  });

  it("沒有 5xx 或日誌不存在時兩格是空物件", () => {
    const none = errorsReport(summarize(tmpFile([j(row(IN, "/a", 200))]), win), win);
    expect(none.by_route).toEqual({});
    expect(none.by_status).toEqual({});
    const missing = errorsReport(summarize(join(mkdtempSync(join(tmpdir(), "msum-")), "nope.jsonl"), win), win);
    expect(missing.log).toBe("missing");
    expect(missing.by_route).toEqual({});
    expect(missing.by_status).toEqual({});
  });

  it("t 等於 since 在窗內，等於 until 不在", () => {
    const file = tmpFile([
      j(row("2026-12-07T00:00:00.000Z", "/a", 500)),
      j(row("2026-12-08T00:00:00.000Z", "/a", 500)),
      j(row("2026-12-06T23:59:59.999Z", "/a", 500)),
    ]);
    expect(errorsReport(summarize(file, win), win).server_errors).toBe(1);
    expect(trafficReport(summarize(file, win), win).by_route).toEqual({ "/a": 1 });
  });

  it("不合格的行（含多出欄位）不論在不在窗內都計入 skipped_lines", () => {
    const file = tmpFile([
      "not json",
      j({ ...row(IN, "/a", 200), extra: 1 }),
      j({ ...row("2026-01-01T00:00:00.000Z", "/a", 200), extra: 1 }),
      j({ t: IN, path: "/a", status: 99, kind: "" }),
      j({ t: "bad", path: "/a", status: 200, kind: "" }),
      j({ t: IN, path: "/a", status: "200", kind: "" }),
      j(row(IN, "/a", 200)),
    ]);
    const s = summarize(file, win);
    expect(s.skipped).toBe(6);
    expect(errorsReport(s, win).skipped_lines).toBe(6);
    expect(trafficReport(s, win).skipped_lines).toBe(6);
    expect(trafficReport(s, win).by_route).toEqual({ "/a": 1 });
  });

  it("日誌不存在：全部零次，log 是 missing", () => {
    const file = join(mkdtempSync(join(tmpdir(), "msum-")), "nope.jsonl");
    const s = summarize(file, win);
    expect(s.log).toBe("missing");
    const e = errorsReport(s, win);
    expect(e).toMatchObject({ source: "errors", log: "missing", server_errors: 0, exceptions: 0, by_kind: {}, skipped_lines: 0 });
    expect(trafficReport(s, win)).toMatchObject({ source: "traffic", log: "missing", by_route: {}, skipped_lines: 0 });
  });

  it("空檔：log 是 present，全部零次", () => {
    const file = tmpFile([]);
    const s = summarize(file, win);
    expect(s.log).toBe("present");
    expect(errorsReport(s, win)).toMatchObject({ log: "present", server_errors: 0, exceptions: 0, by_kind: {} });
  });

  it("窗內沒有任何一行時 by_kind 與 by_route 是空物件", () => {
    const file = tmpFile([j(row("2026-01-01T00:00:00.000Z", "/a", 500, "TypeError"))]);
    const s = summarize(file, win);
    expect(errorsReport(s, win).by_kind).toEqual({});
    expect(trafficReport(s, win).by_route).toEqual({});
  });

  it("traffic 每一種狀態碼都數", () => {
    const file = tmpFile([j(row(IN, "/a", 200)), j(row(IN, "/a", 500)), j(row(IN, "/b", 403)), j(row(IN, "(其他)", 404))]);
    expect(trafficReport(summarize(file, win), win).by_route).toEqual({ "/a": 2, "/b": 1, "(其他)": 1 });
  });

  it("since 與 until 輸出 ISO 8601", () => {
    const r = errorsReport(summarize(tmpFile([]), win), win);
    expect(r.since).toBe("2026-12-07T00:00:00.000Z");
    expect(r.until).toBe("2026-12-08T00:00:00.000Z");
  });

  it("by_time：同一個 5 分鐘內的 5xx 歸一組，by_route 分路徑", () => {
    const file = tmpFile([
      j(row("2026-12-07T12:00:10.000Z", "/a", 500)),
      j(row("2026-12-07T12:04:59.000Z", "/a", 502)),
      j(row("2026-12-07T12:02:00.000Z", "/b", 503)),
    ]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.by_time).toEqual([{ start: "2026-12-07T12:00:00.000Z", count: 3, by_route: { "/a": 2, "/b": 1 } }]);
  });

  it("by_time：跨兩組時依 start 由早到晚，各組 count 加起來等於 server_errors", () => {
    const file = tmpFile([
      j(row("2026-12-07T12:07:00.000Z", "/a", 500)),
      j(row("2026-12-07T12:01:00.000Z", "/b", 500)),
      j(row("2026-12-07T12:09:00.000Z", "/a", 500)),
    ]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.by_time.map((g) => g.start)).toEqual(["2026-12-07T12:00:00.000Z", "2026-12-07T12:05:00.000Z"]);
    expect(r.by_time.map((g) => g.count)).toEqual([1, 2]);
    expect(r.by_time[1].by_route).toEqual({ "/a": 2 });
    expect(r.by_time.reduce((n, g) => n + g.count, 0)).toBe(r.server_errors);
  });

  it("by_time：剛好在 5 分鐘整點的行屬於新的一組", () => {
    const file = tmpFile([j(row("2026-12-07T12:04:59.999Z", "/a", 500)), j(row("2026-12-07T12:05:00.000Z", "/a", 500))]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.by_time.map((g) => [g.start, g.count])).toEqual([
      ["2026-12-07T12:00:00.000Z", 1],
      ["2026-12-07T12:05:00.000Z", 1],
    ]);
  });

  it("by_time：兩組之間沒有 5xx 就不列那幾組", () => {
    const file = tmpFile([j(row("2026-12-07T12:00:00.000Z", "/a", 500)), j(row("2026-12-07T13:00:00.000Z", "/a", 500))]);
    expect(errorsReport(summarize(file, win), win).by_time).toHaveLength(2);
  });

  it("by_time：4xx、2xx 與只有 kind 的行不進 by_time 與時間兩格", () => {
    const file = tmpFile([
      j(row("2026-12-07T10:00:00.000Z", "/a", 200)),
      j(row("2026-12-07T10:01:00.000Z", "/a", 404)),
      j(row("2026-12-07T10:02:00.000Z", "/a", 400, "boom")),
      j(row("2026-12-07T12:00:00.000Z", "/a", 500)),
    ]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.by_time).toEqual([{ start: "2026-12-07T12:00:00.000Z", count: 1, by_route: { "/a": 1 } }]);
    expect(r.first_5xx_at).toBe("2026-12-07T12:00:00.000Z");
    expect(r.exceptions).toBe(1);
  });

  it("first_5xx_at 與 last_5xx_at 是 5xx 行的最早與最晚時間", () => {
    const file = tmpFile([
      j(row("2026-12-07T12:30:00.000Z", "/a", 500)),
      j(row("2026-12-07T09:15:30.000Z", "/a", 502)),
      j(row("2026-12-07T18:45:00.000Z", "/b", 500)),
    ]);
    const r = errorsReport(summarize(file, win), win);
    expect(r.first_5xx_at).toBe("2026-12-07T09:15:30.000Z");
    expect(r.last_5xx_at).toBe("2026-12-07T18:45:00.000Z");
  });

  it("沒有 5xx 或日誌不存在時 by_time 是空陣列，兩個時間是 null", () => {
    const none = errorsReport(summarize(tmpFile([j(row(IN, "/a", 200))]), win), win);
    expect(none).toMatchObject({ by_time: [], first_5xx_at: null, last_5xx_at: null });
    const missing = errorsReport(summarize(join(mkdtempSync(join(tmpdir(), "msum-")), "nope.jsonl"), win), win);
    expect(missing).toMatchObject({ log: "missing", by_time: [], first_5xx_at: null, last_5xx_at: null });
  });

  const msRow = (path: string, ms: number, t = IN, status = 200): RequestLogLine => ({ t, path, status, kind: "", ms });
  const timingRow = (queue_ms: number, assemble_ms: number, t = IN) => ({
    t,
    path: LOAD_TIMING_PATH,
    status: 200,
    kind: "",
    queue_ms,
    assemble_ms,
  });
  const traffic = (lines: unknown[]) => trafficReport(summarize(tmpFile(lines.map(j)), win), win);

  it("latency_by_route：每條路徑的中位數、最慢、次數，每一種狀態碼都算", () => {
    const r = traffic([
      msRow("/a", 30),
      msRow("/a", 900, IN, 500),
      msRow("/a", 10, IN, 404),
      msRow("/api/load", 7),
    ]);
    expect(r.latency_by_route).toEqual({
      "/a": { median_ms: 30, max_ms: 900, count: 3 },
      "/api/load": { median_ms: 7, max_ms: 7, count: 1 },
    });
  });

  it("中位數：偶數筆取中間兩筆的平均，四捨五入成整數", () => {
    const r = traffic([msRow("/a", 100), msRow("/a", 1), msRow("/a", 2), msRow("/a", 5)]);
    // 中間兩筆是 2 與 5，平均 3.5。
    expect(r.latency_by_route["/a"]).toEqual({ median_ms: 4, max_ms: 100, count: 4 });
  });

  it("中位數照數值排序，不照字串排序", () => {
    const r = traffic([msRow("/a", 100), msRow("/a", 9), msRow("/a", 20)]);
    expect(r.latency_by_route["/a"]).toEqual({ median_ms: 20, max_ms: 100, count: 3 });
  });

  it("舊行只算次數：不進 latency_by_route，也不算略過", () => {
    const r = traffic([row(IN, "/old", 200), row(IN, "/a", 200), msRow("/a", 12)]);
    expect(r.by_route).toEqual({ "/old": 1, "/a": 2 });
    expect(r.latency_by_route).toEqual({ "/a": { median_ms: 12, max_ms: 12, count: 1 } });
    expect(r.skipped_lines).toBe(0);
  });

  it("latency_by_route 與 load_timing 跟 by_route 用同一個時間窗", () => {
    const before = "2026-12-06T23:59:59.999Z";
    const end = "2026-12-08T00:00:00.000Z";
    const r = traffic([
      msRow("/a", 999, before),
      msRow("/a", 888, end),
      msRow("/out", 5, before),
      msRow("/a", 3, "2026-12-07T00:00:00.000Z"),
      timingRow(500, 500, before),
      timingRow(400, 400, end),
      timingRow(1, 2),
    ]);
    expect(r.latency_by_route).toEqual({ "/a": { median_ms: 3, max_ms: 3, count: 1 } });
    expect(r.load_timing).toEqual({ median_ms: 3, max_ms: 3, count: 1 });
  });

  it("load_timing：每一次是排隊加組裝，不進 by_route 與 latency_by_route", () => {
    const r = traffic([timingRow(80, 20), timingRow(0, 40), timingRow(300, 5), msRow("/api/load", 7)]);
    expect(r.load_timing).toEqual({ median_ms: 100, max_ms: 305, count: 3 });
    expect(r.by_route).toEqual({ "/api/load": 1 });
    expect(r.latency_by_route).toEqual({ "/api/load": { median_ms: 7, max_ms: 7, count: 1 } });
  });

  it("只有改動之前寫的行與用時行：load_timing 照樣有數字，latency_by_route 是空的", () => {
    const r = traffic([row(IN, "/api/load", 200), timingRow(80, 20)]);
    expect(r.load_timing).toEqual({ median_ms: 100, max_ms: 100, count: 1 });
    expect(r.latency_by_route).toEqual({});
    expect(r.skipped_lines).toBe(0);
  });

  it("窗內沒有用時行時 load_timing 是 null", () => {
    expect(traffic([msRow("/a", 1)]).load_timing).toBeNull();
  });

  it("日誌不存在：latency_by_route 是空物件，load_timing 是 null", () => {
    const file = join(mkdtempSync(join(tmpdir(), "msum-")), "nope.jsonl");
    const r = trafficReport(summarize(file, win), win);
    expect(r.latency_by_route).toEqual({});
    expect(r.load_timing).toBeNull();
  });

  it("讀到不是檔案的路徑會丟出（讓命令決定怎麼回）", () => {
    const dir = mkdtempSync(join(tmpdir(), "msum-"));
    mkdirSync(join(dir, "d"));
    expect(() => summarize(join(dir, "d"), win)).toThrow();
  });
});
