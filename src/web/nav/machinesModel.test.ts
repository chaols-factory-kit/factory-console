import { describe, expect, it } from "vitest";
import type { MachineRow, MachinesResponse } from "../../shared/machines.ts";
import type { UsageResponse } from "../../shared/model.ts";
import { hhmm } from "../usage/format.ts";
import { machinesModel, usageMenuModel, type MachineLine } from "./usageMenuModel.ts";

const usage = (over: Partial<UsageResponse> = {}): UsageResponse => ({
  cooldown: { ok: true, minutes_left: 0 },
  workers: { ok: true, runs: [], limit: 4 },
  quota: {
    rest: { state: "ok", remaining: 4100, limit: 5000, reset_at: "2026-12-11T11:40:00Z" },
    graphql: { state: "ok", remaining: 4900, limit: 5000, reset_at: "2026-12-11T11:40:00Z" },
  },
  claude: { ok: true, today: { cost: 170, tokens: 396_000_000 }, avg7: null },
  machine: { ok: true, cpu: { now: 78, avg: 70, minutes: 5 }, memory: { percent: 42, used_gb: 6.7, total_gb: 16 } },
  ...over,
});

const row = (key: string, over: Partial<MachineRow> = {}): MachineRow => ({
  key,
  label: key === "main" ? "主機" : "輔機",
  state: "ok",
  slots: 4,
  running: key === "main" ? 4 : 2,
  last_seen: null,
  stale: false,
  cpu: key === "main" ? null : 39,
  memory: key === "main" ? null : 31,
  ...over,
});

const two = (helper: Partial<MachineRow> = {}, main: Partial<MachineRow> = {}): MachinesResponse => ({
  machines: [row("main", main), row("h0", helper)],
  tasks: [],
});

function lines(m: MachinesResponse, u: UsageResponse | null = usage(), stale = false): MachineLine[] {
  const model = machinesModel(m, u, stale);
  if (model === null) throw new Error("應該要有機器那一區");
  return model.lines;
}
const texts = (l: MachineLine): string[] => (l.whole ? [l.whole.text] : l.cells.map((c) => c.text));

describe("machinesModel：要不要畫", () => {
  it("還沒讀到、沒有輔機：null（照單台）", () => {
    expect(machinesModel(null, usage(), false)).toBeNull();
    expect(machinesModel({ machines: [], tasks: [] }, usage(), false)).toBeNull();
  });
  it("主機在最上面，幾台就幾列", () => {
    const three: MachinesResponse = {
      machines: [row("main"), row("h0", { label: "輔機 A" }), row("h1", { label: "輔機 B" })],
      tasks: [],
    };
    expect(lines(three).map((l) => l.label)).toEqual(["主機", "輔機 A", "輔機 B"]);
  });
});

describe("machinesModel：每一種列", () => {
  it("兩台正常：主機的 CPU、記憶體用 usage.machine，輔機用那一列", () => {
    const [main, helper] = lines(two());
    expect(texts(main!)).toEqual(["4 / 4", "78%", "42%"]);
    expect(texts(helper!)).toEqual(["2 / 4", "39%", "31%"]);
    expect(main!.cells.map((c) => c.pct)).toEqual([100, 78, 42]);
    expect(helper!.cells.map((c) => c.pct)).toEqual([50, 39, 31]);
  });
  it("滿位的工人是藍色；CPU、記憶體照門檻變色", () => {
    const hot = usage({ machine: { ok: true, cpu: { now: 80, avg: 80, minutes: 5 }, memory: { percent: 79, used_gb: 12, total_gb: 16 } } });
    const [main, helper] = lines(two({ cpu: 95, memory: 80 }), hot);
    expect(main!.cells.map((c) => c.tone)).toEqual(["normal", "warn", "normal"]);
    expect(helper!.cells.map((c) => c.tone)).toEqual(["normal", "full", "warn"]);
  });
  it("連不上：三欄併一格，寫最後看到；沒有時間只寫連不上", () => {
    const at = "2026-12-03T20:15:00Z";
    expect(lines(two({ state: "lost", last_seen: at }))[1]!.whole).toEqual({ kind: "lost", text: `連不上，最後看到 ${hhmm(at)}` });
    expect(lines(two({ state: "lost", last_seen: null }))[1]!.whole).toEqual({ kind: "lost", text: "連不上" });
  });
  it("讀取中、讀取失敗：三欄併一格，不寫成連不上", () => {
    expect(lines(two({ state: "loading" }))[1]!.whole).toEqual({ kind: "loading", text: "讀取中" });
    expect(lines(two({ state: "unreadable" }))[1]!.whole).toEqual({ kind: "unreadable", text: "讀取失敗" });
  });
  it("位子 0 而且沒有工人在跑：工人格寫不派工、不畫條，CPU、記憶體照常", () => {
    const helper = lines(two({ slots: 0, running: 0 }))[1]!;
    expect(texts(helper)).toEqual(["不派工", "39%", "31%"]);
    expect(helper.cells[0]!.pct).toBeNull();
  });
  it("位子 0 但還有工人在跑：照寫正在跑", () => {
    expect(texts(lines(two({ slots: 0, running: 1 }))[1]!)[0]).toBe("1 / 0");
  });
  it("過舊：CPU、記憶體寫過舊、不畫條，工人照寫", () => {
    const helper = lines(two({ stale: true }))[1]!;
    expect(texts(helper)).toEqual(["2 / 4", "過舊", "過舊"]);
    expect(helper.cells.map((c) => c.pct)).toEqual([50, null, null]);
  });
  it("cpu、memory、running、slots 是 null：那一格寫讀取失敗", () => {
    expect(texts(lines(two({ cpu: null }))[1]!)).toEqual(["2 / 4", "讀取失敗", "31%"]);
    expect(texts(lines(two({ memory: null }))[1]!)).toEqual(["2 / 4", "39%", "讀取失敗"]);
    expect(texts(lines(two({ running: null }))[1]!)[0]).toBe("讀取失敗");
    expect(texts(lines(two({ slots: null }))[1]!)[0]).toBe("讀取失敗");
  });
  it("主機：machine 讀不到寫讀取失敗；cpu 還沒量到寫還在量", () => {
    expect(texts(lines(two(), usage({ machine: { ok: false } }))[0]!)).toEqual(["4 / 4", "讀取失敗", "讀取失敗"]);
    const warming = usage({ machine: { ok: true, cpu: { now: null, avg: null, minutes: 0 }, memory: { percent: 42, used_gb: 6, total_gb: 16 } } });
    expect(texts(lines(two(), warming)[0]!)[1]).toBe("還在量");
  });
  it("用量還沒讀到：主機的 CPU、記憶體是占位，工人照寫；讀失敗寫讀取失敗", () => {
    const main = lines(two(), null)[0]!;
    expect(main.cells.map((c) => c.pending)).toEqual([false, true, true]);
    expect(texts(lines(two(), null, true)[0]!)).toEqual(["4 / 4", "讀取失敗", "讀取失敗"]);
  });
});

describe("machinesModel：「機器」標題右邊", () => {
  const status = (u: UsageResponse | null, stale = false) => machinesModel(two(), u, stale)!.status;
  it("平常不寫：有工人在跑、閒置、還在讀都一樣", () => {
    const busy = usage({ workers: { ok: true, runs: [{ task: 1, station: "實作" as never, started_at: "x" }], limit: 4 } });
    expect(status(usage())).toBeNull();
    expect(status(busy)).toBeNull();
    expect(status(null)).toBeNull();
  });
  it("冷卻中與讀取失敗才寫", () => {
    expect(status(usage({ cooldown: { ok: true, minutes_left: 12 } }))).toBe("冷卻中 12 分");
    expect(status(usage({ workers: { ok: false, runs: [], limit: 4 } }))).toBe("讀取失敗");
    expect(status(usage(), true)).toBe("讀取失敗");
    expect(status(null, true)).toBe("讀取失敗");
  });
});

describe("單台的工人滿位", () => {
  it("不給紅色，藍色", () => {
    const run = { task: 1, station: "實作" as never, started_at: "x" };
    const m = usageMenuModel(usage({ workers: { ok: true, runs: [run, run], limit: 2 } }), false);
    if (m.kind !== "ready") throw new Error("不是 ready");
    const workers = m.rows.find((r) => r.key === "workers")!;
    expect(workers).toMatchObject({ text: "2 / 2", pct: 100, tone: "normal" });
  });
});
