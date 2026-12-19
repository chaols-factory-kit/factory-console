import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STATIONS } from "../../shared/model.ts";
import {
  MAX_FILE_BYTES,
  createTraceIndexCache,
  readTraceFile,
  readTraceIndex,
  type ReadTraceFile,
  type StationTraceIndex,
} from "./traces.ts";

type Attrs = Record<string, string | number | boolean | undefined>;

function attr(key: string, v: string | number | boolean) {
  if (typeof v === "boolean") return { key, value: { boolValue: v } };
  if (typeof v === "number") {
    return Number.isInteger(v) ? { key, value: { intValue: String(v) } } : { key, value: { doubleValue: v } };
  }
  return { key, value: { stringValue: v } };
}

function attrs(a: Attrs) {
  return Object.entries(a)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => attr(k, v as string | number | boolean));
}

interface SpanOpts {
  spanId: string;
  parentSpanId?: string;
  name?: string;
  start?: string | number;
  end?: string | number;
  attrs?: Attrs;
  status?: number;
}

function span(o: SpanOpts) {
  const s: Record<string, unknown> = { traceId: "t", spanId: o.spanId, attributes: attrs(o.attrs ?? {}) };
  if (o.parentSpanId !== undefined) s.parentSpanId = o.parentSpanId;
  if (o.name !== undefined) s.name = o.name;
  if (o.start !== undefined) s.startTimeUnixNano = o.start;
  if (o.end !== undefined) s.endTimeUnixNano = o.end;
  if (o.status !== undefined) s.status = { code: o.status };
  return s;
}

function doc(spans: unknown[]) {
  return { resourceSpans: [{ resource: { attributes: [] }, scopeSpans: [{ scope: { name: "fac.trace", version: "1" }, spans }] }] };
}

// 2026-01-01T00:00:00.000Z
const T0 = "1767225600000000000";

// start 傳 null 表示不帶 startTimeUnixNano。
function root(id: string, a: Attrs = {}, start: string | number | null = T0, end?: string | number) {
  return span({
    spanId: id,
    name: "fac-implement",
    start: start === null ? undefined : start,
    end,
    attrs: { "fac.task": 7, "fac.skill": "fac-implement", "fac.result": "success", "fac.exit_code": 0, ...a },
  });
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "traces-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function put(name: string, content: unknown) {
  writeFileSync(join(dir, name), typeof content === "string" ? content : JSON.stringify(content));
}

describe("readTraceIndex 歸站", () => {
  it("合法檔案：一輪帶出所有欄位", () => {
    put(
      "a.json",
      doc([
        root("r1", {
          "fac.num_turns": 12,
          "llm.model_name": "claude-x",
          "llm.token_count.total": 1500,
          "llm.cost.total": 0.25,
          "fac.blocked": 2,
        }),
        span({ spanId: "c1", parentSpanId: "r1", name: "Bash", start: T0, attrs: { "tool.name": "Bash", "input.value": "ls" } }),
      ]),
    );
    const rounds = readTraceIndex(dir).get(7, "實作");
    expect(rounds).toHaveLength(1);
    const r = rounds[0]!;
    expect(r.id).toBe("r1");
    expect(r.started_at).toBe("2026-01-01T00:00:00.000Z");
    expect(r.result).toBe("success");
    expect(r.turns).toBe(12);
    expect(r.model).toBe("claude-x");
    expect(r.tokens).toBe(1500);
    expect(r.cost).toBe(0.25);
    expect(r.blocked).toBe(2);
    expect(r.tools).toEqual([
      { name: "Bash", input: "ls", input_truncated: false, started_at: "2026-01-01T00:00:00.000Z", denied: false, failed: false },
    ]);
  });

  it("壞 JSON 略過，其他檔案照讀", () => {
    put("a.json", "{ not json");
    put("b.json", doc([root("r1")]));
    expect(readTraceIndex(dir).get(7, "實作")).toHaveLength(1);
  });

  it("缺 resourceSpans 略過", () => {
    put("a.json", { foo: 1 });
    put("b.json", { resourceSpans: "x" });
    put("c.json", "null");
    expect(readTraceIndex(dir).get(7, "實作")).toEqual([]);
  });

  it("fac.task 不是數字就丟那個根 span，同檔其他照讀", () => {
    put(
      "a.json",
      doc([
        root("bad", { "fac.task": "abc" }),
        root("bad2", { "fac.task": "7x" }),
        root("ok"),
      ]),
    );
    const rounds = readTraceIndex(dir).get(7, "實作");
    expect(rounds.map((r) => r.id)).toEqual(["ok"]);
  });

  it("舊紀錄 skill 是 fac-intake 的輪次歸分辨", () => {
    put("a.json", doc([root("old", { "fac.skill": "fac-intake" }), root("new", { "fac.skill": "fac-triage" })]));
    const idx = readTraceIndex(dir);
    expect(idx.get(7, "分辨").map((r) => r.id).sort()).toEqual(["new", "old"]);
  });

  it("不屬於七站的 skill 被丟，含 fac-improve-*", () => {
    put(
      "a.json",
      doc([
        root("x1", { "fac.skill": "fac-improve-triage" }),
        root("x2", { "fac.skill": "whatever" }),
        root("x3", { "fac.skill": undefined }),
        root("ok", { "fac.skill": "fac-review" }),
      ]),
    );
    const idx = readTraceIndex(dir);
    expect(idx.get(7, "審查").map((r) => r.id)).toEqual(["ok"]);
    expect(idx.get(7, "實作")).toEqual([]);
  });

  it("屬於別筆任務的 span 只出現在那一筆下面", () => {
    put("a.json", doc([root("r7"), root("r8", { "fac.task": 8 })]));
    const idx = readTraceIndex(dir);
    expect(idx.get(7, "實作").map((r) => r.id)).toEqual(["r7"]);
    expect(idx.get(8, "實作").map((r) => r.id)).toEqual(["r8"]);
  });

  it("子 span 只掛在 parentSpanId 對得上的根 span", () => {
    put(
      "a.json",
      doc([
        root("r1"),
        root("r2", { "fac.task": 8 }),
        span({ spanId: "c1", parentSpanId: "r1", name: "Read", start: T0 }),
        span({ spanId: "c2", parentSpanId: "r2", name: "Edit", start: T0 }),
        span({ spanId: "c3", parentSpanId: "nobody", name: "Grep", start: T0 }),
      ]),
    );
    const idx = readTraceIndex(dir);
    expect(idx.get(7, "實作")[0]!.tools.map((t) => t.name)).toEqual(["Read"]);
    expect(idx.get(8, "實作")[0]!.tools.map((t) => t.name)).toEqual(["Edit"]);
  });

  it("一個任務沒有任何輪時回空陣列，不是 undefined", () => {
    put("a.json", doc([root("r1")]));
    const idx = readTraceIndex(dir);
    expect(idx.get(999, "實作")).toEqual([]);
    expect(idx.get(7, "驗證")).toEqual([]);
    expect(idx.get(7, "亂")).toEqual([]);
  });
});

describe("readTraceIndex rounds", () => {
  it("回該站所有任務的所有輪", () => {
    put("a.json", doc([root("r1"), root("r2")]));
    put("b.json", doc([root("r3", { "fac.task": 8 }), root("r4", { "fac.task": 8, "fac.skill": "fac-review" })]));
    const ids = readTraceIndex(dir).rounds("實作").map((r) => r.id).sort();
    expect(ids).toEqual(["r1", "r2", "r3"]);
  });
  it("沒有輪的站回空陣列", () => {
    put("a.json", doc([root("r1")]));
    expect(readTraceIndex(dir).rounds("監控")).toEqual([]);
  });
  it("目錄讀不到回空陣列", () => {
    expect(readTraceIndex(join(dir, "nope")).rounds("實作")).toEqual([]);
  });
});

describe("readTraceIndex 缺欄位", () => {
  it("缺的欄位是 null，不是 0", () => {
    put("a.json", doc([span({ spanId: "r1", start: T0, attrs: { "fac.task": 7, "fac.skill": "fac-implement" } })]));
    const r = readTraceIndex(dir).get(7, "實作")[0]!;
    expect(r.turns).toBeNull();
    expect(r.model).toBeNull();
    expect(r.tokens).toBeNull();
    expect(r.cost).toBeNull();
    expect(r.blocked).toBeNull();
    expect(r.result).toBe("other");
  });

  it("開始時間缺或不是數字就丟那一輪", () => {
    put(
      "a.json",
      doc([root("none", {}, null), root("nan", {}, "abc"), root("neg", {}, "-5"), root("ok")]),
    );
    expect(readTraceIndex(dir).get(7, "實作").map((r) => r.id)).toEqual(["ok"]);
  });

  it("時間：結束減開始，換成毫秒向下取整", () => {
    put("a.json", doc([root("r1", {}, T0, "1767225690500999999")]));
    expect(readTraceIndex(dir).get(7, "實作")[0]!.duration_ms).toBe(90500);
  });

  it("時間：缺結束是 null，不是 0，也不丟那一輪", () => {
    put("a.json", doc([root("r1")]));
    const rs = readTraceIndex(dir).get(7, "實作");
    expect(rs).toHaveLength(1);
    expect(rs[0]!.duration_ms).toBeNull();
  });

  it("時間：結束不是數字是 null", () => {
    put("a.json", doc([root("r1", {}, T0, "abc"), root("r2", {}, T0, "-5")]));
    expect(readTraceIndex(dir).get(7, "實作").map((r) => r.duration_ms)).toEqual([null, null]);
  });

  it("時間：結束早於開始是 null", () => {
    put("a.json", doc([root("r1", {}, T0, "1767225599000000000")]));
    expect(readTraceIndex(dir).get(7, "實作")[0]!.duration_ms).toBeNull();
  });

  it("時間：結束等於開始是 0，不是 null", () => {
    put("a.json", doc([root("r1", {}, T0, T0)]));
    expect(readTraceIndex(dir).get(7, "實作")[0]!.duration_ms).toBe(0);
  });

  it("時間：數字形式的奈秒也算", () => {
    put("a.json", doc([root("r1", {}, 1767225600000000000, 1767225660000000000)]));
    expect(readTraceIndex(dir).get(7, "實作")[0]!.duration_ms).toBe(60000);
  });

  it("時間：19 位數奈秒不失精度", () => {
    // 差 1,000,001 奈秒。經浮點的話兩個數會被捨成同一個值，得到 0。
    put("a.json", doc([root("r1", {}, "1767225600000000001", "1767225600001000002")]));
    expect(readTraceIndex(dir).get(7, "實作")[0]!.duration_ms).toBe(1);
  });

  it("結果：成功、失敗、其他", () => {
    put(
      "a.json",
      doc([
        root("s", { "fac.result": "success", "fac.exit_code": 0 }),
        root("s-noexit", { "fac.result": "success", "fac.exit_code": undefined }),
        root("e", { "fac.result": "error", "fac.exit_code": 0 }),
        root("s-exit1", { "fac.result": "success", "fac.exit_code": 1 }),
        root("nr", { "fac.result": "no-result" }),
        root("missing", { "fac.result": undefined }),
        root("odd", { "fac.result": "banana" }),
      ]),
    );
    const by = Object.fromEntries(readTraceIndex(dir).get(7, "實作").map((r) => [r.id, r.result]));
    expect(by).toEqual({
      s: "success",
      "s-noexit": "success",
      e: "failure",
      "s-exit1": "failure",
      nr: "other",
      missing: "other",
      odd: "other",
    });
  });
});

describe("readTraceIndex 工具呼叫", () => {
  function tools(...spans: unknown[]) {
    put("a.json", doc([root("r1"), ...spans]));
    return readTraceIndex(dir).get(7, "實作")[0]!.tools;
  }

  it("名稱缺就用 span 的 name，兩個都沒有就丟", () => {
    const t = tools(
      span({ spanId: "c1", parentSpanId: "r1", name: "FromSpan", start: T0 }),
      span({ spanId: "c2", parentSpanId: "r1", start: T0 }),
      span({ spanId: "c3", parentSpanId: "r1", name: "Ignored", start: T0, attrs: { "tool.name": "FromAttr" } }),
    );
    expect(t.map((x) => x.name)).toEqual(["FromSpan", "FromAttr"]);
  });

  it("缺輸入是空字串，缺開始時間是 null，denied 與 failed 判斷", () => {
    const t = tools(
      span({ spanId: "c1", parentSpanId: "r1", name: "A" }),
      span({ spanId: "c2", parentSpanId: "r1", name: "B", start: T0, attrs: { "fac.tool.denied": true }, status: 2 }),
    );
    expect(t[0]).toEqual({ name: "A", input: "", input_truncated: false, started_at: null, denied: false, failed: false });
    expect(t[1]!.denied).toBe(true);
    expect(t[1]!.failed).toBe(true);
  });

  it("只收 TOOL 的子 span。LLM 不收，沒有 span.kind 的舊 span 當工具", () => {
    const t = tools(
      span({ spanId: "c1", parentSpanId: "r1", name: "llm", start: T0, attrs: { "openinference.span.kind": "LLM" } }),
      span({ spanId: "c2", parentSpanId: "r1", name: "Bash", start: T0, attrs: { "openinference.span.kind": "TOOL", "tool.name": "Bash" } }),
      span({ spanId: "c3", parentSpanId: "r1", name: "Old", start: T0 }),
    );
    expect(t.map((x) => x.name)).toEqual(["Bash", "Old"]);
  });

  it("輸入剛好 300 個字元不截斷，301 個截斷", () => {
    const t = tools(
      span({ spanId: "c1", parentSpanId: "r1", name: "A", start: T0, attrs: { "input.value": "a".repeat(300) } }),
      span({ spanId: "c2", parentSpanId: "r1", name: "B", start: T0, attrs: { "input.value": "a".repeat(301) } }),
    );
    expect(t[0]!.input).toHaveLength(300);
    expect(t[0]!.input_truncated).toBe(false);
    expect(t[1]!.input).toBe("a".repeat(300));
    expect(t[1]!.input_truncated).toBe(true);
  });

  it("以 Unicode 字元計，不是位元組也不是 UTF-16 單元", () => {
    const zh300 = "中".repeat(300);
    const emoji300 = "😀".repeat(300);
    const t = tools(
      span({ spanId: "c1", parentSpanId: "r1", name: "A", start: T0, attrs: { "input.value": zh300 } }),
      span({ spanId: "c2", parentSpanId: "r1", name: "B", start: T0, attrs: { "input.value": emoji300 } }),
      span({ spanId: "c3", parentSpanId: "r1", name: "C", start: T0, attrs: { "input.value": emoji300 + "😀" } }),
    );
    expect(t[0]!.input).toBe(zh300);
    expect(t[0]!.input_truncated).toBe(false);
    expect(t[1]!.input).toBe(emoji300);
    expect(t[1]!.input_truncated).toBe(false);
    expect(t[2]!.input).toBe(emoji300);
    expect(Array.from(t[2]!.input)).toHaveLength(300);
    expect(t[2]!.input_truncated).toBe(true);
  });
});

describe("readTraceIndex 讀檔規則", () => {
  it("目錄不存在回空索引", () => {
    const idx = readTraceIndex(join(dir, "nope"));
    expect(idx.get(7, "實作")).toEqual([]);
  });

  it("傳進來的是檔案也回空索引", () => {
    put("a.json", doc([root("r1")]));
    expect(readTraceIndex(join(dir, "a.json")).get(7, "實作")).toEqual([]);
  });

  it("單檔超過 5 MB 略過；剛好 5 MB 以內照讀", () => {
    const limit = 5 * 1024 * 1024;
    const pad = (n: number) => " ".repeat(n);
    const base = JSON.stringify(doc([root("big")]));
    put("big.json", base + pad(limit + 1 - base.length));
    const ok = JSON.stringify(doc([root("fit")]));
    put("fit.json", ok + pad(limit - ok.length));
    expect(readTraceIndex(dir).get(7, "實作").map((r) => r.id)).toEqual(["fit"]);
  });

  it("符號連結指到目錄外不跟", () => {
    const outside = mkdtempSync(join(tmpdir(), "outside-"));
    try {
      writeFileSync(join(outside, "x.json"), JSON.stringify(doc([root("leak")])));
      symlinkSync(join(outside, "x.json"), join(dir, "link.json"));
      symlinkSync(outside, join(dir, "linkdir"));
      put("ok.json", doc([root("ok")]));
      expect(readTraceIndex(dir).get(7, "實作").map((r) => r.id)).toEqual(["ok"]);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("目錄名叫 x.json 不讀；子目錄裡的檔案不讀", () => {
    mkdirSync(join(dir, "sub.json"));
    writeFileSync(join(dir, "sub.json", "a.json"), JSON.stringify(doc([root("nested")])));
    expect(readTraceIndex(dir).get(7, "實作")).toEqual([]);
  });

  it("只讀 .json，旁邊的 .jsonl 內容不出現在任何輸出", () => {
    put("a.json", doc([root("r1", { "fac.run_log": "run.jsonl" })]));
    put("run.jsonl", '{"type":"init","secret":"JSONL-SENTINEL"}\n');
    put("run.json.tmp", JSON.stringify(doc([root("tmp")])));
    const idx = readTraceIndex(dir);
    expect(idx.get(7, "實作").map((r) => r.id)).toEqual(["r1"]);
    expect(JSON.stringify(idx.get(7, "實作"))).not.toContain("JSONL-SENTINEL");
    expect(JSON.stringify(idx.get(7, "實作"))).not.toContain("run.jsonl");
  });

  it("兩個檔案有同一個 spanId，取檔名排在前面的", () => {
    put("b.json", doc([root("dup", { "llm.model_name": "from-b" })]));
    put("a.json", doc([root("dup", { "llm.model_name": "from-a" })]));
    const rounds = readTraceIndex(dir).get(7, "實作");
    expect(rounds).toHaveLength(1);
    expect(rounds[0]!.model).toBe("from-a");
  });

  it("讀完之後目錄的檔案清單與內容不變", () => {
    put("a.json", doc([root("r1")]));
    put("b.json", "{ bad");
    put("c.jsonl", "x\n");
    const snap = () => readdirSync(dir).sort().map((f) => [f, readFileSync(join(dir, f), "utf8")]);
    const before = snap();
    readTraceIndex(dir);
    expect(snap()).toEqual(before);
  });
});

// 按檔記住：用注入的讀單一檔數讀檔次數，不 mock 檔案系統。
function counted() {
  const reads: string[] = [];
  const read: ReadTraceFile = (realDir, name) => {
    reads.push(name);
    return readTraceFile(realDir, name);
  };
  return { reads, read };
}

function snapshotOf(index: StationTraceIndex) {
  return STATIONS.map((s) => index.rounds(s));
}

function rootDoc(id: string, extra: Attrs = {}) {
  return doc([
    root(id, extra),
    span({ spanId: `${id}-c`, parentSpanId: id, name: "Bash", start: T0, attrs: { "tool.name": "Bash", "input.value": id } }),
  ]);
}

describe("readTraceIndex 按檔記住", () => {
  it("沒變不讀檔；新增一個只多讀一個", () => {
    put("a.json", rootDoc("r1"));
    put("b.json", rootDoc("r2"));
    const { reads, read } = counted();
    const cache = createTraceIndexCache(dir, read);
    cache.get();
    expect(reads).toHaveLength(2);
    cache.get();
    expect(reads).toHaveLength(2);
    put("c.json", rootDoc("r3"));
    const idx = cache.get();
    expect(reads).toHaveLength(3);
    expect(idx.get(7, "實作")).toHaveLength(3);
  });

  it("請求預算：連叫 N 次沒變，讀檔總數不隨 N 增加", () => {
    for (let i = 0; i < 20; i++) put(`f${String(i).padStart(3, "0")}.json`, rootDoc(`r${i}`));
    const { reads, read } = counted();
    const cache = createTraceIndexCache(dir, read);
    for (let n = 0; n < 50; n++) cache.get();
    expect(reads).toHaveLength(20);
  });

  it("同一個目錄的 readTraceIndex 共用一份：第二次回同一個索引", () => {
    put("a.json", rootDoc("r1"));
    expect(readTraceIndex(dir)).toBe(readTraceIndex(dir));
  });

  it("改一個、刪一個之後，與全新建立的結果逐輪相等", () => {
    put("a.json", rootDoc("r1"));
    put("b.json", rootDoc("r2"));
    put("c.json", rootDoc("r3"));
    const { reads, read } = counted();
    const cache = createTraceIndexCache(dir, read);
    cache.get();
    put("b.json", rootDoc("r2", { "llm.model_name": "changed-model" }));
    rmSync(join(dir, "c.json"));
    const inc = cache.get();
    expect(reads.slice(3)).toEqual(["b.json"]);
    expect(snapshotOf(inc)).toEqual(snapshotOf(createTraceIndexCache(dir).get()));
    expect(inc.get(7, "實作").map((r) => r.id)).toEqual(["r1", "r2"]);
  });

  it("同 spanId 取檔名較前的；前面那個檔被改動後仍然", () => {
    put("a.json", doc([root("dup", { "llm.model_name": "from-a" })]));
    put("b.json", doc([root("dup", { "llm.model_name": "from-b" })]));
    const cache = createTraceIndexCache(dir);
    expect(cache.get().get(7, "實作")[0]!.model).toBe("from-a");
    put("a.json", doc([root("other", { "llm.model_name": "from-a2" })]));
    const after = cache.get().get(7, "實作");
    expect(after.map((r) => r.model)).toEqual(["from-a2", "from-b"]);
  });

  it("壞檔、超過 5 MB、指到目錄外的檔被略過，簽名沒變不重讀", () => {
    put("a.json", rootDoc("r1"));
    put("bad.json", "{ nope");
    put("big.json", "x".repeat(MAX_FILE_BYTES + 1));
    const outside = mkdtempSync(join(tmpdir(), "traces-out-"));
    try {
      writeFileSync(join(outside, "o.json"), JSON.stringify(rootDoc("out")));
      symlinkSync(join(outside, "o.json"), join(dir, "link.json"));
      const { reads, read } = counted();
      const cache = createTraceIndexCache(dir, read);
      expect(cache.get().get(7, "實作").map((r) => r.id)).toEqual(["r1"]);
      const n = reads.length;
      cache.get();
      expect(reads).toHaveLength(n);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("目錄讀不到回空索引，之後出現就讀得到", () => {
    const missing = join(dir, "later");
    const cache = createTraceIndexCache(missing);
    expect(cache.get().rounds("實作")).toEqual([]);
    mkdirSync(missing);
    writeFileSync(join(missing, "a.json"), JSON.stringify(rootDoc("r1")));
    expect(cache.get().get(7, "實作")).toHaveLength(1);
  });

  it("約 4600 個檔：新增一個檔後只讀 1 次，1 秒內回", () => {
    const n = 4600;
    const pad = "p".repeat(2000);
    for (let i = 0; i < n; i++) {
      put(`f${String(i).padStart(5, "0")}.json`, rootDoc(`r${i}`, { "llm.model_name": pad }));
    }
    const { reads, read } = counted();
    const cache = createTraceIndexCache(dir, read);
    cache.get();
    expect(reads).toHaveLength(n);
    cache.get();
    expect(reads).toHaveLength(n);
    put("zzzzz.json", rootDoc("rnew"));
    const t0 = performance.now();
    const idx = cache.get();
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(reads).toHaveLength(n + 1);
    expect(idx.get(7, "實作")).toHaveLength(n + 1);
  }, 60_000);
});
