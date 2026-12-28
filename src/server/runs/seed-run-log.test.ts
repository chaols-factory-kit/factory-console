import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { RunRecord } from "../../shared/run-record.ts";
import { splitFeedback } from "../../web/task/run/callCost.ts";
import { readSeedRunRecord } from "./run-record-seed.ts";

// task-run-log B4：預覽初始資料裡五種輪各存在，形狀對（specs/task-run-log design 10）。
const SEED = join(resolve(import.meta.dirname, "..", "..", ".."), "seed");

function record(task: number, n: number): RunRecord {
  const r = readSeedRunRecord(SEED, task, n);
  expect(r?.status).toBe("ok");
  return (r as { status: "ok"; record: RunRecord }).record;
}

describe("seed 的 task-run-log 情境", () => {
  it("做完：26 個動作、1 個失敗、1 個被擋，有 summary、model、total", () => {
    const rec = record(9701, 1);
    const calls = rec.steps.flatMap((s) => s.calls);
    expect(calls).toHaveLength(26);
    expect(calls.filter((c) => c.status === "failed")).toHaveLength(1);
    expect(calls.filter((c) => c.status === "blocked")).toHaveLength(1);
    expect(rec.summary).not.toBeNull();
    expect(rec.model).not.toBeNull();
    expect(rec.total).not.toBeNull();
    expect(rec.alive).toBe("gone");
  });

  it("做完（#9701）：每個動作有開始時間與花多久，有一個慢（1 分 42 秒）且是失敗，有一個 step 貴", () => {
    const rec = record(9701, 1);
    const calls = rec.steps.flatMap((s) => s.calls);
    for (const c of calls) {
      expect(c.started_at_ms).not.toBeNull();
      expect(c.duration_ms).not.toBeNull();
    }
    const slow = calls.filter((c) => (c.duration_ms ?? 0) >= 60_000);
    expect(slow).toHaveLength(1);
    expect(slow[0]?.duration_ms).toBe(102_000);
    expect(slow[0]?.status).toBe("failed");
    expect(rec.steps.some((s) => Math.round((s.cost_usd ?? 0) * 100) >= 6)).toBe(true);
  });

  it("55 個動作：4 個失敗、有 t、多種動詞、一筆 Write 的輸入是半截 JSON", () => {
    const rec = record(9721, 1);
    const calls = rec.steps.flatMap((s) => s.calls);
    expect(calls).toHaveLength(55);
    expect(calls.filter((c) => c.status === "failed")).toHaveLength(4);
    expect(calls.every((c) => c.started_at_ms !== null && c.duration_ms !== null)).toBe(true);
    expect(new Set(calls.map((c) => c.name)).size).toBeGreaterThanOrEqual(5);
    const cut = calls.filter((c) => c.name === "Write" && c.input.includes("file_path") && !c.input.trimEnd().endsWith("}"));
    expect(cut).toHaveLength(1);
    expect(() => JSON.parse(cut[0]!.input)).toThrow();
  });

  it("11 個動作：有 t（有一個失敗，讓「成功的一輪」那一種留給 #112 的檢查）", () => {
    const rec = record(9722, 2);
    const calls = rec.steps.flatMap((s) => s.calls);
    expect(calls).toHaveLength(11);
    expect(calls.filter((c) => c.status === "failed")).toHaveLength(1);
    expect(calls.every((c) => c.started_at_ms !== null)).toBe(true);
  });

  it("規格站（#9722 第 1 輪）：做完、有動作、都有 t", () => {
    const rec = record(9722, 1);
    expect(rec.outcome).toBe("success");
    const calls = rec.steps.flatMap((s) => s.calls);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.started_at_ms !== null)).toBe(true);
  });

  it("分辨站、上線站、實作站失敗：outcome 是失敗，有動作，最後一個動作是失敗", () => {
    for (const task of [9723, 9724, 9725]) {
      const rec = record(task, 1);
      expect(rec.outcome).toBe("failure");
      const calls = rec.steps.flatMap((s) => s.calls);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.every((c) => c.started_at_ms !== null)).toBe(true);
      expect(calls.at(-1)?.status).toBe("failed");
    }
  });

  it("contract.json 的 preview.scenarios 登記了這幾種情境，每一條有 name、how、from", () => {
    const contract = JSON.parse(readFileSync(join(SEED, "..", ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const s = contract.preview.scenarios;
    for (const e of s) {
      expect(typeof e.name).toBe("string");
      expect(typeof e.how).toBe("string");
      expect(typeof e.from).toBe("string");
    }
    for (const task of ["9701", "9721", "9722", "9723", "9724", "9725"]) {
      expect(s.some((e) => e.how.includes(`#/task/${task}`) && e.from === "specs/task-run-log-2/")).toBe(true);
    }
  });

  it("工人剛起來：alive 是 running，沒有動作", () => {
    const rec = record(9702, 1);
    expect(rec.alive).toBe("running");
    expect(rec.steps.flatMap((s) => s.calls)).toHaveLength(0);
  });

  it("讀不到：unreadable", () => {
    expect(readSeedRunRecord(SEED, 9703, 1)?.status).toBe("unreadable");
  });

  it("沒有存紀錄：no-record", () => {
    expect(readSeedRunRecord(SEED, 9703, 2)?.status).toBe("no-record");
  });

  it("跑著：alive 是 running，最後一個動作是進行中", () => {
    const rec = record(9704, 1);
    expect(rec.alive).toBe("running");
    const calls = rec.steps.flatMap((s) => s.calls);
    expect(calls.at(-1)?.status).toBe("pending");
  });

  // task-run-log-3 design 第 6 節的初始資料。
  it("做完、中途停過（#9701）：said 有 2 筆、都有時間，第一筆多行而且含工廠回饋，summary 有字", () => {
    const rec = record(9701, 1);
    expect(rec.said).toHaveLength(2);
    const [first, second] = rec.said!;
    expect(first!.text.split("\n").length).toBeGreaterThan(1);
    expect(first!.text).toContain("## 工廠回饋");
    expect(splitFeedback(first!.text)).not.toBe("");
    expect(splitFeedback(second!.text)).not.toBe("");
    const calls = rec.steps.flatMap((s) => s.calls);
    for (const s of rec.said!) {
      expect(s.at_ms).not.toBeNull();
      // 插在兩批動作之間：時間在前一個與後一個動作中間。
      expect(s.at_ms!).toBeGreaterThan(calls[s.after_calls - 1]!.started_at_ms!);
      expect(s.at_ms!).toBeLessThan(calls[s.after_calls]!.started_at_ms!);
    }
    expect(rec.summary).toBeTruthy();
    expect(rec.outcome).toBe("success");
  });

  it("跑著、中途停過（#9704）：said 有 1 筆在第二與第三個動作之間，outcome 是 null，最後一個動作仍是進行中", () => {
    const rec = record(9704, 1);
    expect(rec.said).toHaveLength(1);
    expect(rec.said![0]!.after_calls).toBe(2);
    expect(rec.said![0]!.at_ms).not.toBeNull();
    expect(rec.outcome).toBeNull();
    expect(rec.summary).toBeNull();
    expect(rec.steps.flatMap((s) => s.calls).at(-1)?.status).toBe("pending");
  });

  // run-log-later-passed design 第 6 節的初始資料。
  it("沒過、後來過了（#9940）：15 個動作，2 個失敗、4 個後來過了", () => {
    const rec = record(9940, 1);
    const calls = rec.steps.flatMap((s) => s.calls);
    expect(calls).toHaveLength(15);
    expect(calls.filter((c) => c.status === "blocked")).toHaveLength(0);
    expect(calls.every((c) => c.started_at_ms !== null && c.duration_ms !== null)).toBe(true);
    const failed = calls.filter((c) => c.status === "failed");
    expect(failed.filter((c) => c.passed_by === undefined)).toHaveLength(2);
    expect(failed.every((c) => c.error?.kind === "text")).toBe(true);
    const later = failed.filter((c) => c.passed_by !== undefined);
    expect(later).toHaveLength(4);
    // 第幾個動作（從 1 起）指到第幾個。
    expect(calls.flatMap((c, i) => (c.passed_by === undefined ? [] : [[i + 1, c.passed_by + 1]]))).toEqual([
      [3, 7],
      [5, 7],
      [8, 9],
      [10, 12],
    ]);
    const slow = later.filter((c) => (c.duration_ms ?? 0) >= 60_000);
    expect(slow).toHaveLength(1);
    const step = rec.steps.find((s) => s.calls.includes(slow[0]!));
    expect(Math.round((step?.cost_usd ?? 0) * 100)).toBeGreaterThanOrEqual(6);
  });

  it("contract.json 登記了「執行紀錄：沒過、後來過了」", () => {
    const contract = JSON.parse(readFileSync(join(SEED, "..", ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const e = contract.preview.scenarios.find((x) => x.name === "執行紀錄：沒過、後來過了");
    expect(e?.how).toContain("#/task/9940");
    expect(e?.how).toContain("#/m/task/9940");
    expect(e?.from).toBe("specs/run-log-later-passed/");
  });

  it("contract.json 登記了「執行紀錄：中途停下來說話」", () => {
    const contract = JSON.parse(readFileSync(join(SEED, "..", ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const e = contract.preview.scenarios.find((x) => x.name === "執行紀錄：中途停下來說話");
    expect(e?.how).toContain("#/task/9701");
    expect(e?.how).toContain("#/task/9704");
    expect(e?.from).toBe("specs/task-run-log-3/");
  });
});
