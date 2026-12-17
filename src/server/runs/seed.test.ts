import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearFsCache } from "../local/fs-cache.ts";
import { listSeedRuns, readSeedRunLog } from "./seed.ts";

const dirs: string[] = [];
afterEach(() => {
  clearFsCache();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const TOKEN = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6";
const S1 = "20260101-100000-fac-implement-5";
const S2 = "20260101-110000-fac-implement-5";
const S3 = "20260101-120000-fac-review-5";

function seed(index: unknown, files: Record<string, string> = {}): string {
  const d = mkdtempSync(join(tmpdir(), "run-seed-"));
  dirs.push(d);
  mkdirSync(join(d, "run-logs"));
  writeFileSync(join(d, "run-logs", "index.json"), typeof index === "string" ? index : JSON.stringify(index));
  for (const [n, b] of Object.entries(files)) writeFileSync(join(d, "run-logs", n), b);
  return d;
}

const entry = (file: string, over: Record<string, unknown> = {}) => ({
  file,
  station: "實作",
  started_at: "2026-01-01T10:00:00.000Z",
  result: "success",
  log: "saved",
  ...over,
});

describe("真的 seed/run-logs/", () => {
  const REAL = join(import.meta.dirname, "..", "..", "..", "seed");
  const ok = (task: number, n: number) => {
    const r = readSeedRunLog(REAL, task, n);
    if (r?.status !== "ok") throw new Error(`#${task} 第 ${n} 輪應該是 ok`);
    return r;
  };

  it("沒有容器、有多輪存檔（112）：最新在前，各輪讀得到", () => {
    const list = listSeedRuns(REAL, 112);
    if (list.status !== "ok") throw new Error("expected ok");
    expect(list.runs.map((r) => r.n)).toEqual([3, 2, 1]);
    expect(list.runs.every((r) => r.log === "saved")).toBe(true);
    expect(new Set(list.runs.map((r) => r.result)).size).toBeGreaterThan(1);
    expect(ok(112, 3).lines.length).toBeGreaterThan(0);
  });

  it("有輪的紀錄而沒有 log 檔（113）", () => {
    const list = listSeedRuns(REAL, 113);
    if (list.status !== "ok") throw new Error("expected ok");
    expect(list.runs.map((r) => r.log)).toEqual(["none"]);
    expect(readSeedRunLog(REAL, 113, 1)).toEqual({ status: "none" });
  });

  it("完全沒有存檔也沒有容器（114）", () => {
    expect(listSeedRuns(REAL, 114)).toEqual({ status: "ok", runs: [], more: false });
  });

  it("讀不到 Docker 而有存檔（109）", () => {
    const list = listSeedRuns(REAL, 109);
    if (list.status !== "ok") throw new Error("expected ok");
    expect(list.runs.length).toBeGreaterThan(0);
    expect(ok(109, 1).lines.length).toBeGreaterThan(0);
  });

  it("超過 200 行、很長的一行、空的、讀不到（115）", () => {
    const list = listSeedRuns(REAL, 115);
    if (list.status !== "ok") throw new Error("expected ok");
    expect(list.runs.map((r) => [r.n, r.log])).toEqual([
      [4, "unreadable"],
      [3, "saved"],
      [2, "saved"],
      [1, "saved"],
    ]);
    const many = ok(115, 1);
    expect(many.lines).toHaveLength(200);
    expect(many.total).toBeGreaterThan(200);
    expect(Math.max(...ok(115, 2).lines.map((l) => l.text.length))).toBeGreaterThan(1000);
    expect(readSeedRunLog(REAL, 115, 3)).toEqual({ status: "empty" });
    expect(readSeedRunLog(REAL, 115, 4)?.status).toBe("unreadable");
  });

  it("帶像憑證字串的存檔（116）：輸出看不到原字串", () => {
    const out = JSON.stringify(ok(116, 1));
    expect(out).not.toContain("synthetic-value-for-masking-demo");
    expect(out).toContain("[已遮]");
  });

  it("contract.json 的 allowance 多了輪的時間欄，原有的項目沒少", () => {
    const c = JSON.parse(readFileSync(join(REAL, "..", ".factory", "contract.json"), "utf8")) as {
      allowance: { kind: string; value: string }[];
    };
    const values = c.allowance.map((a) => a.value);
    for (const v of [".container-row .container-meta", ".log-at", ".loading-screen", ".age-badge", ".mc-age"]) {
      expect(values).toContain(v);
    }
    expect(values).toContain(".saved-run-time");
    expect(values).toContain(".saved-log-time");
  });
});

describe("seed 版", () => {
  it("六種情況都讀得到，n 依位置補，最新在前", () => {
    const d = seed(
      {
        "5": [
          entry(S1),
          entry(S2, { result: "failure", log: "none" }),
          entry(S3, { station: "審查", log: "unreadable" }),
        ],
        "6": [entry("20260101-100000-fac-implement-6")],
      },
      {
        [`${S1}.log`]: "10:00:00  hello\n",
        "20260101-100000-fac-implement-6.log": "",
      },
    );
    const list = listSeedRuns(d, 5);
    if (list.status !== "ok") throw new Error("expected ok");
    expect(list.runs.map((r) => [r.n, r.log])).toEqual([
      [3, "unreadable"],
      [2, "none"],
      [1, "saved"],
    ]);
    expect(readSeedRunLog(d, 5, 1)?.status).toBe("ok");
    expect(readSeedRunLog(d, 5, 2)).toEqual({ status: "none" });
    expect(readSeedRunLog(d, 5, 3)?.status).toBe("unreadable");
    expect(readSeedRunLog(d, 6, 1)).toEqual({ status: "empty" });
    expect(readSeedRunLog(d, 5, 4)).toBeNull();
    expect(listSeedRuns(d, 99)).toEqual({ status: "ok", runs: [], more: false });
  });

  it("超過 200 行與很長的一行", () => {
    const many = Array.from({ length: 250 }, (_, i) => `l${i}`).join("\n");
    const d = seed({ "5": [entry(S1), entry(S2)] }, { [`${S1}.log`]: many, [`${S2}.log`]: "w".repeat(30000) });
    const a = readSeedRunLog(d, 5, 1);
    if (a?.status !== "ok") throw new Error("expected ok");
    expect(a.lines).toHaveLength(200);
    expect(a.total).toBe(250);
    const b = readSeedRunLog(d, 5, 2);
    if (b?.status !== "ok") throw new Error("expected ok");
    expect(b.lines[0]!.text.length).toBeLessThan(30000);
  });

  it("seed 檔裡像憑證的字串在輸出裡已遮", () => {
    const d = seed({ "5": [entry(S1)] }, { [`${S1}.log`]: `10:00:00  GH_TOKEN=abc123 ${TOKEN}\n` });
    const r = readSeedRunLog(d, 5, 1);
    expect(JSON.stringify(r)).not.toContain(TOKEN);
    expect(JSON.stringify(r)).toContain("[已遮]");
  });

  it("檔名不合樣式、index 壞掉：unreadable，不讀檔", () => {
    const read = vi.fn();
    const bad = seed({ "5": [entry("../../etc/passwd")] });
    expect(listSeedRuns(bad, 5).status).toBe("unreadable");
    expect(readSeedRunLog(bad, 5, 1, read)?.status).toBe("unreadable");
    const broken = seed("{not json");
    expect(listSeedRuns(broken, 5).status).toBe("unreadable");
    expect(read).not.toHaveBeenCalled();
  });
});
