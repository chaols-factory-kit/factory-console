import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RUN_LOG_MAX_BYTES, RUNS_LIST_MAX } from "../../shared/run-log.ts";
import { defaultReadTail, listRuns, processLog, readRunLog } from "./run-logs.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), "run-logs-"));
  dirs.push(d);
  return d;
}

const stem = (i: number, task = 7, skill = "fac-implement") =>
  `20260101-${String(i).padStart(6, "0")}-${skill}-${task}`;

function mk(files: Record<string, string>): { runs: string; traces: string } {
  const root = tmp();
  const runs = join(root, "runs");
  const traces = join(root, "traces");
  mkdirSync(runs);
  mkdirSync(traces);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(runs, name), body);
  return { runs, traces };
}

describe("listRuns", () => {
  it("fac-12 不中 fac-123；只認自己的任務", () => {
    const { runs, traces } = mk({
      [`${stem(1, 12)}.jsonl`]: "{}",
      [`${stem(2, 123)}.jsonl`]: "{}",
      [`${stem(3, 12)}.log`]: "x",
    });
    const r = listRuns(runs, traces, 12);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.runs).toHaveLength(1);
    expect(r.runs[0]!.n).toBe(1);
  });

  it("只有 .log 沒有 .jsonl 不成輪", () => {
    const { runs, traces } = mk({ [`${stem(1)}.log`]: "x" });
    expect(listRuns(runs, traces, 7)).toEqual({ status: "ok", runs: [], more: false });
  });

  it("最新在前；n 從最舊 1 起算；log 狀態", () => {
    const { runs, traces } = mk({
      [`${stem(1)}.jsonl`]: "{}",
      [`${stem(2)}.jsonl`]: "{}",
      [`${stem(2)}.log`]: "hi",
      [`${stem(3, 7, "fac-review")}.jsonl`]: "{}",
    });
    const r = listRuns(runs, traces, 7);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.runs.map((x) => [x.n, x.station, x.log])).toEqual([
      [3, "審查", "none"],
      [2, "實作", "saved"],
      [1, "實作", "none"],
    ]);
    expect(r.runs[0]!.result).toBeNull();
  });

  it("新輪進來，舊的 n 不變", () => {
    const { runs, traces } = mk({ [`${stem(1)}.jsonl`]: "{}", [`${stem(2)}.jsonl`]: "{}" });
    const before = listRuns(runs, traces, 7);
    writeFileSync(join(runs, `${stem(3)}.jsonl`), "{}");
    const after = listRuns(runs, traces, 7);
    if (before.status !== "ok" || after.status !== "ok") throw new Error("expected ok");
    expect(after.runs.slice(1).map((x) => x.n)).toEqual(before.runs.map((x) => x.n));
  });

  it("超過 50 輪：more 為真，只回最新 50", () => {
    const files: Record<string, string> = {};
    for (let i = 1; i <= RUNS_LIST_MAX + 3; i++) files[`${stem(i)}.jsonl`] = "{}";
    const { runs, traces } = mk(files);
    const r = listRuns(runs, traces, 7);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.more).toBe(true);
    expect(r.runs).toHaveLength(RUNS_LIST_MAX);
    expect(r.runs[0]!.n).toBe(RUNS_LIST_MAX + 3);
    expect(r.runs[RUNS_LIST_MAX - 1]!.n).toBe(4);
  });

  it("目錄不存在：空清單", () => {
    const root = tmp();
    expect(listRuns(join(root, "none"), join(root, "t"), 7)).toEqual({ status: "ok", runs: [], more: false });
  });

  it("目錄讀不到：unreadable，原因不含路徑", () => {
    const root = tmp();
    const file = join(root, "afile");
    writeFileSync(file, "x");
    const r = listRuns(file, root, 7);
    expect(r.status).toBe("unreadable");
    expect(JSON.stringify(r)).not.toContain(root);
  });

  it("符號連結的 .log 是 unreadable", () => {
    const { runs, traces } = mk({ [`${stem(1)}.jsonl`]: "{}" });
    const outside = join(tmp(), "out.log");
    writeFileSync(outside, "secret");
    symlinkSync(outside, join(runs, `${stem(1)}.log`));
    const r = listRuns(runs, traces, 7);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.runs[0]!.log).toBe("unreadable");
  });
});

describe("readRunLog", () => {
  it("沒有這一輪回 null；沒有 .log 回 none", () => {
    const { runs } = mk({ [`${stem(1)}.jsonl`]: "{}" });
    expect(readRunLog(runs, 7, 2)).toBeNull();
    expect(readRunLog(runs, 7, 0)).toBeNull();
    expect(readRunLog(runs, 7, 1)).toEqual({ status: "none" });
  });

  it("符號連結指到目錄外的 .log 回 unreadable，不讀外面的檔", () => {
    const { runs } = mk({ [`${stem(1)}.jsonl`]: "{}" });
    const outside = join(tmp(), "out.log");
    writeFileSync(outside, "TOP-SECRET");
    symlinkSync(outside, join(runs, `${stem(1)}.log`));
    const r = readRunLog(runs, 7, 1);
    expect(r?.status).toBe("unreadable");
    expect(JSON.stringify(r)).not.toContain("TOP-SECRET");
  });

  it("目錄是 .log 回 unreadable", () => {
    const { runs } = mk({ [`${stem(1)}.jsonl`]: "{}" });
    mkdirSync(join(runs, `${stem(1)}.log`));
    expect(readRunLog(runs, 7, 1)?.status).toBe("unreadable");
  });

  it("沒有讀取權限：原因是中文，不含路徑", () => {
    const { runs } = mk({ [`${stem(1)}.jsonl`]: "{}", [`${stem(1)}.log`]: "x" });
    const read = vi.fn(() => {
      throw Object.assign(new Error(`EACCES ${runs}`), { code: "EACCES" });
    });
    const r = readRunLog(runs, 7, 1, read);
    expect(r).toEqual({ status: "unreadable", reason: "沒有讀取權限" });
  });

  it("一次只 open 一個檔（讀檔函式被呼叫一次）", () => {
    const { runs } = mk({
      [`${stem(1)}.jsonl`]: "{}",
      [`${stem(1)}.log`]: "a\n",
      [`${stem(2)}.jsonl`]: "{}",
      [`${stem(2)}.log`]: "b\n",
    });
    const read = vi.fn(defaultReadTail);
    readRunLog(runs, 7, 2, read);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0]![1]).toBe(RUN_LOG_MAX_BYTES);
  });

  it("空檔與全空白行回 empty", () => {
    const { runs } = mk({
      [`${stem(1)}.jsonl`]: "{}",
      [`${stem(1)}.log`]: "",
      [`${stem(2)}.jsonl`]: "{}",
      [`${stem(2)}.log`]: "  \n\n \t\n",
    });
    expect(readRunLog(runs, 7, 1)).toEqual({ status: "empty" });
    expect(readRunLog(runs, 7, 2)).toEqual({ status: "empty" });
  });

  it("含 <script> 的行原樣出現在字串裡", () => {
    const { runs } = mk({ [`${stem(1)}.jsonl`]: "{}", [`${stem(1)}.log`]: "10:00:00  <script>alert(1)</script>\n" });
    const r = readRunLog(runs, 7, 1);
    if (r?.status !== "ok") throw new Error("expected ok");
    expect(r.lines[0]!.text).toBe("10:00:00  <script>alert(1)</script>");
  });

  it("超過 1 MiB：只取尾端、cut_head、丟掉第一個不完整的行", () => {
    const line = "x".repeat(99) + "\n";
    const body = line.repeat(Math.ceil((RUN_LOG_MAX_BYTES * 1.5) / line.length));
    const { runs } = mk({ [`${stem(1)}.jsonl`]: "{}", [`${stem(1)}.log`]: body });
    const r = readRunLog(runs, 7, 1);
    if (r?.status !== "ok") throw new Error("expected ok");
    expect(r.cut_head).toBe(true);
    expect(r.total_exceeds).toBe(true);
    expect(r.lines).toHaveLength(200);
    expect(r.lines.every((l) => l.text === "x".repeat(99))).toBe(true);
    expect(r.total * 100).toBeLessThanOrEqual(RUN_LOG_MAX_BYTES);
  });

  it("讀不到的檔（權限）回 unreadable", () => {
    if (process.getuid?.() === 0) return;
    const { runs } = mk({ [`${stem(1)}.jsonl`]: "{}", [`${stem(1)}.log`]: "x" });
    chmodSync(join(runs, `${stem(1)}.log`), 0o000);
    expect(readRunLog(runs, 7, 1)).toEqual({ status: "unreadable", reason: "沒有讀取權限" });
  });
});

describe("processLog：先遮、再切行、再截行數、再截行長", () => {
  const TOKEN = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6";

  it("權杖跨過 200 行邊界：輸出沒有殘片", () => {
    // 權杖被換行切開，前半在第 200 行之外、後半在之內；遮完才切行。
    const rows = Array.from({ length: 300 }, (_, i) => `line ${i}`);
    rows[99] = `before ${TOKEN.slice(0, 12)}`;
    rows[100] = TOKEN.slice(12);
    const r = processLog(Buffer.from(rows.join("\n")), false);
    if (r.status !== "ok") throw new Error("expected ok");
    const all = r.lines.map((l) => l.text).join("\n");
    expect(all).not.toContain(TOKEN.slice(12));
    expect(all).not.toContain("A1b2C3");
    expect(r.lines).toHaveLength(200);
    expect(r.total).toBeLessThan(300); // 被換行切開的權杖遮完合成一行
  });

  it("權杖在 200 行邊界的保留側：整個被遮", () => {
    const rows = Array.from({ length: 250 }, (_, i) => `line ${i}`);
    rows[249] = `tail ${TOKEN}`;
    const r = processLog(Buffer.from(rows.join("\n")), false);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.lines[r.lines.length - 1]!.text).toBe("tail [已遮]");
  });

  it("權杖跨過 1 MiB 邊界：cut_head 丟掉的是殘片，不洩漏", () => {
    const body = "z".repeat(50) + TOKEN.slice(8) + "\nnext\n";
    const r = processLog(Buffer.from(body), true);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.lines.map((l) => l.text)).toEqual(["next"]);
  });

  it("單行超過 20,000 字：先遮再截，並標已截斷", () => {
    const long = "y".repeat(19999) + " " + TOKEN + " tail";
    const r = processLog(Buffer.from(long + "\n"), false);
    if (r.status !== "ok") throw new Error("expected ok");
    const t = r.lines[0]!.text;
    expect(t).toContain("已截斷");
    expect(t).not.toContain("ghp_");
  });

  it("去 ANSI 與 CR", () => {
    const r = processLog(Buffer.from("\u001b[31mred\u001b[0m\r\nok\n"), false);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.lines.map((l) => l.text)).toEqual(["red", "ok"]);
    expect(r.total_exceeds).toBe(false);
  });

  it("沒有換行的超長單行，cut_head 時不變成 empty", () => {
    const r = processLog(Buffer.from("q".repeat(100)), true);
    expect(r.status).toBe("ok");
  });
});
