import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { MachineRow, MachinesResponse } from "../../shared/machines.ts";
import type { StandingRuns, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchOutcomePath, readDispatchOutcome } from "../../server/local/dispatch-outcome.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { readMachines } from "../../server/local/machines.ts";
import { readRuns } from "../../server/local/runs.ts";
import { machineFiles, standingDirs } from "../../server/main.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { computeCards } from "./cells.ts";

// 有輔機時的進行中卡（specs/multi-machine tasks 2.1）。

const NOW = "2026-01-10T12:00:00Z";

function running(number: number): Task {
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}
const SIX = [1, 2, 3, 4, 5, 6].map(running);

const row = (key: string, label: string, over: Partial<MachineRow> = {}): MachineRow => ({
  key,
  label,
  state: "ok",
  slots: 4,
  running: 0,
  last_seen: null,
  stale: false,
  cpu: null,
  memory: null,
  ...over,
});
const main = (over: Partial<MachineRow> = {}) => row("main", "主機", over);
const one = (over: Partial<MachineRow> = {}) => row("h0", "輔機", over);
const onHelper = (machine: string, ...tasks: number[]) => tasks.map((task) => ({ task, machine }));

const two = (over: Partial<MachineRow> = {}): MachinesResponse => ({
  machines: [main(), one({ running: 2, ...over })],
  tasks: onHelper("h0", 5, 6),
});

// 每一筆都有開始時間；站的平常時間 1 小時，#1 與 #5 跑了很久。
const RUNS: StandingRuns = {
  ok: true,
  max: 5,
  typical: { 實作: 3_600_000 },
  runs: SIX.map((t) => ({
    task: t.number,
    station: "實作",
    started_at: t.number === 1 || t.number === 5 ? "2026-01-10T09:30:00Z" : "2026-01-10T11:50:00Z",
  })),
} as unknown as StandingRuns;

const card = (tasks: Task[], machines: MachinesResponse | null | undefined, runs: StandingRuns | null = RUNS) =>
  computeCards(tasks, NOW, runs, { phase: "loading" }, undefined, undefined, machines).find((c) => c.key === "running")!;
const texts = (c: ReturnType<typeof card>) => c.machines?.map((p) => p.text);

describe("computeCards：有輔機", () => {
  it("兩台都正常：6 /8、主機 4・輔機 2", () => {
    const c = card(SIX, two());
    expect([c.count, c.max]).toEqual([6, 8]);
    expect(texts(c)).toEqual(["主機 4", "輔機 2"]);
    expect(c.machines?.some((p) => p.bad)).toBe(false);
    expect(c.slow).toBe(2);
    expect(c.items).toHaveLength(6);
  });

  it("輔機連不上：筆數、上限、比平常久、清單都不算那一台，那一段是紅字", () => {
    const c = card(SIX, two({ state: "lost" }));
    expect([c.count, c.max, c.slow]).toEqual([4, 4, 1]);
    expect(c.machines?.map((p) => [p.text, p.bad])).toEqual([
      ["主機 4", false],
      ["輔機連不上", true],
    ]);
    expect(c.items.map((i) => i.number).sort()).toEqual([1, 2, 3, 4]);
  });

  it.each([
    ["loading", "輔機讀取中"],
    ["unreadable", "輔機讀取失敗"],
  ] as const)("%s：寫「%s」，位子照算，不是紅字", (state, text) => {
    const c = card(SIX, two({ state }));
    expect([c.count, c.max]).toEqual([6, 8]);
    expect(c.machines?.[1]).toMatchObject({ text, bad: false });
  });

  it("主機總數 5 加輔機 1，上限是 6", () => {
    expect(card(SIX, { machines: [main({ slots: 5 }), one({ slots: 1 })], tasks: onHelper("h0", 6) }).max).toBe(6);
  });

  it("位子 0 而且沒有工人：輔機不派工，上限不加", () => {
    const c = card(SIX.slice(0, 4), { machines: [main(), one({ slots: 0 })], tasks: [] });
    expect([c.count, c.max]).toEqual([4, 4]);
    expect(texts(c)).toEqual(["主機 4", "輔機不派工"]);
  });

  it("位子 0 但還有工人在跑：照寫筆數", () => {
    expect(texts(card(SIX, two({ slots: 0 })))).toEqual(["主機 4", "輔機 2"]);
    expect(texts(card([], { machines: [main(), one({ slots: 0, running: 1 })], tasks: [] }))).toEqual(["主機 0", "輔機 0"]);
  });

  it("任一台位子數是 null 就不寫上限，不拿 runs.max 頂替", () => {
    expect(card(SIX, { ...two(), machines: [main({ slots: null }), one()] }).max).toBeNull();
  });

  it("沒有任何任務在跑：各台寫 0", () => {
    const c = card([], { machines: [main(), one()], tasks: [] });
    expect([c.count, c.max]).toEqual([0, 8]);
    expect(texts(c)).toEqual(["主機 0", "輔機 0"]);
  });

  it("兩台以上輔機：用各台的稱呼，英文字母後面空一格", () => {
    const c = card(SIX, {
      machines: [main(), row("h0", "輔機 A"), row("h1", "輔機 B", { state: "lost" })],
      tasks: [...onHelper("h0", 4), ...onHelper("h1", 5, 6)],
    });
    expect([c.count, c.max]).toEqual([4, 8]);
    expect(texts(c)).toEqual(["主機 3", "輔機 A 1", "輔機 B 連不上"]);
    const other = card([], { machines: [main(), row("h0", "輔機 A", { state: "loading" }), row("h1", "輔機 B", { slots: 0 })], tasks: [] });
    expect(texts(other)).toEqual(["主機 0", "輔機 A 讀取中", "輔機 B 不派工"]);
  });

  it("站內時間讀不到：上限與每一台照寫", () => {
    const c = card(SIX, two(), null);
    expect([c.count, c.max, c.failed]).toEqual([6, 8, true]);
    expect(texts(c)).toEqual(["主機 4", "輔機 2"]);
  });

  it("其他三張卡不受影響", () => {
    const rest = (m: MachinesResponse | null) =>
      computeCards(SIX, NOW, RUNS, { phase: "loading" }, undefined, undefined, m).filter((c) => c.key !== "running");
    expect(rest(two({ state: "lost" }))).toEqual(rest(null));
  });
});

describe("computeCards：沒有輔機", () => {
  it.each([
    ["null", null],
    ["空清單", { machines: [], tasks: [] }],
  ] as const)("機器清單是%s：輸出跟沒傳一樣", (_name, machines) => {
    expect(computeCards(SIX, NOW, RUNS, { phase: "loading" }, undefined, undefined, machines as MachinesResponse | null)).toEqual(
      computeCards(SIX, NOW, RUNS),
    );
    expect(card(SIX, machines as MachinesResponse | null).max).toBe(5);
    expect(card(SIX, machines as MachinesResponse | null)).not.toHaveProperty("machines");
  });
});

// 預覽的初始資料：驗證站錄的就是這幾種。
describe("computeCards：預覽情境", () => {
  const ROOT = resolve(import.meta.dirname, "..", "..", "..");
  const seedDir = join(ROOT, "seed");

  async function seeded(name: string, numbers: number[]) {
    const o = { source: "seed" as const, local_path: ROOT, seedDir };
    const dirs = standingDirs({ source: "seed", local_path: ROOT }, ROOT);
    const app = createApp({
      port: 4871,
      repo: "a/b",
      source: "seed",
      hasCredential: () => false,
      webRoot: "/nonexistent",
      reader: createSeedSource(seedDir),
      standing: dirs,
      line: {
        table: loadDispatchTable(ROOT),
        account: "seed-owner",
        dispatchRecords: () => readDispatchState(dispatchStatePath(o)),
        dispatchOutcomes: () => readDispatchOutcome(dispatchOutcomePath(o)),
        traces: () => ({ get: () => [] }),
        runningTasks: () => new Set(readRuns(dirs.runningFile).runs.map((r) => r.task)),
      },
    });
    const get = async (path: string) => (await app.request(path, { headers: { Host: "127.0.0.1:4871" } })).json();
    const all = ((await get("/api/tasks")) as { tasks: Task[] }).tasks;
    const runs = (await get("/api/standing/runs")) as StandingRuns;
    const now = readFileSync(join(seedDir, "now.txt"), "utf8").trim();
    const tasks = all.filter((t) => numbers.includes(t.number));
    const machines = readMachines({
      files: machineFiles({ source: "seed", local_path: ROOT }, ROOT),
      nowMs: Date.parse(now),
      visible: new Set(numbers),
      scenarioFile: join(seedDir, "machines", `${name}.json`),
    });
    return computeCards(tasks, now, runs, { phase: "loading" }, undefined, undefined, machines).find((c) => c.key === "running")!;
  }

  const SEEDED = [121, 122, 812, 2393, 9702, 9704];
  const MAIN_ONLY = [121, 122, 812, 9702];

  it.each([
    ["two", SEEDED, 6, 9, ["主機 4", "輔機 2"]],
    ["lost", SEEDED, 4, 5, ["主機 4", "輔機連不上"]],
    ["three", SEEDED, 6, 13, ["主機 4", "輔機 A 1", "輔機 B 1"]],
    ["three-lost", SEEDED, 5, 9, ["主機 4", "輔機 A 1", "輔機 B 連不上"]],
    ["loading", MAIN_ONLY, 4, 9, ["主機 4", "輔機讀取中"]],
    ["unreadable", SEEDED, 6, 9, ["主機 4", "輔機讀取失敗"]],
    ["parked", MAIN_ONLY, 4, 5, ["主機 4", "輔機不派工"]],
    ["full", SEEDED, 6, 6, ["主機 5", "輔機 1"]],
  ] as const)("%s", async (name, numbers, count, max, parts) => {
    const c = await seeded(name, [...numbers]);
    expect([c.count, c.max]).toEqual([count, max]);
    expect(texts(c)).toEqual(parts);
  });

  it("lost：清單沒有輔機的任務", async () => {
    const c = await seeded("lost", SEEDED);
    expect(c.items.map((i) => i.number)).not.toContain(2393);
    expect(c.items.map((i) => i.number)).not.toContain(9704);
  });
});
