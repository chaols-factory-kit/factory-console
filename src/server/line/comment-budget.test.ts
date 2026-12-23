import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTraceIndexCache, type ParsedTrace, type ReadTraceFile } from "../local/traces.ts";
import type { IssueRef, TimelineEvent } from "../source/types.ts";
import { attributeComments } from "./comments.ts";
import { deriveLine } from "./derive.ts";
import { loadDispatchTable } from "./table.ts";

const table = loadDispatchTable(resolve(import.meta.dirname, "..", "..", ".."));
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("留言歸站的請求預算", () => {
  it("跑一次 deriveLine（含期間組裝）前後，讀檔次數相同", () => {
    const dir = mkdtempSync(join(tmpdir(), "comment-budget-"));
    dirs.push(dir);
    writeFileSync(join(dir, "a.json"), "[]");
    writeFileSync(join(dir, "b.json"), "[]");
    let reads = 0;
    const readFile: ReadTraceFile = (): ParsedTrace => {
      reads += 1;
      return [
        {
          spanId: "s1", kind: "root", parent: null, tool: null, failed: false,
          root: {
            task: 1, station: "分辨",
            round: {
              id: "s1", started_at: "2026-12-21T17:34:30.461Z", result: "success", turns: 1, model: "m",
              tokens: 1, cost: 1, blocked: 0, duration_ms: 18703,
            },
          },
        },
      ];
    };
    const index = createTraceIndexCache(dir, readFile).get();
    const before = reads;
    expect(before).toBeGreaterThan(0);

    const timeline: TimelineEvent[] = [
      { type: "labeled", label: "fac-triage", at: "2026-12-21T17:14:19Z", actor: "o" },
      { type: "commented", body: "路線說明", at: "2026-12-21T17:34:46Z", actor: "o" },
    ];
    const task: IssueRef = { number: 1, title: "t", body: "", state: "open", labels: ["fac-triage"], created_at: "2026-12-21T17:00:00Z" };
    const line = deriveLine({ task, timeline, pulls: [], table, dispatch: undefined, waiting: [], waiting_items: [], account: "o", traces: index });

    expect(reads).toBe(before);
    // 期間真的有組出來：這則留言歸到分辨站，而且不是推定。
    expect(line.stations[0]!.comments[0]).toMatchObject({ station: "分辨", presumed: false });
  });

  it("attributeComments 不讀檔也不打網路", () => {
    const src = readFileSync(resolve(import.meta.dirname, "comments.ts"), "utf8");
    expect(src).not.toMatch(/from "node:|fetch\(|readFile|readTrace|child_process/);
    // 參數是資料，不是函式。
    const out = attributeComments([], [], table, null, []);
    expect(out).toEqual([]);
  });
});
