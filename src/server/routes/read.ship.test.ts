import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pendingGates } from "../../shared/gate-notify.ts";
import { countByHandling, taskHandling, type HandlingCtx } from "../../shared/handling.ts";
import type { GateSettings, PollResponse, Task } from "../../shared/model.ts";
import { waitingLine } from "../../shared/waitingLine.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { readDispatchWaiting, type WaitingRecord } from "../local/dispatch-waiting.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, PullInfo, TimelineEvent } from "../source/types.ts";
import { toTask, type LineContext } from "./read.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const table = loadDispatchTable(ROOT);

const LABELED = "2026-12-04T09:00:00Z";
const MERGED = "2026-12-04T11:00:00Z";
const AFTER = "2026-12-04T11:05:00Z";

const issue = (o: Partial<IssueRef> = {}): IssueRef => ({
  number: 7,
  title: "範例",
  body: "",
  state: "open",
  labels: ["fac-evidence"],
  created_at: "2026-12-04T08:00:00Z",
  ...o,
});

const pull = (o: Partial<PullInfo> = {}): PullInfo => ({
  number: 70,
  title: "範例 PR",
  body: "",
  branch: "task/7",
  state: "merged",
  merged_at: MERGED,
  head_sha: "a".repeat(40),
  ci: "success",
  reviews: [],
  comments: [],
  ...o,
}) as PullInfo;

const timeline: TimelineEvent[] = [
  { type: "labeled", label: "fac-in-pr", at: "2026-12-04T08:30:00Z", actor: "seed-owner" },
  { type: "unlabeled", label: "fac-in-pr", at: LABELED, actor: "seed-owner" },
  { type: "labeled", label: "fac-evidence", at: LABELED, actor: "seed-owner" },
];

interface Over {
  issue?: Partial<IssueRef>;
  pulls?: PullInfo[];
  record?: Partial<WaitingRecord>;
  running?: "上線" | "驗證";
  timeline?: TimelineEvent[];
}

function build(o: Over = {}): Task {
  const i = issue(o.issue);
  const line: LineContext = {
    table,
    account: "seed-owner",
    dispatchRecords: () => ({}),
    traces: () => ({ get: () => [] }),
    runningTasks: () => new Set(o.running ? [i.number] : []),
    runningStations: () => new Map(o.running ? [[i.number, o.running]] : []),
    waitingRecords: () =>
      o.record
        ? { [i.number]: { number: i.number, label: "fac-evidence", code: "worker-failed", human: false, reason: "上線站的工人失敗", at: AFTER, ...o.record } as WaitingRecord }
        : {},
  };
  return toTask(i, o.timeline ?? timeline, o.pulls ?? [pull()], [], line, line.traces());
}

const settings = (value: "auto" | "stop"): HandlingCtx => ({
  settings: {
    status: "ok",
    gates: [],
    presets: [],
    cells: { requirements: value, design: value, tasks: value, review: value, verify: value },
    reviewed_label: "fac-gate-reviewed",
  } as unknown as GateSettings,
  parent: () => null,
});

describe("toTask：合併過、還沒關的任務", () => {
  it("等上線：上線框、待派工、從合併時間起算、沒有等廠主的項目", () => {
    const t = build();
    expect(t.place).toMatchObject({ box: "上線", state: "queued", since: MERGED, ship: "waiting", blocker_station: false });
    expect(t.line.current).toBe("上線");
    expect(t.line.stations.find((s) => s.station === "上線")?.current).toBe(true);
    expect(t.line.waiting).toEqual([]);
    expect(t.line.waiting_items).toEqual([]);
  });

  it("上線中：上線框、進行中", () => {
    const t = build({ running: "上線" });
    expect(t.place).toMatchObject({ box: "上線", state: "running", since: MERGED, ship: "running" });
    expect(t.line.waiting_items).toEqual([]);
  });

  it("在跑的是別的站：等上線，待派工", () => {
    expect(build({ running: "驗證" }).place).toMatchObject({ box: "上線", state: "queued", ship: "waiting" });
  });

  it("上線沒成功：上線框、等廠主，一條親自決定的項目", () => {
    const t = build({ record: {} });
    expect(t.place).toMatchObject({ box: "上線", state: "waiting", since: MERGED, ship: "failed" });
    expect(t.line.waiting).toEqual(["上線沒成功，看留言"]);
    expect(t.line.waiting_items).toEqual([{ kind: "other", text: "上線沒成功，看留言", hold: true }]);
  });

  it("上線沒成功之後工人又在跑：改成上線中", () => {
    const t = build({ record: {}, running: "上線" });
    expect(t.place).toMatchObject({ state: "running", ship: "running" });
    expect(t.line.waiting).toEqual([]);
  });

  it("紀錄的標籤不是 fac-evidence：不算上線沒成功", () => {
    expect(build({ record: { label: "fac-ready" } }).place?.ship).toBe("waiting");
  });

  it("PR 沒有合併時間：起算時間照原本的標籤時間", () => {
    expect(build({ pulls: [pull({ merged_at: undefined })] }).place).toMatchObject({ box: "上線", since: LABELED, ship: "waiting" });
  });

  it("兩個 PR 照舊是異常", () => {
    const t = build({ pulls: [pull(), pull({ number: 71, state: "open", merged_at: undefined })] });
    expect(t.place?.box).toBe("異常");
    expect(t.place && "ship" in t.place).toBe(false);
    expect(t.line.waiting).toContain("看證據，然後合併或退回");
  });

  it("換成 fac-needs-decision：待裁決，來源是上線", () => {
    const t = build({
      issue: { labels: ["fac-needs-decision"] },
      timeline: [
        ...timeline,
        { type: "unlabeled", label: "fac-evidence", at: AFTER, actor: "seed-owner" },
        { type: "labeled", label: "fac-needs-decision", at: AFTER, actor: "seed-owner" },
      ],
    });
    expect(t.place).toMatchObject({ box: "待裁決", stopped_from: "上線" });
    expect(t.place && "ship" in t.place).toBe(false);
  });

  it("關掉的任務沒有位置、沒有等廠主的項目", () => {
    const t = build({ issue: { state: "closed" } });
    expect(t.place).toBeNull();
    expect(t.line.waiting).toEqual([]);
  });

  it("PR 還開著的任務跟原本一樣", () => {
    const t = build({ pulls: [pull({ state: "open", merged_at: undefined })] });
    expect(t.place).toMatchObject({ box: "驗證關卡", state: "waiting" });
    expect(t.place && "ship" in t.place).toBe(false);
    expect(t.line.waiting).toEqual(["看證據，然後合併或退回"]);
  });
});

describe("筆數：關卡自動與親自都一樣", () => {
  it.each(["auto", "stop"] as const)("%s：等上線、上線中不算待決定，不發要決定的通知，沒有第三行", (value) => {
    const ctx = settings(value);
    for (const t of [build(), build({ running: "上線" })]) {
      expect(pendingGates([t], ctx)).toEqual([]);
      expect(waitingLine(t, taskHandling(t, ctx))).toBeNull();
    }
  });

  it.each(["auto", "stop"] as const)("%s：上線沒成功是親自決定", (value) => {
    const ctx = settings(value);
    const t = build({ record: { code: "main-diverged" } });
    expect(taskHandling(t, ctx)).toBe("owner");
    expect(countByHandling([t], ctx)).toEqual({ owner: 1, parked: 0, auto: 0 });
    expect(pendingGates([t], ctx)).toMatchObject([{ gate: "驗證關卡", handling: "owner" }]);
    expect(waitingLine(t, "owner")).toBe("上線沒成功，看留言");
  });
});

describe("初始資料", () => {
  const SEED = join(ROOT, "seed");
  const read = async (q: string) => {
    const app = createApp({
      port: 4870,
      repo: "a/b",
      source: "seed",
      hasCredential: () => false,
      webRoot: "/nonexistent",
      now: () => "2026-12-04T12:00:00Z",
      seedDir: SEED,
      reader: createSeedSource(SEED),
      line: {
        table,
        account: "seed-owner",
        dispatchRecords: () => ({}),
        traces: () => ({ get: () => [] }),
        waitingRecords: () => readDispatchWaiting(join(SEED, "dispatch-waiting.json")),
      },
    });
    const res = await app.request(`/api/poll${q}`, { headers: { Host: "127.0.0.1:4870" } });
    return ((await res.json()) as PollResponse).tasks;
  };

  it("#9840 依序是驗證關卡（合併中）、等上線、上線中；#9841 上線沒成功", async () => {
    const script = "ok,change:ship-waiting,change:ship-running";
    const at = async (step: number) => (await read(`?step=${step}&seed-script=${script}&open=9840`)).find((t) => t.number === 9840);
    expect((await at(1))?.place).toMatchObject({ box: "驗證關卡", state: "queued" });
    expect((await at(2))?.place).toMatchObject({ box: "上線", state: "queued", ship: "waiting" });
    expect((await at(3))?.place).toMatchObject({ box: "上線", state: "running", ship: "running" });
    expect((await read("")).find((t) => t.number === 9841)?.place).toMatchObject({ box: "上線", state: "waiting", ship: "failed" });
  }, 30_000);
});
