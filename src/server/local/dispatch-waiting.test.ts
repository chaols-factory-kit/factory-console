import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dispatchWaitingPath, readDispatchWaiting } from "./dispatch-waiting.ts";

const dir = mkdtempSync(join(tmpdir(), "dw-"));
function write(name: string, content: string): string {
  const p = join(dir, name);
  writeFileSync(p, content);
  return p;
}

describe("dispatchWaitingPath", () => {
  it("seed 讀 seed/，github 讀 local_path 底下的 .factory/", () => {
    expect(dispatchWaitingPath({ source: "seed", local_path: "/l", seedDir: "/s" })).toBe("/s/dispatch-waiting.json");
    expect(dispatchWaitingPath({ source: "github", local_path: "/l", seedDir: "/s" })).toBe(
      "/l/.factory/dispatch-waiting.json",
    );
  });
});

describe("readDispatchWaiting", () => {
  it("檔案不存在回空", () => {
    expect(readDispatchWaiting(join(dir, "nope.json"))).toEqual({});
  });

  it("壞 JSON 回空，不丟例外", () => {
    expect(readDispatchWaiting(write("bad.json", "{not json"))).toEqual({});
  });

  it("整份是陣列、字串、null 回空", () => {
    expect(readDispatchWaiting(write("arr.json", "[]"))).toEqual({});
    expect(readDispatchWaiting(write("str.json", '"x"'))).toEqual({});
    expect(readDispatchWaiting(write("null.json", "null"))).toEqual({});
  });

  it("tasks 缺或不是陣列回空", () => {
    expect(readDispatchWaiting(write("notasks.json", '{"at":"x"}'))).toEqual({});
    expect(readDispatchWaiting(write("tasksobj.json", '{"tasks":{}}'))).toEqual({});
  });

  it("某一筆欄位型別不對就略過那一筆", () => {
    const p = write(
      "mixed.json",
      JSON.stringify({
        at: "t",
        halt: false,
        tasks: [
          { number: 1, label: "fac-evidence", code: 5, human: false, reason: "r", at: "t" },
          { number: 2, label: "fac-evidence", code: "held", human: "no", reason: "r", at: "t" },
          { number: "3", label: null, code: "held", human: false, reason: "r", at: "t" },
          { number: 4, label: 7, code: "held", human: false, reason: "r", at: "t" },
          "x",
          null,
          { number: 5, label: "fac-evidence", code: "ci-running", human: false, reason: "r", at: "t" },
        ],
      }),
    );
    expect(readDispatchWaiting(p)).toEqual({
      5: { label: "fac-evidence", code: "ci-running", human: false, reason: "r", at: "t" },
    });
  });

  it("at 只收字串，其他型別當作沒有", () => {
    const p = write(
      "at.json",
      JSON.stringify({
        at: "t",
        halt: false,
        tasks: [
          { number: 1, label: null, code: "held", human: false, reason: "r", at: 5 },
          { number: 2, label: null, code: "held", human: false, reason: "r" },
        ],
      }),
    );
    const out = readDispatchWaiting(p);
    expect("at" in (out[1] ?? {})).toBe(false);
    expect("at" in (out[2] ?? {})).toBe(false);
  });

  it("正常檔以任務編號為鍵，label 可為 null", () => {
    const p = write(
      "ok.json",
      JSON.stringify({
        at: "t",
        halt: false,
        tasks: [
          { number: 7, label: null, code: "slots-full", human: false, reason: "忙", at: "t" },
          { number: 8, label: "fac-evidence", code: "held", human: true, reason: "看差異圖", at: "t" },
        ],
      }),
    );
    expect(readDispatchWaiting(p)).toEqual({
      7: { label: null, code: "slots-full", human: false, reason: "忙", at: "t" },
      8: { label: "fac-evidence", code: "held", human: true, reason: "看差異圖", at: "t" },
    });
  });

  it("cause 只收字串，其他型別當作沒有", () => {
    const p = write(
      "cause.json",
      JSON.stringify({
        at: "t",
        halt: false,
        tasks: [
          { number: 1, label: null, code: "held", human: false, reason: "r", cause: "mismatch", at: "t" },
          { number: 2, label: null, code: "held", human: false, reason: "r", cause: 3, at: "t" },
          { number: 3, label: null, code: "held", human: false, reason: "r", at: "t" },
        ],
      }),
    );
    const out = readDispatchWaiting(p);
    expect(out[1]?.cause).toBe("mismatch");
    expect("cause" in (out[2] ?? {})).toBe(false);
    expect("cause" in (out[3] ?? {})).toBe(false);
  });
});
