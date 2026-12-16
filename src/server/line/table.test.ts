import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadDispatchTable, stationOfSkill, STATION_SKILL, tableFromEntries } from "./table.ts";

const REPO = resolve(import.meta.dirname, "..", "..", "..");

describe("skill 對站", () => {
  it("fac-intake 與 fac-triage 都回分辨", () => {
    expect(stationOfSkill("fac-intake")).toBe("分辨");
    expect(stationOfSkill("fac-triage")).toBe("分辨");
  });
  it("其餘照站的 skill 反查，認不得回 null，站的清單沒有入口", () => {
    expect(stationOfSkill("fac-monitor")).toBe("監控");
    expect(stationOfSkill("fac-improve-triage")).toBeNull();
    expect(Object.keys(STATION_SKILL)).toHaveLength(7);
  });
});

describe("派工表", () => {
  it("對這個 repo 的 dispatch.py 真的跑一次，標籤集合等於 DISPATCH 的鍵", () => {
    const table = loadDispatchTable(REPO);
    const keys = JSON.parse(
      execFileSync(
        "python3",
        ["-I", "-c", "import sys,json;sys.dont_write_bytecode=True;sys.path.insert(0,sys.argv[1]);import dispatch;print(json.dumps([k for k in dispatch.DISPATCH if k]))", join(REPO, ".factory")],
        { encoding: "utf8" },
      ),
    ) as string[];
    expect([...table.statusLabels].sort()).toEqual([...keys].sort());
    expect(table.statusLabels.size).toBeGreaterThan(5);
  });

  it("local_path 沒有 dispatch.py 就丟錯", () => {
    const dir = mkdtempSync(join(tmpdir(), "no-dispatch-"));
    expect(() => loadDispatchTable(dir)).toThrow(/dispatch\.py/);
    mkdirSync(join(dir, ".factory"));
    expect(() => loadDispatchTable(dir)).toThrow(/dispatch\.py/);
  });

  it("dispatch.py 壞掉也丟錯，不留下 __pycache__", () => {
    const dir = mkdtempSync(join(tmpdir(), "bad-dispatch-"));
    mkdirSync(join(dir, ".factory"));
    writeFileSync(join(dir, ".factory", "dispatch.py"), "raise SystemExit(3)\n");
    expect(() => loadDispatchTable(dir)).toThrow();
  });

  it("標籤對站：照 design B3 那張表", () => {
    const t = loadDispatchTable(REPO);
    expect(t.nodeOf("fac-triage")).toEqual({ kind: "station", station: "分辨" });
    expect(t.nodeOf("fac-needs-spec")).toEqual({ kind: "station", station: "規格" });
    expect(t.nodeOf("fac-ready")).toEqual({ kind: "station", station: "實作" });
    expect(t.nodeOf("fac-in-pr")).toEqual({ kind: "station", station: "審查" });
    expect(t.nodeOf("fac-review-clean")).toEqual({ kind: "station", station: "驗證" });
    expect(t.nodeOf("fac-review-flagged")).toEqual({ kind: "station", station: "驗證" });
    expect(t.nodeOf("fac-evidence")).toEqual({ kind: "station", station: "驗證" });
    for (const l of ["fac-needs-info", "fac-needs-decision", "fac-wont-do"]) {
      expect(t.nodeOf(l)).toEqual({ kind: "stop", label: l, in_table: true });
    }
  });

  it("表外的標籤當停靠點，標表外", () => {
    const t = tableFromEntries({
      "": ["fac-intake", ""],
      "fac-new-thing": [null, "新的"],
      "fac-odd": ["fac-unheard", ""],
    });
    expect(t.nodeOf("fac-new-thing")).toEqual({ kind: "stop", label: "fac-new-thing", in_table: false });
    expect(t.nodeOf("fac-odd")).toEqual({ kind: "stop", label: "fac-odd", in_table: false });
    expect(t.statusLabels.has("")).toBe(false);
    expect(t.statusLabels.has("fac-new-thing")).toBe(true);
  });
});
