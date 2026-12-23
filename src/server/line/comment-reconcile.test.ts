import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { STATIONS, type Station } from "../../shared/model.ts";
import type { RoundRead, TraceIndex } from "../local/traces.ts";
import type { IssueRef, TimelineEvent } from "../source/types.ts";
import { deriveLine } from "./derive.ts";
import { loadDispatchTable } from "./table.ts";

// 對帳：動作紀錄說某一站成功貼了 gh issue comment，歸站之後那一站就要有留言。
// 樣本取自 #2327、#2329 的真實時間線，時間沒改，帳號與內文去識別。

const table = loadDispatchTable(resolve(import.meta.dirname, "..", "..", ".."));

interface FixtureTool {
  name: string;
  input: string;
  started_at: string;
  denied: boolean;
  failed: boolean;
}
interface FixtureRound {
  id: string;
  started_at: string;
  duration_ms: number | null;
  tools: FixtureTool[];
}
interface Fixture {
  issue: number;
  account: string;
  labels: string[];
  state: "open" | "closed";
  timeline: TimelineEvent[];
  rounds: Partial<Record<Station, FixtureRound[]>>;
}

function load(name: string): Fixture {
  return JSON.parse(readFileSync(resolve(import.meta.dirname, "fixtures", name), "utf8")) as Fixture;
}

function roundOf(r: FixtureRound, noDuration: boolean): RoundRead {
  return {
    id: r.id, started_at: r.started_at, result: "success", turns: null, model: null, tokens: null, cost: null,
    blocked: null, duration_ms: noDuration ? null : r.duration_ms,
    tools: r.tools.map((t) => ({ ...t, input_truncated: false })),
  };
}

// noPeriods：所有輪都沒有長度，deriveLine 不會組出期間，等於只看標籤時間。
function stationsWithoutComment(f: Fixture, noPeriods: boolean): Station[] {
  const traces: TraceIndex = { get: (_t, s) => (f.rounds[s as Station] ?? []).map((r) => roundOf(r, noPeriods)) };
  const task: IssueRef = {
    number: f.issue, title: "樣本", body: "", state: f.state, labels: f.labels, created_at: "2026-12-21T17:00:00Z",
  };
  const line = deriveLine({
    task, timeline: f.timeline, pulls: [], table, dispatch: undefined, waiting: [], waiting_items: [],
    account: f.account, traces,
  });
  const missing: Station[] = [];
  for (const station of STATIONS) {
    const posted = (f.rounds[station] ?? []).some((r) =>
      r.tools.some((t) => t.input.startsWith("gh issue comment") && !t.denied && !t.failed),
    );
    if (!posted) continue;
    const view = line.stations.find((s) => s.station === station);
    if ((view?.comments.length ?? 0) < 1) missing.push(station);
  }
  return missing;
}

describe("留言歸站對帳", () => {
  for (const name of ["comment-timeline-2327.json", "comment-timeline-2329.json"]) {
    it(`${name}：成功貼過留言的站，至少有一則留言`, () => {
      expect(stationsWithoutComment(load(name), false)).toEqual([]);
    });
  }

  it("兩個樣本都有成功的 gh issue comment，不是空測試", () => {
    for (const name of ["comment-timeline-2327.json", "comment-timeline-2329.json"]) {
      const f = load(name);
      const ok = Object.values(f.rounds).flatMap((rs) => rs!.flatMap((r) => r.tools)).filter((t) => t.input.startsWith("gh issue comment") && !t.denied && !t.failed);
      expect(ok.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("被擋或失敗的 gh issue comment 不計", () => {
    const f = load("comment-timeline-2327.json");
    for (const rs of Object.values(f.rounds)) for (const r of rs!) for (const t of r.tools) t.denied = true;
    expect(stationsWithoutComment(f, false)).toEqual([]);
  });

  it("防退化：期間傳空陣列時，#2327 的分辨站對帳失敗", () => {
    expect(stationsWithoutComment(load("comment-timeline-2327.json"), true)).toContain("分辨");
  });
});
