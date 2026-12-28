import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STATIONS } from "../../shared/model.ts";
import { createTypicalCache, type ReadLite } from "./typical-cache.ts";
import { typicalOf } from "./trace-stats.ts";
import { readTraceIndex, readTraceLite } from "./traces.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "typical-cache-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function trace(name: string, task: number, ms: number) {
  const start = 1_767_225_600_000n * 1_000_000n;
  const end = start + BigInt(ms) * 1_000_000n;
  const attr = (key: string, value: object) => ({ key, value });
  const doc = {
    resourceSpans: [
      {
        scopeSpans: [
          {
            spans: [
              {
                spanId: name,
                startTimeUnixNano: start.toString(),
                endTimeUnixNano: end.toString(),
                attributes: [
                  attr("fac.task", { intValue: String(task) }),
                  attr("fac.skill", { stringValue: "fac-implement" }),
                  attr("fac.result", { stringValue: "success" }),
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(doc));
}

function counting() {
  const state = { calls: 0, names: [] as string[] };
  const read: ReadLite = (d, name) => {
    state.calls += 1;
    state.names.push(name);
    return readTraceLite(d, name);
  };
  return { state, read };
}

function typicalViaIndex(d: string) {
  const idx = readTraceIndex(d);
  const out: Record<string, number> = {};
  for (const station of STATIONS) {
    const t = typicalOf(idx.rounds(station).map((r) => r.duration_ms));
    if (t !== null) out[station] = t;
  }
  return out;
}

describe("createTypicalCache", () => {
  it("簽名不變連打兩次，第二次讀檔 0 次", () => {
    trace("a", 1, 60_000);
    trace("b", 2, 120_000);
    trace("c", 3, 180_000);
    const { state, read } = counting();
    const cache = createTypicalCache(dir, read);
    expect(cache.get()).toEqual({ 實作: 120_000 });
    expect(state.calls).toBe(3);
    expect(cache.get()).toEqual({ 實作: 120_000 });
    expect(state.calls).toBe(3);
  });

  it("新增一個檔之後下一次結果反映它，只讀那一個檔", () => {
    trace("a", 1, 60_000);
    trace("b", 2, 120_000);
    trace("c", 3, 180_000);
    const { state, read } = counting();
    const cache = createTypicalCache(dir, read);
    expect(cache.get()).toEqual({ 實作: 120_000 });
    state.calls = 0;
    state.names = [];
    trace("d", 4, 600_000);
    expect(cache.get()).toEqual({ 實作: 150_000 });
    expect(state.calls).toBe(1);
    expect(state.names).toEqual(["d.json"]);
  });

  it("改既有檔的內容與大小之後下一次結果反映它，只重讀那一檔", () => {
    trace("a", 1, 60_000);
    trace("b", 2, 120_000);
    trace("c", 3, 180_000);
    const { state, read } = counting();
    const cache = createTypicalCache(dir, read);
    expect(cache.get()).toEqual({ 實作: 120_000 });
    state.calls = 0;
    state.names = [];
    trace("b", 2, 99_999_000);
    expect(cache.get()).toEqual({ 實作: 180_000 });
    expect(state.names).toEqual(["b.json"]);
  });

  it("只有 mtime 變也重讀那一檔", () => {
    trace("a", 1, 60_000);
    const { state, read } = counting();
    const cache = createTypicalCache(dir, read);
    cache.get();
    const t = new Date(Date.now() + 5000);
    utimesSync(join(dir, "a.json"), t, t);
    cache.get();
    expect(state.calls).toBe(2);
  });

  it("檔案不見了就從快取拿掉，結果不再含它", () => {
    trace("a", 1, 60_000);
    trace("b", 2, 120_000);
    trace("c", 3, 180_000);
    trace("d", 4, 600_000);
    const { state, read } = counting();
    const cache = createTypicalCache(dir, read);
    expect(cache.get()).toEqual({ 實作: 150_000 });
    rmSync(join(dir, "d.json"));
    state.calls = 0;
    expect(cache.get()).toEqual({ 實作: 120_000 });
    expect(state.calls).toBe(0);
  });

  it("目錄不存在回 {} 不丟錯，也不快取失敗", () => {
    const missing = join(dir, "nope");
    const { state, read } = counting();
    const cache = createTypicalCache(missing, read);
    expect(cache.get()).toEqual({});
    expect(cache.get()).toEqual({});
    expect(state.calls).toBe(0);
    mkdirSync(missing);
    writeFileSync(join(missing, "x.json"), "{}");
    cache.get();
    expect(state.calls).toBe(1);
  });

  it("非 .json 的檔不影響簽名", () => {
    trace("a", 1, 60_000);
    const { state, read } = counting();
    const cache = createTypicalCache(dir, read);
    cache.get();
    writeFileSync(join(dir, "note.txt"), "x");
    cache.get();
    expect(state.calls).toBe(1);
  });

  it("含重複 spanId、壞檔、缺值的資料：typical 與 readTraceIndex 逐站相同", () => {
    const attrs = (task: number, skill: string) => [
      { key: "fac.task", value: { intValue: String(task) } },
      { key: "fac.skill", value: { stringValue: skill } },
    ];
    const span = (spanId: string, ms: number | null, skill: string, parent?: string, task = 1) => ({
      spanId,
      ...(parent ? { parentSpanId: parent } : {}),
      startTimeUnixNano: "1767225600000000000",
      ...(ms === null ? {} : { endTimeUnixNano: (1_767_225_600_000n * 1_000_000n + BigInt(ms) * 1_000_000n).toString() }),
      attributes: attrs(task, skill),
    });
    const put = (name: string, spans: object[]) =>
      writeFileSync(join(dir, `${name}.json`), JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans }] }] }));
    put("a", [span("r1", 60_000, "fac-implement"), span("c1", 5, "fac-implement", "r1")]);
    // 跨檔：r1 重複、c1 當根（已被 a 的子 span 佔走）
    put("b", [span("r1", 999_000, "fac-implement"), span("c1", 70_000, "fac-implement"), span("r2", 120_000, "fac-implement")]);
    // 檔內重複
    put("c", [span("r3", 180_000, "fac-implement"), span("r3", 1, "fac-implement")]);
    put("d", [span("r4", null, "fac-implement"), span("r5", 300_000, "fac-review"), span("r6", 10, "no-such-skill")]);
    put("e", [span("r7", 240_000, "fac-implement", undefined, 2)]);
    put("f", [{ spanId: 5, attributes: "x" }, { noSpanId: true }]);
    writeFileSync(join(dir, "g.json"), "{not json");
    writeFileSync(join(dir, "h.json"), JSON.stringify({ resourceSpans: "x" }));
    const expected = typicalViaIndex(dir);
    expect(expected).not.toEqual({});
    expect(createTypicalCache(dir).get()).toEqual(expected);
  });

  it("stats() 多給各站平常的 token，get() 回的東西不變，兩支共用一次讀檔", () => {
    const put = (name: string, ms: number, tokens: number | null) => {
      trace(name, 1, ms);
      const path = join(dir, `${name}.json`);
      const doc = JSON.parse(readFileSync(path, "utf8")) as {
        resourceSpans: { scopeSpans: { spans: { attributes: object[] }[] }[] }[];
      };
      if (tokens !== null) {
        doc.resourceSpans[0]!.scopeSpans[0]!.spans[0]!.attributes.push({
          key: "llm.token_count.total",
          value: { intValue: String(tokens) },
        });
      }
      writeFileSync(path, JSON.stringify(doc));
    };
    put("a", 60_000, 100);
    put("b", 120_000, null);
    put("c", 180_000, 500);
    const { state, read } = counting();
    const cache = createTypicalCache(dir, read);
    expect(cache.stats()).toEqual({ duration_ms: { 實作: 120_000 }, tokens: { 實作: 300 } });
    expect(cache.get()).toEqual({ 實作: 120_000 });
    expect(state.calls).toBe(3);
  });

  it("stats()：目錄讀不到回兩份空的", () => {
    expect(createTypicalCache(join(dir, "nope")).stats()).toEqual({ duration_ms: {}, tokens: {} });
  });
});
