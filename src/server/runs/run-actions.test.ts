import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseRunActions, readRunActions } from "./run-actions.ts";

const j = (o: unknown): string => JSON.stringify(o);
const use = (id: string, name: string, input: unknown) => j({ type: "tool_use", id, name, input });
const res = (id: string, extra: object = {}) => j({ type: "tool_result", id, is_error: false, size: 7, content: "SECRET-OUTPUT", ...extra });

const sample = [
  j({ type: "init", model: "m" }),
  use("a", "Read", { file_path: "x" }),
  res("a"),
  use("b", "Read", { file_path: "y" }),
  use("c", "Grep", { pattern: "z" }),
  use("d", "Bash", { command: "npm test" }),
  res("d", { is_error: true, exit_code: 1 }),
  use("e", "Edit", { file_path: "src/a.ts" }),
  res("e"),
  use("f", "Bash", { command: "git commit -m x" }),
  use("g", "Bash", { command: "git push origin task/1" }),
  "not json",
  j({ type: "result", subtype: "success", is_error: false, result: "SECRET-OUTPUT" }),
].join("\n");

describe("parseRunActions", () => {
  it("每個動作帶行號與種類", () => {
    const { actions } = parseRunActions(sample);
    expect(actions.map((a) => [a.line, a.kind])).toEqual([
      [6, "command"],
      [8, "write"],
      [10, "commit"],
      [11, "push"],
      [13, "end"],
    ]);
    expect(actions[0]).toMatchObject({ command: "npm test", is_error: true, exit_code: 1, size: 7 });
  });
  it("讀檔三次收成另外 3 個", () => {
    const { others } = parseRunActions(sample);
    expect(others).toEqual({ count: 3, lines: [2, 4, 5] });
  });
  it("輸出內容不在結果裡", () => {
    expect(JSON.stringify(parseRunActions(sample))).not.toContain("SECRET-OUTPUT");
  });
});

describe("readRunActions", () => {
  it("檔案不存在回缺值，不丟錯", () => {
    expect(readRunActions(tmpdir(), "no-such-file.jsonl")).toEqual({ status: "missing" });
  });
  it("檔名帶路徑回缺值", () => {
    expect(readRunActions(tmpdir(), "../x.jsonl")).toEqual({ status: "missing" });
  });
  it("讀得到時回絕對路徑", () => {
    const dir = mkdtempSync(join(tmpdir(), "runs-"));
    writeFileSync(join(dir, "r.jsonl"), sample);
    const r = readRunActions(dir, "r.jsonl");
    expect(r.status).toBe("ok");
    if (r.status === "ok") {
      expect(r.path).toBe(join(dir, "r.jsonl"));
      expect(r.actions).toHaveLength(5);
    }
  });
});
