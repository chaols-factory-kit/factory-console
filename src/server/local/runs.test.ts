import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readRuns } from "./runs.ts";

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "running-"));
  file = join(dir, "dispatch-running.json");
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function put(data: unknown) {
  writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
}
const rec = (skill: unknown, started: unknown, signature: unknown = null) => ({ skill, signature, started });

describe("readRuns 讀 dispatch-running.json", () => {
  it("讀出任務、站與開始時間", () => {
    put({ "437": rec("fac-implement", "2026-12-09T10:15:30Z", "fac-ready") });
    expect(readRuns(file)).toEqual({
      ok: true,
      runs: [{ task: 437, station: "實作", started_at: "2026-12-09T10:15:30.000Z" }],
    });
  });

  it("開始時間是 UTC，不受本機時區影響", () => {
    const saved = process.env.TZ;
    process.env.TZ = "Asia/Taipei";
    try {
      put({ "1": rec("fac-implement", "2026-12-09T10:15:30Z") });
      expect(readRuns(file).runs[0]!.started_at).toBe("2026-12-09T10:15:30.000Z");
    } finally {
      if (saved === undefined) delete process.env.TZ;
      else process.env.TZ = saved;
    }
  });

  it("七站的 skill 都收，舊的 fac-intake 併進分辨", () => {
    const skills = ["triage", "spec", "implement", "review", "verify", "ship", "monitor"];
    put(Object.fromEntries(skills.map((s, i) => [String(i + 1), rec(`fac-${s}`, "2026-12-09T10:15:30Z")])));
    expect(readRuns(file).runs.map((r) => r.station).sort()).toEqual(
      ["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"].sort(),
    );
  });

  it("舊紀錄的 fac-intake 歸分辨", () => {
    put({ "7": rec("fac-intake", "2026-12-09T10:15:30Z") });
    expect(readRuns(file).runs.map((r) => r.station)).toEqual(["分辨"]);
  });

  it("monitor 的鍵不是任務編號，略過", () => {
    put({ monitor: rec("fac-monitor", "2026-12-09T10:15:30Z"), "5": rec("fac-implement", "2026-12-09T10:15:30Z") });
    expect(readRuns(file).runs.map((r) => r.task)).toEqual([5]);
  });

  it("非八站的 skill 略過", () => {
    put({ "1": rec("fac-improve-spec", "2026-12-09T10:15:30Z"), "2": rec("other", "2026-12-09T10:15:30Z") });
    expect(readRuns(file).runs).toEqual([]);
  });

  it("壞的紀錄略過，好的照收", () => {
    put({
      "1": rec("fac-implement", "not a time"),
      "2": rec("fac-implement", null),
      "3": rec("fac-implement", 12345),
      "4": rec(7, "2026-12-09T10:15:30Z"),
      "5": "text",
      "6": null,
      "7": rec("fac-implement", "2026-12-09T10:15:30Z"),
    });
    expect(readRuns(file).runs.map((r) => r.task)).toEqual([7]);
  });

  it("結果的順序固定：任務、站", () => {
    put({
      "8": rec("fac-review", "2026-12-09T09:00:00Z"),
      "7": rec("fac-implement", "2026-12-09T09:00:00Z"),
      "10": rec("fac-implement", "2026-12-09T09:00:00Z"),
    });
    expect(readRuns(file).runs.map((r) => `${r.task}${r.station}`)).toEqual(["7實作", "8審查", "10實作"]);
  });
});

describe("readRuns 檔案", () => {
  it("檔案不在：沒有人在跑，ok: true 與空的 runs", () => {
    expect(readRuns(join(dir, "nope.json"))).toEqual({ ok: true, runs: [] });
  });

  it("內容壞掉回 ok: false", () => {
    put("{not json");
    expect(readRuns(file)).toEqual({ ok: false, runs: [] });
  });

  it("頂層不是物件回 ok: false", () => {
    put([]);
    expect(readRuns(file)).toEqual({ ok: false, runs: [] });
    put("null");
    expect(readRuns(file)).toEqual({ ok: false, runs: [] });
  });

  it("路徑是目錄回 ok: false", () => {
    mkdirSync(join(dir, "d"));
    expect(readRuns(join(dir, "d"))).toEqual({ ok: false, runs: [] });
  });

  it("空物件是 ok: true", () => {
    put({});
    expect(readRuns(file)).toEqual({ ok: true, runs: [] });
  });
});

describe("runs.ts 原始碼", () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "runs.ts"), "utf8");
  it("不讀 run log 檔名，也沒有目錄列表", () => {
    expect(src).not.toMatch(/readdirSync|lstatSync|\.jsonl/);
  });
  it("沒有寫入的呼叫", () => {
    expect(src).not.toMatch(/writeFile|appendFile|mkdir|unlink|rmSync|rename|copyFile|truncate|createWriteStream|symlink\(/);
  });
});
