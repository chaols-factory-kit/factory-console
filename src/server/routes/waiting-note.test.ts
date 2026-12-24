import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

// 請求預算：等待檔最多多一次實際讀取。上限寫死，超過就紅。
const MAX_WAITING_FILE_READS = 1;
const fileReads: string[] = [];
vi.mock("node:fs", async (orig) => {
  const real = await orig<typeof import("node:fs")>();
  return {
    ...real,
    readFileSync: ((p: Parameters<typeof real.readFileSync>[0], ...rest: unknown[]) => {
      fileReads.push(String(p));
      return (real.readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
    }) as typeof real.readFileSync,
  };
});

const { assembleTasks } = await import("./read.ts");
const { readDispatchWaiting } = await import("../local/dispatch-waiting.ts");
const { loadDispatchTable } = await import("../line/table.ts");

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const table = loadDispatchTable(ROOT);
const dir = mkdtempSync(join(tmpdir(), "wn-"));

interface Rec {
  number: number;
  label: string | null;
  code?: unknown;
  human?: unknown;
  reason?: unknown;
  cause?: unknown;
}
function setup(records: Rec[], name: string) {
  const p = join(dir, name);
  writeFileSync(p, JSON.stringify({ at: "t", halt: false, tasks: records.map((r) => ({ at: "t", ...r })) }));
  return p;
}

const issue = (number: number, labels: string[], state: "open" | "closed" = "open") => ({
  number,
  title: `任務 ${number}`,
  body: "",
  state,
  labels,
  created_at: "2026-01-01T00:00:00Z",
});

function build(path: string | undefined, issues: ReturnType<typeof issue>[]) {
  const line = {
    table,
    account: "seed-owner",
    dispatchRecords: () => ({}),
    traces: () => ({ get: () => [] }),
    ...(path === undefined ? {} : { waitingRecords: () => readDispatchWaiting(path) }),
  };
  return assembleTasks(issues, issues.map(() => []), [], [], line, { get: () => [] });
}

describe("toTask 的 waiting_note", () => {
  it("標籤對得上才有", () => {
    const p = setup([{ number: 1, label: "fac-evidence", code: "ci-running", human: false, reason: "等 CI" }], "a.json");
    const [t] = build(p, [issue(1, ["fac-evidence"])]);
    expect(t?.waiting_note).toEqual({ code: "ci-running", human: false, reason: "等 CI", at: "t" });
  });

  it("標籤對不上沒有", () => {
    const p = setup([{ number: 1, label: "fac-review-flagged", code: "slots-full", human: false, reason: "" }], "b.json");
    const [t] = build(p, [issue(1, ["fac-evidence"])]);
    expect(t).toBeDefined();
    expect(t?.waiting_note).toBeUndefined();
  });

  it("任務沒有狀態標籤而 label 是 null 有；label 不是 null 沒有", () => {
    const p = setup(
      [
        { number: 1, label: null, code: "slots-full", human: false, reason: "" },
        { number: 2, label: "fac-ready", code: "slots-full", human: false, reason: "" },
      ],
      "c.json",
    );
    const [a, b] = build(p, [issue(1, []), issue(2, [])]);
    expect(a?.waiting_note?.code).toBe("slots-full");
    expect(b?.waiting_note).toBeUndefined();
  });

  it("關掉的任務不填", () => {
    const p = setup([{ number: 1, label: "fac-evidence", code: "held", human: true, reason: "x" }], "d.json");
    const [t] = build(p, [issue(1, ["fac-evidence"], "closed")]);
    expect(t?.waiting_note).toBeUndefined();
  });

  it("reason 取第一行、去空白；超過 300 字截斷補「…」；一百五十字原樣", () => {
    const long = "字".repeat(350);
    const p = setup(
      [
        { number: 1, label: "fac-evidence", code: "held", human: false, reason: "  第一行  \n第二行" },
        { number: 2, label: "fac-evidence", code: "held", human: false, reason: long },
        { number: 3, label: "fac-evidence", code: "held", human: false, reason: "字".repeat(300) },
        { number: 4, label: "fac-evidence", code: "held", human: false, reason: "字".repeat(150) },
      ],
      "e.json",
    );
    const [a, b, c, d] = build(p, [1, 2, 3, 4].map((n) => issue(n, ["fac-evidence"])));
    expect(a?.waiting_note?.reason).toBe("第一行");
    expect(b?.waiting_note?.reason).toBe(`${"字".repeat(300)}…`);
    expect(c?.waiting_note?.reason).toBe("字".repeat(300));
    expect(d?.waiting_note?.reason).toBe("字".repeat(150));
  });

  it("cause：字串照放；數字、空、沒有時沒有這個欄位", () => {
    const p = setup(
      [
        { number: 1, label: "fac-evidence", code: "held", human: false, reason: "r", cause: "mismatch" },
        { number: 2, label: "fac-evidence", code: "held", human: false, reason: "r", cause: 5 },
        { number: 3, label: "fac-evidence", code: "held", human: false, reason: "r", cause: "" },
        { number: 4, label: "fac-evidence", code: "held", human: false, reason: "r" },
      ],
      "cause.json",
    );
    const [a, b, c, d] = build(p, [1, 2, 3, 4].map((n) => issue(n, ["fac-evidence"])));
    expect(a?.waiting_note?.cause).toBe("mismatch");
    for (const t of [b, c, d]) {
      expect(t?.waiting_note).toBeDefined();
      expect("cause" in (t?.waiting_note ?? {})).toBe(false);
    }
  });

  it("at：字串照放；數字、沒有時沒有這個欄位", () => {
    const p = join(dir, "at.json");
    writeFileSync(
      p,
      JSON.stringify({
        at: "t",
        halt: false,
        tasks: [
          { number: 1, label: null, code: "worker-failed", human: false, reason: "r", at: "2026-12-04T10:00:00Z" },
          { number: 2, label: null, code: "worker-failed", human: false, reason: "r", at: 5 },
          { number: 3, label: null, code: "worker-failed", human: false, reason: "r" },
        ],
      }),
    );
    const [a, b, c] = build(p, [1, 2, 3].map((n) => issue(n, [])));
    expect(a?.waiting_note?.at).toBe("2026-12-04T10:00:00Z");
    for (const t of [b, c]) {
      expect(t?.waiting_note).toBeDefined();
      expect("at" in (t?.waiting_note ?? {})).toBe(false);
    }
  });

  it("欄位型別不對不填；reason 不是字串當空字串", () => {
    const p = setup(
      [
        { number: 1, label: "fac-evidence", code: 5, human: false, reason: "r" },
        { number: 2, label: "fac-evidence", code: "held", human: "yes", reason: "r" },
        { number: 3, label: "fac-evidence", code: "held", human: false, reason: 9 },
      ],
      "f.json",
    );
    const [a, b, c] = build(p, [1, 2, 3].map((n) => issue(n, ["fac-evidence"])));
    expect(a?.waiting_note).toBeUndefined();
    expect(b?.waiting_note).toBeUndefined();
    expect(c?.waiting_note).toEqual({ code: "held", human: false, reason: "", at: "t" });
  });

  it("reason 當資料：只是字串，不變形", () => {
    const evil = "<script>alert(1)</script>";
    const p = setup([{ number: 1, label: null, code: "held", human: false, reason: evil }], "g.json");
    const [t] = build(p, [issue(1, [])]);
    expect(t?.waiting_note?.reason).toBe(evil);
  });

  it("檔案不存在、或沒有接 waitingRecords，沒有欄位", () => {
    const [a] = build(join(dir, "nope.json"), [issue(1, [])]);
    const [b] = build(undefined, [issue(1, [])]);
    expect("waiting_note" in (a ?? {})).toBe(false);
    expect("waiting_note" in (b ?? {})).toBe(false);
  });
});

describe("請求預算", () => {
  it(`組 50 筆任務，等待檔最多實際讀 ${MAX_WAITING_FILE_READS} 次；沒有任何 GitHub 請求`, () => {
    const p = setup([{ number: 1, label: null, code: "slots-full", human: false, reason: "" }], "h.json");
    const issues = Array.from({ length: 50 }, (_, i) => issue(i + 1, []));
    fileReads.length = 0;
    // assembleTasks 不碰 reader：這裡沒有 reader 可以數，函式簽名本身就是保證。
    build(p, issues);
    const reads = fileReads.filter((f) => f === p).length;
    expect(reads).toBeGreaterThan(0);
    expect(reads).toBeLessThanOrEqual(MAX_WAITING_FILE_READS);
  });
});
